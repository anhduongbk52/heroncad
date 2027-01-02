/**
 * Phần ngoài mặt phẳng vẽ của đối tượng: cao độ Z, độ dày, đa tuyến 3D, hình nằm nghiêng.
 * HeronCAD vẽ và sửa trên hình chiếu bằng; phần này đi theo đối tượng để ghi lại đúng như trong file.
 */
import { Pt, dist, dot, norm, pt, sub } from './geom';
import { nearest, type LineS, type Entity, type PolyS, type Shape, type Vtx } from './entities';
import { type Mat, flatXf } from './ops';

export type V3 = readonly [number, number, number];
export interface Lift {
  /** Cao độ; của hình nghiêng thì tính dọc theo n. Đoạn thẳng: z ở đầu a, z1 ở đầu b. */
  z?: number; z1?: number;
  /** Độ dày, dương là về phía +Z (hoặc phía n). */
  t?: number;
  /** Đa tuyến 3D: cao độ nằm ở từng đỉnh. */
  d3?: true;
  /** Cao độ từng điểm điều khiển của spline; của kích thước thì theo thứ tự mã 30, 31, 33 tới 36. */
  zs?: readonly number[];
  /** Tỷ lệ Z của lần chèn khối, khi khác trị tuyệt đối của tỷ lệ X. */
  sz?: number;
  /** Pháp tuyến khi khác trục Z. Đoạn thẳng, điểm: hướng của độ dày. */
  n?: V3;
  /** Hình nghiêng: hình thật trong mặt phẳng của nó; hình đang thấy là hình chiếu của s. */
  s?: Shape;
}

const EPS = 1e-9, zero = (x: number | undefined) => !x || Math.abs(x) < EPS;
/** Bỏ các phần bằng 0; không còn gì thì undefined. */
export function tidy(l: Lift): Lift | undefined {
  const o: Lift = {};
  if (!zero(l.z)) o.z = l.z; if (!zero(l.z1)) o.z1 = l.z1; if (!zero(l.t)) o.t = l.t;
  if (l.d3) o.d3 = true; if (l.zs?.some(z => !zero(z))) o.zs = l.zs; if (l.sz !== undefined) o.sz = l.sz;
  if (l.s) { o.s = l.s; o.n = l.n; } else if (l.n && o.t) o.n = l.n;
  return Object.keys(o).length ? o : undefined;
}
export function withLift<T extends Shape>(e: T, l: Lift | undefined): T { const { lift, ...r } = e as Shape & { lift?: Lift }, t = l && tidy(l); return (t ? { ...r, lift: t } : r) as T; }

/** Hệ trục của mặt phẳng có pháp tuyến n, theo quy ước của AutoCAD; cột là trục X, trục Y, n. */
export type M3 = readonly [V3, V3, V3];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit3 = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export function axes(n: V3): M3 { const x = unit3(Math.abs(n[0]) < 1 / 64 && Math.abs(n[1]) < 1 / 64 ? cross3([0, 1, 0], n) : cross3([0, 0, 1], n)); return [x, unit3(cross3(n, x)), n]; }
const mulV = (m: M3, v: V3): V3 => [0, 1, 2].map(i => m[0][i] * v[0] + m[1][i] * v[1] + m[2][i] * v[2]) as unknown as V3;
/** Đổi điểm trong mặt phẳng n ở cao độ z ra tọa độ bản vẽ, và ngược lại. */
export const toWorld = (n: V3, p: Pt, z = 0): V3 => mulV(axes(n), [p.x, p.y, z]);
export const toPlane = (n: V3, v: V3): V3 => { const f = axes(n); return [dot3(f[0], v), dot3(f[1], v), dot3(f[2], v)]; };
export const isUp = (n: V3) => Math.hypot(n[0], n[1]) < EPS && n[2] > 0;

/** Hai đường thẳng cùng nằm trong một mặt phẳng dốc: các trục của mặt phẳng đó và phép xoay ngược về nó. null: chéo nhau hay cùng trên một đường. */
export function plane2(a: LineS & { lift?: Lift }, b: LineS & { lift?: Lift }): { to: M3; back: M3 } | null {
  const v = (e: typeof a): [V3, V3] => { const z = e.lift?.z ?? 0; return [[e.a.x, e.a.y, z], [e.b.x - e.a.x, e.b.y - e.a.y, (e.lift?.z1 ?? 0) - z]]; }, [p, d] = v(a), [q, g] = v(b), w: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; let c = cross3(unit3(d), unit3(g)); if (Math.hypot(...c) < 1e-9) c = cross3(unit3(d), w);
  if (Math.hypot(...c) < 1e-9) return null; let n = unit3(c); if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
  if (Math.abs(dot3(n, w)) > 1e-6) return null;
  const f = axes(n); return { back: f, to: [0, 1, 2].map(i => [f[0][i], f[1][i], f[2][i]]) as unknown as M3 };
}

/** Hình chiếu bằng của s nằm trong mặt phẳng n ở cao độ z. */
function project(s: Shape, n: V3, z: number): Shape {
  const f = axes(n), m: Mat = { a: f[0][0], b: f[0][1], c: f[1][0], d: f[1][1], e: n[0] * z, f: n[1] * z }, e = flatXf(s, m), edge = Math.abs(n[2]) < 0.05;
  // Nhìn gần như từ cạnh thì hình chiếu dẹt: chữ, khối giữ cỡ thật để còn thấy và bấm chọn được
  if (e.type === 'text' && s.type === 'text') return { ...e, h: s.h, rot: edge ? norm(Math.atan2(m.b, m.a)) : e.rot };
  if (e.type === 'insert' && s.type === 'insert') return edge ? { ...e, sx: s.sx, sy: s.sy, rot: norm(Math.atan2(m.b, m.a)) } : e;
  if (e.type === 'hatch' && edge) return { ...e, lines: [] };
  return e;
}
/** Những trường chỉ hình dạng; phần còn lại (nội dung chữ, khối nào) luôn lấy từ đối tượng đang có. */
const GEO: Partial<Record<Shape['type'], string[]>> = { text: ['p', 'h', 'rot', 'ha', 'va'], insert: ['p', 'sx', 'sy', 'rot'], hatch: ['loops', 'lines', 'scale', 'angle'] };
const geoOf = (s: Shape) => { const k = GEO[s.type], o: Record<string, unknown> = {}; if (k) for (const f of k) o[f] = (s as unknown as Record<string, unknown>)[f]; return o; };
/** Hình nghiêng e như khi nằm phẳng trong mặt phẳng của nó, kèm cao độ dọc pháp tuyến. */
export function flatOf(e: Shape): Shape {
  const l = e.lift; if (!l?.s) return e;
  const up: Lift = { z: l.z, t: l.t, sz: l.sz }; if (l.s.type === e.type && GEO[e.type]) return withLift({ ...e, ...geoOf(l.s) } as Shape, up);
  const { type, lift, ...own } = e as unknown as Record<string, unknown>; for (const k of ['c', 'r', 'mj', 'ratio', 'a0', 'a1', 'v', 'closed']) delete own[k];
  return withLift({ ...own, ...l.s } as unknown as Shape, up);
}

/** Sửa hình thật của e trong mặt phẳng nghiêng của nó, rồi chiếu lại. */
export function inPlane<T extends Shape>(e: T, f: (s: Shape) => Shape): T { const l = e.lift; if (!l?.s || !l.n) return f(e) as T; const s = withLift(f(flatOf(e)), undefined); return withLift(project(s, l.n, l.z ?? 0), { ...l, s }) as T; }

/** Phép đồng dạng trong không gian: v → r·v + o. r không đồng dạng thì hình nghiêng chỉ còn hình chiếu. */
export function xf3<T extends Shape>(e: T, r: M3, o: V3 = [0, 0, 0]): T {
  const at = (p: Pt, z = 0): V3 => { const v = mulV(r, [p.x, p.y, z]); return [v[0] + o[0], v[1] + o[1], v[2] + o[2]]; }, xy = (v: V3) => pt(v[0], v[1]);
  const k = Math.hypot(...r[0]), l = e.lift ?? {}, n0: V3 = l.n ?? [0, 0, 1], same = r.every(c => Math.abs(Math.hypot(...c) - k) < 1e-9 * k) && Math.abs(dot3(r[0], r[1])) + Math.abs(dot3(r[0], r[2])) + Math.abs(dot3(r[1], r[2])) < 1e-9 * k * k;
  const s = e as Shape, thick = (): Lift => { if (!l.t) return {}; const d = mulV(r, n0), g = Math.hypot(...d), n = unit3(d); return Math.hypot(n[0], n[1]) < EPS ? { t: l.t * g * Math.sign(n[2]) } : { t: l.t * g, n }; };
  const done = (x: Shape, y: Lift) => withLift((x.type === 'insert' && s.type === 'insert' && s.att ? { ...x, att: s.att.map(a => xf3(a, r, o)) } : x) as T, y); // thuộc tính có mặt phẳng riêng, đi theo đúng phép biến đổi trong không gian
  switch (s.type) {
    case 'line': { const a = at(s.a, l.z), b = at(s.b, l.z1); return done({ ...s, a: xy(a), b: xy(b) }, { z: a[2], z1: b[2], ...thick() }); }
    case 'point': { const p = at(s.p, l.z); return done({ ...s, p: xy(p) }, { z: p[2], ...thick() }); }
    case 'spline': { const c = s.c.map((p, i) => at(p, l.zs ? l.zs[i] : l.z)); return done({ ...s, c: c.map(xy), fit: undefined }, { zs: c.map(v => v[2]) }); }
    case 'poly': if (l.d3) return done({ ...s, v: s.v.map(q => { const v = at(q, q.z); return { ...q, x: v[0], y: v[1], z: v[2] }; }) }, { d3: true });
  }
  const flat2: Mat = { a: r[0][0], b: r[0][1], c: r[1][0], d: r[1][1], e: o[0] + r[2][0] * (l.z ?? 0), f: o[1] + r[2][1] * (l.z ?? 0) };
  if (!same || !['circle', 'arc', 'ellipse', 'poly', 'text', 'insert', 'hatch'].includes(s.type) || (s.type === 'insert' && (s.def.tab || s.def.tol))) return done(flatXf(s, flat2), {});
  const f = axes(n0), up = unit3(mulV(r, n0)), src = flatOf(s), sz = src.lift?.sz;
  // Ma trận từ mặt phẳng cũ sang mặt phẳng mới
  const g = axes(up), c0 = mulV(r, f[0]), c1 = mulV(r, f[1]), A: Mat = { a: dot3(g[0], c0), b: dot3(g[1], c0), c: dot3(g[0], c1), d: dot3(g[1], c1), e: dot3(g[0], o), f: dot3(g[1], o) };
  const z = k * (l.z ?? 0) + dot3(up, o), t = l.t && l.t * k, zk = sz !== undefined ? { sz: sz * k } : {}, { lift: _, ...own } = flatXf(withLift(src, undefined), A) as Shape & { lift?: Lift };
  if (Math.hypot(up[0], up[1]) < EPS) return done(up[2] > 0 ? own as Shape : flatXf(own as Shape, { a: -1, b: 0, c: 0, d: 1, e: 0, f: 0 }), { z: z * up[2], t: t && t * up[2], ...zk });
  return done(project(own as Shape, up, z), { z, t, n: up, s: own as Shape, ...zk });
}

/** Phần ngoài mặt phẳng của e sau phép biến đổi phẳng m (có thể kèm tỷ lệ và độ dời theo Z); out là hình chiếu đã tính. */
export function liftXf(e: Shape, out: Shape, m: Mat): Shape {
  const l = e.lift ?? {}, sz = m.sz ?? 1, dz = m.dz ?? 0, z = (v: number | undefined) => (v ?? 0) * sz + dz;
  if (l.s || l.n) return xf3(e, [[m.a, m.b, 0], [m.c, m.d, 0], [0, 0, sz]], [m.e, m.f, dz]);
  if (out.type === 'dim') return withLift(out, { zs: (l.zs ?? [0, 0, 0, 0, 0, 0]).map(z) });
  if (out.type === 'poly' && l.d3 && e.type === 'poly') return withLift({ ...out, v: out.v.map((q, i) => ({ ...q, z: z(e.v[i]?.z) })) }, l);
  return withLift(out, { ...l, z: z(l.z), ...(out.type === 'line' && { z1: z(l.z1) }), ...(l.t && { t: l.t * sz }), ...(l.zs && { zs: l.zs.map(z), z: undefined }), ...(l.sz !== undefined && { sz: l.sz * sz }) });
}

/** Cao độ duy nhất của e; null nếu nó dốc, nghiêng hay là đa tuyến 3D. */
export const levelOf = (e: Shape): number | null => { const l = e.lift; if (!l) return 0; if (l.s || l.zs || l.d3) return null; const z = l.z ?? 0; return e.type === 'line' && Math.abs(z - (l.z1 ?? 0)) > EPS ? null : z; };
const lineZ = (e: Extract<Shape, { type: 'line' }>, p: Pt) => { const d = sub(e.b, e.a), q = dot(d, d), z = e.lift?.z ?? 0, w = e.lift?.z1 ?? 0; return q < 1e-300 ? z : z + (w - z) * (dot(sub(p, e.a), d) / q); };
const polyZ = (e: PolyS, p: Pt) => { const h = nearest(e, p); if (!h) return 0; const n = e.v.length, i = Math.min(Math.floor(h.u), e.closed ? n - 1 : n - 2), a = e.v[i].z ?? 0; return a + ((e.v[(i + 1) % n].z ?? 0) - a) * (h.u - i); };
/** Hình mới x lấy từ một phần của e: mang theo cao độ và độ dày, chỗ dốc thì tính tại đúng vị trí. null: không mang theo được. */
export function carry<T extends Shape>(e: Shape, x: T): T | null {
  const l = e.lift, s = x as Shape; if (!l) return x; if (l.zs && e.type === 'dim' && s.type === 'dim') return withLift(x, l); if (l.s || l.zs) return null;
  if (l.d3) return e.type === 'poly' && s.type === 'poly' && !s.v.some(q => q.b) ? withLift({ ...s, v: s.v.map(q => ({ ...q, z: polyZ(e, q) })) } as Shape as T, { d3: true }) : null;
  const t = { t: l.t, n: l.n }; if (l.n && s.type !== 'line') return null;
  if (e.type === 'line' && s.type === 'line') return withLift(x, { ...t, z: lineZ(e, s.a), z1: lineZ(e, s.b) });
  const z = levelOf(e); if (z === null) return null;
  return withLift(x, { ...t, z, ...(s.type === 'line' && { z1: z }) });
}
/** Như carry, mất thì trả hình phẳng. */
export const along = <T extends Shape>(e: Shape, x: T): T => carry(e, x) ?? withLift(x, undefined);
/** Kéo dài đoạn cuối của đa tuyến 3D: đỉnh bị dời lên theo độ dốc của đoạn đó. */
export function grown(e: PolyS & { lift?: Lift }, x: PolyS): PolyS {
  if (!e.lift?.d3) return x; const n = e.v.length, z = (i: number, j: number) => { const a = e.v[j], b = e.v[i], L = dist(a, b); return L < EPS ? b.z ?? 0 : (a.z ?? 0) + (((b.z ?? 0) - (a.z ?? 0)) * dist(a, x.v[i])) / L; };
  return { ...x, v: x.v.map((q, i): Vtx => (i === 0 ? { ...q, z: z(0, 1) } : i === n - 1 ? { ...q, z: z(n - 1, n - 2) } : q)) };
}

const close = (a: unknown, b: unknown): boolean => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-7 * (1 + Math.abs(a)) : Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((v, i) => close(v, b[i])) : a && b && typeof a === 'object' && typeof b === 'object' ? ['x', 'y', 'b'].every(k => close((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) : a === b);
const fits = (e: Shape) => { const l = e.lift!, p = project(flatXf(withLift(flatOf(e), undefined), { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), l.n!, l.z ?? 0); return p.type === e.type && (GEO[e.type] ?? ['c', 'mj', 'ratio', 'a0', 'a1', 'v']).filter(k => k !== 'lines').every(k => close((p as unknown as Record<string, unknown>)[k], (e as unknown as Record<string, unknown>)[k])); };
/** Hai hình có cùng hình dạng và chỗ đặt trên mặt bằng. */
export const alike = (a: Shape, b: Shape) => a.type === b.type && (GEO[a.type] ?? ['a', 'b', 'p', 'u', 'c', 'r', 'mj', 'ratio', 'a0', 'a1', 'v']).every(k => close((a as unknown as Record<string, unknown>)[k], (b as unknown as Record<string, unknown>)[k]));
/** Trước khi cất vào bản vẽ. old: đối tượng bị thay. lost: phần ngoài mặt phẳng không còn khớp với hình mới nên đã bỏ. */
export function settle(s: Shape, old?: Entity): { s: Shape; lost: boolean } {
  let lost = false;
  if (old?.lift && !s.lift) { const c = carry(old as Shape, s); if (c) s = c; else lost = true; }
  const l = s.lift; if (!l) return { s, lost };
  if (l.s && !fits(s)) return { s: withLift(s, undefined), lost: true };
  if (l.zs && s.type !== 'dim' && (s.type !== 'spline' || s.c.length !== l.zs.length)) return { s: withLift(s, undefined), lost: true };
  if (l.d3 && s.type === 'poly') {
    if (s.v.some(q => q.b || q.w0 || q.w1)) return { s: withLift({ ...s, v: s.v.map(({ z, ...q }) => q) }, undefined), lost: true };
    if (s.v.some(q => q.z === undefined)) { const v = s.v, n = v.length, near = (i: number, d: number) => { let L = 0; for (let j = i; j >= 0 && j < n; j += d) { if (v[j].z !== undefined) return { z: v[j].z!, L }; if (v[j + d]) L += dist(v[j], v[j + d]); } return null; }; s = { ...s, v: v.map((q, i) => { if (q.z !== undefined) return q; const a = near(i, -1), b = near(i, 1); return { ...q, z: a && b ? a.z + ((b.z - a.z) * a.L) / (a.L + b.L || 1) : (a ?? b)?.z ?? 0 }; }) }; }
  }
  return { s, lost };
}
/** Khối có phần nào ngoài mặt phẳng không. */
const deep = new WeakMap<object, boolean>();
export const solidDef = (d: { ents: readonly Entity[] }): boolean => { let v = deep.get(d); if (v === undefined) { deep.set(d, false); deep.set(d, (v = d.ents.some(e => !!e.lift || (e.type === 'insert' && solidDef(e.def))))); } return v; };
