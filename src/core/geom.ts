/** Hình học cơ bản: vector và bốn loại đoạn cong gốc (đoạn thẳng, cung tròn, cung elip, Bezier). */
export interface Pt { x: number; y: number }
export const TAU = Math.PI * 2;
/** Dung sai hình học theo đơn vị bản vẽ. */
export const EPS = 1e-7;

export const pt = (x: number, y: number): Pt => ({ x, y });
export const add = (a: Pt, b: Pt) => pt(a.x + b.x, a.y + b.y);
export const sub = (a: Pt, b: Pt) => pt(a.x - b.x, a.y - b.y);
export const mul = (a: Pt, k: number) => pt(a.x * k, a.y * k);
export const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
export const cross = (a: Pt, b: Pt) => a.x * b.y - a.y * b.x;
export const len = (a: Pt) => Math.hypot(a.x, a.y);
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const ang = (a: Pt) => Math.atan2(a.y, a.x);
export const polar = (c: Pt, r: number, a: number) => pt(c.x + r * Math.cos(a), c.y + r * Math.sin(a));
export const lerp = (a: Pt, b: Pt, t: number) => pt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
export const mid = (a: Pt, b: Pt) => lerp(a, b, 0.5);
export const perp = (a: Pt) => pt(-a.y, a.x);
export const unit = (a: Pt) => { const l = len(a); return l ? mul(a, 1 / l) : pt(1, 0); };
export const same = (a: Pt, b: Pt, e = 1e-6) => dist(a, b) <= e;
/** Đưa góc về [0, 2π). */
export const norm = (a: number) => { const r = ((a % TAU) + TAU) % TAU; return r >= TAU ? 0 : r; };
/** Góc quét ngược chiều kim đồng hồ từ a0 tới a1, trong (0, 2π]. */
export const sweep = (a0: number, a1: number) => { const s = norm(a1 - a0); return s < 1e-12 || TAU - s < 1e-12 ? TAU : s; };

/** o, d: điểm và hướng chính xác của đường rất dài (XLINE), để giao điểm không mất độ chính xác. */
export interface Seg { k: 's'; a: Pt; b: Pt; o?: Pt; d?: Pt }
export interface ArcP { k: 'a'; c: Pt; r: number; a0: number; sw: number }
export interface EllP { k: 'e'; c: Pt; mj: Pt; ratio: number; a0: number; sw: number }
/** Đoạn Bezier bậc bất kỳ, có thể có trọng số. */
export interface BezP { k: 'b'; c: Pt[]; w?: number[] }
export type Prim = Seg | ArcP | EllP | BezP;

type H = [number, number, number];
/** De Casteljau trong tọa độ thuần nhất: điểm, đạo hàm và hai nửa khi cắt tại s. */
function casteljau(p: BezP, s: number, halves = false) {
  let r: H[] = p.c.map((q, i) => { const w = p.w?.[i] ?? 1; return [q.x * w, q.y * w, w]; });
  const n = r.length - 1, left: H[] = [r[0]], right: H[] = [r[n]];
  let last: H[] = r;
  while (r.length > 1) {
    last = r; r = r.slice(1).map((b, i): H => { const a = last[i]; return [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s]; });
    if (halves) { left.push(r[0]); right.unshift(r[r.length - 1]); }
  }
  const [x, y, w] = r[0], q = pt(x / w, y / w), g = (i: 0 | 1 | 2) => (n ? n * (last[1][i] - last[0][i]) : 0), dw = g(2);
  return { q, d: pt((g(0) - dw * q.x) / w, (g(1) - dw * q.y) / w), left, right };
}
const unH = (h: H[], rational: boolean): BezP => ({ k: 'b', c: h.map(([x, y, w]) => pt(x / w, y / w)), ...(rational && { w: h.map(v => v[2]) }) });
/** Phần của đoạn Bezier giữa hai tham số; ngoài 0..1 thì kéo dài theo đúng đa thức. */
export function bezCut(p: BezP, s0: number, s1: number): BezP {
  if (s1 !== 1) p = unH(casteljau(p, s1, true).left, !!p.w);
  return s0 > 0 ? unH(casteljau(p, s0 / s1, true).right, !!p.w) : p;
}
export const bezDeriv = (p: BezP, s: number) => casteljau(p, s).d;

export const ellAt = (e: { c: Pt; mj: Pt; ratio: number }, t: number): Pt => {
  const c = Math.cos(t), s = Math.sin(t) * e.ratio;
  return pt(e.c.x + e.mj.x * c - e.mj.y * s, e.c.y + e.mj.y * c + e.mj.x * s);
};

export function primAt(p: Prim, s: number): Pt {
  if (p.k === 's') return lerp(p.a, p.b, s);
  if (p.k === 'a') return polar(p.c, p.r, p.a0 + p.sw * s);
  if (p.k === 'b') {
    if (p.w || p.c.length !== 4) return casteljau(p, s).q;
    const [a, b, c, d] = p.c, t = 1 - s, A = t * t * t, B = 3 * t * t * s, C = 3 * t * s * s, D = s * s * s;
    return pt(A * a.x + B * b.x + C * c.x + D * d.x, A * a.y + B * b.y + C * c.y + D * d.y);
  }
  return ellAt(p, p.a0 + p.sw * s);
}

export function primTangent(p: Prim, s: number): Pt {
  if (p.k === 's') return unit(sub(p.b, p.a));
  if (p.k === 'b') {
    const d = bezDeriv(p, s);
    if (len(d) > 1e-9) return unit(d);
    return unit(sub(primAt(p, Math.min(1, s + 1e-4)), primAt(p, Math.max(0, s - 1e-4)))); // hai điểm điều khiển trùng nhau
  }
  const t = p.a0 + p.sw * s, g = Math.sign(p.sw);
  if (p.k === 'a') return pt(-Math.sin(t) * g, Math.cos(t) * g);
  const mn = mul(perp(p.mj), p.ratio);
  return unit(mul(add(mul(p.mj, -Math.sin(t)), mul(mn, Math.cos(t))), g));
}

/** Chiều dài elip có bán trục lớn 1 từ đầu trục lớn đến góc tham số x ≤ 90°. Chia khoảng dày dần về đầu trục lớn, nơi elip dẹt cong gắt. */
function ellLen(k: number, x: number): number {
  let l = 0; const n = 24;
  for (let i = 0; i < n; i++) for (const [g, w] of [[-0.7745966692414834, 5], [0, 8], [0.7745966692414834, 5]]) { const s = (i + 0.5 + g / 2) / n, t = x * s * s; l += w * s * Math.hypot(Math.sin(t), k * Math.cos(t)); }
  return (l * x) / (9 * n);
}
export function primLen(p: Prim): number {
  if (p.k === 's') return dist(p.a, p.b);
  if (p.k === 'a') return p.r * Math.abs(p.sw);
  if (p.k === 'b') { // Gauss 3 điểm trên 16 khoảng
    let l = 0;
    for (let i = 0; i < 16; i++) for (const [x, w] of [[-0.7745966692414834, 5], [0, 8], [0.7745966692414834, 5]]) l += w * len(bezDeriv(p, (i + 0.5 + x / 2) / 16));
    return l / 288;
  }
  const H = Math.PI / 2, Q = ellLen(p.ratio, H), at = (t: number) => { const n = Math.floor(t / H), u = t - n * H; return n * Q + (n % 2 ? Q - ellLen(p.ratio, H - u) : ellLen(p.ratio, u)); };
  return len(p.mj) * Math.abs(at(p.a0 + p.sw) - at(p.a0));
}

/** Tham số s (có thể ngoài [0,1]) của điểm q nằm trên đường mang của p. */
export function primParam(p: Prim, q: Pt): number {
  if (p.k === 's') {
    const d = sub(p.b, p.a), l2 = dot(d, d);
    return l2 ? dot(sub(q, p.a), d) / l2 : 0;
  }
  if (p.k === 'b') return primNearest(p, q).s;
  let t: number;
  const v = sub(q, p.c);
  if (p.k === 'a') t = ang(v);
  else t = Math.atan2(dot(v, perp(p.mj)) / p.ratio, dot(v, p.mj));
  const w = Math.abs(p.sw);
  let d = norm((t - p.a0) * Math.sign(p.sw));
  if (d > (w + TAU) / 2) d -= TAU;
  return d / w;
}

export function primNearest(p: Prim, q: Pt): { s: number; p: Pt; d: number } {
  let s: number;
  if (p.k === 's' || p.k === 'a') s = Math.min(1, Math.max(0, primParam(p, q)));
  else {
    let bi = 0, bd = Infinity;
    const N = p.k === 'b' ? 32 : 96;
    for (let i = 0; i <= N; i++) { const d = dist(primAt(p, i / N), q); if (d < bd) { bd = d; bi = i; } }
    let lo = Math.max(0, (bi - 1) / N), hi = Math.min(1, (bi + 1) / N);
    for (let i = 0; i < 60; i++) {
      const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3;
      if (dist(primAt(p, a), q) < dist(primAt(p, b), q)) hi = b; else lo = a;
    }
    s = (lo + hi) / 2;
  }
  const n = primAt(p, s);
  return { s, p: n, d: dist(n, q) };
}

/** Tham số của q trên p nếu q thuộc p (kể cả hai đầu), ngược lại null. */
export function onPrim(p: Prim, q: Pt): number | null {
  if (p.k === 'b') { const n = primNearest(p, q); return n.d < 2e-6 ? n.s : null; }
  const s = primParam(p, q), tol = 1e-6 / Math.max(p.k === 's' ? dist(p.a, p.b) : (p.k === 'a' ? p.r : len(p.mj)) * Math.abs(p.sw), 1e-9);
  if (s < -tol || s > 1 + tol) {
    return null;
  }
  return Math.min(1, Math.max(0, s));
}

const carrier = (s: Seg): [Pt, Pt] => [s.o ?? s.a, s.d ?? sub(s.b, s.a)];
/** Hàm ẩn của đường mang: bằng 0 khi điểm nằm trên đường. */
function implicit(p: Seg | ArcP | EllP): (q: Pt) => number {
  if (p.k === 's') { const [o, d] = carrier(p), n = perp(unit(d)); return q => dot(sub(q, o), n); }
  if (p.k === 'a') return q => dist(q, p.c) - p.r;
  const a = len(p.mj), u = unit(p.mj), v = perp(u), b = a * p.ratio;
  return q => { const d = sub(q, p.c); return Math.hypot(dot(d, u) / a, dot(d, v) / b) - 1; };
}

/** Giao của Bezier với đường có hàm ẩn. */
function bezWith(b: BezP, q: Seg | ArcP | EllP): Pt[] {
  const f = implicit(q), F = (s: number) => f(primAt(b, s)), N = 64, out: Pt[] = [], z = 1e-9;
  let s0 = 0, f0 = F(0);
  if (Math.abs(f0) < z) out.push(primAt(b, 0));
  for (let i = 1; i <= N; i++) {
    const s1 = i / N, f1 = F(s1);
    if (Math.abs(f1) < z) out.push(primAt(b, s1));
    else if (Math.abs(f0) >= z && f0 * f1 < 0) {
      let lo = s0, hi = s1, fl = f0;
      for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2, fm = F(m); if (fl * fm <= 0) hi = m; else { lo = m; fl = fm; } }
      out.push(primAt(b, (lo + hi) / 2));
    }
    s0 = s1; f0 = f1;
  }
  return out;
}
/** Giao của hai Bezier: tìm trên dạng gấp khúc rồi chỉnh bằng Newton. */
function bezBez(p: BezP, q: BezP): Pt[] {
  if (!overlap(boxOf(p.c), boxOf(q.c), 1e-6)) return [];
  const N = 48, A = Array.from({ length: N + 1 }, (_, i) => primAt(p, i / N)), B = Array.from({ length: N + 1 }, (_, i) => primAt(q, i / N)), out: Pt[] = [];
  const put = (x: Pt) => { if (!out.some(o => dist(o, x) < 1e-6)) out.push(x); };
  for (const s of [0, 1]) for (const t of [0, 1]) if (dist(primAt(p, s), primAt(q, t)) < 1e-7) put(primAt(p, s));
  const bs = B.slice(1).map((b, j) => boxOf([B[j], b])), cl = (v: number) => Math.min(1, Math.max(0, v));
  for (let i = 0; i < N; i++) {
    const a = boxOf([A[i], A[i + 1]]), tol = 0.1 * dist(A[i], A[i + 1]);
    for (let j = 0; j < N; j++) {
      if (!overlap(a, bs[j], tol)) continue;
      let s = (i + 0.5) / N, t = (j + 0.5) / N;
      for (let k = 0; k < 12; k++) {
        const e = sub(primAt(q, t), primAt(p, s)), u = bezDeriv(p, s), v = bezDeriv(q, t), c = cross(u, v);
        if (Math.abs(c) < 1e-14) break;
        s = cl(s + cross(e, v) / c); t = cl(t + cross(e, u) / c);
      }
      if (dist(primAt(p, s), primAt(q, t)) < 1e-8) put(primAt(p, s));
    }
  }
  return out;
}

function carriers(p: Prim, q: Prim): Pt[] {
  if (p.k === 'b') return q.k === 'b' ? bezBez(p, q) : bezWith(p, q);
  if (q.k === 'b') return bezWith(q, p);
  if (p.k === 'e' || q.k === 'e') {
    const e = (p.k === 'e' ? p : q) as EllP, f = implicit((p.k === 'e' ? q : p) as Seg | ArcP | EllP);
    const out: Pt[] = [], N = 720, off = 0.00123;
    let t0 = off, f0 = f(ellAt(e, t0));
    for (let i = 1; i <= N; i++) {
      const t1 = off + (TAU * i) / N, f1 = f(ellAt(e, t1));
      if (f0 === 0) out.push(ellAt(e, t0));
      else if (f0 * f1 < 0) {
        let a = t0, b = t1, fa = f0;
        for (let k = 0; k < 60; k++) { const m = (a + b) / 2, fm = f(ellAt(e, m)); if (fa * fm <= 0) b = m; else { a = m; fa = fm; } }
        out.push(ellAt(e, (a + b) / 2));
      }
      t0 = t1; f0 = f1;
    }
    return out;
  }
  if (p.k === 's' && q.k === 's') {
    const [po, d] = carrier(p), [qo, e] = carrier(q), c = cross(d, e);
    if (Math.abs(c) <= 1e-12 * len(d) * len(e)) return [];
    return p.o || q.o ? [q.o && !p.o ? add(po, mul(d, cross(sub(qo, po), e) / c)) : add(qo, mul(e, cross(sub(qo, po), d) / c))] : [lerp(p.a, p.b, cross(sub(q.a, p.a), e) / c)];
  }
  if (p.k === 'a' && q.k === 'a') {
    const d = dist(p.c, q.c);
    if (d < EPS || d > p.r + q.r + EPS || d < Math.abs(p.r - q.r) - EPS) return [];
    const u = unit(sub(q.c, p.c)), a = (d * d + p.r * p.r - q.r * q.r) / (2 * d);
    const m = add(p.c, mul(u, a));
    if (Math.abs(d - p.r - q.r) <= EPS || Math.abs(d - Math.abs(p.r - q.r)) <= EPS) return [m];
    const h = Math.sqrt(Math.max(0, p.r * p.r - a * a));
    return [add(m, mul(perp(u), h)), add(m, mul(perp(u), -h))];
  }
  const s = (p.k === 's' ? p : q) as Seg, a = (p.k === 's' ? q : p) as ArcP;
  const [so, sd] = carrier(s), u = unit(sd), f = add(so, mul(u, dot(sub(a.c, so), u))), d = dist(f, a.c);
  if (d > a.r + EPS) return [];
  if (a.r - d <= EPS) return [f];
  const h = Math.sqrt(a.r * a.r - d * d);
  return [add(f, mul(u, h)), add(f, mul(u, -h))];
}

/** Giao điểm; extP/extQ = true thì kéo dài vô hạn đường tương ứng. */
export function intersect(p: Prim, q: Prim, extP = false, extQ = false): Pt[] {
  return carriers(p, q).filter(x => (extP || onPrim(p, x) !== null) && (extQ || onPrim(q, x) !== null));
}

/** Đoạn polyline có độ phình (bulge = tan(góc quét / 4)). */
export function bulgePrim(a: Pt, b: Pt, bulge: number): Seg | ArcP {
  if (Math.abs(bulge) < 1e-10 || dist(a, b) < 1e-12) return { k: 's', a, b };
  const c = add(mid(a, b), mul(perp(sub(b, a)), (1 - bulge * bulge) / (4 * bulge)));
  return { k: 'a', c, r: dist(c, a), a0: ang(sub(a, c)), sw: 4 * Math.atan(bulge) };
}

export function circle3(a: Pt, b: Pt, c: Pt): { c: Pt; r: number } | null {
  const u = sub(b, a), v = sub(c, a), d = 2 * cross(u, v);
  if (Math.abs(d) <= 1e-12 * len(u) * len(v)) return null;
  const uu = dot(u, u), vv = dot(v, v);
  const o = pt(a.x + (v.y * uu - u.y * vv) / d, a.y + (u.x * vv - v.x * uu) / d);
  return { c: o, r: dist(o, a) };
}

export interface Box { x0: number; y0: number; x1: number; y1: number }
export const boxOf = (ps: Pt[]): Box => {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const p of ps) { b.x0 = Math.min(b.x0, p.x); b.y0 = Math.min(b.y0, p.y); b.x1 = Math.max(b.x1, p.x); b.y1 = Math.max(b.y1, p.y); }
  return b;
};
export const overlap = (a: Box, b: Box, t = 0) => a.x0 <= b.x1 + t && b.x0 <= a.x1 + t && a.y0 <= b.y1 + t && b.y0 <= a.y1 + t;
/** Phần đoạn thẳng nằm trong khung, null nếu nằm ngoài. */
export function clipSeg(a: Pt, b: Pt, x: Box): [Pt, Pt] | null {
  let t0 = 0, t1 = 1;
  const d = sub(b, a);
  for (const [p, q] of [[-d.x, a.x - x.x0], [d.x, x.x1 - a.x], [-d.y, a.y - x.y0], [d.y, x.y1 - a.y]]) {
    if (p === 0) { if (q < 0) return null; } else if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p);
  }
  return t0 < t1 ? [lerp(a, b, t0), lerp(a, b, t1)] : null;
}
export const inBox = (b: Box, p: Pt) => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1;
export const boxSegs = (b: Box): Seg[] => {
  const c = [pt(b.x0, b.y0), pt(b.x1, b.y0), pt(b.x1, b.y1), pt(b.x0, b.y1)];
  return c.map((p, i) => ({ k: 's', a: p, b: c[(i + 1) % 4] }));
};
