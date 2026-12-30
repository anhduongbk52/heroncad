/** Thuộc tính bản vẽ (DWGPROPS): tiêu đề, tác giả... và các thuộc tính riêng mà trường CustomDP trỏ tới. */
import type { Doc } from './doc';
import { pieces, split } from './field';
import { fieldsOf } from './table';

export interface DwgProps { title?: string; subject?: string; author?: string; keywords?: string; comments?: string; revisionnumber?: string; hyperlinkbase?: string; /** Tên và giá trị, giữ đúng thứ tự. */ custom: [string, string][] }
export const NO_PROPS: DwgProps = { custom: [] };
/** Các mục có sẵn: tên trong trường AcVar, biến trong DXF. */
export const STD = [['title', 'Title'], ['subject', 'Subject'], ['author', 'Author'], ['keywords', 'Keywords'], ['comments', 'Comments'], ['revisionnumber', 'RevisionNumber'], ['hyperlinkbase', 'HyperlinkBase']] as const;
/** Tên thuộc tính riêng so không phân biệt hoa thường, như AutoCAD. */
export const sameKey = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Giá trị của AcVar; undefined: không phải thuộc tính bản vẽ, null: thuộc tính riêng không tồn tại. */
export function propVar(name: string, p: DwgProps | undefined): string | null | undefined {
  const m = /^CustomDP\.([\s\S]*)$/i.exec(name.trim());
  if (m) return (p?.custom.find(c => c[0] === m[1]) ?? p?.custom.find(c => sameKey(c[0], m[1])))?.[1] ?? null;
  const k = STD.find(s => s[1].toLowerCase() === name.trim().toLowerCase()); return k ? p?.[k[0]] ?? '' : undefined;
}
/** Tên các thuộc tính riêng mà một mẫu trường dùng, kể cả trường lồng bên trong. */
export function customIn(t: string): string[] {
  return pieces(t).flatMap(p => { if (!p.code) return []; const c = split(p.s), m = c?.ev === 'AcVar' ? /^CustomDP\.([\s\S]*)$/i.exec(c.body) : null; return m ? [m[1]] : c ? customIn(c.body) : []; });
}
/** Số trường dùng từng thuộc tính riêng, tính cả chữ trong định nghĩa khối. */
export function propUse(d: Doc): { name: string; n: number }[] {
  const m = new Map<string, { name: string; n: number }>();
  for (const e of [...d.every(), ...d.blocks.filter(b => !b.xref).flatMap(b => b.ents)]) for (const f of fieldsOf(e)) for (const n of customIn(f.t)) { const k = n.trim().toLowerCase(), o = m.get(k); if (o) o.n++; else m.set(k, { name: n, n: 1 }); }
  return [...m.values()];
}
/** Thuộc tính mà trường trỏ tới nhưng bản vẽ không có. */
export const lackProps = (d: Doc) => propUse(d).filter(u => !d.info.custom.some(c => sameKey(c[0], u.name)));
