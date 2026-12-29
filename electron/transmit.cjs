/** Tạo gói ETRANSMIT: bản vẽ chính, các file tham chiếu đã được phép đọc, font có trên máy. */
const { tr } = require('./lang.cjs');
const { ipcMain } = require('electron');
const fs = require('node:fs/promises'), path = require('node:path');
const zip = require('./zip.cjs');

const plain = n => typeof n === 'string' && n.length < 240 && n === path.basename(n) && !/[<>:"/\\|?*\0-\x1f]/.test(n) && !/^\.+$/.test(n);
/** Font chỉ lấy trong thư mục font của Windows, theo tên file. */
async function findFont(n) {
  if (!plain(n) || !/\.(ttf|ttc|otf|shx)$/i.test(n)) return null;
  for (const d of [path.join(process.env.SystemRoot || 'C:\\Windows', 'Fonts'), process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts')]) if (d && (await fs.stat(path.join(d, n)).catch(() => null))?.isFile()) return path.join(d, n);
  return null;
}
module.exports = function transmit({ allowed, granted, toDwg }) {
  ipcMain.handle('fonts-find', async (_, l) => { const out = []; for (const n of (Array.isArray(l) ? l : []).slice(0, 500)) out.push(!!(await findFont(n))); return out; });
  ipcMain.handle('transmit', async (_, { to, main, files, fonts, note }) => {
    if (!allowed.has(to) || !/\.zip$/i.test(to)) throw new Error(tr('Nơi lưu chưa được chọn qua hộp thoại.'));
    const items = [{ name: main.name, data: async () => (/\.dwg$/i.test(main.name) ? (await toDwg(main.text, String(main.ver), main.count)).data : Buffer.from(main.text, 'utf8')) }];
    for (const f of files) { if (!f.data && !granted(f.from)) throw new Error(tr('File tham chiếu chưa được phép đọc.')); items.push({ name: f.name, data: async () => (f.data ? Buffer.from(f.data) : fs.readFile(f.from)) }); }
    for (const n of fonts) { const p = await findFont(n); if (p) items.push({ name: `Fonts/${n}`, data: () => fs.readFile(p) }); }
    items.push({ name: 'HeronCAD.txt', data: async () => Buffer.from('\ufeff' + note, 'utf8') });
    if (items.some(i => !plain(i.name.replace(/^Fonts\//, '')))) throw new Error('name');
    const tmp = `${to}.${process.pid}.tmp`;
    try { const size = await zip(tmp, items); await fs.rename(tmp, to); return { name: path.basename(to), size, files: items.length }; } catch (e) { await fs.rm(tmp, { force: true }).catch(() => {}); throw e; }
  });
};
