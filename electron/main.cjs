const { moveIn, tr, setLang } = require('./lang.cjs');
const { app, BrowserWindow, clipboard, ClipboardItem, dialog, ipcMain, Menu, session, shell } = require('electron');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');

const { spawn } = require('node:child_process');
const { countEntities } = require('./dxfcount.cjs');

moveIn(app.getPath('userData')); // trước khi Electron mở bộ nhớ của trang

// ---------- Log lỗi trên máy (errlog.cjs lọc trước khi ghi) ----------
const { version: VERSION } = require('../package.json'), errlog = require('./errlog.cjs'), log = errlog.makeLog({
  dir: path.join(app.getPath('userData'), 'logs'), version: VERSION, electron: process.versions.electron,
  load() {
    const words = new Set(), files = new Set(), own = path.join(__dirname, '..', 'dist', 'assets');
    for (const [d, r] of [[__dirname, /\.cjs$/], [own, /\.js$/]]) try { for (const f of fsSync.readdirSync(d).filter(n => r.test(n))) { files.add(f); errlog.wordsOf(fsSync.readFileSync(path.join(d, f), 'utf8'), words); } } catch { /* chưa dựng giao diện */ }
    return { words, files, templates: Object.entries(require('./en.json')).flatMap(([k, v]) => [[k, v], [v, v]]) };
  },
});
process.on('uncaughtExceptionMonitor', error => log.add({ kind: 'main', error, sync: true })); // chỉ ghi lại, Electron vẫn xử lý như cũ
process.on('unhandledRejection', error => { console.error(error); log.add({ kind: 'main', error }); });
app.on('child-process-gone', (_, d) => { if (!['clean-exit', 'killed'].includes(d.reason)) log.add({ kind: 'process', extra: d }); });
app.on('will-quit', () => { void log.flush(); });
/** Lỗi trong một yêu cầu của trang: ghi ở đây, nơi còn ngăn xếp thật; trang chỉ nhận được câu báo. */
const failed = new Map(), handle = ipcMain.handle.bind(ipcMain), on = ipcMain.on.bind(ipcMain);
/** Cửa sổ bản vẽ do openWindow mở. Cửa sổ đọc PDF, ảnh bị chiếm quyền cũng không gọi được gì, trừ kênh reader-* tự kiểm người gửi. */
const pages = new Set(), okFrom = (ch, e) => pages.has(e.sender.id) || ch.startsWith('reader-');
ipcMain.on = (ch, fn) => on(ch, (e, ...a) => { if (okFrom(ch, e)) fn(e, ...a); else e.returnValue = null; });
ipcMain.handle = (ch, fn) => handle(ch, async (...a) => { if (!okFrom(ch, a[0])) throw new Error('sender'); failed.delete(ch); try { return await fn(...a); } catch (error) { if (error?.expected) throw error; const kind = { read: 'open', 'ref-read': 'open', save: 'save', 'auto-write': 'autosave' }[ch] ?? 'main', r = log.add({ kind, error }); if (r) failed.set(ch, r); throw error; } });
ipcMain.on('err-init', (_, a) => log.init(a?.templates, a?.commands));
ipcMain.handle('err-add', (_, a) => { const ch = /^Error invoking remote method '([\w-]+)'/.exec(String(a?.error?.message ?? ''))?.[1]; return ch ? failed.get(ch) ?? null : log.add({ kind: a?.kind, error: a?.error, cmds: a?.cmds, n: a?.n }); });
ipcMain.handle('err-report', () => ({ text: log.report(), count: log.count(), version: VERSION, crash: crashed.splice(0).length > 0 }));
ipcMain.handle('err-clear', () => log.clear());
ipcMain.handle('err-folder', async () => { await log.flush(); await fs.mkdir(log.dir, { recursive: true }); await shell.openPath(log.dir); });
ipcMain.handle('err-copy', (_, s) => clipboard.writeText(String(s).slice(0, 100000)));
const ISSUES = 'https://github.com/anhduongbk52/heroncad/issues/new?';
/** Chỉ mở đúng trang báo lỗi của HeronCAD trong trình duyệt. Windows chỉ nhận địa chỉ tới 2081 ký tự. */
ipcMain.handle('err-issue', async (_, u) => { if (typeof u !== 'string' || !u.startsWith(ISSUES) || u.length > 2081) return false; await shell.openExternal(u); return true; });
const crashed = [];
/** Trang bị tắt đột ngột: giữ bản tự lưu của nó cho lần nạp lại, vì thẻ mới sẽ đánh số từ đầu. */
function onCrash(win, wc, d) {
  if (win.isDestroyed() || ['clean-exit', 'killed'].includes(d.reason)) return;
  log.add({ kind: 'crash', extra: d, sync: true }); crashed.push(1);
  try { for (const n of fsSync.readdirSync(autoDir())) if (n.startsWith(`${process.pid}-${wc}-`) && isAuto(n)) fsSync.renameSync(path.join(autoDir(), n), path.join(autoDir(), `0-${Date.now()}-${n.split('-')[2]}`)); } catch { /* chưa có bản tự lưu */ }
  if (dialog.showMessageBoxSync(win, { type: 'error', buttons: [tr('Đóng cửa sổ'), tr('Nạp lại')], defaultId: 1, cancelId: 0, noLink: true, message: tr('Cửa sổ HeronCAD đã dừng đột ngột.'), detail: tr('Nạp lại để khôi phục bản tự lưu gần nhất và xem nội dung báo lỗi.') }) === 1) win.webContents.reload(); else win.destroy();
}

const filters = () => [{ name: tr('Bản vẽ DXF'), extensions: ['dxf'] }];
// Chỉ ghi vào file người dùng đã chọn qua hộp thoại trong phiên này.
const allowed = new Set(), picked = new Set();
/** Các cửa sổ bản vẽ, dùng gần nhất đứng đầu. */
let drawWins = [];
const isDwg = f => /\.dwg$/i.test(f);
/** Vì sao cửa sổ chưa đóng được, trang báo ngay trước khi chặn. */
const closeStates = new Map();
ipcMain.on('close-state', (e, s) => { closeStates.set(e.sender.id, { dirty: s?.dirty !== false, blocks: Array.isArray(s?.blocks) ? s.blocks.slice(0, 5).map(b => String(b).slice(0, 80)) : [] }); e.returnValue = true; });
ipcMain.on('reload', e => e.sender.reload()); // trang tự nạp lại bị will-navigate chặn
ipcMain.on('lang', (_, l) => setLang(l, app.getPath('userData')));
const winOf = e => BrowserWindow.fromWebContents(e.sender);

ipcMain.handle('open', async e => {
  const r = await dialog.showOpenDialog(winOf(e), { filters: [{ name: tr('Bản vẽ DWG, DXF'), extensions: ['dwg', 'dxf'] }, ...filters()], properties: ['openFile', 'multiSelections'] });
  if (r.canceled) return [];
  r.filePaths.forEach(f => picked.add(f));
  return r.filePaths.map(f => ({ path: f, name: path.basename(f) }));
});
/** Đọc một file đã chọn; DWG được đổi sang DXF. */
ipcMain.handle('read', async (_, file, soft) => {
  if (!picked.has(file) && !allowed.has(file)) throw new Error(tr('File chưa được chọn qua hộp thoại.'));
  const r = isDwg(file) ? await dwgToDxf(file, soft === true) : { data: await fs.readFile(file) };
  if (!isDwg(file)) allowed.add(file); // DWG gốc chỉ bị ghi đè khi người dùng tự chọn nó lúc lưu
  return { by: r.by, data: r.data.buffer.slice(r.data.byteOffset, r.data.byteOffset + r.data.byteLength) };
});

const refs = require('./refs.cjs')({ open: f => picked.has(f) || allowed.has(f), winOf, dxfOf: f => dwgToDxf(f), remember: f => picked.add(f) });

// ---------- DWG ----------
// DWG là định dạng đóng nên nhờ chương trình có sẵn trên máy đổi sang DXF: ODA File Converter (miễn phí) nếu có, không có mới dùng AutoCAD.
async function converters() {
  const roots = [...new Set([process.env.ProgramFiles, process.env.ProgramW6432, process.env['ProgramFiles(x86)'], 'C:\\Program Files', 'D:\\Program Files'].filter(Boolean))], out = { acad: [], oda: [] };
  const scan = async (dir, exe, ok, to) => { for (const n of (await fs.readdir(dir).catch(() => [])).filter(ok)) { const f = path.join(dir, n, exe); if (fsSync.existsSync(f)) to.push({ name: n, exe: f }); } };
  for (const r of roots) { await scan(path.join(r, 'Autodesk'), 'accoreconsole.exe', n => /^AutoCAD/i.test(n), out.acad); await scan(path.join(r, 'ODA'), 'ODAFileConverter.exe', () => true, out.oda); }
  const newest = l => l.sort((a, b) => b.name.localeCompare(a.name, 'en', { numeric: true }))[0];
  return { acad: newest(out.acad), oda: newest(out.oda) };
}
const runTool = (exe, args, cwd, ms = 240000) => new Promise((res, rej) => {
  const p = spawn(exe, args, { cwd, stdio: 'ignore', windowsHide: true }), t = setTimeout(() => { p.kill(); rej(new Error(tr('quá thời gian'))); }, ms);
  p.on('error', e => { clearTimeout(t); rej(e); });
  p.on('exit', c => { clearTimeout(t); res(c); });
});
/** File chỉ dùng được khi có đoạn kết EOF; thiếu nghĩa là ghi dở. */
async function readWhole(f) { const b = await fs.readFile(f).catch(() => null); return b && /EOF\s*$/.test(b.subarray(-16).toString('latin1')) ? b : null; }
/** Đổi trong một thư mục tạm. Đã cài ODA thì không bao giờ gọi AutoCAD: máy có thể còn file AutoCAD mà không còn quyền dùng. Trả về nội dung file, null nếu không đạt. */
async function convert(what, prepare, viaAcad, viaOda) {
  const c = await converters();
  if (!c.acad && !c.oda) throw Object.assign(new Error(tr`Máy chưa có chương trình ${what} DWG. Hãy cài ODA File Converter (miễn phí, opendesign.com) hoặc dùng DXF.`), { expected: true });
  const dir = await fs.mkdtemp(path.join(app.getPath('temp'), 'heroncad-dwg-')), why = [];
  try {
    await fs.mkdir(path.join(dir, 'in')); await fs.mkdir(path.join(dir, 'out')); await prepare(path.join(dir, 'in'));
    for (const [tool, run] of c.oda ? [[c.oda, viaOda]] : [[c.acad, viaAcad]]) try {
      const data = await run(tool, dir);
      if (data) return { data, by: tool.name };
      why.push(tr`${tool.name} không ${what} được file`);
    } catch (e) { why.push(`${tool.name}: ${e.message}`); log.add({ kind: 'dwg', error: e }); }
    throw new Error(tr`Không ${what} được DWG (${why.join('; ')}).`);
  } finally { fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {}); }
}
/** Chạy script trên file input. DWGPREFIX tránh ghi đường dẫn có dấu vào script; /isolate để không đụng cấu hình AutoCAD của người dùng. */
async function acadRun(tool, dir, input, lines) {
  const scr = path.join(dir, 'x.scr');
  await fs.writeFile(scr, [...lines, '_.QUIT', '_Y', ''].join('\r\n'), 'latin1');
  await runTool(tool.exe, ['/i', path.join(dir, 'in', input), '/s', scr, '/l', 'en-US', '/isolate', 'HeronCAD', path.join(app.getPath('userData'), 'acad')], dir);
}
/** soft: cứu file hỏng, nhận cả kết quả chưa có đoạn kết. */
const dwgToDxf = (file, soft) => convert(tr('đọc'), dir => fs.copyFile(file, path.join(dir, 'ban_ve.dwg')), // chỉ làm trên bản sao
  async (t, dir) => { await acadRun(t, dir, 'ban_ve.dwg', ['(command "_.DXFOUT" (strcat (getvar "DWGPREFIX") "ra.dxf") "_V" "2018" "16")']); return readWhole(path.join(dir, 'in', 'ra.dxf')); },
  async (t, dir) => { await runTool(t.exe, [path.join(dir, 'in'), path.join(dir, 'out'), 'ACAD2018', 'DXF', '0', '1', 'ban_ve.dwg'], dir); const f = path.join(dir, 'out', 'ban_ve.dxf'); return (await readWhole(f)) ?? (soft ? fs.readFile(f).catch(() => null) : null); });

const VERS = { 2018: 'AC1032', 2013: 'AC1027', 2010: 'AC1024', 2007: 'AC1021', 2004: 'AC1018', 2000: 'AC1015' };
/** count: số đối tượng phải có trong DWG. Sau khi ghi, DWG được đọc lại và đếm để chắc chắn không thiếu. */
async function dxfToDwg(text, ver, count) {
  if (!VERS[ver]) ver = '2018';
  const good = async f => { const b = await fs.readFile(f).catch(() => null); return b && b.length > 1000 && b.subarray(0, 6).toString('latin1') === VERS[ver] ? b : null; };
  return convert(tr('ghi'), dir => fs.writeFile(path.join(dir, 'ban_ve.dxf'), text, 'utf8'),
    async (t, dir) => {
      const at = n => path.join(dir, 'in', n);
      await acadRun(t, dir, 'ban_ve.dxf', ['(setq ss (ssget "_X" (quote ((-4 . "<NOT") (0 . "VIEWPORT") (-4 . "NOT>")))) f (open (strcat (getvar "DWGPREFIX") "dem.txt") "w"))', '(progn (write-line (itoa (if ss (sslength ss) 0)) f) (close f))', `(command "_.SAVEAS" "${ver}" (strcat (getvar "DWGPREFIX") "ra.dwg"))`]);
      const n = parseInt(await fs.readFile(at('dem.txt'), 'latin1').catch(() => ''), 10);
      if (n !== count) throw new Error(tr`chỉ nhận ${Number.isNaN(n) ? 0 : n} / ${count} đối tượng`);
      return good(at('ra.dwg'));
    },
    async (t, dir) => { await runTool(t.exe, [path.join(dir, 'in'), path.join(dir, 'out'), `ACAD${ver}`, 'DWG', '0', '1', 'ban_ve.dxf'], dir);
      const data = await good(path.join(dir, 'out', 'ban_ve.dwg')); if (!data) return null;
      const back = path.join(dir, 'lai'); await fs.mkdir(back); await runTool(t.exe, [path.join(dir, 'out'), back, 'ACAD2018', 'DXF', '0', '0', 'ban_ve.dwg'], dir);
      const again = await readWhole(path.join(back, 'ban_ve.dxf')), n = again ? countEntities(again.toString('utf8')) : 0, need = countEntities(text);
      if (n !== need) throw new Error(tr`chỉ nhận ${n} / ${need} đối tượng`);
      return data;
    });
}
require('./publish.cjs')({ winOf });
require('./library.cjs')({ winOf, dxfOf: f => dwgToDxf(f) });
const addedFonts = require('./fonts.cjs')({ winOf, open: f => picked.has(f) || allowed.has(f) || refs.granted(f) });
require('./transmit.cjs')({ allowed, granted: refs.granted, toDwg: dxfToDwg, findFont: addedFonts.find });
/** Hỏi nơi lưu; loại file theo đuôi của tên gợi ý. */
ipcMain.handle('save-path', async (e, name) => {
  const dwg = { name: tr('Bản vẽ DWG'), extensions: ['dwg'] }, r = await dialog.showSaveDialog(winOf(e), { filters: /\.zip$/i.test(name) ? [{ name: 'ZIP', extensions: ['zip'] }] : isDwg(name) ? [dwg, ...filters()] : [...filters(), dwg], defaultPath: name });
  if (r.canceled) return null;
  allowed.add(r.filePath);
  return { path: r.filePath, name: path.basename(r.filePath) };
});
ipcMain.handle('save', async (_, { path: file, text, backup, ver, count }) => {
  if (!allowed.has(file)) throw new Error(tr('Nơi lưu chưa được chọn qua hộp thoại.'));
  const out = isDwg(file) ? await dxfToDwg(text, String(ver), count) : { data: text };
  // Ghi ra file tạm rồi đổi tên để không làm hỏng bản cũ nếu ghi dở dang
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    await fs.writeFile(tmp, out.data, 'utf8');
    if (backup) await fs.copyFile(file, file + '.bak').catch(() => {}); // lần lưu đầu chưa có bản cũ
    await fs.rename(tmp, file);
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw ['EPERM', 'EBUSY', 'EACCES'].includes(e.code) ? new Error(tr('File đang mở ở chương trình khác hoặc không có quyền ghi. Hãy đóng nó hoặc lưu sang tên khác.')) : e;
  }
  return { path: file, name: path.basename(file), by: out.by };
});

// Bản tự lưu: mỗi bản vẽ đang mở một file trong thư mục dữ liệu, xóa khi đã lưu hoặc đóng bình thường.
// File còn sót của lần chạy khác nghĩa là lần đó bị tắt đột ngột.
const autoDir = () => path.join(app.getPath('userData'), 'autosave');
const autoFile = (win, tab) => path.join(autoDir(), `${process.pid}-${win}-${Number(tab)}.json`);
const isAuto = n => /^\d+-\d+(-\d+)?\.json$/.test(n);
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
ipcMain.handle('auto-write', async (e, { tab, name, text, path: from }) => {
  const f = autoFile(e.sender.id, tab), tmp = f + '.tmp';
  await fs.mkdir(autoDir(), { recursive: true });
  await fs.writeFile(tmp, JSON.stringify({ name, time: Date.now(), text, ...(from && (picked.has(from) || allowed.has(from)) && { path: from }) }), 'utf8');
  await fs.rename(tmp, f);
});
ipcMain.handle('auto-clear', (e, tab) => fs.rm(autoFile(e.sender.id, tab), { force: true }));
ipcMain.handle('auto-find', async (_, skip) => {
  const all = [];
  for (const id of (await fs.readdir(autoDir()).catch(() => [])).filter(n => isAuto(n) && !skip.includes(n))) {
    const pid = parseInt(id, 10);
    if (pid && (pid === process.pid || (alive(pid) && Date.now() - (await fs.stat(path.join(autoDir(), id))).mtimeMs < 864e5))) continue; // phiên khác còn mở
    try { all.push({ id, ...JSON.parse(await fs.readFile(path.join(autoDir(), id), 'utf8')) }); } catch { /* file hỏng */ }
  }
  const r = all.sort((a, b) => b.time - a.time)[0] ?? null; if (r?.path) picked.add(r.path); // file người dùng đã mở ở lần chạy trước, để nạp lại xref và ảnh
  return r;
});
ipcMain.handle('auto-drop', (_, id) => (isAuto(id) ? fs.rm(path.join(autoDir(), id), { force: true }) : undefined));

// Bộ nhớ tạm của Windows với định dạng riêng, để dán sang cửa sổ HeronCAD khác
const CLIP = 'electron application/osclipboard;format="heroncad/drawing"';
ipcMain.handle('clip-write', (_, s) => clipboard.write([new ClipboardItem({ [CLIP]: new Blob([String(s)]) })]));
ipcMain.handle('clip-read', async () => {
  if (!(await clipboard.has(CLIP))) return null;
  for (const it of await clipboard.read()) try { return await (await it.getType(CLIP)).text(); } catch { /* mục này không có bản vẽ */ }
  return null;
});

ipcMain.handle('plot', async (e, { html, w, h, name, mode }) => {
  if (!(w > 0 && h > 0)) throw new Error(tr('Khổ giấy không hợp lệ'));
  let out;
  if (mode === 'pdf') {
    const r = await dialog.showSaveDialog(winOf(e), { filters: [{ name: 'PDF', extensions: ['pdf'] }], defaultPath: name });
    if (r.canceled) return null;
    out = r.filePath;
  }
  // Trang in nằm ở file tạm vì data URL giới hạn độ dài
  const dir = await fs.mkdtemp(path.join(app.getPath('temp'), 'heroncad-')), page = path.join(dir, 'page.html');
  const win = new BrowserWindow({ show: false, parent: winOf(e), webPreferences: { javascript: false, sandbox: true } });
  try {
    await fs.writeFile(page, html, 'utf8');
    await win.loadFile(page);
    if (mode === 'pdf') {
      await fs.writeFile(out, await win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true }));
      return { name: path.basename(out) };
    }
    const size = { width: Math.round(Math.min(w, h) * 1000), height: Math.round(Math.max(w, h) * 1000) };
    return await new Promise((res, rej) => win.webContents.print({ printBackground: true, margins: { marginType: 'none' }, landscape: w > h, pageSize: size },
      (ok, why) => (ok ? res({ name }) : /cancel/i.test(why) ? res(null) : rej(new Error(why)))));
  } finally {
    win.destroy();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

/** In trang HTML thành PDF ở cửa sổ ẩn, không chạy script. */
async function htmlToPdf(html, out) {
  const dir = await fs.mkdtemp(path.join(app.getPath('temp'), 'heroncad-')), page = path.join(dir, 'page.html'), win = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
  try { await fs.writeFile(page, html, 'utf8'); await win.loadFile(page); await fs.writeFile(out, await win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true }), { flag: 'wx' }); }
  finally { win.destroy(); await fs.rm(dir, { recursive: true, force: true }); }
}

const reader = require('./reader.cjs')();
function openWindow() {
  const win = new BrowserWindow({ width: 1440, height: 900, minWidth: 820, minHeight: 560, backgroundColor: '#15191d', webPreferences: { preload: path.join(__dirname, 'preload.cjs'), spellcheck: false } });
  const wc = win.webContents.id; pages.add(wc); win.on('closed', () => { pages.delete(wc); closeStates.delete(wc); });
  win.webContents.on('will-prevent-unload', ev => {
    const { dirty, blocks } = closeStates.get(wc) ?? { dirty: true, blocks: [] }, names = blocks.map(b => `"${b}"`).join(', '); closeStates.delete(wc);
    if (!dirty && names) { // mới mở khối ra, chưa đổi gì: không có gì để lưu
      if (dialog.showMessageBoxSync(win, { type: 'warning', buttons: [tr('Quay lại'), tr('Thoát')], defaultId: 0, cancelId: 0, noLink: true, message: tr`Đang sửa khối ${names}. Vẫn thoát?`, detail: tr('Khối chưa có thay đổi nào.') }) === 1) ev.preventDefault();
      return;
    }
    const k = dialog.showMessageBoxSync(win, { type: 'warning', buttons: [tr('Lưu'), tr('Không lưu'), tr('Hủy')], defaultId: 0, cancelId: 2, noLink: true, message: tr('Lưu các thay đổi trước khi đóng?'), detail: (names ? tr`Đang sửa khối ${names}. ` : '') + tr('Nếu không lưu, các thay đổi trong bản vẽ chưa lưu sẽ mất.') });
    if (k === 1) ev.preventDefault();
    if (k === 0) win.webContents.send('save-all'); // giao diện lưu xong sẽ tự đóng cửa sổ
  });
  win.webContents.on('render-process-gone', (_, d) => onCrash(win, wc, d)); win.on('unresponsive', () => log.add({ kind: 'hang' }));
  win.webContents.once('did-finish-load', () => { drawWins.unshift(win); });
  win.on('focus', () => { if (drawWins.includes(win)) drawWins = [win, ...drawWins.filter(w => w !== win)]; });
  win.on('closed', () => { drawWins = drawWins.filter(w => w !== win); if (!drawWins.length) reader.close(); }); // cửa sổ ẩn còn mở thì chương trình không thoát
  const own = `${process.pid}-${win.webContents.id}-`;
  win.on('closed', () => { try { for (const n of fsSync.readdirSync(autoDir())) if (n.startsWith(own)) fsSync.rmSync(path.join(autoDir(), n), { force: true }); } catch { /* chưa có bản tự lưu */ } }); // người dùng đã chọn đóng
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', ev => ev.preventDefault());
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html')); return win;
}
const args = require('./openargs.cjs'), openFiles = args.openArgs({ target: () => drawWins[0] ?? null, open: openWindow, picked });
// Mọi cửa sổ chạy chung một tiến trình để dùng chung cấu hình
if (!args.lock()) app.quit();
else {
  app.on('second-instance', (_, argv, cwd, data) => void app.whenReady().then(() => openFiles(Array.isArray(data?.files) ? data.files.map(String) : args.filesOf(argv, cwd)))); // mở nhiều file cùng lúc: các lần sau có thể tới khi lần đầu chưa sẵn sàng
  app.whenReady().then(() => {
    // Trang chỉ cần danh sách font; máy ảnh, micro, vị trí, thông báo... đều từ chối
    session.defaultSession.setSpellCheckerLanguages([]); session.defaultSession.setSpellCheckerEnabled(false); // không ô nào dùng, mà Chromium tự tải từ điển của ngôn ngữ máy từ mạng
    session.defaultSession.setPermissionRequestHandler((_, p, done) => done(p === 'local-fonts')); session.defaultSession.setPermissionCheckHandler((_, p) => p === 'local-fonts');
    Menu.setApplicationMenu(null); openFiles(args.filesOf(process.argv, process.cwd())); const panel = require('./chat.cjs')({ reader, owns: wc => drawWins.some(w => w.webContents === wc) || BrowserWindow.fromWebContents(wc) !== null }); require('./mcp-host.cjs')({ windows: () => drawWins, picked, allowed, pdf: htmlToPdf, panel }); });
}
app.on('window-all-closed', () => app.quit());
