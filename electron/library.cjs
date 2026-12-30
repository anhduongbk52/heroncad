/** Thư viện khối: chỉ đọc bên trong các thư mục người dùng đã chọn qua hộp thoại; ảnh thu nhỏ được nhớ lại theo file. */
const { tr } = require('./lang.cjs');
const { app, ipcMain, dialog } = require('electron');
const fs = require('node:fs/promises'), path = require('node:path'), crypto = require('node:crypto');

const DRAW = /\.(dwg|dxf)$/i, MAX_FILES = 20000, MAX_DEPTH = 8, KEEP = 5000;
const under = (dir, f) => { const r = path.relative(dir, f); return r === '' || (!r.startsWith('..' + path.sep) && r !== '..' && !path.isAbsolute(r)); };
/** Mọi bản vẽ trong thư mục, đường dẫn tương đối. Không đi theo liên kết để khỏi ra ngoài hoặc chạy vòng. */
async function index(root, stop = () => false, max = MAX_FILES) {
  const files = [], todo = [['', 0]]; let more = false;
  while (todo.length && !stop()) {
    const [rel, deep] = todo.shift(), l = await fs.readdir(path.join(root, rel), { withFileTypes: true }).catch(e => { if (!rel) throw e; return []; });
    for (const x of l) { const p = rel ? path.join(rel, x.name) : x.name; if (x.isDirectory()) { if (deep < MAX_DEPTH && !/^[.$]/.test(x.name)) todo.push([p, deep + 1]); else more ||= deep >= MAX_DEPTH; } else if (x.isFile() && DRAW.test(x.name)) { if (files.length >= max) return { files, more: true }; files.push(p); } }
  }
  return { files, more };
}
module.exports = function library({ winOf, dxfOf }) {
  const store = () => path.join(app.getPath('userData'), 'lib-folders.json'), cache = () => path.join(app.getPath('userData'), 'lib-cache');
  let roots = null, run = 0;
  const list = async () => (roots ??= await fs.readFile(store(), 'utf8').then(s => JSON.parse(s).filter(x => typeof x === 'string' && path.isAbsolute(x)), () => []));
  const save = () => fs.writeFile(store(), JSON.stringify(roots), 'utf8');
  const root = async d => { if (!(await list()).includes(d)) throw new Error(tr('Thư mục chưa được chọn qua hộp thoại.')); return d; };
  /** File thật phải nằm trong thư mục đã chọn, kể cả khi có liên kết trỏ ra ngoài. */
  const inside = async (dir, rel) => {
    const base = await root(dir), f = path.resolve(base, String(rel)); if (!DRAW.test(f) || !under(base, f)) throw new Error(tr('File nằm ngoài thư mục thư viện.'));
    const [a, b] = await Promise.all([fs.realpath(base), fs.realpath(f)]); if (!under(a, b)) throw new Error(tr('File nằm ngoài thư mục thư viện.')); return f;
  };
  const keyOf = async f => { const s = await fs.stat(f); return { size: s.size, key: path.join(cache(), crypto.createHash('sha256').update(`1|${f.toLowerCase()}|${s.mtimeMs}|${s.size}`).digest('hex').slice(0, 40) + '.txt') }; };
  ipcMain.handle('lib-roots', list);
  ipcMain.handle('lib-pick', async e => { const r = await dialog.showOpenDialog(winOf(e), { properties: ['openDirectory'] }); if (r.canceled) return null; const d = r.filePaths[0]; await list(); if (!roots.includes(d)) { roots.push(d); await save(); } return d; });
  ipcMain.handle('lib-drop', async (_, d) => { await list(); roots = roots.filter(x => x !== d); await save(); });
  ipcMain.handle('lib-index', async (_, d) => { const id = ++run; return index(await root(d), () => id !== run); });
  ipcMain.handle('lib-read', async (_, { dir, rel }) => { const f = await inside(dir, rel), r = /\.dwg$/i.test(f) ? await dxfOf(f) : { data: await fs.readFile(f) }; return r.data.buffer.slice(r.data.byteOffset, r.data.byteOffset + r.data.byteLength); });
  ipcMain.handle('lib-thumb', async (_, { dir, rel }) => { const { size, key } = await keyOf(await inside(dir, rel)); return { size, img: await fs.readFile(key, 'utf8').catch(() => null) }; });
  ipcMain.handle('lib-keep', async (_, { dir, rel, img }) => { if (typeof img !== 'string' || img.length > 300000 || !/^(data:image\/png;base64,[A-Za-z0-9+/=]*)?$/.test(img)) return; const { key } = await keyOf(await inside(dir, rel)); await fs.mkdir(cache(), { recursive: true }); await fs.writeFile(key, img, 'utf8'); });
  // Giữ bộ nhớ ảnh không phình mãi: bỏ những ảnh cũ nhất
  setTimeout(async () => { try { const l = (await fs.readdir(cache())).filter(n => /^[0-9a-f]{40}\.txt$/.test(n)); if (l.length <= KEEP) return; const at = await Promise.all(l.map(async n => [n, (await fs.stat(path.join(cache(), n))).mtimeMs])); at.sort((a, b) => a[1] - b[1]); for (const [n] of at.slice(0, l.length - KEEP + 500)) await fs.rm(path.join(cache(), n), { force: true }); } catch { /* chưa có bộ nhớ ảnh */ } }, 20000).unref?.();
};
module.exports.index = index; module.exports.under = under;
