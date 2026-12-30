/** Phông chữ bổ sung: tìm theo tên file hoặc tên họ, chỉ trong thư mục của bản vẽ đang mở, chỗ người dùng đã thêm qua hộp thoại, thư mục Fonts của AutoCAD và của Windows. Không ghi gì vào các thư mục đó. */
const { tr } = require('./lang.cjs');
const { app, ipcMain, dialog } = require('electron');
const fs = require('node:fs/promises'), path = require('node:path');

const FONT = /\.(shx|ttf|otf|ttc)$/i, OUTLINE = /\.(ttf|otf|ttc)$/i, MAX = 40e6, MAX_FILES = 5000, DEPTH = 3;
const low = s => String(s).toLowerCase();
const plain = n => typeof n === 'string' && n.length < 200 && FONT.test(n) && n === path.basename(n) && !/[<>:"/\\|?*\0-\x1f]/.test(n);

/** Tên họ, đậm, nghiêng của một file TrueType; null nếu không đọc được. TTC: phông đầu tiên. */
async function readNames(file) {
  const h = await fs.open(file, 'r');
  try {
    const size = (await h.stat()).size, at = async (p, n) => { if (p < 0 || n < 0 || n > 4e6 || p + n > size) throw new Error('range'); const b = Buffer.alloc(n); const r = await h.read(b, 0, n, p); if (r.bytesRead !== n) throw new Error('short'); return b; };
    let base = 0, head = await at(0, 16); if (head.toString('latin1', 0, 4) === 'ttcf') { base = head.readUInt32BE(12); head = await at(base, 12); }
    const n = Math.min(head.readUInt16BE(4), 200), dir = await at(base + 12, n * 16), tab = {};
    for (let i = 0; i < n; i++) tab[dir.toString('latin1', i * 16, i * 16 + 4)] = [dir.readUInt32BE(i * 16 + 8), dir.readUInt32BE(i * 16 + 12)];
    if (!tab.name) return null; const b = await at(...tab.name), k = Math.min(b.readUInt16BE(2), 2000), str = b.readUInt16BE(4), out = [];
    for (let i = 0; i < k; i++) {
      const r = 6 + i * 12; if (r + 12 > b.length || b.readUInt16BE(r + 6) !== 1) continue; const pf = b.readUInt16BE(r), len = b.readUInt16BE(r + 8), o = str + b.readUInt16BE(r + 10); if (o + len > b.length || !len || len > 400) continue;
      const raw = Buffer.from(b.subarray(o, o + len)), s = (pf === 1 ? raw.toString('latin1') : raw.length % 2 ? '' : raw.swap16().toString('utf16le')).replace(/[\0-\x1f]/g, '').trim(); if (s && !out.includes(s)) (pf === 3 && b.readUInt16BE(r + 4) === 0x409 ? out.unshift(s) : out.push(s));
    }
    const mac = tab.head && tab.head[1] >= 46 ? (await at(tab.head[0] + 44, 2)).readUInt16BE(0) : 0;
    return out.length ? { families: out, bold: !!(mac & 1), italic: !!(mac & 2) } : null;
  } catch { return null; } finally { await h.close(); }
}
/** Các file phông trong thư mục. Không đi theo liên kết. */
async function listFonts(root, depth = DEPTH, max = MAX_FILES) {
  const out = [], todo = [[root, 0]];
  while (todo.length && out.length < max) {
    const [d, deep] = todo.shift();
    for (const x of await fs.readdir(d, { withFileTypes: true }).catch(() => [])) { const p = path.join(d, x.name); if (x.isDirectory()) { if (deep < depth && !/^[.$]/.test(x.name)) todo.push([p, deep + 1]); } else if (x.isFile() && FONT.test(x.name) && out.length < max) out.push(p); }
  }
  return out;
}
const known = new Map();
async function namesOf(f) { const s = await fs.stat(f).catch(() => null); if (!s?.isFile() || s.size > MAX) return null; const k = `${low(f)}|${s.mtimeMs}|${s.size}`; if (!known.has(k)) known.set(k, await readNames(f).catch(() => null)); return known.get(k); }

module.exports = function fonts({ winOf, open }) {
  const store = () => path.join(app.getPath('userData'), 'fonts.json');
  let mine = null, acad = null, own = null;
  const added = async () => (mine ??= await fs.readFile(store(), 'utf8').then(s => JSON.parse(s).filter(x => typeof x === 'string' && path.isAbsolute(x)), () => []));
  const save = async () => { own = null; await fs.writeFile(store(), JSON.stringify(mine), 'utf8'); };
  /** File phông người dùng đã thêm, kể cả trong các thư mục đã thêm. */
  const ownFiles = async () => { if (own && Date.now() - own.at < 15000) return own.l; const l = []; for (const p of await added()) { if (FONT.test(p)) { if ((await fs.stat(p).catch(() => null))?.isFile()) l.push(p); } else l.push(...(await listFonts(p))); } own = { at: Date.now(), l }; return l; };
  const acadFiles = async () => (acad ??= (async () => { const out = []; for (const root of new Set([process.env.ProgramFiles, process.env.ProgramW6432].filter(Boolean))) for (const x of await fs.readdir(path.join(root, 'Autodesk'), { withFileTypes: true }).catch(() => [])) if (x.isDirectory()) out.push(...(await listFonts(path.join(root, 'Autodesk', x.name, 'Fonts'), 0))); return out.reverse(); })()); // bản AutoCAD mới hơn được ưu tiên
  const winDirs = () => [path.join(process.env.SystemRoot || 'C:\\Windows', 'Fonts'), process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts')].filter(Boolean);
  /** Phông để cạnh bản vẽ, hoặc trong thư mục Fonts của gói ETRANSMIT. */
  const nearFiles = async host => { if (typeof host !== 'string' || !host || !open(host)) return []; const d = path.dirname(host); return [...(await listFonts(d, 0, 500)), ...(await listFonts(path.join(d, 'Fonts'), 0, 500))]; };
  const places = async host => [['added', await ownFiles()], ['near', await nearFiles(host)], ['acad', await acadFiles()]];
  async function byName(n, all) {
    if (!plain(n)) return null; for (const [from, l] of all) { const f = l.find(p => low(path.basename(p)) === low(n)); if (f) return { file: f, from }; }
    for (const d of winDirs()) if ((await fs.stat(path.join(d, n)).catch(() => null))?.isFile()) return { file: path.join(d, n), from: 'win' };
    return null;
  }
  const pack = async ({ file, from }) => {
    const s = await fs.stat(file); if (!s.isFile() || s.size > MAX) return null; const face = OUTLINE.test(file) ? await namesOf(file) : null; if (OUTLINE.test(file) && !face) return null;
    return { name: path.basename(file), path: file, from, ...(face && { face }), ...(from !== 'win' || !face ? { data: await fs.readFile(file) } : {}) }; // phông của Windows đã cài sẵn, chỉ cần tên họ
  };
  /** files: tên file; families: tên họ TrueType máy chưa cài. */
  ipcMain.handle('fonts-get', async (_, { host, files, families }) => {
    const all = await places(host), got = new Map(), out = [], put = x => { if (x) got.set(low(x.file), x); };
    for (const n of (Array.isArray(files) ? files : []).slice(0, 300)) put(await byName(n, all));
    const want = new Set((Array.isArray(families) ? families : []).slice(0, 300).map(low));
    if (want.size) for (const [from, l] of all.slice(0, 2)) for (const f of l) if (OUTLINE.test(f)) { const n = await namesOf(f); if (n?.families.some(x => want.has(low(x)))) put({ file: f, from }); }
    let sum = 0; for (const x of got.values()) { const p = await pack(x).catch(() => null); if (!p) continue; sum += p.data?.length ?? 0; if (sum > 300e6) break; out.push(p); } return out;
  });
  const state = async () => { const l = await added(), fs1 = await ownFiles(), out = []; for (const p of l) { const isFile = FONT.test(p), inside = isFile ? [p] : fs1.filter(f => low(f).startsWith(low(p) + path.sep)); out.push({ path: p, dir: !isFile, n: isFile ? +fs1.includes(p) : inside.length }); } return out; };
  ipcMain.handle('fonts-state', state);
  ipcMain.handle('fonts-shx', async () => [...new Map([...(await acadFiles()), ...(await ownFiles())].filter(f => /\.shx$/i.test(f)).map(f => [low(path.basename(f)), path.basename(f)])).values()]);
  ipcMain.handle('fonts-add', async (e, dir) => {
    const r = await dialog.showOpenDialog(winOf(e), dir ? { properties: ['openDirectory'] } : { properties: ['openFile', 'multiSelections'], filters: [{ name: tr('Phông chữ'), extensions: ['shx', 'ttf', 'otf', 'ttc'] }] }); if (r.canceled) return null;
    await added(); for (const p of r.filePaths) if ((dir || FONT.test(p)) && !mine.some(x => low(x) === low(p))) mine.push(p); await save(); return state();
  });
  ipcMain.handle('fonts-drop', async (_, p) => { await added(); mine = mine.filter(x => x !== p); await save(); return state(); });
  return { find: async (n, host) => (await byName(n, await places(host)))?.file ?? null };
};
module.exports.readNames = readNames; module.exports.listFonts = listFonts;
