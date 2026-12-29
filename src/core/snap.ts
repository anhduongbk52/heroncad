/** Bắt điểm đối tượng. */
import { tr } from './lang';
import { ArcP, Prim, Pt, Seg, pt, norm, same, dist, sub, add, mul, unit, polar, ang, primAt, primNearest, intersect, onPrim, overlap, len, dot, cross, primTangent, TAU } from './geom';
import { expand } from './blocks';
import { Entity, flat, Shape, centroid, edges, isClosed, prims, bbox, dimGeo } from './entities';

export type SnapMode = 'end' | 'mid' | 'cen' | 'gce' | 'node' | 'quad' | 'int' | 'ext' | 'ins' | 'per' | 'tan' | 'near' | 'app' | 'par';
/** Các kiểu bắt điểm theo thứ tự và tên gõ của AutoCAD; bit là giá trị trong biến OSMODE. */
export const SNAP_MODES: { id: SnapMode; name: string; word: string; bit: number; hint: string }[] = [
  { id: 'end', name: tr('Điểm cuối', 'snap'), word: 'END', bit: 1, hint: tr('Đầu mút đoạn thẳng, cung, đỉnh đa tuyến') },
  { id: 'mid', name: tr('Trung điểm'), word: 'MID', bit: 2, hint: tr('Giữa đoạn thẳng, cung, cạnh đa tuyến') },
  { id: 'cen', name: tr('Tâm'), word: 'CEN', bit: 4, hint: tr('Tâm đường tròn, cung, elip') },
  { id: 'gce', name: tr('Trọng tâm hình kín'), word: 'GCE', bit: 1024, hint: tr('Trọng tâm đa tuyến kín và spline kín') },
  { id: 'node', name: tr('Điểm nút'), word: 'NOD', bit: 8, hint: tr('Đối tượng điểm, gốc kích thước, điểm đi qua của spline') },
  { id: 'quad', name: tr('Điểm 1/4'), word: 'QUA', bit: 16, hint: tr('Bốn điểm 0°, 90°, 180°, 270° của đường tròn, elip') },
  { id: 'int', name: tr('Giao điểm'), word: 'INT', bit: 32, hint: tr('Chỗ hai đường cắt nhau') },
  { id: 'ext', name: tr('Kéo dài', 'snap'), word: 'EXT', bit: 4096, hint: tr('Dừng con trỏ ở đầu mút tới khi hiện dấu cộng, rồi đi theo phương kéo dài; gõ số để lấy khoảng cách từ đầu mút') },
  { id: 'ins', name: tr('Điểm chèn'), word: 'INS', bit: 64, hint: tr('Điểm chèn của khối và chữ') },
  { id: 'per', name: tr('Vuông góc'), word: 'PER', bit: 128, hint: tr('Chân đường vuông góc hạ từ điểm trước') },
  { id: 'tan', name: tr('Tiếp tuyến'), word: 'TAN', bit: 256, hint: tr('Điểm tiếp xúc kẻ từ điểm trước') },
  { id: 'near', name: tr('Gần nhất'), word: 'NEA', bit: 512, hint: tr('Điểm bất kỳ trên đường, gần con trỏ nhất') },
  { id: 'app', name: tr('Giao kéo dài'), word: 'APP', bit: 2048, hint: tr('Chỗ hai đường sẽ cắt nhau nếu kéo dài') },
  { id: 'par', name: tr('Song song', 'snap'), word: 'PAR', bit: 8192, hint: tr('Dừng con trỏ trên một đoạn thẳng, rồi kéo từ điểm trước theo hướng song song với nó') },
];
export const SNAP_NAMES = Object.fromEntries(SNAP_MODES.map(m => [m.id, m.name])) as Record<SnapMode, string>;
/** OSMODE mặc định của AutoCAD: 4133. */
export const DEFAULT_MODES: SnapMode[] = ['end', 'cen', 'int', 'ext'];
export const toOsmode = (ms: ReadonlySet<SnapMode>, on: boolean) => SNAP_MODES.reduce((s, m) => s + (ms.has(m.id) ? m.bit : 0), on ? 0 : 16384);
export const fromOsmode = (v: number): SnapMode[] => SNAP_MODES.filter(m => v & m.bit).map(m => m.id);
/** guides: đường gióng cần vẽ kèm; along: điểm cách đầu mút một khoảng, khi đang bắt theo phương kéo dài. */
export interface Snap { p: Pt; mode: SnapMode; /** Dò từ điểm đã ghi nhận: khoảng cách và góc tính từ điểm đó. */ from?: { d: number; a: number }[]; guides?: Prim[]; along?: (d: number) => Pt }

export function findSnap(ents: Shape[], q: Pt, tol: number, modes: ReadonlySet<SnapMode>, base?: Pt): Snap | null {
  const here = (e: Shape) => overlap(bbox(e), { x0: q.x, y0: q.y, x1: q.x, y1: q.y }, tol), near: Shape[] = [];
  for (const e of ents) if (e.type !== 'hatch' && here(e)) { near.push(e); if (e.type === 'insert' || e.type === 'leader') near.push(...flat([e as Entity]).filter(c => c.type !== 'hatch' && here(c))); }
  let best: Snap | null = null, bd = tol;
  const put = (p: Pt, mode: SnapMode) => { const d = dist(p, q); if (modes.has(mode) && d <= bd && (d < bd - 1e-12 || !best)) { best = { p, mode }; bd = d; } };
  let hover: Snap | null = null;
  // Tâm cũng bắt được khi con trỏ ở gần tâm, dù khung bao không chứa con trỏ
  const hit: Shape[] = [];
  for (const e of near) {
    if (e.type === 'point') { put(e.p, 'node'); continue; }
    if (e.type === 'leader') continue;
    if (e.type === 'text' || e.type === 'insert') { put(e.p, 'ins'); continue; }
    if (e.type === 'dim') { for (const p of [e.p1, e.p2, e.p4]) if (p) put(p, 'node'); for (const [a, b] of dimGeo(e).segs) { put(a, 'end'); put(b, 'end'); } continue; }
    let touched = false;
    const ps = prims(e), loop = isClosed(e);
    for (const [i, p] of ps.entries()) {
      const round = p.k === 'a' || p.k === 'e';
      if (round) put(p.c, 'cen');
      const n = primNearest(p, q);
      if (n.d > tol) continue;
      touched = true;
      if (e.type === 'xline') { if (e.ray) put(e.p, 'end'); else put(e.p, 'mid'); }
      const full = round && Math.abs(p.sw) >= TAU - 1e-12;
      if (p.k === 'b') { // chỉ hai đầu thật của đường cong, không tính chỗ nối các đoạn
        if (!loop && !i) put(primAt(p, 0), 'end');
        if (!loop && i === ps.length - 1) put(primAt(p, 1), 'end');
      } else if (!full && e.type !== 'xline') { put(primAt(p, 0), 'end'); put(primAt(p, 1), 'end'); put(primAt(p, 0.5), 'mid'); }
      if (round) {
        if (modes.has('cen')) hover = { p: p.c, mode: 'cen' };
        for (let i = 0; i < 4; i++) {
          const t = (i * Math.PI) / 2, x = p.k === 'a' ? polar(p.c, p.r, t) : primAt({ ...p, a0: t }, 0);
          if (onPrim(p, x) !== null) put(x, 'quad');
        }
      }
      if (base) {
        if (p.k === 's') { const o = p.o ?? p.a, d = p.d ?? sub(p.b, p.a), l = len(d); if (l) put(add(o, mul(d, ((base.x - o.x) * d.x + (base.y - o.y) * d.y) / (l * l))), 'per'); }
        else if (p.k === 'a') {
          const u = unit(sub(base, p.c)), l = dist(base, p.c);
          if (l > 1e-9) for (const g of [1, -1]) { const x = add(p.c, mul(u, p.r * g)); if (onPrim(p, x) !== null) put(x, 'per'); }
          if (l > p.r) for (const g of [1, -1]) { const x = polar(p.c, p.r, ang(u) + g * Math.acos(p.r / l)); if (onPrim(p, x) !== null) put(x, 'tan'); }
        } else for (const [mode, f] of [['per', dot], ['tan', cross]] as const) { // elip và spline: dò đổi dấu
          const F = (s: number) => f(primTangent(p, s), sub(primAt(p, s), base)), N = 48;
          let f0 = F(0);
          for (let k = 1; k <= N; k++) {
            const f1 = F(k / N);
            if (f0 * f1 < 0) { let lo = (k - 1) / N, hi = k / N; for (let j = 0; j < 45; j++) { const m = (lo + hi) / 2; if (F(m) * f0 > 0) lo = m; else hi = m; } put(primAt(p, lo), mode); }
            f0 = f1;
          }
        }
      }
    }
    if (e.type === 'spline') e.fit?.forEach(p => put(p, 'node'));
    if (modes.has('gce')) { const g = centroid(e); if (g) { put(g, 'gce'); if (touched) hover = { p: g, mode: 'gce' }; } }
    if (touched) hit.push(e);
  }
  if (modes.has('int')) {
    const ps = hit.slice(0, 40).flatMap(e => prims(e).filter(p => primNearest(p, q).d <= tol));
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) for (const x of intersect(ps[i], ps[j])) put(x, 'int');
  }
  if (modes.has('app')) { // các đường mang đi sát con trỏ
    const ps: Prim[] = [];
    for (const e of ents) if (e.type !== 'hatch') for (const p of edges(e)) if (ps.length < 60 && carried(p, q) <= tol) ps.push(p);
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) for (const x of intersect(ps[i], ps[j], true, true)) if (onPrim(ps[i], x) === null || onPrim(ps[j], x) === null) put(x, 'app');
  }
  if (best) return best;
  if (hover) return hover;
  if (modes.has('near')) for (const e of hit) for (const p of prims(e)) { const n = primNearest(p, q); if (n.d <= bd) { bd = n.d; best = { p: n.p, mode: 'near' }; } }
  return best;
}

/** Khoảng cách từ q tới đường mang của p (kéo dài vô hạn). */
function carried(p: Prim, q: Pt): number {
  if (p.k === 's') { const u = unit(p.d ?? sub(p.b, p.a)); return Math.abs(cross(sub(q, p.o ?? p.a), u)); }
  return p.k === 'a' ? Math.abs(dist(q, p.c) - p.r) : Infinity;
}

type Line = Seg | ArcP;
interface End { p: Pt; prim: Line; out: 1 | -1 }
/** Bắt theo phương kéo dài và song song: cần ghi nhận đối tượng trước bằng cách dừng con trỏ trên nó. */
export class Tracker {
  ends: End[] = [];
  lines: Seg[] = [];
  /** Điểm bắt đã ghi nhận để dò ngang, đứng và theo góc (OTRACK). */
  points: Pt[] = [];
  /** Điểm vừa ghi nhận hoặc bỏ; phải rời khỏi nó rồi dừng lại lần nữa mới đổi. */
  private held: Pt | null = null;
  clear() { this.ends = []; this.lines = []; this.points = []; this.held = null; }
  /** Con trỏ đang bắt vào điểm p (null: không bắt điểm nào). */
  leave(p: Pt | null) { if (this.held && !(p && same(p, this.held, 1e-9))) this.held = null; }
  /** Dừng trên điểm bắt p: ghi nhận, dừng lần nữa thì bỏ. Giữ 7 điểm gần nhất như AutoCAD. */
  mark(p: Pt): boolean {
    if (this.held && same(p, this.held, 1e-9)) return false;
    this.held = p; const rest = this.points.filter(x => !same(x, p, 1e-9));
    this.points = rest.length < this.points.length ? rest : [...rest, p].slice(-7); return true;
  }
  /**
   * Dò từ các điểm đã ghi nhận. angles: các góc dò (radian, trong nửa vòng); base: các đường qua điểm trước, khi dò góc hoặc khóa vuông góc đang bật.
   * only: chỉ nhận giao điểm của hai đường dò.
   */
  align(q: Pt, tol: number, angles: number[], base?: { p: Pt; angles: number[] }, ext = false, only = false): Snap | null {
    interface Way { p: Pt; u: Pt; own: boolean }
    const ways: Way[] = [], see = (p: Pt, as: number[], own: boolean) => {
      if (dist(p, q) <= tol) return; let best: Way | null = null, bd = tol;
      for (const a of as) { const u = polar(pt(0, 0), 1, a), d = Math.abs(cross(sub(q, p), u)); if (d <= bd) { bd = d; best = { p, u, own }; } }
      if (best) ways.push(best);
    };
    if (!this.points.length) return null;
    for (const p of this.points) see(p, angles, true);
    if (!ways.length) return null;
    if (base) see(base.p, base.angles, false);
    if (ext) for (const e of this.ends) if (e.prim.k === 's' && this.beyond(e, q) > tol) see(e.p, [ang(sub(e.prim.b, e.prim.a))], false);
    const from = (w: Way, x: Pt) => ({ d: dist(w.p, x), a: norm(ang(sub(x, w.p))) }), guide = (w: Way, x: Pt): Prim => ({ k: 's', a: w.p, b: x });
    let best: Snap | null = null, bd = tol;
    for (let i = 0; i < ways.length; i++) for (let j = i + 1; j < ways.length; j++) {
      const a = ways[i], b = ways[j], k = cross(a.u, b.u); if (Math.abs(k) < 1e-6 || !(a.own || b.own)) continue;
      const x = add(a.p, mul(a.u, cross(sub(b.p, a.p), b.u) / k)), d = dist(x, q);
      if (d <= bd && dist(x, a.p) > 1e-9 && dist(x, b.p) > 1e-9) { bd = d; best = { p: x, mode: 'ext', guides: [guide(a, x), guide(b, x)], from: [from(a, x), from(b, x)] }; }
    }
    if (best || only) return best;
    for (const w of ways) {
      if (!w.own) continue; const s = dot(sub(q, w.p), w.u), x = add(w.p, mul(w.u, s)), d = dist(x, q);
      if (d < bd || !best) { bd = d; best = { p: x, mode: 'ext', guides: [guide(w, x)], from: [from(w, x)], along: v => add(w.p, mul(w.u, Math.sign(s) * v)) }; }
    }
    return best;
  }
  /** Ghi nhận đầu mút hoặc đoạn thẳng dưới con trỏ. Trả về true nếu có thay đổi. */
  acquire(ents: Shape[], q: Pt, tol: number, modes: ReadonlySet<SnapMode>): boolean {
    let done = false;
    for (const e of ents) {
      if (e.type === 'hatch' || e.type === 'xline' || !overlap(bbox(e), { x0: q.x, y0: q.y, x1: q.x, y1: q.y }, tol)) continue;
      for (const p of edges(e)) {
        if (p.k !== 's' && p.k !== 'a') continue;
        if (p.k === 'a' ? Math.abs(p.sw) >= TAU - 1e-12 : dist(p.a, p.b) < 1e-9) continue;
        let near = false;
        for (const s of [0, 1]) {
          const x = primAt(p, s);
          if (dist(x, q) > tol) continue;
          near = true;
          if (!modes.has('ext') || this.ends.some(o => same(o.p, x, 1e-9) && o.prim.k === p.k && same(primTangent(o.prim, o.out > 0 ? 1 : 0), primTangent(p, s), 1e-9))) continue;
          this.ends = [...this.ends, { p: x, prim: p, out: (s ? 1 : -1) as 1 | -1 }].slice(-6); done = true;
        }
        if (!near && p.k === 's' && modes.has('par') && primNearest(p, q).d <= tol && !this.lines.includes(p)) {
          const u = unit(sub(p.b, p.a));
          this.lines = [...this.lines.filter(l => Math.abs(cross(unit(sub(l.b, l.a)), u)) > 1e-9), p].slice(-3); done = true;
        }
      }
    }
    return done;
  }
  /** Khoảng đi từ đầu mút tới x theo phương kéo dài; âm nếu x không nằm phía ngoài. */
  private beyond(e: End, x: Pt): number {
    if (e.prim.k === 's') return dot(sub(x, e.p), mul(primTangent(e.prim, 0), e.out));
    const { c, r, sw } = e.prim, g = Math.sign(sw) * e.out, d = norm((ang(sub(x, c)) - ang(sub(e.p, c))) * g);
    return d < TAU - Math.abs(sw) ? d * r : -1;
  }
  private at(e: End, d: number): Pt {
    if (e.prim.k === 's') return add(e.p, mul(primTangent(e.prim, 0), e.out * d));
    return polar(e.prim.c, e.prim.r, ang(sub(e.p, e.prim.c)) + (Math.sign(e.prim.sw) * e.out * d) / e.prim.r);
  }
  private guide(e: End, d: number): Prim {
    if (e.prim.k === 's') return { k: 's', a: e.p, b: this.at(e, d) };
    return { k: 'a', c: e.prim.c, r: e.prim.r, a0: ang(sub(e.p, e.prim.c)), sw: (Math.sign(e.prim.sw) * e.out * d) / e.prim.r };
  }
  snap(ents: Shape[], q: Pt, tol: number, modes: ReadonlySet<SnapMode>, base?: Pt): Snap | null {
    let best: Snap | null = null, bd = tol;
    if (modes.has('ext')) {
      const on = this.ends.map(e => ({ e, d: this.beyond(e, q) })).filter(o => o.d > 1e-9 && dist(this.at(o.e, o.d), q) <= tol);
      // Giao của hai phương kéo dài, hoặc của phương kéo dài với đường có sẵn
      const near = on.length ? ents.filter(e => e.type !== 'hatch' && overlap(bbox(e), { x0: q.x, y0: q.y, x1: q.x, y1: q.y }, tol)).flatMap(edges).filter(p => primNearest(p, q).d <= tol) : [];
      const meet = (x: Pt, es: End[]) => { const d = dist(x, q); if (d <= bd && es.every(e => this.beyond(e, x) > 1e-9)) { bd = d; best = { p: x, mode: 'ext', guides: es.map(e => this.guide(e, this.beyond(e, x))) }; } };
      on.forEach(({ e }, i) => { for (const { e: f } of on.slice(i + 1)) for (const x of intersect(e.prim, f.prim, true, true)) meet(x, [e, f]); for (const p of near) for (const x of intersect(e.prim, p, true)) meet(x, [e]); });
      if (best) return best;
      for (const { e, d } of on) { const p = this.at(e, d), k = dist(p, q); if (k <= bd) { bd = k; best = { p, mode: 'ext', guides: [this.guide(e, d)], along: v => this.at(e, v) }; } }
      if (best) return best;
    }
    if (base && modes.has('par') && dist(base, q) > tol) for (const l of this.lines) {
      const u = unit(sub(l.b, l.a)), p = add(base, mul(u, dot(sub(q, base), u))), k = dist(p, q);
      if (Math.abs(cross(sub(l.a, base), u)) > 1e-9 && k <= bd) { bd = k; best = { p, mode: 'par', guides: [{ k: 's', a: base, b: p }] }; }
    }
    return best;
  }
}
