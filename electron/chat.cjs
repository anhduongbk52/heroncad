/**
 * Khung chat: nối giao diện với trợ lý người dùng chọn, Claude Code hoặc Codex, đã tự cài và tự đăng nhập trên máy.
 * HeronCAD không đọc, không giữ thông tin đăng nhập nào; việc đăng nhập do chính các chương trình đó làm.
 */
const { tr } = require('./lang.cjs');
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs'), path = require('node:path'), { createHash } = require('node:crypto');
const { readFile, kindOf, SIZE } = require('./files.cjs'), project = require('./project.cjs'), { stateNote } = require('./chat-common.cjs');

/** Mỗi tin nhắn; và phần giữ trong bộ nhớ cho cả cuộc để AI đọc tiếp trang sau. */
const COUNT = 10, KEEP = 150e6, PICS = 12, PIC_BYTES = 15e6;
/** Một cuộc trò chuyện cho mỗi cửa sổ: trợ lý đang chọn, phần đang chạy, mã phiên để nối lại, file đính kèm, phần dự án đã báo cho AI. */
const talks = new Map();
module.exports = function chat({ owns, reader }) {
  const cwd = path.join(app.getPath('userData'), 'chat'); fs.mkdirSync(cwd, { recursive: true });
  const ais = { claude: require('./chat-claude.cjs')({ cwd }), codex: require('./chat-codex.cjs')({ cwd, version: app.getVersion(), browse: u => shell.openExternal(u) }) };
  /** Thư mục dự án chọn gần nhất, dùng cho cửa sổ mở sau. Chỉ hộp thoại của hệ thống mới đổi được. */
  const memo = path.join(app.getPath('userData'), 'project.json');
  let last = null, trust = {}; try { const m = JSON.parse(fs.readFileSync(memo, 'utf8')), f = m.folder; if (m.trust && typeof m.trust === 'object') trust = m.trust; if (typeof f === 'string' && path.isAbsolute(f)) last = f; } catch { /* chưa chọn */ }
  const keep = () => { fs.promises.writeFile(memo, JSON.stringify({ folder: last, trust })).catch(() => {}); };
  const setFolder = (t, f) => { t.folder = last = f; keep(); };
  /** AI làm theo HERONCAD.md, nên thư mục nhận từ người khác có thể cài sẵn chỉ dẫn xấu: người dùng phải xem và đồng ý, nội dung đổi thì hỏi lại. Tự mở ra sửa trong lần chạy này thì khỏi hỏi. */
  const mark = s => createHash('sha256').update(s).digest('hex'), refused = new Map(), editing = new Set();
  const accept = (dir, s) => { refused.delete(dir); trust = Object.fromEntries([...Object.entries(trust).filter(([d]) => d !== dir).slice(-49), [dir, mark(s)]]); keep(); };
  async function rules(win, dir) {
    for (;;) {
      const s = await project.notesOf(dir), h = mark(s); if (!s.trim() || trust[dir] === h) return s;
      if (editing.has(dir)) { accept(dir, s); return s; }
      if (refused.get(dir) === h) return null;
      const show = s.replace(/\r/g, '').replace(/\n\s*\n+/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/\p{Cf}/gu, ''), cut = show.length > 1200;
      const { response: r } = await dialog.showMessageBox(win, { type: 'warning', buttons: [tr('Dùng'), tr('Không dùng'), tr('Mở file xem')], defaultId: 1, cancelId: 1, noLink: true, message: tr`Cho AI làm theo ${project.NOTES} trong "${path.basename(dir)}"?`, detail: `${tr('Chỉ đồng ý khi bạn biết ai viết file này. AI sẽ coi đây là chỉ dẫn của bạn.')}\n\n${show.slice(0, 1200)}${cut ? `\n${tr`… còn ${show.length - 1200} ký tự nữa, hãy mở file để xem hết.`}` : ''}` });
      if (r === 0) { if (mark(await project.notesOf(dir)) !== h) continue; accept(dir, s); return s; }
      if (r === 1) { refused.set(dir, h); return null; }
      const f = await project.locate(dir, project.NOTES); if (await shell.openPath(f)) shell.showItemInFolder(f);
    }
  }
  const end = t => { const r = t.run; t.run = t.turn = t.told = null; t.busy = t.stopped = false; r?.end(); };
  const clear = t => { end(t); t.session = null; t.files.clear(); };
  const mine = e => { if (!owns(e.sender)) throw new Error('chat'); let t = talks.get(e.sender.id); if (!t) { talks.set(e.sender.id, (t = { ai: 'claude', run: null, session: null, busy: false, stopped: false, turn: null, told: null, folder: last, files: new Map() })); const id = e.sender.id; e.sender.once('destroyed', () => { end(t); talks.delete(id); }); } return t; };
  function start(wc, t) {
    const tell = e => { if (!wc.isDestroyed()) wc.send('chat', e); };
    const run = ais[t.ai].talk({ window: wc.id, session: t.session, on: e => {
      if (t.run !== run) return;
      if (e.t === 'session') { t.session = e.id; return; }
      const gone = e.t === 'gone'; if (gone) t.run = t.told = null; // lượt dở có thể không được lưu, lần sau báo lại phần dự án
      if (!gone && e.t !== 'end') return tell(e);
      const { busy, stopped } = t; t.busy = t.stopped = false;
      if (busy) tell(stopped ? { t: 'end', error: null, stopped: true } : { t: 'end', error: e.error });
    } });
    t.run = run;
  }
  /** Nhận file từ trang (dữ liệu, không phải đường dẫn), đặt tên không trùng và giữ lại cho cuộc này. */
  function take(t, list) {
    if (list === undefined) return [];
    if (!Array.isArray(list) || list.length > COUNT) throw new Error(tr`Mỗi tin nhắn đính kèm tối đa ${COUNT} file.`);
    const add = list.map(f => { const name = path.win32.basename(String(f?.name ?? '')).replace(/[\p{Cc}\p{Cf}]/gu, '').slice(-120), b = f?.data instanceof ArrayBuffer || ArrayBuffer.isView(f?.data) ? Buffer.from(f.data) : null; if (!name || !b) throw new Error('chat'); if (b.length > SIZE) throw new Error(tr`${name} lớn hơn ${SIZE / 1e6} MB.`); return { name, b }; });
    return add.map(({ name, b }) => { const x = path.extname(name); let n = `attached/${name}`; for (let i = 2; t.files.has(n); i++) n = `attached/${name.slice(0, name.length - x.length)} (${i})${x}`; t.files.set(n, b); return n; });
  }
  /** Phần gửi ngay cùng tin nhắn. Nhiều ảnh quá thì để AI tự đọc tiếp bằng công cụ. */
  async function inline(t, names) {
    const out = []; let pics = 0, size = 0, late = false;
    for (const n of names) for (const p of await readFile(reader, n, t.files.get(n))) { if (p.type === 'image') { if (pics >= PICS || size + p.data.length > PIC_BYTES) { late = true; continue; } pics++; size += p.data.length; } out.push(p); }
    if (late) out.push({ type: 'text', text: stateNote({ note: 'Some pictures were left out to keep the message small. Read them with heroncad_file.' }) });
    let all = 0; for (const [n, b] of [...t.files].reverse()) { all += b.length; if (all > KEEP && !names.includes(n)) t.files.delete(n); }
    return out;
  }
  ipcMain.handle('chat-status', (e, ai) => { const t = mine(e); if (!Object.hasOwn(ais, ai)) throw new Error('chat'); if (t.ai !== ai) { clear(t); t.ai = ai; } return ais[ai].status(); });
  ipcMain.handle('chat-login', e => ais[mine(e).ai].login());
  ipcMain.handle('chat-new', e => clear(mine(e)));
  ipcMain.handle('chat-list', e => ais[mine(e).ai].list());
  ipcMain.handle('chat-open', async (e, id) => {
    const t = mine(e), ai = t.ai, old = await ais[ai].load(id); if (!old || t.ai !== ai) throw new Error(tr('Không tìm thấy cuộc chat này.'));
    if ([...talks.values()].some(x => x !== t && x.session === id)) throw new Error(tr('Cuộc chat này đang mở ở cửa sổ khác.'));
    clear(t); t.session = id; return old;
  });
  ipcMain.handle('chat-send', async (e, { text, state, files }) => {
    const t = mine(e); if (typeof text !== 'string' || !text.trim() || text.length > 100000) throw new Error(tr('Tin nhắn trống hoặc quá dài.'));
    if (t.busy) throw new Error(tr('AI đang trả lời. Hãy đợi hoặc bấm Dừng.'));
    const turn = (t.turn = {}); t.busy = true; let names = [];
    try {
      names = take(t, files); const parts = await inline(t, names), now = t.folder ? await project.brief(t.folder, await rules(BrowserWindow.fromWebContents(e.sender), t.folder)) : null, key = JSON.stringify(now);
      if (t.turn !== turn) return; // đã sang cuộc khác trong lúc đọc file
      if (t.stopped) { names.forEach(n => t.files.delete(n)); t.busy = t.stopped = false; t.turn = null; e.sender.send('chat', { t: 'end', error: null, stopped: true }); return; }
      if (!t.run) start(e.sender, t);
      const told = t.told ?? (t.session ? '' : 'null'); t.told = key; t.turn = null;
      t.run.send(text, { ...state, ...(told !== key && { project: now }) }, parts);
    } catch (x) { if (t.turn === turn) { t.turn = null; t.busy = t.stopped = false; } names.forEach(n => t.files.delete(n)); throw x; }
  });
  ipcMain.handle('chat-stop', e => { const t = mine(e); if (!t.busy || t.stopped) return; t.stopped = true; if (!t.turn) t.run?.stop(); });
  /** Xem, chọn, bỏ, mở thư mục dự án; mở file quy ước để sửa. */
  ipcMain.handle('chat-folder', async (e, what) => {
    const t = mine(e);
    if (what === 'pick') { const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: tr('Chọn thư mục dự án cho AI'), properties: ['openDirectory'], ...(t.folder && { defaultPath: t.folder }) }); if (!r.canceled && r.filePaths[0]) { setFolder(t, r.filePaths[0]); refused.delete(t.folder); await rules(BrowserWindow.fromWebContents(e.sender), t.folder); } }
    else if (what === 'drop') setFolder(t, null);
    else if (what === 'show' && t.folder) { const bad = await shell.openPath(t.folder); if (bad) throw new Error(bad); }
    else if (what === 'notes' && t.folder) { const dir = t.folder, old = await rules(BrowserWindow.fromWebContents(e.sender), dir), f = await project.notesFile(dir); if (old !== null) editing.add(dir); if (await shell.openPath(f)) shell.showItemInFolder(f); }
    return t.folder && { path: t.folder, name: path.basename(t.folder) || t.folder };
  });
  app.on('will-quit', () => { talks.forEach(end); for (const a of Object.values(ais)) a.close(); });

  const of = win => talks.get(win.webContents.id), text = o => [{ type: 'text', text: JSON.stringify(o) }];
  const needFolder = win => { const f = of(win)?.folder; if (!f) throw new Error(tr('Người dùng chưa chọn thư mục dự án (nút Thư mục dự án trong khung AI).')); return f; };
  return {
    folder: id => talks.get(id)?.folder ?? null,
    /** Công cụ chỉ có trong khung chat (mcp-tools.cjs, PANEL). */
    tools: {
      async heroncad_files(win, { search }) {
        const t = of(win), dir = t?.folder, has = f => search === undefined || f.name.toLowerCase().includes(String(search).toLowerCase()), l = dir ? await project.list(dir) : { files: [], more: false };
        return text({ attached: [...(t?.files.keys() ?? [])].map(name => ({ name, kind: kindOf(name) })).filter(has), folder: dir ?? null, files: l.files.filter(has), ...(l.more && { moreFiles: true }) });
      },
      async heroncad_file(win, a) {
        const own = of(win)?.files.get(a.name); if (!own && String(a.name).startsWith('attached/') && !of(win)?.folder) throw new Error(tr`Không còn file "${a.name}". Hãy nhờ người dùng đính kèm lại.`);
        return readFile(reader, a.name, own ?? (await project.read(needFolder(win), a.name)), a);
      },
      async heroncad_remember(win, a) {
        const dir = needFolder(win), line = project.noteLine(a.text); if (!win.isFocused()) win.flashFrame(true);
        const r = await dialog.showMessageBox(win, { type: 'question', buttons: [tr('Ghi'), tr('Không')], defaultId: 1, cancelId: 1, noLink: true, message: tr`AI muốn ghi thêm vào ${project.NOTES} của dự án "${path.basename(dir)}":`, detail: line, signal: AbortSignal.timeout(240000) });
        if (!win.isDestroyed()) win.flashFrame(false);
        if (r.response !== 0) throw new Error(tr('Người dùng không đồng ý ghi.'));
        const old = await project.notesOf(dir), known = !old || trust[dir] === mark(old); await project.remember(dir, line); if (known) accept(dir, await project.notesOf(dir)); return text({ saved: line });
      },
    },
  };
};
