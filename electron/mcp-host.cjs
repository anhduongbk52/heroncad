/** Phía ứng dụng của MCP: nghe đường ống nội bộ (chỉ trong máy này) và chuyển yêu cầu vào cửa sổ chứa bản vẽ. */
const { tr } = require('./lang.cjs');
const { ipcMain } = require('electron');
const { spawn } = require('node:child_process');
const net = require('node:net'), path = require('node:path'), fs = require('node:fs/promises'), fsSync = require('node:fs');
const { PIPE, TOOLS } = require('./mcp-tools.cjs'), { setup, configFile } = require('./mcp-setup.cjs');

/** windows(): các cửa sổ bản vẽ, dùng gần nhất đứng đầu; picked, allowed: file được đọc, được ghi; pdf(html, file); panel: công cụ riêng của khung chat. */
module.exports = function mcpHost({ windows, picked, allowed, pdf, panel }) {
  const waits = new Map(); let seq = 0, line = Promise.resolve();
  ipcMain.on('mcp-done', (e, { id, result, error }) => { const w = waits.get(id); if (w && w.from === e.sender.id) { waits.delete(id); w.res({ result, error }); } });
  ipcMain.handle('mcp-setup', () => setup(process.execPath, path.join(__dirname, 'mcp.cjs')));
  // Chỉ mở file cho người dùng tự dán; chưa có file thì Notepad hỏi tạo mới
  ipcMain.handle('mcp-config', async () => { const f = configFile(); await fs.mkdir(path.dirname(f), { recursive: true }); await new Promise((res, rej) => { const p = spawn('notepad.exe', [f], { detached: true, stdio: 'ignore' }); p.once('error', rej); p.once('spawn', () => { p.unref(); res(); }); }); });
  const ask = (win, name, args) => new Promise(res => {
    const id = ++seq, wc = win.webContents, gone = () => { waits.delete(id); res({ error: tr('Cửa sổ HeronCAD đã đóng.') }); };
    const t = setTimeout(() => { waits.delete(id); res({ error: tr('HeronCAD không trả lời sau 5 phút.') }); }, 300000);
    const end = r => { clearTimeout(t); if (!wc.isDestroyed()) wc.off('destroyed', gone); res(r); };
    waits.set(id, { res: end, from: wc.id }); wc.once('destroyed', gone); wc.send('mcp', { id, name, args });
  });
  const shareOf = p => /^[\\/]{2}[^\\/]+[\\/][^\\/]+/.exec(p)?.[0].replace(/\//g, '\\').toLowerCase() ?? null;
  const full = (f, exts, window) => {
    if (typeof f !== 'string' || !path.isAbsolute(f) || f.includes('\0')) throw new Error(tr('"path" phải là đường dẫn đầy đủ.'));
    if (/^[\\/]{2}[.?][\\/]/.test(f)) throw new Error(tr('Đường dẫn thiết bị không dùng được.'));
    const p = path.resolve(f);
    // Chỉ cần chạm vào \\máy-lạ\ là Windows gửi thông tin đăng nhập sang máy đó, nên AI chỉ dùng được ổ mạng người dùng đã tự mở
    const sh = shareOf(p); if (sh && ![...picked, ...allowed, panel.folder(window)].some(x => x && shareOf(x) === sh)) throw new Error(tr`AI chỉ mở, lưu file trên ổ mạng ${sh} sau khi bạn đã tự mở một file ở đó.`);
    if (!exts.includes(path.extname(p).toLowerCase())) throw new Error(tr`File phải có đuôi ${exts.join(tr(' hoặc '))}.`);
    return p;
  };
  const fresh = async (f, exts) => {
    const p = full(f, exts);
    if (!(await fs.stat(path.dirname(p)).catch(() => null))?.isDirectory()) throw new Error(tr`Chưa có thư mục ${path.dirname(p)}.`);
    if (fsSync.existsSync(p)) throw new Error(tr`Đã có file ${p}. Hãy chọn tên khác.`);
    return p;
  };
  async function go({ name, args, window }) {
    // Trợ lý trong khung chat làm việc với đúng cửa sổ chứa khung đó, kể cả khi người dùng đang ở cửa sổ khác
    const all = windows(), own = all.find(w => w.webContents.id === window), ws = own ? [own, ...all.filter(w => w !== own)] : all, a = args && typeof args === 'object' ? { ...args } : {};
    if (own && Object.hasOwn(panel.tools, name)) return { result: { parts: await panel.tools[name](own, a) } };
    if (!TOOLS.some(t => t.name === name)) throw new Error(tr`Không có công cụ ${name}.`);
    if (!ws.length) throw new Error(tr('HeronCAD chưa có cửa sổ nào sẵn sàng.'));
    if (name === 'heroncad_drawings') {
      const out = [];
      for (const w of ws) { const r = await ask(w, name, {}); if (r.error) return r; out.push(...r.result.map(t => ({ ...t, id: `${w.webContents.id}:${t.id}`, ...(t.current && w !== ws[0] && { current: false }) }))); }
      return { result: out };
    }
    let win = ws[0];
    if (a.drawing !== undefined) {
      const m = /^(\d+):(\d+)$/.exec(String(a.drawing)); win = m && ws.find(w => w.webContents.id === +m[1]);
      if (!win) throw new Error(tr`Không có bản vẽ "${a.drawing}". Xem heroncad_drawings.`);
      a.drawing = +m[2];
    }
    if (name === 'heroncad_open') { a.path = full(a.path, ['.dxf', '.dwg'], own && window); if (!(await fs.stat(a.path).catch(() => null))?.isFile()) throw new Error(tr`Không có file ${a.path}.`); picked.add(a.path); }
    if (name === 'heroncad_save' && a.path !== undefined) { a.path = await fresh(a.path, ['.dxf', '.dwg']); allowed.add(a.path); }
    const to = name === 'heroncad_pdf' ? await fresh(a.path, ['.pdf']) : null;
    const call = ['heroncad_ask', 'heroncad_command_save'].includes(name) && !win.isFocused(); // nháy nút trên thanh tác vụ, không giành tiêu điểm
    if (call) win.flashFrame(true);
    const r = await ask(win, name, a);
    if (call && !win.isDestroyed()) win.flashFrame(false);
    if (r.error) return r;
    if (to) { await pdf(r.result.html, to); return { result: { path: to, scale: r.result.scale, clipped: r.result.clipped } }; }
    if (r.result?.drawing) r.result.drawing = `${win.webContents.id}:${r.result.drawing}`;
    return r;
  }
  const srv = net.createServer(s => {
    let buf = ''; s.setEncoding('utf8'); s.on('error', () => {});
    s.on('data', d => {
      buf += d;
      if (buf.length > 5e7) return s.destroy();
      const i = buf.indexOf('\n'); if (i < 0) return;
      const l = buf.slice(0, i); buf = '';
      // Lần lượt từng yêu cầu để hai trợ lý không chen vào nhau
      line = line.then(async () => { let r; try { r = await go(JSON.parse(l)); } catch (e) { r = { error: e.message }; } if (!s.destroyed) s.end(JSON.stringify(r) + '\n'); });
    });
  });
  srv.on('error', e => console.error('MCP:', e.message)); // đã có HeronCAD khác giữ đường ống
  if (process.platform !== 'win32') { const c = net.connect(PIPE); c.on('connect', () => c.destroy()); c.on('error', () => { try { fsSync.unlinkSync(PIPE); } catch { /* chưa có */ } srv.listen(PIPE, () => fsSync.chmodSync(PIPE, 0o600)); }); }
  else srv.listen(PIPE);
  return srv;
};
