/** Ghép vùng kín: hợp, giao, trừ. */
import { Pt, add, ang, bulgePrim, cross, dist, dot, mul, norm, perp, primTangent, pt, same, sub } from './geom';
import { PolyS, Vtx, prims } from './entities';
import { flatten, inside } from './hatch';
import { buildRegions, regionAt } from './region';

export const closedPoly = (v: Vtx[]): PolyS => ({ type: 'poly', closed: true, v });
export type BoolOp = 'or' | 'and' | 'not' | 'xor';
const KEEP: Record<BoolOp, (a: boolean, b: boolean) => boolean> = { or: (a, b) => a || b, and: (a, b) => a && b, not: (a, b) => a && !b, xor: (a, b) => a !== b };
/** Điểm chắc chắn nằm trong mặt f, bên trái một cạnh của nó. */
function innerPoint(rs: ReturnType<typeof buildRegions>, f: { v: Vtx[]; flat: Pt[] }): Pt | null {
  const es = f.flat.map((a, i) => ({ a, b: f.flat[(i + 1) % f.flat.length] })).sort((x, y) => dist(y.a, y.b) - dist(x.a, x.b)).slice(0, 12);
  for (const k of [0.1, 1e-2, 1e-3, 1e-4]) for (const { a, b } of es) {
    const q = add(mul(add(a, b), 0.5), mul(perp(sub(b, a)), k));
    if (regionAt(rs, q)?.[0] === f.v) return q;
  }
  return null;
}
/** Ghép hai nhóm vòng kín (mỗi nhóm tính chẵn lẻ, nên vòng nằm trong là lỗ). Trả về vòng ngoài đi ngược chiều kim đồng hồ, lỗ đi xuôi chiều. */
export function combine(A: Vtx[][][], B: Vtx[][][], op: BoolOp): Vtx[][] {
  const flat = (g: Vtx[][][]) => g.map(ls => ls.map(v => flatten(v))), fa = flat(A), fb = flat(B), rs = buildRegions([...A, ...B].flat().flatMap(v => prims(closedPoly(v))));
  // Cạnh chung của hai mặt cùng được giữ đi ngược chiều nhau nên triệt tiêu, phần còn lại là biên
  const nodes: Pt[] = [], grid = new Map<string, number>(), T = 1e-5;
  const node = (q: Pt) => {
    const X = Math.round(q.x / T), Y = Math.round(q.y / T);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = grid.get(`${X + i},${Y + j}`); if (k !== undefined) return k; }
    grid.set(`${X},${Y}`, nodes.length); nodes.push(pt(q.x, q.y));
    return nodes.length - 1;
  };
  let es: { a: number; b: number; k: number }[] = [];
  const by = new Map<string, number[]>();
  for (const f of rs) if (f.area > 0) {
    const q = innerPoint(rs, f);
    if (!q || !KEEP[op](fa.some(l => inside(l, q)), fb.some(l => inside(l, q)))) continue;
    for (const v of regionAt(rs, q)!) v.forEach((p, i) => {
      const a = node(p), b = node(v[(i + 1) % v.length]);
      if (a === b) return;
      const opp = by.get(`${b},${a}`), at = opp?.findIndex(j => Math.abs(es[j].k + p.b) < 1e-5) ?? -1;
      if (at >= 0) { es[opp![at]].a = -1; opp!.splice(at, 1); return; }
      const key = `${a},${b}`; by.set(key, [...(by.get(key) ?? []), es.length]); es.push({ a, b, k: p.b });
    });
  }
  es = es.filter(e => e.a >= 0);
  const out = new Map<number, number[]>(), used = new Uint8Array(es.length), prim = (i: number) => bulgePrim(nodes[es[i].a], nodes[es[i].b], es[i].k), loops: Vtx[][] = [];
  es.forEach((e, i) => out.set(e.a, [...(out.get(e.a) ?? []), i]));
  for (let s = 0; s < es.length; s++) {
    if (used[s]) continue;
    const v: Vtx[] = [];
    let i = s;
    for (;;) {
      used[i] = 1; v.push({ ...nodes[es[i].a], b: es[i].k });
      if (es[i].b === es[s].a) break;
      const back = ang(mul(primTangent(prim(i), 1), -1)), next = (out.get(es[i].b) ?? []).filter(j => !used[j]).sort((x, y) => norm(back - ang(primTangent(prim(x), 0))) - norm(back - ang(primTangent(prim(y), 0))));
      if (!next.length) break;
      i = next[0];
    }
    if (v.length > 1) loops.push(tidy(v));
  }
  return loops;
}
/** Bỏ đỉnh thừa giữa hai đoạn thẳng hàng hoặc hai cung cùng tâm. */
function tidy(v: Vtx[]): Vtx[] {
  v = v.map(p => ({ ...p }));
  for (let i = 0; i < v.length && v.length > 2;) {
    const n = v.length, a = v[(i - 1 + n) % n], b = v[i], c = v[(i + 1) % n], p = bulgePrim(a, b, a.b), q = bulgePrim(b, c, b.b);
    if (p.k === 's' && q.k === 's') { const u = sub(b, a), w = sub(c, b); if (Math.abs(cross(u, w)) <= 1e-9 * dist(a, b) * dist(b, c) + 1e-12 && dot(u, w) > 0) { v.splice(i, 1); i = Math.max(0, i - 1); continue; } }
    else if (p.k === 'a' && q.k === 'a' && same(p.c, q.c, 1e-5) && Math.abs(p.r - q.r) < 1e-5 && p.sw * q.sw > 0 && Math.abs(p.sw + q.sw) < 3.3) { a.b = Math.tan((p.sw + q.sw) / 4); v.splice(i, 1); i = Math.max(0, i - 1); continue; }
    i++;
  }
  return v;
}
