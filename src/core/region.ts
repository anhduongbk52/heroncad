/** Dò vùng kín quanh một điểm từ mạng đường bất kỳ (đường chưa cần nối hay cắt sẵn). */
import { Box, Prim, Pt, ang, boxOf, dist, intersect, mul, norm, onPrim, overlap, primAt, primLen, primTangent } from './geom';
import type { Vtx } from './entities';
import { flatten, inside } from './hatch';

interface Half { from: number; to: number; v: Vtx[]; end: Pt; ang: number; curv: number; twin: number; loop: number }
interface Loop { v: Vtx[]; flat: Pt[]; area: number; box: Box; comp: number }
export type Regions = Loop[];

const signed = (f: Pt[]) => f.reduce((s, p, i) => { const q = f[(i + 1) % f.length]; return s + (p.x * q.y - q.x * p.y) / 2; }, 0);
const pbox = (p: Prim): Box => {
  if (p.k === 's') return boxOf([p.a, p.b]);
  if (p.k === 'b') return boxOf(p.c);
  const r = p.k === 'a' ? p.r : Math.hypot(p.mj.x, p.mj.y);
  return { x0: p.c.x - r, y0: p.c.y - r, x1: p.c.x + r, y1: p.c.y + r };
};
/** Đường đi từ s0 tới s1 của p dưới dạng đỉnh có bulge (không gồm điểm cuối). */
function path(p: Prim, s0: number, s1: number): Vtx[] {
  if (p.k === 's') return [{ ...primAt(p, s0), b: 0 }];
  if (p.k === 'b') { const n = Math.max(2, Math.ceil(48 * Math.abs(s1 - s0))); return Array.from({ length: n }, (_, i) => ({ ...primAt(p, s0 + ((s1 - s0) * i) / n), b: 0 })); }
  const sw = p.sw * (s1 - s0);
  if (p.k === 'a') { const n = Math.abs(sw) > 3 ? 2 : 1; return Array.from({ length: n }, (_, i) => ({ ...primAt(p, s0 + ((s1 - s0) * i) / n), b: Math.tan(sw / n / 4) })); }
  const n = Math.max(2, Math.ceil(Math.abs(sw) / 0.05));
  return Array.from({ length: n }, (_, i) => ({ ...primAt(p, s0 + ((s1 - s0) * i) / n), b: 0 }));
}

export function buildRegions(ps: Prim[]): Regions {
  ps = ps.filter(p => primLen(p) > 1e-6);
  const items = ps.map((p, i) => ({ p, i, b: pbox(p) })).sort((a, b) => a.b.x0 - b.b.x0);
  const cuts: number[][] = ps.map(() => [0, 1]);
  const mark = (i: number, q: Pt) => { const s = onPrim(ps[i], q); if (s !== null) cuts[i].push(s); };
  for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length && items[b].b.x0 <= items[a].b.x1 + 1e-6; b++) {
    const A = items[a], B = items[b];
    if (!overlap(A.b, B.b, 1e-6)) continue;
    for (const x of intersect(A.p, B.p)) { mark(A.i, x); mark(B.i, x); }
    for (const s of [0, 1]) { mark(A.i, primAt(B.p, s)); mark(B.i, primAt(A.p, s)); }
  }
  // Nút gộp theo ô lưới, đường chồng nhau chỉ giữ một
  const grid = new Map<string, number>(), nodes: Pt[] = [], T = 1e-5;
  const node = (q: Pt) => {
    const X = Math.round(q.x / T), Y = Math.round(q.y / T);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const k = grid.get(`${X + i},${Y + j}`); if (k !== undefined) return k; }
    grid.set(`${X},${Y}`, nodes.length); nodes.push(q);
    return nodes.length - 1;
  };
  let hs: Half[] = [];
  const seen = new Set<string>();
  ps.forEach((p, i) => {
    const c = cuts[i].sort((x, y) => x - y), L = primLen(p);
    for (let j = 0; j + 1 < c.length; j++) {
      const [s0, s1] = [c[j], c[j + 1]];
      if ((s1 - s0) * L < 1e-6) continue;
      const a = node(primAt(p, s0)), b = node(primAt(p, s1)), m = primAt(p, (s0 + s1) / 2), key = `${Math.min(a, b)},${Math.max(a, b)},${Math.round(m.x / 1e-4)},${Math.round(m.y / 1e-4)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const cv = p.k === 's' ? 0 : p.k === 'a' ? Math.sign(p.sw) / p.r : bend(p, s0), cw = p.k === 's' ? 0 : p.k === 'a' ? Math.sign(p.sw) / p.r : bend(p, s1);
      const n = hs.length;
      hs.push({ from: a, to: b, v: path(p, s0, s1), end: primAt(p, s1), ang: norm(ang(primTangent(p, s0))), curv: cv, twin: n + 1, loop: -1 });
      hs.push({ from: b, to: a, v: path(p, s1, s0), end: primAt(p, s0), ang: norm(ang(mul(primTangent(p, s1), -1))), curv: -cw, twin: n, loop: -1 });
    }
  });
  // Bỏ các nhánh cụt
  const deg = new Array(nodes.length).fill(0), dead = new Uint8Array(hs.length), at: number[][] = nodes.map(() => []);
  hs.forEach((h, i) => { deg[h.from]++; at[h.from].push(i); });
  const stack = nodes.map((_, i) => i).filter(i => deg[i] === 1);
  while (stack.length) {
    const i = stack.pop()!, e = at[i].find(k => !dead[k]);
    if (deg[i] !== 1 || e === undefined) continue;
    dead[e] = dead[hs[e].twin] = 1; deg[i]--; if (--deg[hs[e].to] === 1) stack.push(hs[e].to);
  }
  const near = (a: number, b: number) => { const d = Math.abs(a - b); return Math.min(d, Math.PI * 2 - d) < 1e-6; };
  at.forEach((l, i) => { at[i] = l.filter(k => !dead[k]).map(k => { if (Math.PI * 2 - hs[k].ang < 1e-6) hs[k].ang = 0; return k; }).sort((a, b) => (near(hs[a].ang, hs[b].ang) ? hs[a].curv - hs[b].curv : hs[a].ang - hs[b].ang)); });
  const comp = nodes.map((_, i) => i), root = (i: number): number => { while (comp[i] !== i) i = comp[i] = comp[comp[i]]; return i; };
  hs.forEach((h, i) => { if (!dead[i]) comp[root(h.from)] = root(h.to); });
  // Đi quanh từng mặt, mặt luôn nằm bên trái
  const out: Loop[] = [];
  hs.forEach((_, start) => {
    if (dead[start] || hs[start].loop >= 0) return;
    const v: Vtx[] = [];
    let i = start;
    do { const h = hs[i]; h.loop = out.length; v.push(...h.v); const ring = at[h.to], k = ring.indexOf(h.twin); i = ring[(k - 1 + ring.length) % ring.length]; } while (i !== start && hs[i].loop < 0);
    const flat = flatten(v);
    out.push({ v, flat, area: signed(flat), box: boxOf(flat), comp: root(hs[start].from) });
  });
  hs = [];
  return out.filter(l => Math.abs(l.area) > 1e-9);
}
const bend = (p: Prim, s: number) => { const e = 1e-3, a = primTangent(p, Math.max(0, s - e)), b = primTangent(p, Math.min(1, s + e)), l = dist(primAt(p, Math.max(0, s - e)), primAt(p, Math.min(1, s + e))); return l ? (a.x * b.y - a.y * b.x) / l : 0; };

const holds = (l: Loop, q: Pt) => q.x >= l.box.x0 && q.x <= l.box.x1 && q.y >= l.box.y0 && q.y <= l.box.y1 && inside([l.flat], q);
const face = (rs: Regions, q: Pt, not = -1) => rs.reduce<Loop | null>((b, l) => (l.area > 0 && l.comp !== not && (!b || l.area < b.area) && holds(l, q) ? l : b), null);
/** Biên của vùng chứa q: vòng ngoài trước, sau đó là các lỗ. Null nếu q không nằm trong vùng kín. */
export function regionAt(rs: Regions, q: Pt): Vtx[][] | null {
  const f = face(rs, q);
  if (!f) return null;
  const holes = rs.filter(l => l.area < 0 && l.comp !== f.comp && overlap(l.box, f.box) && face(rs, l.flat[0], l.comp) === f);
  return [f.v, ...holes.map(h => h.v)];
}
