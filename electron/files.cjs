/** Đọc file người dùng đưa cho AI: ảnh, PDF, Excel, chữ. Kết quả là các phần chữ và ảnh, giống nhau cho Claude Code, Codex và công cụ MCP. */
const { tr } = require('./lang.cjs');
const { FILE, FILE_END } = require('./chat-common.cjs');
const path = require('node:path');

const EXT = { image: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'], pdf: ['.pdf'], sheet: ['.xlsx', '.xlsm'], text: ['.txt', '.md', '.csv', '.tsv', '.json', '.xml', '.ini', '.log'], drawing: ['.dxf', '.dwg'] };
/** Cỡ file, số chữ mỗi lần đọc, số trang PDF mỗi lần đọc. */
const SIZE = 30e6, CHARS = 12000, PAGES = 4;
const kindOf = name => { const e = path.extname(String(name)).toLowerCase(); return Object.keys(EXT).find(k => EXT[k].includes(e)) ?? null; };

function decode(b) {
  const as = (l, x = b) => new TextDecoder(l).decode(x);
  if (b[0] === 0xff && b[1] === 0xfe) return as('utf-16le'); if (b[0] === 0xfe && b[1] === 0xff) return as('utf-16be');
  if (b.subarray(0, 8000).includes(0)) throw new Error(tr('File này không phải file chữ.'));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return as('windows-1258'); }
}
const whole = (v, d) => { if (v === undefined) return d; if (!Number.isInteger(v) || v < d) throw new Error(tr`Số trang hoặc vị trí phải là số nguyên từ ${d}.`); return v; };
const areaOf = a => { if (a === undefined) return undefined; if (!Array.isArray(a) || a.length !== 4 || !a.every(v => typeof v === 'number' && v >= 0 && v <= 1) || a[2] - a[0] < 0.01 || a[3] - a[1] < 0.01) throw new Error(tr('"area" phải là [x0, y0, x1, y1] từ 0 đến 1, góc trên trái là [0, 0].')); return a; };
/** Thẻ bọc nội dung file; chữ trong file không đóng được thẻ này. */
const wrap = o => ({ type: 'text', text: FILE + JSON.stringify(o).replace(/</g, '\\u003c') + FILE_END });

/** reader: cửa sổ ẩn vẽ ảnh và PDF (reader.cjs). Trả về [{ type: 'text', text } | { type: 'image', mime, data }], phần chữ luôn đứng đầu. */
async function readFile(reader, name, bytes, { page, from, area } = {}) {
  const kind = kindOf(name), zoom = areaOf(area), at = whole(from, 0), first = whole(page, 1), pic = i => ({ type: 'image', mime: i.mime, data: i.data });
  if (bytes.length > SIZE) throw new Error(tr`${name} lớn hơn ${SIZE / 1e6} MB.`);
  if (kind === 'image') { const r = await reader.run('image', bytes, { area: zoom }); return [wrap({ name, kind, pixels: [r.width, r.height], ...(zoom && { area: zoom }) }), pic(r)]; }
  if (kind === 'pdf') {
    const r = await reader.run('pdf', bytes, { from: first, count: zoom || page !== undefined ? 1 : PAGES, area: zoom }), last = r.pages.at(-1)?.page ?? 0;
    if (!r.pages.length) throw new Error(tr`${name} chỉ có ${r.total} trang.`);
    let room = CHARS; const text = s => { const t = s.slice(0, room); room -= t.length; return t.length < s.length ? `${t}…` : t; };
    return [wrap({ name, kind, pages: r.total, shown: r.pages.map(p => ({ page: p.page, sizeMm: p.size, text: text(p.text) })), ...(zoom && { area: zoom }), ...(last < r.total && !zoom && { nextPage: last + 1 }) }), ...r.pages.map(pic)];
  }
  if (kind === 'sheet' || kind === 'text') {
    const all = kind === 'sheet' ? await require('./xlsx-worker.cjs')(bytes) : decode(bytes);
    if (at && at >= all.length) throw new Error(tr`${name} chỉ có ${all.length} ký tự.`);
    let end = Math.min(all.length, at + CHARS); if (end < all.length) { const nl = all.lastIndexOf('\n', end); if (nl > at + CHARS / 2) end = nl + 1; }
    return [wrap({ name, kind, length: all.length, ...(at && { from: at }), ...(end < all.length && { nextFrom: end }), text: all.slice(at, end) })];
  }
  throw new Error(kind === 'drawing' ? tr`${name} là bản vẽ. Hãy mở nó bằng lệnh OPEN, AI sẽ thấy trong bản vẽ đang mở.` : tr`Không đọc được loại file của ${name}. Dùng được: ảnh, PDF, Excel (.xlsx), TXT, CSV.`);
}
module.exports = { kindOf, decode, readFile, SIZE, CHARS };
