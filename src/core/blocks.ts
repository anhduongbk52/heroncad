/** Khối (block): định nghĩa dùng chung, mỗi lần chèn chỉ giữ vị trí, tỷ lệ, góc và giá trị thuộc tính. */
import type { TextStyle } from './style';
import { FONTS } from './style';
import { tr } from './lang';
import type { AttS, Entity, InsertS, Props, Shape, TextS } from './entities';
import type { Pt } from './geom';
import type { Tab } from './table';
import type { Ref } from './refs';
import { pt, mul } from './geom';
import { Mat, compose, rotation, scaling, transform, translate } from './ops';

/** Khối là một bản vẽ tham chiếu: hình lấy từ file khác, không ghi vào bản vẽ này. overlay: không đi theo khi bản vẽ này lại được tham chiếu. */
export interface Xref extends Ref { overlay?: boolean; state: 'ok' | 'missing' | 'unloaded' | 'cycle' | 'bad'; why?: string }
export interface BlockDef { name: string; base: Pt; ents: Entity[]; xref?: Xref; /** Khung dung sai: chuỗi định dạng của AutoCAD và cỡ chữ; hình trong ents được sinh từ đây. */ tol?: { s: string; h: number; st?: TextStyle }; /** Bảng: nội dung nằm ngay trong đối tượng, hình được sinh từ đây; không ghi vào danh sách khối. */ tab?: Tab; /** Hình lấy nguyên từ file, bảng chưa bị sửa. */ asis?: boolean }

export const insertMat = (e: InsertS): Mat => compose(translate(e.p), compose(rotation(pt(0, 0), e.rot), compose(scaling(pt(0, 0), e.sx, e.sy), translate(mul(e.def.base, -1)))));

/** Đối tượng trong khối ở layer 0 theo layer của khối; màu/nét ByBlock theo khối. */
function inherit(c: Props, by: Props): Props {
  const p: Props = { layer: c.layer === '0' ? by.layer : c.layer };
  if (c.color === 0) { if (by.color !== undefined) p.color = by.color; else p.cl = by.cl ?? by.layer; } else if (c.color !== undefined) p.color = c.color;
  const lt = c.ltype === 'BYBLOCK' ? by.ltype : c.ltype; if (c.ltype === 'BYBLOCK' && lt === undefined && (by.tl ?? by.layer) !== p.layer) p.tl = by.tl ?? by.layer;
  if (lt !== undefined) p.ltype = lt;
  const lw = c.lw === -2 ? by.lw : c.lw; if (c.lw === -2 && lw === undefined && (by.wl ?? by.layer) !== p.layer) p.wl = by.wl ?? by.layer;
  if (lw !== undefined) p.lw = lw;
  if (c.lts !== undefined) p.lts = c.lts; if (c.tra !== undefined) p.tra = c.tra;
  return p;
}
const dress = (s: Shape, p: Props, id: number): Entity => { const { layer, color, ltype, lw, cl, tl, wl, lts, tra, ...g } = s as Shape & Partial<Props>; return { ...g, ...p, id } as Entity; };

/** Khối của xref không có hình: thiếu file thì hiện đường dẫn tại điểm chèn, như AutoCAD. */
export const blank = (name: string, base: Pt, x: Xref): BlockDef => ({ name, base, xref: x, ents: x.state === 'ok' || x.state === 'unloaded' ? [] : [{ type: 'text', p: base, h: 2.5, rot: 0, s: x.path || name, ha: 0, va: 0, layer: '0', id: 1 }] });
/** Các xref lồng bên trong một định nghĩa, theo tên viết thường. */
export function inner(d: BlockDef): Map<string, BlockDef> {
  const out = new Map<string, BlockDef>(), seen = new Set<BlockDef>(), walk = (d: BlockDef) => { if (seen.has(d)) return; seen.add(d); for (const e of d.ents) if (e.type === 'insert') { if (e.def.xref) out.set(e.def.name.toLowerCase(), e.def); walk(e.def); } };
  walk(d); return out;
}

const LIMIT = 500000;
let cache = new WeakMap<InsertS, Entity[]>(); FONTS.reset.push(() => { cache = new WeakMap(); });
/** Mọi đối tượng nhìn thấy của khối trong tọa độ bản vẽ, khối lồng cũng được mở ra. */
export function expand(e: InsertS & Partial<Props>): Entity[] {
  let out = cache.get(e);
  if (out) return out;
  out = [];
  const walk = (ins: InsertS, m: Mat, by: Props, depth: number) => {
    for (const c of ins.def.ents) {
      if (out!.length >= LIMIT || depth > 20) return;
      if (c.type === 'text' && c.tag) continue; // định nghĩa thuộc tính: hiển thị qua giá trị ở dưới
      const p = inherit(c, by);
      if (c.type === 'insert') { walk(c, compose(m, insertMat(c)), p, depth + 1); atts(c, m, by); } else out!.push(dress(transform(c as Shape, m), p, e.def.ents.length));
    }
  };
  const atts = (ins: InsertS, m: Mat | null, by: Props) => { for (const a of ins.att ?? []) if (!a.hid) { const { tag, ...t } = a; out!.push(dress(m ? transform(t as TextS, m) : (t as TextS), inherit(a, by), 0)); } };
  const by: Props = { layer: e.layer ?? '0', color: e.color, ltype: e.ltype, lw: e.lw, lts: e.lts, tra: e.tra };
  walk(e, insertMat(e), by, 0);
  atts(e, null, by);
  cache.set(e, out);
  return out;
}
/** Phân rã một cấp. src: nhận đối tượng trong khối ứng với từng phần tử trả về. own: đối tượng giữ layer 0 và ByBlock của nó như lệnh EXPLODE của AutoCAD, không nhận theo lần chèn. */
export function explodeInsert(e: InsertS & Partial<Props>, own = false, src?: (Entity | undefined)[]): Entity[] {
  const m = insertMat(e), by: Props = { layer: e.layer ?? '0', color: e.color, ltype: e.ltype, lw: e.lw, lts: e.lts, tra: e.tra }, out: Entity[] = [];
  for (const c of e.def.ents) {
    if (c.type === 'text' && c.tag) continue;
    const p: Props = own ? { layer: c.layer, ...(c.color !== undefined && { color: c.color }), ...(c.ltype !== undefined && { ltype: c.ltype }), ...(c.lw !== undefined && { lw: c.lw }), ...(c.lts !== undefined && { lts: c.lts }), ...(c.tra !== undefined && { tra: c.tra }) } : inherit(c, by);
    // Khối con xoay trong khối co giãn không đều bị xiên, không biểu diễn được bằng một lần chèn
    if (c.type === 'insert' && Math.abs(Math.abs(e.sx) - Math.abs(e.sy)) > 1e-9 && Math.abs(Math.sin(2 * c.rot)) > 1e-9) out.push(...expand({ ...e, def: { ...e.def, ents: [c] }, att: undefined }));
    else { if (src) src[out.length] = c; out.push(dress(transform(c as Shape, m), p, 0)); }
  }
  for (const a of e.att ?? []) if (!a.hid) { const { tag, ...t } = a; out.push(dress(t as TextS, inherit(a, by), 0)); }
  return out;
}
export const tagsOf = (d: BlockDef) => d.ents.filter((e): e is Entity & TextS & { tag: string } => e.type === 'text' && !!e.tag);
/** Thuộc tính của một lần chèn theo định nghĩa, lấy giá trị theo tag. */
export function makeAtts(e: InsertS, val: (tag: string, def: string) => string): AttS[] | undefined {
  const m = insertMat(e), out = tagsOf(e.def).map(t => { const { id, prompt, ...a } = transform(t as TextS, m) as Entity & AttS; return { ...a, s: val(t.tag, t.s) }; });
  return out.length ? out : undefined;
}
export const uses = (d: BlockDef, name: string): boolean => d.ents.some(e => e.type === 'insert' && (same(e.def.name, name) || uses(e.def, name)));
export const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** Lý do tên khối không hợp lệ, hoặc null. */
export const badName = (n: string) => (!n.trim() ? tr('Tên khối không được trống.') : /[<>/\\":;?*|=,`]/.test(n) ? tr('Tên khối không được chứa < > / \\ " : ; ? * | = , `') : null);
