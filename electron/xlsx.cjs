/** Đọc giá trị trong file Excel .xlsx thành chữ cho AI. Chỉ đọc: không chạy macro, không tính lại công thức, không theo liên kết ngoài. */
const { tr } = require('./lang.cjs');
const zlib = require('node:zlib'), path = require('node:path').posix;

const MAX = 60e6;
/** Các mục trong ZIP: tên → hàm lấy nội dung. Tổng phần bung ra có giới hạn để file cố tình nén quá mức không ngốn hết bộ nhớ. */
function unzip(b) {
  let e = b.length - 22; while (e >= 0 && e > b.length - 65558 && b.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0 || b.readUInt32LE(e) !== 0x06054b50) throw new Error(tr('File Excel bị hỏng hoặc đặt mật khẩu.'));
  const out = new Map(); let at = b.readUInt32LE(e + 16), left = MAX;
  for (let n = b.readUInt16LE(e + 10); n > 0 && b.readUInt32LE(at) === 0x02014b50; n--) {
    const how = b.readUInt16LE(at + 10), size = b.readUInt32LE(at + 20), l = b.readUInt16LE(at + 28), from = b.readUInt32LE(at + 42), name = b.toString('utf8', at + 46, at + 46 + l);
    out.set(name.replace(/\\/g, '/').toLowerCase(), () => {
      const s = from + 30 + b.readUInt16LE(from + 26) + b.readUInt16LE(from + 28), raw = b.subarray(s, s + size);
      if (left <= 0) throw new Error(tr('File Excel quá lớn.'));
      let d; try { d = how === 0 ? raw : zlib.inflateRawSync(raw, { maxOutputLength: left }); } catch (x) { throw new Error(x.code === 'ERR_BUFFER_TOO_LARGE' ? tr('File Excel quá lớn.') : tr('File Excel bị hỏng hoặc đặt mật khẩu.')); }
      left -= d.length; return d.toString('utf8');
    });
    at += 46 + l + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  return out;
}
const CHARS = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const plain = s => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, k) => { if (k[0] !== '#') return CHARS[k] ?? m; const n = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : +k.slice(1); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''; }).replace(/_x000D_/g, '');
const attr = (s, k) => { const m = new RegExp(`(?:^|\\s)${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(s); return m ? plain(m[1] ?? m[2]) : undefined; };
/** Bỏ tiền tố không gian tên của thẻ: vài chương trình ghi <x:row> thay cho <row>. */
const bare = s => s.replace(/<(\/?)[\w.-]+:/g, '<$1');
/** Từng thẻ <name>: [thuộc tính, nội dung]. Mỗi chữ chỉ đọc một lần, nên thẻ mở mà không đóng cũng không làm chậm. */
function* tags(s, name) {
  const open = new RegExp(`<${name}(?=[\\s/>])`, 'g'), close = `</${name}>`; let end = 0;
  for (let m; (m = open.exec(s)); ) {
    const gt = s.indexOf('>', open.lastIndex); if (gt < 0) return;
    if (s[gt - 1] === '/') { yield [s.slice(open.lastIndex, gt - 1), '', m.index]; open.lastIndex = gt + 1; continue; }
    end = s.indexOf(close, gt); if (end < 0) return;
    yield [s.slice(open.lastIndex, gt), s.slice(gt + 1, end), m.index]; open.lastIndex = end + close.length;
  }
}
const inner = (s, name) => { for (const [, b] of tags(s, name)) return b; return ''; };
/** Chỉ lấy thuộc tính, cho thẻ không cần nội dung hoặc không chắc có thẻ đóng. */
function* heads(s, name) { const open = new RegExp(`<${name}(?=[\\s/>])`, 'g'); for (let m; (m = open.exec(s)); ) { const gt = s.indexOf('>', open.lastIndex); if (gt < 0) return; yield s.slice(open.lastIndex, gt); open.lastIndex = gt; } }
const words = s => { let out = '', at = 0; for (const [a, b, i] of tags(s, 'rPh')) { out += s.slice(at, i); at = i + a.length + b.length + 11; } return [...tags(out + s.slice(at), 't')].map(m => plain(m[1])).join(''); };
const isDate = f => /[ymdhs]/i.test(f.replace(/"[^"]*"|\\.|\[(?!h+\]|m+\]|s+\])[^\]]*\]|_.|\*./gi, '')) && !/^general$/i.test(f);
const two = n => String(n).padStart(2, '0');
function when(v, y1904) {
  if (!(v >= 0 && v < 2958466)) return String(v);
  const d = new Date(Math.round((v + (y1904 ? 1462 : 0) - (v < 60 && !y1904 ? 25568 : 25569)) * 86400) * 1000), t = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`, day = d.toISOString().slice(0, 10);
  return v < 1 ? t : v % 1 ? `${day} ${t}` : day;
}
/** Mỗi hàng một dòng: "5: A=Bu lông | C=12". Ghi rõ cột nên ô trống không làm lệch. */
module.exports = function xlsx(buf) {
  const zip = unzip(buf), get = n => { const f = zip.get(n.toLowerCase()); return f ? bare(f()) : ''; };
  const book = get('xl/workbook.xml'); if (!book) throw new Error(tr('File Excel bị hỏng hoặc đặt mật khẩu.'));
  const links = new Map([...heads(get('xl/_rels/workbook.xml.rels'), 'Relationship')].map(a => [attr(a, 'Id'), attr(a, 'Target') ?? '']));
  const shared = [...tags(get('xl/sharedStrings.xml'), 'si')].map(m => words(m[1]));
  const style = get('xl/styles.xml'), own = new Map([...heads(style, 'numFmt')].map(a => [attr(a, 'numFmtId'), attr(a, 'formatCode') ?? '']));
  const dates = [...heads(inner(style, 'cellXfs'), 'xf')].map(a => { const id = attr(a, 'numFmtId') ?? '0', n = +id; return own.has(id) ? isDate(own.get(id)) : (n >= 14 && n <= 22) || (n >= 45 && n <= 47); });
  const y1904 = /^(1|true)$/.test(attr([...heads(book, 'workbookPr')][0] ?? '', 'date1904') ?? ''), out = [];
  for (const a of heads(book, 'sheet')) {
    const to = links.get(attr(a, '[\\w.-]+:id')) ?? '', xml = get(to.startsWith('/') ? to.slice(1) : path.join('xl', to)), hidden = (attr(a, 'state') ?? 'visible') !== 'visible';
    out.push(`${out.length ? '\n' : ''}## ${attr(a, 'name') ?? ''}${hidden ? ' (hidden)' : ''}`);
    let row = 0;
    for (const [r, cells] of tags(xml, 'row')) {
      row = +(attr(r, 'r') ?? row + 1); let col = 0; const line = [];
      for (const [c, body] of tags(cells, 'c')) {
        const ref = /^[A-Z]{1,3}(?![A-Z])/.exec(attr(c, 'r') ?? '')?.[0]; col = ref ? [...ref].reduce((s, x) => s * 26 + x.charCodeAt(0) - 64, 0) : col + 1;
        const kind = attr(c, 't'), v = plain(inner(body, 'v'));
        const s = kind === 's' ? shared[+v] ?? '' : kind === 'inlineStr' ? words(body) : kind === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : v !== '' && (kind ?? 'n') === 'n' && dates[+(attr(c, 's') ?? 0)] ? when(+v, y1904) : v;
        let name = ''; for (let n = col; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
        if (s.trim()) line.push(`${name}=${s.split('\n').map(x => x.trim()).filter(Boolean).join(' / ')}`);
      }
      if (line.length) out.push(`${row}: ${line.join(' | ')}`);
    }
  }
  return out.join('\n');
};
