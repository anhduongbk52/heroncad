/** Phần thêm của kích thước: chỗ ngắt, dấu gập trên đường, bán kính gập, khung kiểm tra. */
import { Pt, TAU, add, ang, cross, dist, dot, intersect, mul, norm, perp, polar, pt, sub, unit } from './geom';
import { DimS, Entity, Shape, TextS, arcShape, edges, line, textBox, textCorners } from './entities';
import type { DimGeo } from './dimgeo';

/** jog: tâm thay thế c và chỗ gập j của bán kính lớn. line: dấu gập trên đường kích thước. brk: các chỗ ngắt, hình trong vòng tròn bị bỏ. insp: khung kiểm tra, dạng 0 không khung, 1 đầu tròn, 2 đầu nhọn. */
export interface DimX { jog?: { c: Pt; j: Pt }; line?: Pt; brk?: { c: Pt; r: number }[]; insp?: { k: 0 | 1 | 2; label: string; rate: string }; /** Kích thước chiều dài cung: có đường dẫn từ chữ tới cung; chỉ đo một phần cung. */ lead?: boolean; part?: boolean }
export const mapX = (x: DimX, M: (p: Pt) => Pt, k: number): DimX => ({ ...x, ...(x.jog && { jog: { c: M(x.jog.c), j: M(x.jog.j) } }), ...(x.line && { line: M(x.line) }), ...(x.brk && { brk: x.brk.map(b => ({ c: M(b.c), r: b.r * k })) }) });
/** Bán kính gập: q trên đường qua p2, z trên đường qua tâm thay thế. Đường gập nghiêng góc a so với hai đường kia và quay ngược lại như chữ Z: đi từ tâm thay thế về phía cung, quá chỗ gập rồi lùi lại. */
export function jogPts(d: DimS, a: number): { q: Pt; z: Pt } | null {
  const g = d.x?.jog; if (!g) return null; const u = unit(sub(d.p2, d.p1)), v = sub(g.c, d.p2), side = (Math.sign(cross(u, v)) || 1) * (dot(u, v) > 0 ? -1 : 1), t = polar(pt(0, 0), 1, ang(u) + side * a), at = (o: Pt) => { const w = cross(u, t); return Math.abs(w) < 1e-9 ? null : add(o, mul(u, cross(sub(g.j, o), t) / w)); }, q = at(d.p2), z = at(g.c);
  return q && z ? { q, z } : null;
}
const world = (o: Pt, x: Pt, y: Pt) => (a: number, b: number) => add(o, add(mul(x, a), mul(y, b)));
/** Bỏ phần [t0, t1] (theo tỷ lệ 0..1) khỏi đoạn. */
const minus = (a: Pt, b: Pt, t0: number, t1: number): [Pt, Pt][] => { if (t1 <= 1e-9 || t0 >= 1 - 1e-9 || t1 - t0 < 1e-12) return [[a, b]]; const at = (t: number) => add(a, mul(sub(b, a), t)), out: [Pt, Pt][] = []; if (t0 > 1e-9) out.push([a, at(t0)]); if (t1 < 1 - 1e-9) out.push([at(t1), b]); return out; };
/** Hình của kích thước sau khi thêm các phần trên. */
export function dressX(d: DimS, g: DimGeo): DimGeo {
  const x = d.x!, h = d.h; let segs = g.segs.map(([a, b], i) => ({ a, b, e: i < g.ne })), arcs = g.arcs; const deco = [...g.deco], more = [...g.more];
  const cut = (f: (a: Pt, b: Pt) => [number, number] | null) => { segs = segs.flatMap(s => { const t = f(s.a, s.b); return t ? minus(s.a, s.b, t[0], t[1]).map(([a, b]) => ({ a, b, e: s.e })) : [s]; }); };
  if (x.insp) {
    const r = g.text.rot, X = polar(pt(0, 0), 1, r), Y = perp(X), qs = [g.text, ...g.more].flatMap(textCorners).map(q => sub(q, g.at)), xs = qs.map(q => dot(q, X)), ys = qs.map(q => dot(q, Y)), pad = h * 0.5, v = Math.max(...ys.map(Math.abs), h / 2) + h * 0.35;
    const { mt, ob, rt, fr, ...look } = g.text as TextS & { rt?: unknown; fr?: unknown }, mk = (s: string): TextS => ({ ...look, s, h, ha: 1, va: 2, rot: r, p: g.at }), wide = (t: TextS) => { const b = textBox(t); return b.x1 - b.x0; }, P = world(g.at, X, Y);
    let lo = Math.min(...xs) - pad, hi = Math.max(...xs) + pad; const bars: number[] = [];
    if (x.insp.label) { const t = mk(x.insp.label), w = wide(t) + 2 * pad; bars.push(lo); more.push({ ...t, p: P(lo - w / 2, 0) }); lo -= w; }
    if (x.insp.rate) { const t = mk(x.insp.rate), w = wide(t) + 2 * pad; bars.push(hi); more.push({ ...t, p: P(hi + w / 2, 0) }); hi += w; }
    const end = x.insp.k === 1 ? v : x.insp.k === 2 ? v * 0.6 : 0;
    if (x.insp.k) {
      for (const b of bars) deco.push([P(b, -v), P(b, v)]); deco.push([P(lo, v), P(hi, v)], [P(lo, -v), P(hi, -v)]);
      if (x.insp.k === 2) deco.push([P(lo, v), P(lo - end, 0)], [P(lo - end, 0), P(lo, -v)], [P(hi, v), P(hi + end, 0)], [P(hi + end, 0), P(hi, -v)]);
      else for (const [c, s] of [[lo, -1], [hi, 1]] as const) for (let i = 0; i < 12; i++) { const at = (k: number) => { const a = -Math.PI / 2 + (Math.PI * k) / 12; return P(c + s * v * Math.cos(a), v * Math.sin(a)); }; deco.push([at(i), at(i + 1)]); }
    }
    // Đường kích thước không chạy xuyên qua khung
    const L = lo - end, H = hi + end; cut((a, b) => { const p = sub(a, g.at), q = sub(b, a); let t0 = 0, t1 = 1; for (const [s, w, m, n] of [[dot(p, X), dot(q, X), L, H], [dot(p, Y), dot(q, Y), -v, v]]) { if (Math.abs(w) < 1e-12) { if (s <= m || s >= n) return null; continue; } const [i, j] = [(m - s) / w, (n - s) / w].sort((y, z) => y - z); t0 = Math.max(t0, i); t1 = Math.min(t1, j); } return t0 < t1 ? [t0, t1] : null; });
  }
  if (x.line && (d.kind === 'linear' || d.kind === 'aligned')) {
    let best = -1, bd = Infinity; segs.forEach((s, i) => { if (s.e) return; const l = dist(s.a, s.b), u = unit(sub(s.b, s.a)), t = Math.max(0, Math.min(l, dot(sub(x.line!, s.a), u))), q = dist(add(s.a, mul(u, t)), x.line!); if (q < bd) { bd = q; best = i; } });
    if (best >= 0) {
      const s = segs[best], l = dist(s.a, s.b), u = unit(sub(s.b, s.a)), n = perp(u), t = h * 0.75, w = t / 2; // cao 1,5 lần chữ như mặc định của AutoCAD
      if (l > 2 * w) { const c = Math.max(w, Math.min(l - w, dot(sub(x.line, s.a), u))), P = world(s.a, u, n), ps = [s.a, P(c - w, 0), P(c - w / 2, t), P(c + w / 2, -t), P(c + w, 0), s.b]; segs.splice(best, 1, ...ps.slice(1).map((b, i) => ({ a: ps[i], b, e: false })).filter(q => dist(q.a, q.b) > 1e-9)); }
    }
  }
  for (const { c, r } of x.brk ?? []) {
    cut((a, b) => { const q = sub(b, a), l = dot(q, q), t = l > 1e-18 ? dot(sub(c, a), q) / l : 0, m = dist(add(a, mul(q, t)), c); if (m >= r || l < 1e-18) return null; const k = Math.sqrt((r * r - m * m) / l); return [t - k, t + k]; });
    arcs = arcs.flatMap(a => {
      const D = dist(a.c, c); if (Math.abs(D - a.r) >= r || D < 1e-9) return [a]; const half = Math.acos(Math.max(-1, Math.min(1, (D * D + a.r * a.r - r * r) / (2 * D * a.r)))), sg = a.sw < 0 ? -1 : 1, len = Math.abs(a.sw); let m = norm((ang(sub(c, a.c)) - a.a0) * sg); if (m - half > len && m + half > TAU) m -= TAU;
      const lo = m - half, hi = m + half; if (hi <= 0 || lo >= len) return [a]; return [[0, lo], [hi, len]].filter(([p, q]) => q - p > 1e-9).map(([p, q]) => ({ ...a, a0: a.a0 + sg * p, sw: sg * (q - p) }));
    });
  }
  const order = [...segs.filter(s => s.e), ...segs.filter(s => !s.e)];
  return { ...g, segs: order.map(s => [s.a, s.b]), ne: segs.filter(s => s.e).length, arcs, deco, more };
}
/** Các điểm mà những đối tượng es cắt qua đường kích thước và đường gióng của d; chỗ rơi vào mũi tên thì không ngắt, như AutoCAD. */
const inTri = (q: Pt, [a, b, c]: [Pt, Pt, Pt]) => { const T = 1e-6 * (dist(a, b) + dist(b, c)), k = Math.sign(cross(sub(b, a), sub(c, a))) || 1; return ([[a, b], [b, c], [c, a]] as const).every(([p, r]) => k * cross(sub(r, p), sub(q, p)) >= -T * dist(p, r)); };
export function crossings(g: DimGeo, es: Shape[]): Pt[] {
  const own = [...g.segs.map(([a, b]) => line(a, b)), ...g.arcs.map(arcShape)].flatMap(s => edges(s)), out: Pt[] = [];
  for (const e of es) for (const q of edges(e)) for (const p of own) for (const x of intersect(p, q)) if (!g.tris.some(t => inTri(x, t)) && !out.some(o => dist(o, x) < 1e-9 * (1 + Math.abs(x.x) + Math.abs(x.y)))) out.push(x);
  return out;
}

// ---------- Ghi và đọc trong DXF ----------
/** Phần thêm ghi thành XDATA: điểm dùng mã 1011, bán kính 1041 nên phần mềm khác dời hay co giãn kích thước thì chúng đi theo. */
export function packX(x: DimX, f: (v: number) => string, esc: (s: string) => string): (string | number)[] {
  const p = (q: Pt) => [1011, f(q.x), 1021, f(q.y), 1031, '0.0'], out: (string | number)[] = [];
  for (const b of x.brk ?? []) out.push(1000, 'BREAK', ...p(b.c), 1041, f(b.r)); if (x.line) out.push(1000, 'JOGLINE', ...p(x.line));
  if (x.insp) out.push(1000, 'INSPECT', 1070, x.insp.k, 1000, '=' + esc(x.insp.label), 1000, '=' + esc(x.insp.rate)); return out.length ? [1001, 'HERONCAD', 1000, 'DIMEXTRA', ...out] : [];
}
export function readX(c: [number, string][], uni: (s: string) => string): DimX | null {
  const i = c.findIndex((p, i) => p[0] === 1000 && p[1].trim() === 'DIMEXTRA' && c[i - 1]?.[0] === 1001 && c[i - 1][1].trim() === 'HERONCAD'); if (i < 0) return null; const x: DimX = {}, n = (k: number) => parseFloat(c[k]?.[1] ?? '');
  for (let k = i + 1; k < c.length && c[k][0] !== 1001; k++) {
    if (c[k][0] !== 1000) continue; const w = c[k][1].trim(), at = pt(n(k + 1), n(k + 2)), ok = c[k + 1]?.[0] === 1011 && Number.isFinite(at.x + at.y);
    if (w === 'BREAK' && ok && n(k + 4) > 0) (x.brk ??= []).push({ c: at, r: n(k + 4) }); else if (w === 'JOGLINE' && ok) x.line = at;
    else if (w === 'INSPECT') { const s = (j: number) => uni(c[j]?.[1] ?? '=').replace(/^=/, ''), t = n(k + 1); x.insp = { k: t === 1 || t === 2 ? t : 0, label: s(k + 2), rate: s(k + 3) }; k += 3; }
  }
  return Object.keys(x).length ? x : null;
}
export type DimE = Entity & DimS;
