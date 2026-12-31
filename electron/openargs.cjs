/** Bản vẽ Windows gửi sang khi nhấp đúp file hoặc chọn Open with. */
const path = require('node:path');
const { app, ipcMain, shell } = require('electron');

/** Các file DWG, DXF trong dòng lệnh, bỏ tên chương trình, tùy chọn và file trùng. */
const filesOf = (argv, cwd) => { const seen = new Set(); return argv.slice(1).filter(a => !a.startsWith('-') && /\.(dwg|dxf)$/i.test(a)).map(a => path.resolve(cwd, a)).filter(f => !seen.has(f.toLowerCase()) && seen.add(f.toLowerCase())); };

/** target: cửa sổ đang dùng, null nếu chưa có; open: mở cửa sổ mới. File chờ ở đây tới khi trang sẵn sàng lấy. */
function openArgs({ target, open, picked }) {
  const inbox = new Map(); let newest = null;
  ipcMain.handle('open-args', e => { const l = inbox.get(e.sender.id) ?? []; inbox.delete(e.sender.id); for (const f of l) picked.add(f); return l.map(f => ({ path: f, name: path.basename(f) })); }); // người dùng đã tự chọn các file này ngoài Windows
  ipcMain.handle('default-apps', () => shell.openExternal(`ms-settings:defaultapps?registeredApp${process.execPath.toLowerCase().startsWith(String(process.env.ProgramFiles).toLowerCase()) ? 'Machine' : 'User'}=HeronCAD`));
  return files => {
    const old = files.length ? target() ?? (newest?.isDestroyed() === false ? newest : null) : null, win = old ?? (newest = open()), id = win.webContents.id;
    if (files.length) inbox.set(id, [...(inbox.get(id) ?? []), ...files]);
    if (!old) { win.on('closed', () => inbox.delete(id)); return; }
    win.webContents.send('open-args'); if (win.isMinimized()) win.restore(); win.show(); win.focus();
  };
}
module.exports = { filesOf, openArgs, lock: () => app.requestSingleInstanceLock({ files: filesOf(process.argv, process.cwd()) }) };
