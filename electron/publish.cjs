/** Ghi PDF hàng loạt và ảnh xuất ra. Chỉ ghi vào file hoặc thư mục người dùng vừa chọn qua hộp thoại. */
const { tr } = require('./lang.cjs');
const { app, ipcMain, dialog, BrowserWindow } = require('electron');
const fs = require('node:fs/promises'), path = require('node:path');

const plain = n => typeof n === 'string' && n.length < 240 && n === path.basename(n) && !/[<>:"/\\|?*\0-\x1f]/.test(n) && /^[^.\s].*\.pdf$/i.test(n);
module.exports = function publish({ winOf }) {
  const dirs = new Set(), outs = new Set(), jobs = new Map();
  ipcMain.handle('publish-to', async (e, { many, name }) => {
    if (many) { const r = await dialog.showOpenDialog(winOf(e), { properties: ['openDirectory', 'createDirectory'] }); if (r.canceled) return null; dirs.add(r.filePaths[0]); return r.filePaths[0]; }
    const r = await dialog.showSaveDialog(winOf(e), { filters: [{ name: 'PDF', extensions: ['pdf'] }], defaultPath: name }); if (r.canceled) return null; outs.add(r.filePath); return r.filePath;
  });
  ipcMain.handle('publish-exist', async (_, { dir, names }) => { if (!dirs.has(dir)) throw new Error('dir'); const has = new Set((await fs.readdir(dir)).map(n => n.toLowerCase())); return names.filter(n => has.has(String(n).toLowerCase())); });
  /** Trả về false khi người dùng hủy. over: được thay file cũ. */
  ipcMain.handle('publish-write', async (e, { to, name, html, over }) => {
    if (name === undefined ? !outs.has(to) : !dirs.has(to) || !plain(name)) throw new Error(tr('Nơi lưu chưa được chọn qua hộp thoại.'));
    const out = name === undefined ? to : path.join(to, name), dir = await fs.mkdtemp(path.join(app.getPath('temp'), 'heroncad-')), page = path.join(dir, 'page.html'), id = e.sender.id, job = { stop: false };
    const win = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } }); jobs.set(id, job);
    const stopped = new Promise((_, rej) => { job.end = () => { job.stop = true; rej(new Error('stop')); }; }); stopped.catch(() => {});
    try {
      await fs.writeFile(page, html, 'utf8');
      const data = await Promise.race([win.loadFile(page).then(() => win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true })), stopped]);
      if (job.stop) return false;
      if (name !== undefined && !over) await fs.writeFile(out, data, { flag: 'wx' });
      else { const tmp = `${out}.${process.pid}.tmp`; try { await fs.writeFile(tmp, data); await fs.rename(tmp, out); } catch (x) { await fs.rm(tmp, { force: true }).catch(() => {}); throw x; } }
      return true;
    } catch (x) {
      if (job.stop) return false;
      throw x.code === 'EEXIST' ? new Error(tr`${path.basename(out)} đã có sẵn.`) : ['EPERM', 'EBUSY', 'EACCES'].includes(x.code) ? new Error(tr('File đang mở ở chương trình khác hoặc không có quyền ghi. Hãy đóng nó hoặc lưu sang tên khác.')) : x;
    } finally { if (jobs.get(id) === job) jobs.delete(id); if (!win.isDestroyed()) win.destroy(); await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {}); }
  });
  ipcMain.on('publish-stop', e => jobs.get(e.sender.id)?.end?.());
  ipcMain.handle('image-to', async (e, name) => { const x = /\.png$/i.test(name) ? ['PNG', ['png']] : ['JPEG', ['jpg', 'jpeg']], r = await dialog.showSaveDialog(winOf(e), { filters: [{ name: x[0], extensions: x[1] }], defaultPath: name }); if (r.canceled) return null; outs.add(r.filePath); return r.filePath; });
  ipcMain.handle('image-write', async (_, { to, data }) => { if (!outs.has(to) || !/\.(png|jpe?g)$/i.test(to)) throw new Error(tr('Nơi lưu chưa được chọn qua hộp thoại.')); await fs.writeFile(to, Buffer.from(data)); return path.basename(to); });
};
