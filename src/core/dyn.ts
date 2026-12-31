/** Nhập số cạnh con trỏ: mỗi yêu cầu điểm có một hoặc hai ô, ô đã nhập sẽ khóa con trỏ theo giá trị đó. */
import { tr } from './lang';
import { Pt, add, ang, dist, norm, polar, pt, sub } from './geom';
import { type Ucs, WORLD, isWorld, toUcs, toWorld } from './ucs';
import type { Req } from './runner';

type PointReq = Extract<Req, { kind: 'point' }>;
export type Vals = [number | undefined, number | undefined];
type Mode = 'num' | 'turn' | 'polar' | 'rect' | 'abs';
const deg = Math.PI / 180;
const modeOf = (r: PointReq): Mode => (r.num ? (r.turn ? 'turn' : 'num') : r.rect ? 'rect' : r.base ? 'polar' : 'abs');
const LABELS: Record<Mode, string[]> = { num: [tr('Giá trị')], turn: [tr('Góc °')], polar: [tr('Dài'), tr('Góc °')], rect: [tr('Rộng'), tr('Cao')], abs: ['X', 'Y'] };

/** Vectơ d nhìn theo trục xoay a. */
const turn = (d: Pt, a: number) => pt(d.x * Math.cos(a) + d.y * Math.sin(a), d.y * Math.cos(a) - d.x * Math.sin(a));
/** Các ô nhập và giá trị hiện tại theo vị trí con trỏ p. */
/** Yêu cầu và điểm nhìn theo hệ trục u: giá trị ở các ô đều theo nó. */
const inside = (r: PointReq, u: Ucs): PointReq => ({ ...r, ...(r.base && { base: toUcs(u, r.base) }), ...(r.rect && { rect: toUcs(u, r.rect), rot: (r.rot ?? u.a) - u.a }) });
export function dynFields(r: PointReq, p: Pt, u = WORLD): { label: string; value: number }[] {
  if (!isWorld(u)) return dynFields(inside(r, u), toUcs(u, p));
  const m = modeOf(r), o = r.rect ?? r.base ?? pt(0, 0), d = turn(sub(p, o), r.rect && r.rot || 0), a = norm(ang(d)) / deg;
  const v = m === 'num' ? [dist(o, p)] : m === 'turn' ? [a] : m === 'polar' ? [dist(o, p), a] : m === 'rect' ? [Math.abs(d.x), Math.abs(d.y)] : [p.x, p.y];
  return LABELS[m].map((label, i) => ({ label, value: v[i] }));
}
/** Ép điểm p theo các giá trị đã nhập. */
export function dynApply(r: PointReq, p: Pt, [a, b]: Vals, u = WORLD): Pt {
  if (!isWorld(u)) return a === undefined && b === undefined ? p : toWorld(u, dynApply(inside(r, u), toUcs(u, p), [a, b]));
  const m = modeOf(r), o = r.rect ?? r.base ?? pt(0, 0), rot = r.rect && r.rot || 0, d = turn(sub(p, o), rot);
  if (a === undefined && b === undefined) return p;
  if (m === 'abs') return pt(a ?? p.x, b ?? p.y);
  // Rộng/cao đi về phía con trỏ, số âm đảo chiều
  if (m === 'rect') return add(o, turn(pt(a === undefined ? d.x : d.x < 0 ? -a : a, b === undefined ? d.y : d.y < 0 ? -b : b), -rot));
  if (m === 'turn') return polar(o, dist(o, p) || 1, a! * deg);
  return polar(o, a ?? dist(o, p), b === undefined ? ang(d) : b * deg);
}
