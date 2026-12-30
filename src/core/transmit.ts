/** Đóng gói bản vẽ để gửi đi (ETRANSMIT): gom bản vẽ tham chiếu, ảnh, font; mọi file nằm chung một thư mục và trỏ vào nhau bằng đường dẫn tương đối. */
import { fontUse } from './fontuse';
import { FONTS, isTtf } from './style';
import { tr } from './lang';
import { Doc } from './doc';
import { readDxf, writeDxf } from './dxf';
import type { RefIO } from './xref';
import type { Entity } from './entities';
import { Ref, baseOf, isDxf, stem } from './refs';

export interface PackItem { /** Tên trong gói. */ name: string; from: string; kind: 'dwg' | 'img'; /** Chỗ các đường dẫn bên trong trỏ tới, theo đường dẫn đã ghi. */ inner: Map<string, string> }
export interface PackList { items: PackItem[]; /** Đường dẫn đã ghi trong bản vẽ chính → tên trong gói. */ names: Map<string, string>; missing: { path: string; by: string; img: boolean }[]; fonts: string[]; warn: string[] }
const kindKey = (img: boolean, p: string) => (img ? 'i|' : 'x|') + p.toLowerCase();

/** Đi theo mọi tham chiếu, kể cả lồng nhau và overlay. */
export async function gather(doc: Doc, host: string, main: string, io: RefIO): Promise<PackList> {
  const out: PackList = { items: [], names: new Map(), missing: [], fonts: [], warn: [] }, by = new Map<string, PackItem>(), taken = new Set([main.toLowerCase()]), fonts = new Map<string, string>();
  const self = host.toLowerCase(), font = (d: Doc) => { for (const s of d.styles) for (const f of [s.font, s.big]) { const n = baseOf(f ?? '').trim(); if (n) { const k = /\.\w+$/.test(n) ? n : n + '.shx'; fonts.set(k.toLowerCase(), k); } } for (const u of fontUse(d)) { if (isTtf(u.name) || /\.shx$/i.test(u.name)) fonts.set(u.name.toLowerCase(), u.name); else for (const [f, x] of FONTS.files) if (x.family.toLowerCase() === u.name.toLowerCase()) fonts.set(f, f); } };
  const free = (f: string) => { const b = baseOf(f), e = b.slice(stem(b).length); let n = b; for (let i = 2; taken.has(n.toLowerCase()); i++) n = `${stem(b)}_${i}${e}`; taken.add(n.toLowerCase()); return n; };
  const queue: { d: Doc; host: string; name: string; to: Map<string, string>; fixed: boolean }[] = [{ d: doc, host, name: main, to: out.names, fixed: false }];
  for (let q = queue.shift(); q; q = queue.shift()) {
    font(q.d); const xs = q.d.blocks.flatMap(b => (b.xref ? [b.xref as Ref] : [])), is = q.d.images(), top = q.d === doc;
    for (const [l, img] of [[xs, false], [is, true]] as const) {
      if (!l.length) continue;
      // Bản vẽ chính đã nạp thì dùng ngay file đang nạp; còn lại tìm từ chỗ của bản vẽ chứa nó
      const found = await io.find(q.host, l.map(x => (top && x.file) || x.path), img ? 'img' : undefined);
      for (let i = 0; i < l.length; i++) {
        const f = found[i], path = l[i].path; if (!f) { if (!out.missing.some(m => m.path === path && m.by === q!.name)) out.missing.push({ path, by: q.name, img }); continue; }
        if (f.toLowerCase() === self) { q.to.set(kindKey(img, path), main); continue; }
        let it = by.get(f.toLowerCase());
        if (!it) {
          it = { name: free(f), from: f, kind: img ? 'img' : 'dwg', inner: new Map() }; by.set(f.toLowerCase(), it); out.items.push(it);
          if (!img) try { queue.push({ d: readDxf(await io.dxf(f)).doc, host: f, name: it.name, to: it.inner, fixed: /\.dwg$/i.test(f) }); } catch { out.warn.push(tr`${it.name}: không đọc được nên không biết nó cần thêm file nào.`); }
        }
        q.to.set(kindKey(img, path), it.name);
        if (q.fixed && it.name.toLowerCase() !== baseOf(path).toLowerCase()) out.warn.push(tr`${q.name} là DWG nên không sửa được đường dẫn bên trong: nó tìm "${baseOf(path)}" nhưng file đó trong gói tên là "${it.name}".`);
      }
    }
  }
  const dxf = out.items.filter(i => i.kind === 'dwg' && isDxf(i.name)).map(i => i.name);
  if (dxf.length) out.warn.unshift(tr`AutoCAD không nạp được bản vẽ tham chiếu là DXF, chỉ nhận DWG: ${dxf.join(', ')}. Nếu người nhận dùng AutoCAD, hãy lưu các file này thành DWG rồi gắn lại.`);
  // Font chỉ dùng trong khối của bản vẽ tham chiếu cũng nằm trong bảng kiểu chữ của chính bản vẽ đó, nên đã gom đủ ở trên
  out.fonts = [...fonts.values()].sort(); return out;
}
/** Nội dung DXF của bản vẽ chính với đường dẫn trỏ vào gói; không đụng tới bản vẽ đang mở. */
export const packDoc = (d: Doc, l: PackList) => writeDxf(d, (x, img) => { const n = l.names.get(kindKey(img, x.path)); return n ? `.\\${n}` : x.path; });

const ascii = (s: string) => s.replace(/[^\x20-\x7e]/g, c => '\\U+' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
/** Sửa đường dẫn trong một file DXF mà giữ nguyên từng byte còn lại. text: nội dung đã giải mã; raw: chính nó, mỗi byte một ký tự. null nếu không sửa được. */
export function repath(text: string, raw: string, to: Map<string, string>): string | null {
  const cut = /\r\n|\n|\r/, a = text.split(cut), parts = raw.split(/(\r\n|\n|\r)/); if (parts.length !== a.length * 2 - 1) return null;
  let type = '', flag = 0, at = -1, any = false; const uni = (s: string) => s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).trim();
  const done = () => { if (at >= 0 && (type === 'IMAGEDEF' || (type === 'BLOCK' && flag & 4))) { const n = to.get(kindKey(type === 'IMAGEDEF', uni(a[at]))); if (n) { parts[at * 2] = ascii(`.\\${n}`); any = true; } } at = -1; flag = 0; };
  for (let i = 0; i + 1 < a.length; i += 2) { const c = a[i].trim(); if (c === '0') { done(); type = a[i + 1].trim(); } else if (c === '1' && at < 0) at = i + 1; else if (c === '70') flag = parseInt(a[i + 1], 10) || 0; }
  done(); return any ? parts.join('') : raw;
}
/** Bản kê đi kèm gói. */
export function packNote(main: string, l: PackList, fonts: { got: string[]; lost: string[] }): string {
  const list = (t: string, v: string[]) => (v.length ? ['', t, ...v.map(s => '  ' + s)] : []);
  return [tr`Gói bản vẽ ${main}, tạo bằng HeronCAD`, ...list(tr('Bản vẽ:'), [main, ...l.items.filter(i => i.kind === 'dwg').map(i => i.name)]), ...list(tr('Ảnh:'), l.items.filter(i => i.kind === 'img').map(i => i.name)), ...list(tr('Font:'), fonts.got),
    ...list(tr('Không tìm thấy:'), [...l.missing.map(m => tr`${baseOf(m.path)}, cần cho ${m.by}`), ...fonts.lost]), ...list(tr('Lưu ý:'), l.warn), '', tr('Giải nén tất cả vào một thư mục rồi mở bản vẽ chính. Font cần cài vào máy nếu máy đó chưa có.'), ''].join('\r\n');
}
