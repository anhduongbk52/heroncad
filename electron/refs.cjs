/** Đọc file được bản vẽ tham chiếu (xref, ảnh). Đường dẫn do bản vẽ ghi nên không đáng tin: file nằm ngoài thư mục của bản vẽ, hoặc trên ổ mạng khác, chỉ được đọc khi người dùng đồng ý. */
const { tr } = require('./lang.cjs');
const { app, dialog, ipcMain } = require('electron');
const fs = require('node:fs/promises'), path = require('node:path');

const EXTS = { dwg: ['.dwg', '.dxf'], img: ['.png', '.jpg', '.jpeg', '.bmp', '.gif', '.webp'] };
const low = p => p.toLowerCase();
const share = p => /^[\\/]{2}[^\\/]+[\\/][^\\/]+/.exec(p)?.[0].replace(/\//g, '\\').toLowerCase() ?? null;
/** p nằm trong thư mục dir. Bản vẽ để ngay ở gốc ổ đĩa thì chỉ tính các file cạnh nó. */
const under = (dir, p) => { const a = low(path.resolve(dir)), b = low(path.dirname(p)); return a === b || (a !== low(path.parse(a).root) && b.startsWith(a + path.sep)); };
const isFile = async p => !!(await fs.stat(p).catch(() => null))?.isFile();

/** open: file người dùng đã tự mở hoặc lưu; dxfOf: đổi DWG sang DXF. */
module.exports = function refs({ open, winOf, dxfOf, remember }) {
  /** File được đọc: đường dẫn chữ thường → thư mục gốc mà các tham chiếu của chính nó được phép nằm trong. */
  const ok = new Map(), denied = new Set(), store = () => path.join(app.getPath('userData'), 'ref-folders.json');
  let folders = null;
  const trusted = async () => (folders ??= await fs.readFile(store(), 'utf8').then(s => JSON.parse(s).filter(x => typeof x === 'string'), () => []));
  const grant = (f, root) => { ok.set(low(f), root); return f; };
  /** Nơi có thể có file, theo thứ tự của AutoCAD: đúng đường dẫn đã ghi, rồi cạnh bản vẽ. */
  function places(dir, raw, exts) {
    if (typeof raw !== 'string' || !raw.trim() || raw.length > 1000 || /[\0-\x1f]/.test(raw)) return [];
    let p = process.platform === 'win32' ? raw.trim() : raw.trim().replace(/\\/g, '/'); if (!path.extname(p)) p += exts[0];
    if (!exts.includes(low(path.extname(p)))) return [];
    const abs = path.isAbsolute(p), l = abs ? [path.resolve(p)] : dir ? [path.resolve(dir, p)] : []; if (dir) l.push(path.join(dir, path.basename(p)));
    return [...new Set(l)].filter(p => !/^[\\/]{2}[.?][\\/]/.test(p)); // đường dẫn thiết bị
  }
  ipcMain.handle('ref-find', async (e, { host, paths, kind, again }) => {
    const exts = EXTS[kind]; if (!exts || !Array.isArray(paths)) throw new Error('ref-find');
    const own = ok.get(low(String(host))), known = !!host && (own || open(host)), dir = known ? path.dirname(host) : '', root = own ?? dir, asks = new Map(), list = await trusted();
    const state = async p => {
      if (ok.has(low(p))) return 'yes';
      const near = root && under(root, p), sure = near || list.some(d => under(d, p));
      // Chỉ cần chạm vào \\máy-lạ\ là Windows gửi thông tin đăng nhập sang đó, nên phải hỏi trước cả khi xem file có tồn tại không
      if (!sure && share(p) && share(p) !== share(root)) return denied.has(low(path.dirname(p))) && !again ? 'no' : 'ask';
      if (!(await isFile(p))) return 'no';
      if (near) { const [r, q] = await Promise.all([fs.realpath(root), fs.realpath(p)]).catch(() => [root, p]); if (under(r, q)) return 'yes'; } // liên kết trỏ ra ngoài thư mục
      if (sure && !near) return 'yes';
      return denied.has(low(path.dirname(p))) && !again ? 'no' : 'ask';
    };
    const cands = paths.slice(0, 2000).map(p => places(dir, p, exts)), pick = async last => {
      const out = [];
      for (const l of cands) { let hit = null; for (const p of l) { const s = await state(p); if (s === 'yes') { hit = p; break; } if (s === 'ask' && !last) { asks.set(low(path.dirname(p)), path.dirname(p)); break; } } out.push(hit); }
      return out;
    };
    let out = await pick(false);
    if (asks.size) {
      const dirs = [...asks.values()], net = dirs.some(share), r = await dialog.showMessageBox(winOf(e), {
        type: 'question', noLink: true, buttons: [tr('Cho phép'), tr('Không đọc')], defaultId: 1, cancelId: 1, checkboxLabel: tr('Lần sau không hỏi lại với các thư mục này'),
        message: tr`Bản vẽ "${path.basename(host || '')}" cần file nằm ngoài thư mục của nó. Cho phép đọc?`,
        detail: `${dirs.slice(0, 12).join('\n')}${dirs.length > 12 ? '\n...' : ''}\n\n${net ? tr('Có thư mục trên mạng: Windows sẽ gửi thông tin đăng nhập của bạn tới máy đó. Chỉ cho phép nếu bạn biết máy này.') : tr('Chỉ cho phép nếu bạn tin bản vẽ này.')}`,
      });
      if (r.response === 0) { folders = [...list, ...dirs]; dirs.forEach(d => denied.delete(low(d))); if (r.checkboxChecked) { const old = await fs.readFile(store(), 'utf8').then(JSON.parse, () => []); await fs.writeFile(store(), JSON.stringify([...new Set([...old, ...dirs])]), 'utf8'); } }
      else dirs.forEach(d => denied.add(low(d)));
      list.splice(0, list.length, ...folders); out = await pick(true);
    }
    return out.map(p => p && grant(p, ok.get(low(p)) ?? (root && under(root, p) ? root : path.dirname(p))));
  });
  const check = f => { if (!ok.has(low(String(f)))) throw new Error(tr('File tham chiếu chưa được phép đọc.')); return f; };
  ipcMain.handle('ref-read', async (_, f) => {
    const r = /\.dwg$/i.test(check(f)) ? await dxfOf(f) : { data: await fs.readFile(f) };
    return r.data.buffer.slice(r.data.byteOffset, r.data.byteOffset + r.data.byteLength);
  });
  /** Người dùng tự chọn file để gắn. */
  ipcMain.handle('ref-pick', async (e, kind) => {
    const r = await dialog.showOpenDialog(winOf(e), { properties: ['openFile'], filters: [{ name: kind === 'img' ? tr('Ảnh') : tr('Bản vẽ DWG, DXF'), extensions: EXTS[kind].map(x => x.slice(1)) }] });
    return r.canceled ? null : grant(r.filePaths[0], path.dirname(r.filePaths[0]));
  });
  /** Mở file tham chiếu thành một bản vẽ để sửa. */
  ipcMain.handle('ref-open', (_, f) => { remember(check(f)); });
  return { granted: f => ok.has(low(String(f))) };
};
