/** Đối tượng DIMASSOC của DXF: chỗ bám của kích thước vào hình. */
import { ArcP, EllP, Prim, Pt, dist, primParam } from './geom';
import { DimS, Entity } from './entities';
import { DimE, Pin, Slot, chainOf, primOf, seat, slotAt } from './dimbond';

type Pair = [number, string];
type Get = (id: number) => Entity | undefined;
/** Một điểm trong DIMASSOC. bit: 1, 2, 4, 8 theo thứ tự điểm của kích thước; hs: handle từ ngoài vào trong; os: loại bắt điểm; h2: đối tượng giao. */
export interface Ref { bit: number; os: number; hs: string[]; h2?: string; /** Đối tượng nằm trong bản vẽ tham chiếu. */ xref?: boolean }
export interface Assoc { dim: string; refs: Ref[] }

export function readAssoc(c: readonly Pair[]): Assoc | null {
  const i = c.findIndex(p => p[0] === 100 && p[1].trim() === 'AcDbDimAssoc'); if (i < 0) return null; let dim = '', mask = 0, last = false, r: Ref | null = null, skip = false; const refs: Ref[] = [];
  for (const [k, v0] of c.slice(i + 1)) {
    const v = v0.trim(), H = v.toUpperCase();
    if (k === 330 && !dim) dim = H; else if (k === 90 && !refs.length && !r) mask = parseInt(v, 10) || 0;
    else if (k === 1) { skip = last; last = false; r = null; if (!skip) { const bit = [1, 2, 4, 8].filter(b => mask & b)[refs.length]; if (!bit) break; refs.push((r = { bit, os: 0, hs: [] })); } } // sau mã 75 = 1 là điểm kia của kích thước, chỉ để tính chân đường vuông góc
    else if (skip) continue; else if (k === 75) last = v === '1';
    else if (r) { if (k === 72) r.os = parseInt(v, 10) || 0; else if (k === 331) r.hs.push(H); else if (k === 332) r.h2 ??= H; else if (k === 301) r.xref = true; }
  }
  return dim && refs.length ? { dim, refs } : null;
}
/** Điểm của kích thước ứng với từng bit; two: góc giữa hai đường. */
const SLOTS: Record<DimS['kind'], Record<number, Slot>> = { linear: { 1: 'p1', 2: 'p2' }, aligned: { 1: 'p1', 2: 'p2' }, angular: { 1: 'p1', 2: 'p2', 4: 'p4' }, ordinate: { 2: 'p1' }, radius: { 2: 'c' }, diameter: { 2: 'c' } };
const TWO: Record<number, Slot> = { 1: 'a1', 2: 'a2', 4: 'b1', 8: 'b2' };
const HINT: Record<number, Pin['k']> = { 1: 'e', 13: 'e', 2: 'm', 3: 'c', 4: 'i', 7: 'i', 5: 'q', 6: 'x', 11: 'x', 8: 'p', 10: 'n' };
/** Dựng lại chỗ bám sau khi đọc xong hình. ends: bốn đầu của hai đường khi là góc giữa hai đường. at: handle sang id. */
export function pinsOf(d: DimE, a: Assoc, at: Map<string, number>, get: Get, ends?: Pt[]): Pin[] {
  const pins: Pin[] = [], two = ends && { a1: ends[0], a2: ends[1], b1: ends[2], b2: ends[3] } as Partial<Record<Slot, Pt>>;
  for (const r of a.refs) {
    const s = (two ? TWO : SLOTS[d.kind])[r.bit], q = s && (two?.[s] ?? slotAt(d, s)); if (!q || r.xref) continue;
    const ids = r.hs.map(h => at.get(h)), top = ids[0] === undefined ? undefined : get(ids[0]), vp = top?.type === 'viewport' ? top : undefined, id = vp ? ids[1] : ids[0]; if (id === undefined) continue;
    const p = seat(get, d, s, q, id, HINT[r.os], vp?.id, r.os === 6 || r.os === 11 ? r.h2 && at.get(r.h2) : undefined); if (p) pins.push(p);
  }
  return two && pins.length < 4 ? [] : pins;
}

const angOf = (p: ArcP | EllP, t: number) => p.a0 + t * p.sw;
const along = (e: Entity, ps: Prim[], i: number, t: number): number => {
  const p = ps[i]; if (p.k === 'a' || p.k === 'e') return angOf(p, t); if (e.type !== 'spline') return t;
  const u = [...new Set(e.knots.slice(e.deg, e.c.length + 1))]; return u[i] + t * (u[i + 1] - u[i]); // mỗi đoạn Bezier là một khoảng nút
};
/** Mã nhóm của một điểm; null nếu không ghi được. refOf: handle của đối tượng. */
function refCodes(p: Pin, get: Get, refOf: (e: Entity) => string | undefined, f: (v: number) => string): (number | string)[] | null {
  const chain = chainOf(p, get), o = primOf(p, get), v = p.vp === undefined ? undefined : get(p.vp); if (!chain || !o || (p.vp !== undefined && !v)) return null;
  const hs = [...(v ? [v] : []), ...chain].map(refOf); if (hs.some(h => !h)) return null;
  const { e, ps } = o, poly = e.type === 'poly', seg = (i: number) => (poly ? i + 1 : 0); let os = 0, i = 0, t = 0, end = false;
  switch (p.k) {
    case 'e': {
      end = true; const close = poly && e.closed, into = p.i > 0 ? p.i - 1 : close ? ps.length - 1 : -1; // đỉnh đa tuyến là cuối của đoạn đi vào nó
      if (e.type === 'spline' && p.i && p.i < ps.length) { end = false; os = 10; t = along(e, ps, p.i, 0); } // nút giữa spline: AutoCAD chỉ coi hai đầu là đầu mút
      else if (into < 0) { os = 13; i = seg(0); t = along(e, ps, 0, 0); } else if (poly && ps[into].k !== 's' && ps[p.i]?.k === 's') { os = 13; i = seg(p.i); t = 0; } else { os = 1; i = seg(into); t = along(e, ps, into, 1); }
      break;
    }
    case 'm': os = e.type === 'spline' ? 10 : 2; i = seg(p.i); t = along(e, ps, p.i, 0.5); break;
    case 'c': os = 3; i = seg(p.i); break;
    case 'q': os = 5; i = seg(p.i); t = p.t!; break;
    case 'i': os = e.type === 'point' ? 4 : 7; break;
    case 'p': os = 8; i = seg(p.i); { const u = ps[p.i], q = p.at; t = u.k === 's' && dist(u.a, u.b) > 1e-12 ? primParam(u, q) : 0; } break;
    case 'n': os = 10; i = seg(p.i); t = along(e, ps, p.i, p.t!); break;
    case 'x': os = 6; i = seg(p.i); t = along(e, ps, p.i, primParam(ps[p.i], p.at)); break;
  }
  const e2 = p.k === 'x' ? get(p.id2!) : undefined, h2 = e2 && refOf(e2); if (p.k === 'x' && !h2) return null;
  return [1, 'AcDbOsnapPointRef', 72, os, ...hs.flatMap(h => [331, h!]), 73, 2, 91, i, 40, f(t), 10, '0.0', 20, '0.0', 30, end ? '2.000000000000000E+50' : '0.0', ...(h2 ? [332, h2, 74, 2, 92, e2!.type === 'poly' ? p.i2! + 1 : 0] : []), 75, p.k === 'p' ? 1 : 0];
}
export interface AssocOut { /** Đối tượng cần báo lại cho DIMASSOC. */ on: Entity[]; mask: number; trans: number; body: (number | string)[]; two?: Pt[] }
/** Mọi đối tượng mà các pin trỏ tới. */
export const usedBy = (pins: readonly Pin[], get: Get): Entity[] => pins.flatMap(p => [...(p.vp === undefined ? [] : [get(p.vp)]), ...(chainOf(p, get) ?? []), ...(p.id2 === undefined ? [] : [get(p.id2)])]).filter((e): e is Entity => !!e);
export function writeAssoc(d: DimE, get: Get, refOf: (e: Entity) => string | undefined, f: (v: number) => string): AssocOut | null {
  const pins = d.bond ?? [], two = pins.some(p => p.s === 'a1'), bits = Object.entries(two ? TWO : SLOTS[d.kind]).map(([b, s]) => [+b, pins.find(p => p.s === s)] as const).filter((x): x is readonly [number, Pin] => !!x[1]);
  const all = new Map(bits.map(([, p]) => [p, refCodes(p, get, refOf, f)] as const)); let mask = 0; const body: (number | string)[] = [], on: Entity[] = [];
  for (const [b, p] of bits) {
    let c = all.get(p); if (!c) continue;
    if (p.k === 'p') { const o = bits.find(x => x[1] !== p && x[1].k !== 'p')?.[1], q = o && all.get(o); c = q ? [...c, ...q] : [...c.slice(0, 3), 10, ...c.slice(4, -1), 0]; } // chân đường vuông góc cần biết điểm kia; thiếu thì ghi thành điểm trên đường
    mask |= b; body.push(...c); on.push(...(p.vp === undefined ? [] : [get(p.vp)!]), get(p.id)!, ...(p.id2 === undefined ? [] : [get(p.id2)!]));
  }
  if (!mask || (two && mask !== 15)) return null;
  return { on: [...new Set(on)], mask, trans: pins.some(p => p.vp !== undefined) ? 1 : 0, body, ...(two && { two: (['a1', 'a2', 'b1', 'b2'] as Slot[]).map(s => pins.find(p => p.s === s)!.at) }) };
}
