/** Các câu hỏi và tiện ích dùng chung cho lệnh. */
import { tr } from './lang';
import { Pt, overlap, pt } from './geom';
import { CircleS, Entity, Shape, bbox, poly } from './entities';
import * as O from './ops';
import type { Ans, Ghost, Req, Runner } from './runner';

export type G<T> = Generator<Req, T, Ans>;
export type R<K extends Req['kind']> = Omit<Extract<Req, { kind: K }>, 'kind' | 'msg'>;
export const deg = Math.PI / 180;

export function* askPt(msg: string, o: R<'point'> = {}): G<Pt | { opt: string } | { num: number; xp?: boolean } | null> {
  const a = yield { kind: 'point', msg, ...o };
  return a && 'pt' in a ? a.pt : a && ('opt' in a || 'num' in a) ? a : null;
}
export const isPt = (a: unknown): a is Pt => !!a && typeof a === 'object' && 'x' in a;
/** Hỏi số; Enter lấy mặc định. */
export function* askNum(msg: string, def?: number, ok: (n: number) => boolean = () => true): G<number | null> {
  for (;;) {
    const a = yield { kind: 'value', msg, num: true, def: def === undefined ? undefined : String(def) };
    if (!a) return def ?? null;
    if ('num' in a && ok(a.num)) return a.num;
  }
}
export function* askOpt(msg: string, opts: Record<string, string>, def: string): G<string> {
  const a = yield { kind: 'value', msg, opts, def };
  return a && 'opt' in a ? a.opt : def;
}
export function* select(h: Runner, msg = tr('Chọn đối tượng, Enter để tiếp tục')): G<Entity[]> {
  if (!h.sel.size) yield { kind: 'select', msg };
  return [...h.sel].sort((a, b) => a - b).map(i => h.doc.get(i)!).filter(Boolean);
}
export const circle = (c: Pt, r: number): CircleS => ({ type: 'circle', c, r });
export const rect = (a: Pt, b: Pt) => poly([a, pt(b.x, a.y), b, pt(a.x, b.y)], true);
export const moved = (es: Entity[], m: O.Mat): (Shape | Ghost)[] => (es.length > 400 ? [{ type: 'ghost', es, m }] : es.map(e => O.transform(e as Shape, m)));
export const others = (h: Runner, e: Entity) => { return h.doc.near(bbox(e), 1e-6).filter(o => o.id !== e.id); };
export const strip = (e: Entity) => ({ layer: e.layer, color: e.color, ltype: e.ltype, lw: e.lw });
/** Thay e bằng nhiều mảnh, mảnh đầu giữ nguyên id. */
export function swap(h: Runner, e: Entity, parts: Shape[]) {
  if (!parts.length) return h.doc.remove(e.id);
  h.doc.replace(e.id, parts[0]);
  h.doc.joinGroups(e.id, parts.slice(1).map(p => h.doc.add(p, strip(e))));
}
/** Những gì ERASE vừa xóa, cho OOPS. */
export const erased = new WeakMap<object, Entity[]>();
/** Chép es theo phép biến đổi m; nhóm được chép theo. */
export function clone(h: Runner, es: Entity[], m: O.Mat): number[] { const to = es.map(e => h.doc.add(O.transform(e as Shape, m), strip(e))); h.doc.regroup(es.map(e => e.id), to); return to; }
export const num = (v: number) => String(Number(v.toFixed(4)));

/** Như askText nhưng là nội dung tự do, có dấu cách. */
export function* askFree(msg: string, def?: string): G<string | null> { const a = yield { kind: 'text', msg, def, free: true }; return a && 'text' in a ? a.text.trim() : null; }
export function* askText(msg: string, def?: string): G<string | null> { const a = yield { kind: 'text', msg, def }; return a && 'text' in a ? a.text.trim() : null; }
