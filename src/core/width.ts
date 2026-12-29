/** Bề rộng nét của đa tuyến: mỗi cạnh có bề rộng đầu w0 và cuối w1 (không có nghĩa là 0), đo theo đơn vị bản vẽ. */
import { Prim, Pt, add, cross, dist, dot, mul, perp, primAt, primTangent, pt, sub } from './geom';
import { PolyS, Shape, Vtx, prims } from './entities';

export type W = Pick<Vtx, 'w0' | 'w1'>;
export const wid = (a = 0, b = a): W => (a > 1e-9 || b > 1e-9 ? { w0: Math.max(0, a), w1: Math.max(0, b) } : {});
/** Bề rộng của phần từ s0 tới s1 trên cạnh bắt đầu tại v. */
export const widAt = ({ w0 = 0, w1 = 0 }: W, s0 = 0, s1 = 1): W => wid(w0 + (w1 - w0) * s0, w0 + (w1 - w0) * s1);
export const flipW = (v: W): W => wid(v.w1, v.w0);
export const scaleW = (v: W, k: number): W => wid((v.w0 ?? 0) * k, (v.w1 ?? 0) * k);
/** Bỏ bề rộng: biên gạch mặt cắt chỉ cần hình. */
export const bare = (v: Vtx[]): Vtx[] => (v.some(p => 'w0' in p) ? v.map(p => ({ x: p.x, y: p.y, b: p.b })) : v);

const segs = (e: PolyS): Vtx[] => (e.closed ? e.v : e.v.slice(0, -1));
export const isWide = (e: Shape): e is PolyS => e.type === 'poly' && segs(e).some(v => v.w0 || v.w1);
/** Bề rộng chung của mọi cạnh; null nếu thay đổi. */
export function evenWidth(e: PolyS): number | null {
  const s = segs(e), w = s[0]?.w0 ?? 0;
  return s.every(v => Math.abs((v.w0 ?? 0) - w) < 1e-9 && Math.abs((v.w1 ?? 0) - w) < 1e-9) ? w : null;
}
export const maxWidth = (e: PolyS): number => segs(e).reduce((m, v) => Math.max(m, v.w0 ?? 0, v.w1 ?? 0), 0);
export const setWidth = <T extends PolyS>(e: T, w: number): T => ({ ...e, v: e.v.map(({ x, y, b }) => ({ x, y, b, ...wid(w) })) });
/** Các cạnh không có bề rộng, vẽ bằng nét thường. */
export const thin = (e: PolyS): Prim[] => prims(e).filter((_, i) => !e.v[i].w0 && !e.v[i].w1);

const cache = new WeakMap<PolyS, Pt[][]>();
/** Vùng tô của từng cạnh có bề rộng; hai cạnh thẳng kề nhau được vát khít như AutoCAD, trừ góc rất nhọn. */
export function bands(e: PolyS): Pt[][] {
  let r = cache.get(e);
  if (!r) cache.set(e, (r = calc(e)));
  return r;
}
function calc(e: PolyS): Pt[][] {
  const sides = prims(e).map((p, i) => {
    const { w0 = 0, w1 = 0 } = e.v[i], a = primAt(p, 0), z = primAt(p, 1);
    if ((!w0 && !w1) || dist(a, z) < 1e-9) return null;
    const n = p.k === 'a' ? Math.max(2, Math.ceil(Math.abs(p.sw) / 0.03)) : 1, L: Pt[] = [], R: Pt[] = [];
    for (let k = 0; k <= n; k++) { const s = k / n, m = mul(perp(primTangent(p, s)), (w0 + (w1 - w0) * s) / 2), q = primAt(p, s); L.push(add(q, m)); R.push(sub(q, m)); }
    return { L, R, w0, w1, z, t: primTangent(p, 0), len: dist(a, z), flat: p.k === 's' };
  });
  const N = sides.length;
  for (let i = 0; i < (e.closed ? N : N - 1); i++) {
    const a = sides[i], b = sides[(i + 1) % N];
    if (!a || !b || a === b || !a.flat || !b.flat || !a.w1 || Math.abs(a.w1 - b.w0) > 1e-6 * a.w1 || dot(a.t, b.t) < -0.88) continue;
    for (const k of ['L', 'R'] as const) {
      const [p, q] = a[k], [r, s] = b[k], u = sub(q, p), v = sub(s, r), d = cross(u, v);
      if (Math.abs(d) < 1e-9 * a.len * b.len) continue;
      const x = add(p, mul(u, cross(sub(r, p), v) / d));
      if (dot(sub(a.z, x), a.t) > a.len || dot(sub(x, a.z), b.t) > b.len || dist(x, a.z) > 3 * a.w1) continue; // cạnh ngắn hơn phần vát
      a[k][1] = x; b[k][0] = x;
    }
  }
  return sides.flatMap(s => (s ? [[...s.L, ...s.R.reverse()]] : []));
}
export function inRing(ps: Pt[], q: Pt): boolean {
  let r = false;
  ps.forEach((a, i) => { const b = ps[(i + 1) % ps.length]; if (a.y > q.y !== b.y > q.y && q.x < a.x + ((q.y - a.y) / (b.y - a.y)) * (b.x - a.x)) r = !r; });
  return r;
}
export const ringPoly = (ps: Pt[]): PolyS => ({ type: 'poly', closed: true, v: ps.map(p => ({ ...pt(p.x, p.y), b: 0 })) });
