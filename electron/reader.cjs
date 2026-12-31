/** Cửa sổ ẩn, cách ly, để giải mã ảnh và PDF: file hỏng hay độc cũng chỉ làm sập cửa sổ này. Trang ở src/ui/reader.ts. */
const { tr } = require('./lang.cjs');
const { app, BrowserWindow, ipcMain, session } = require('electron');
const fs = require('node:fs/promises'), path = require('node:path'), { pathToFileURL } = require('node:url');

const DIRS = { cMapUrl: 'cmaps', standardFontDataUrl: 'standard_fonts', wasmUrl: 'wasm' }, data = path.join(__dirname, '..', 'dist', 'pdfjs');
module.exports = function reader({ wait = 45000, idle = 60000 } = {}) {
  let win = null, ready = null, line = Promise.resolve(), sleep, job = null, seq = 0;
  const close = () => { clearTimeout(sleep); const w = win; win = ready = null; if (w && !w.isDestroyed()) w.destroy(); };
  const from = e => win && !win.isDestroyed() && e.sender === win.webContents;
  ipcMain.handle('reader-asset', (e, kind, name) => { if (!from(e) || !Object.hasOwn(DIRS, kind) || !/^[\w-]+\.\w+$/.test(name)) throw new Error('reader'); return fs.readFile(path.join(data, DIRS[kind], name)); });
  ipcMain.on('reader-done', (e, r) => { if (from(e) && job && r?.id === job.id) job.res(r); });
  /** Phiên riêng trong bộ nhớ: không chung thiết lập với cửa sổ bản vẽ, chỉ tải được trang này và mã của nó, không ra mạng. */
  function apart() {
    const s = session.fromPartition('reader'), own = pathToFileURL(path.join(__dirname, '..', 'dist') + path.sep).href;
    s.webRequest.onBeforeRequest(({ url }, done) => done({ cancel: !(url === `${own}reader.html` || /^assets\/[\w.-]+$/.test(url.startsWith(own) ? url.slice(own.length) : '') || /^(blob|data):/.test(url)) }));
    s.setPermissionRequestHandler((_, __, done) => done(false)); s.setPermissionCheckHandler(() => false); return s;
  }
  function open() {
    if (ready) return ready;
    const w = win = new BrowserWindow({ show: false, width: 200, height: 200, skipTaskbar: true, webPreferences: { preload: path.join(__dirname, 'reader-preload.cjs'), session: apart(), sandbox: true, spellcheck: false, backgroundThrottling: false } });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.on('will-navigate', ev => ev.preventDefault());
    w.webContents.on('render-process-gone', () => { job?.rej(new Error(tr('Không đọc được file: file hỏng hoặc quá nặng.'))); if (win === w) close(); });
    return (ready = w.loadFile(path.join(__dirname, '..', 'dist', 'reader.html')).then(() => w));
  }
  const once = async (op, bytes, opt) => {
    clearTimeout(sleep); let t;
    try {
      const w = await open();
      const r = await new Promise((res, rej) => { job = { id: ++seq, res, rej }; t = setTimeout(() => rej(new Error(tr('Đọc file quá lâu nên đã dừng.'))), wait); w.webContents.send('reader-job', { id: seq, op, bytes, opt }); });
      if (r.error && /InvalidPDF|InvalidState|could not be decoded/i.test(r.error)) throw new Error(tr('Không đọc được file: file hỏng hoặc quá nặng.'));
      if (r.error) throw new Error(/password/i.test(r.error) ? tr('File PDF có mật khẩu nên không đọc được.') : tr`Không đọc được file: ${String(r.error).slice(0, 200)}`);
      sleep = setTimeout(close, idle); return r.result;
    } catch (e) { close(); throw e; } finally { clearTimeout(t); job = null; }
  };
  app.on('will-quit', close);
  return { close, /** Lần lượt từng file. */ run(op, bytes, opt) { const r = line.then(() => once(op, bytes, opt)); line = r.catch(() => {}); return r; } };
};
