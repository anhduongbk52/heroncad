/** Chiều dài, diện tích thật của hình nằm nghiêng hay hình 3D, đo trong không gian chứ không trên hình chiếu bằng. */
import { netArea, oddArea } from './bool';
import { type HatchS, type PolyS, type Shape, curveLen } from './entities';
import { primAt, pt } from './geom';
import { filled } from './hatch';
import { type V3, flatOf, toPlane, withLift } from './lift';
import { type SplineS, bezOf, mkSpline, zSide } from './spline';

/** Pháp tuyến mặt phẳng chứa mọi điểm; null nếu không có mặt phẳng nào. Các điểm thẳng hàng thì lấy một mặt phẳng chứa đường đó. */
function normal(p: V3[]): V3 | null {
  const d = (a: V3, b: V3): V3 => [b[0] - a[0], b[1] - a[1], b[2] - a[2]], x = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = (a: V3) => Math.hypot(...a);
  let u: V3 = [0, 0, 0], n: V3 = [0, 0, 0]; for (const q of p) { const v = d(p[0], q); if (l(v) > l(u)) u = v; } const size = l(u); if (size < 1e-9) return [0, 0, 1];
  for (const q of p) { const v = x(u, d(p[0], q)); if (l(v) > l(n)) n = v; }
  if (l(n) < 1e-9 * size * size) n = Math.hypot(u[0], u[1]) > 1e-9 * size ? x(u, [-u[1], u[0], 0]) : [1, 0, 0];
  const k = l(n); n = [n[0] / k, n[1] / k, n[2] / k];
  return p.every(q => { const v = d(p[0], q); return Math.abs(v[0] * n[0] + v[1] * n[1] + v[2] * n[2]) <= 1e-6 * size; }) ? n : null;
}
/** Hình e đặt phẳng lại trong mặt phẳng chứa nó, giữ nguyên kích thước thật. null: không nằm trong một mặt phẳng. */
function laid(e: Shape): Shape | null {
  const l = e.lift; if (!l) return e; if (l.s) return flatOf(e);
  if (e.type === 'line') return { ...e, a: pt(0, 0), b: pt(Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y, (l.z1 ?? 0) - (l.z ?? 0)), 0) };
  const p: V3[] | null = e.type === 'poly' && l.d3 ? e.v.map((q): V3 => [q.x, q.y, q.z ?? 0]) : e.type === 'spline' && l.zs ? e.c.map((q, i): V3 => [q.x, q.y, l.zs![i]]) : null; if (!p) return e;
  const n = normal(p); if (!n) return null; const c = p.map(q => { const v = toPlane(n, q); return pt(v[0], v[1]); });
  return e.type === 'poly' ? withLift({ ...e, v: c.map(q => ({ ...q, b: 0 })) }, undefined) : mkSpline((e as SplineS).deg, (e as SplineS).knots, c, (e as SplineS).w);
}
/** Các điểm dày dọc theo spline 3D, kèm chiều dài cộng dồn. */
export function walk(e: SplineS, zs: readonly number[]) {
  const a = bezOf(e), b = bezOf(zSide(e, zs)), N = Math.max(64, Math.ceil(4000 / a.length)), at = (i: number, k: number) => { const p = primAt(a[i], k); return { x: p.x, y: p.y, z: primAt(b[i], k).y }; }, sum: number[] = [0]; let q = at(0, 0);
  a.forEach((_, i) => { for (let j = 1; j <= N; j++) { const p = at(i, j / N); sum.push(sum[sum.length - 1] + Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)); q = p; } });
  return { a, N, at, sum };
}
const memo = new WeakMap<Shape, { L?: number; S?: number | null }>(), kept = (e: Shape) => { let m = memo.get(e); if (!m) memo.set(e, (m = {})); return m; };
/** Chiều dài thật. */
export function trueLen(e: Shape): number {
  if (!e.lift) return curveLen(e); const m = kept(e); if (m.L !== undefined) return m.L;
  const f = laid(e); if (f) return (m.L = curveLen(f));
  if (e.type === 'spline') { const s = walk(e, e.lift.zs!).sum; return (m.L = s[s.length - 1]); }
  const v = (e as PolyS).v; return (m.L = v.reduce((s, q, i) => { const r = v[i + 1] ?? ((e as PolyS).closed ? v[0] : q); return s + Math.hypot(r.x - q.x, r.y - q.y, (r.z ?? 0) - (q.z ?? 0)); }, 0));
}
/** Diện tích phần được gạch: vòng trong vòng là lỗ, vòng chồng nhau một phần thì phần chung không tô. */
const hatchArea = (e: HatchS) => oddArea(filled(e));
/** Diện tích thật, cách tính như lệnh LIST của AutoCAD; null nếu không có nghĩa hoặc hình không nằm trong một mặt phẳng. */
export function trueArea(e: Shape): number | null {
  if (!e.lift && e.type !== 'hatch') return netArea(e); const m = kept(e); if (m.S !== undefined) return m.S; if (e.type === 'hatch') return (m.S = hatchArea(flatOf(e) as HatchS)); const f = laid(e); return (m.S = f && netArea(f));
}
