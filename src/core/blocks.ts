/** Khối (block): định nghĩa dùng chung, mỗi lần chèn chỉ giữ vị trí, tỷ lệ, góc và giá trị thuộc tính. */
import type { TextStyle } from './style';
import { FONTS } from './style';
import { tr } from './lang';
import type { AttS, Entity, InsertS, Props, Shape, TextS } from './entities';
import type { Pt } from './geom';
import type { Tab } from './table';
import type { Coded } from './mtext';
import type { Ref } from './refs';
import type { Keep } from './dynkeep';
import { pt, mul } from './geom';
import { clipAll } from './xclip';
import { type Lift, axes, flatOf, solidDef, xf3 } from './lift';
import { Mat, compose, explode, rotation, scaling, transform, translate } from './ops';

/** Khối là một bản vẽ tham chiếu: hình lấy từ file khác, không ghi vào bản vẽ này. overlay: không đi theo khi bản vẽ này lại được tham chiếu. */
export interface Xref extends Ref { overlay?: boolean; state: 'ok' | 'missing' | 'unloaded' | 'cycle' | 'bad'; why?: string }
export interface BlockDef { name: string; base: Pt; /** Cao độ của điểm chèn. */ bz?: number; ents: Entity[]; xref?: Xref; /** Khung dung sai: chuỗi định dạng của AutoCAD và cỡ chữ; hình trong ents được sinh từ đây. */ tol?: { s: string; h: number; st?: TextStyle }; /** Bảng: nội dung nằm ngay trong đối tượng, hình được sinh từ đây; không ghi vào danh sách khối. */ tab?: Tab; /** Hình lấy nguyên từ file, bảng chưa bị sửa. */ asis?: boolean; /** Khối động: tham số, hành động, điểm nắm lấy nguyên từ file. */ dyn?: Keep; /** Mạng ràng buộc riêng của khối ẩn danh, để AutoCAD sửa tiếp được lần chèn. */ net?: Keep; /** Khối ẩn danh chứa hình của một lần chèn khối động: định nghĩa gốc của nó. */ of?: BlockDef }
/** Tên khối cho người dùng thấy: khối động đã đổi hình vẫn mang tên khối gốc. */
export const nameOf = (d: BlockDef) => (d.of ?? d).name;

const planMat = (e: InsertS): Mat => compose(translate(e.p), compose(rotation(pt(0, 0), e.rot), compose(scaling(pt(0, 0), e.sx, e.sy), translate(mul(e.def.base, -1)))));
export const insertMat = (e: InsertS & { lift?: Lift }): Mat => { const m = planMat(e), sz = e.lift?.sz ?? Math.abs(e.sx), dz = (e.lift?.z ?? 0) - (e.def.bz ?? 0) * sz; return { ...m, ...(sz !== 1 && { sz }), ...(dz && { dz }) }; };

/** Đối tượng trong khối ở layer 0 theo layer của khối; màu/nét ByBlock theo khối. */
function inherit(c: Props, by: Props): Props {
  const p: Props = { layer: c.layer === '0' ? by.layer : c.layer };
  if (c.color === 0) { if (by.color !== undefined) p.color = by.color; else p.cl = by.cl ?? by.layer; } else if (c.color !== undefined) p.color = c.color;
  const lt = c.ltype === 'BYBLOCK' ? by.ltype : c.ltype; if (c.ltype === 'BYBLOCK' && lt === undefined && (by.tl ?? by.layer) !== p.layer) p.tl = by.tl ?? by.layer;
  if (lt !== undefined) p.ltype = lt;
  const lw = c.lw === -2 ? by.lw : c.lw; if (c.lw === -2 && lw === undefined && (by.wl ?? by.layer) !== p.layer) p.wl = by.wl ?? by.layer;
  if (lw !== undefined) p.lw = lw;
  if (c.lts !== undefined) p.lts = c.lts; if (c.tra !== undefined) p.tra = c.tra; if (c.inv) p.inv = true;
  return p;
}
const dress = (s: Shape, p: Props, id: number): Entity => { const { layer, color, ltype, lw, cl, tl, wl, lts, tra, inv, under, tie, ...g } = s as Shape & Partial<Props>; return { ...g, ...p, id } as Entity; };

const isConst = (t: TextS) => !!((t.md ?? 0) & 2);
/** Thuộc tính hằng vẽ thẳng từ định nghĩa; file cũ có thể đã ghi giá trị ở lần chèn thì dùng giá trị đó. */
const shownTag = (ins: InsertS, t: TextS) => isConst(t) && !t.hid && !ins.att?.some(a => a.tag === t.tag);
const plainTag = ({ tag, prompt, md, ...t }: TextS): TextS => t;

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
  const walk = (ins: InsertS, m: Mat, by: Props, depth: number, up: readonly string[]) => {
    for (const c of ins.def.ents) {
      if (out!.length >= LIMIT || depth > 20) return;
      if (c.inv) continue;
      const p = inherit(c, by);
      if (c.type === 'text' && c.tag) { if (shownTag(ins, c)) out!.push(dress(transform(plainTag(c), m), held(p, up), 0)); continue; } // định nghĩa thuộc tính: hiển thị qua giá trị ở dưới
      if (c.type === 'insert' && (c as Shape).lift?.s) { for (const x of expand({ ...c, ...p } as InsertS)) out!.push(dress(transform(x as Shape, m), { ...x, under: [...up, ...(x.under ?? [])] }, 0)); continue; }
      if (c.type === 'insert') { const n = out!.length; walk(c, compose(m, insertMat(c)), p, depth + 1, up.includes(p.layer) ? up : [...up, p.layer]); atts(c, m, by, up); trim(c, m, n); } else out!.push(dress(transform(c as Shape, m), held(p, up), e.def.ents.length));
    }
  };
  /** Cắt phần hình vừa mở ra của ins, từ vị trí n. */
  const trim = (ins: InsertS, m: Mat | null, n: number) => { if (!ins.cut || ins.cut.off) return; const t = insertMat(ins), es = clipAll(out!.splice(n), ins.cut, m ? compose(m, t) : t); for (const x of es) out!.push(x); };
  const held = (p: Props, up: readonly string[]): Props => (up.length === 1 && up[0] === p.layer ? p : { ...p, under: up });
  const atts = (ins: InsertS, m: Mat | null, by: Props, up: readonly string[]) => { for (const a of ins.att ?? []) if (!a.hid && !a.inv) { const { tag, ...t } = a; out!.push(dress(m ? transform(t as TextS, m) : (t as TextS), held(inherit(a, by), up), 0)); } };
  const by: Props = { layer: e.layer ?? '0', color: e.color, ltype: e.ltype, lw: e.lw, lts: e.lts, tra: e.tra }, top = [by.layer];
  const tilt = (e as Shape).lift?.s ? (e as Shape).lift!.n! : null;
  if (tilt) { out = expand({ ...(flatOf(e as Shape) as InsertS), att: undefined }).map(x => xf3(x as Shape, axes(tilt)) as Entity); atts(e, null, by, top); cache.set(e, out); return out; }
  walk(e, insertMat(e), by, 0, top);
  atts(e, null, by, top); trim(e, null, 0);
  cache.set(e, out);
  return out;
}
/** Layer trong một không gian: 2 hiện, 1 tắt, 0 đóng băng (cả khi đóng băng riêng trong khung nhìn). */
export type Vis = Map<string, 0 | 1 | 2>;
/** Hình mở ra từ khối, hoặc đối tượng rời, có hiện không. Khối chứa nó tắt thì không sao, đóng băng thì ẩn. */
export const partOn = (e: Pick<Props, 'layer' | 'under'>, v: Vis) => (v.get(e.layer) ?? 2) === 2 && !e.under?.some(l => v.get(l) === 0);
const used = new WeakMap<BlockDef, Set<string>>();
/** Mọi layer ghi trong định nghĩa khối, kể cả khối lồng. */
function layersIn(d: BlockDef): Set<string> { let s = used.get(d); if (!s) { used.set(d, (s = new Set())); for (const e of d.ents) { s.add(e.layer); if (e.type === 'insert') { for (const l of layersIn(e.def)) s.add(l); for (const a of e.att ?? []) s.add(a.layer); } } } return s; }
/** Đối tượng của bản vẽ có phần nào hiện không: khối trên layer tắt vẫn hiện những hình ở layer khác đang bật, như AutoCAD. */
export function topOn(e: Entity, v: Vis): boolean {
  if (e.inv) return false;
  const s = v.get(e.layer) ?? 2; if (s !== 1 || e.type !== 'insert') return s === 2;
  const on = (l: string) => l !== '0' && (v.get(l) ?? 2) === 2; let any = !!e.att?.some(a => on(a.layer)); if (!any) for (const l of layersIn(e.def)) if (on(l)) { any = true; break; }
  return any && expand(e).some(k => partOn(k, v));
}
const faces = new WeakMap<Entity, { v: Vis; e: Entity }>();
/** Như e nhưng chỉ gồm phần đang hiện, để bấm chọn, bắt điểm và tô sáng không dính vào hình ẩn. */
export function faceIn(e: Entity, v: Vis): Entity {
  if (e.type !== 'insert') return e;
  const old = faces.get(e); if (old?.v === v) return old.e;
  const all = expand(e), some = all.filter(k => partOn(k, v)); let r: Entity = e;
  if (some.length < all.length) cache.set((r = { ...e }), some);
  faces.set(e, { v, e: r }); return r;
}
/** Phân rã một cấp. src: nhận đối tượng trong khối ứng với từng phần tử trả về. own: đối tượng giữ layer 0 và ByBlock của nó như lệnh EXPLODE của AutoCAD, không nhận theo lần chèn. */
/** Số hình nghiêng trong khối bị ép phẳng khi phá, vì khối co giãn không đều ba chiều. */
export function squashed(e: Shape): number {
  if (e.type !== 'insert' || !solidDef(e.def)) return 0; e = flatOf(e) as typeof e; const z = Math.abs(e.lift?.sz ?? e.sx), x = Math.abs(e.sx); if (Math.abs(z - x) < 1e-9 * x && Math.abs(Math.abs(e.sy) - x) < 1e-9 * x) return 0;
  return e.def.ents.filter(c => !!(c as Shape).lift?.s).length;
}
export function explodeInsert(e: InsertS & Partial<Props>, own = false, src?: (Entity | undefined)[]): Entity[] {
  const m = insertMat(e), by: Props = { layer: e.layer ?? '0', color: e.color, ltype: e.ltype, lw: e.lw, lts: e.lts, tra: e.tra }, out: Entity[] = [], tilt = (e as Shape).lift?.s ? (e as Shape).lift!.n! : null;
  if (tilt) for (const x of explodeInsert({ ...(flatOf(e as Shape) as InsertS), att: undefined }, own, src)) out.push(xf3(x as Shape, axes(tilt)) as Entity);
  else for (const c of e.def.ents) {
    if ((c.type === 'text' && c.tag && !shownTag(e, c)) || (c.inv && (e.def.of ?? e.def).dyn)) continue; // nét của trạng thái đang ẩn thì bỏ, như AutoCAD
    const p: Props = own ? { layer: c.layer, ...(c.color !== undefined && { color: c.color }), ...(c.ltype !== undefined && { ltype: c.ltype }), ...(c.lw !== undefined && { lw: c.lw }), ...(c.lts !== undefined && { lts: c.lts }), ...(c.tra !== undefined && { tra: c.tra }), ...(c.inv && { inv: c.inv }) } : inherit(c, by);
    // Khối con xoay trong khối co giãn không đều bị xiên, không biểu diễn được bằng một lần chèn
    if (c.type === 'insert' && Math.abs(Math.abs(e.sx) - Math.abs(e.sy)) > 1e-9 && Math.abs(Math.sin(2 * c.rot)) > 1e-9) out.push(...expand({ ...e, def: { ...e.def, ents: [c] }, att: undefined, cut: undefined }).map(({ under, ...x }) => x as Entity));
    else if (own && c.type === 'poly' && !(c as Shape).lift && Math.abs(Math.abs(e.sx) - Math.abs(e.sy)) > 1e-9 && c.v.some((q, i) => q.b && (c.closed || i < c.v.length - 1))) for (const x of explode(c as Shape)!) { if (src) src[out.length] = c; out.push(dress(transform(x, m), p, 0)); } // cung thành cung elip đúng hình, như AutoCAD
    else { if (src) src[out.length] = c; out.push(dress(transform(c.type === 'text' && c.tag ? plainTag(c) : (c as Shape), m), p, 0)); }
  }
  for (const a of e.att ?? []) if (!a.hid && !a.inv) { const { tag, ...t } = a; out.push(dress(t as TextS, inherit(a, by), 0)); }
  return out;
}
export const tagsOf = (d: BlockDef) => d.ents.filter((e): e is Entity & TextS & { tag: string } => e.type === 'text' && !!e.tag);
/** Các thuộc tính phải điền khi chèn: thuộc tính hằng thì không hỏi, cũng không có ở lần chèn. */
export const askedTags = (d: BlockDef) => tagsOf(d).filter(t => !isConst(t));
/** Thuộc tính của một lần chèn theo định nghĩa, lấy giá trị theo tag. */
export function makeAtts(e: InsertS, val: (tag: string, def: string) => string | Coded): AttS[] | undefined {
  const n = (e as Shape).lift?.s ? (e as Shape).lift!.n! : null, m = insertMat(n ? (flatOf(e as Shape) as InsertS) : e), out = askedTags(e.def).map(t => {
    const { id, prompt, pc, inv, ...a } = (n ? xf3(transform(t as Shape, m), axes(n)) : transform(t as TextS, m)) as Entity & AttS & { prompt?: string }, v = val(t.tag, t.s), old = e.att?.find(x => x.tag === t.tag);
    // Giá trị không đổi thì giữ mã %% của nó, lấy từ lần chèn cũ hoặc từ định nghĩa
    const c: Coded = typeof v !== 'string' ? v : [old, t].find(x => x?.s === v) ?? { s: v };
    return { ...a, s: c.s, ...(c.pc !== undefined && { pc: c.pc }), ...((old ? old.inv : inv) && { inv: true as const }) };
  });
  return out.length ? out : undefined;
}
export const uses = (d: BlockDef, name: string): boolean => !!d.of && (same(d.of.name, name) || uses(d.of, name)) || d.ents.some(e => e.type === 'insert' && (same(e.def.name, name) || uses(e.def, name)));
export const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** Lý do tên khối không hợp lệ, hoặc null. */
export const badName = (n: string) => (!n.trim() ? tr('Tên khối không được trống.') : /[<>/\\":;?*|=,`]/.test(n) ? tr('Tên khối không được chứa < > / \\ " : ; ? * | = , `') : null);
