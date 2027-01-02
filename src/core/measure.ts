/** Lệnh đo (MEASUREGEOM): góc, bán kính, khoảng cách, diện tích. Kết quả hiện tạm trên bản vẽ, không thêm đối tượng. */
import { trueArea, trueLen } from './true3';
import { netArea } from './bool';
import { tr } from './lang';
import { ArcP, Pt, add, ang, cross, dist, dot, mid, mul, norm, polar, primAt, pt, same, sub, unit } from './geom';
import { DimS, Shape, area, curveLen, dimArc, line, poly, prims } from './entities';
import { G, askOpt, askPt, deg, isPt, num } from './ask';
import { isPick, pickAs, pickOne, round, straight } from './commands2';
import type { Cmd, Command, Runner } from './runner';

const MODES: Record<string, string> = { D: tr('Khoảng cách'), R: tr('Bán kính'), A: tr('Góc'), AR: tr('Diện tích'), X: tr('Thoát') };
export function dms(a: number): string { const s = Math.round(a * 3600); return `${Math.floor(s / 3600)}°${String(Math.floor(s / 60) % 60).padStart(2, '0')}'${String(s % 60).padStart(2, '0')}"`; }
const angText = (rad: number) => `${num(rad / deg)}° (${dms(rad / deg)})`;
/** Chữ và mũi tên giữ cỡ cố định trên màn hình; px là số đơn vị bản vẽ của một pixel. */
const dim = (px: number, d: Pick<DimS, 'kind' | 'p1' | 'p2' | 'p3'> & Partial<DimS>): DimS => ({ type: 'dim', rot: 0, h: 13 * px, dec: 2, ...d });

/** Hiện cung góc giữa hai tia c→a và c→b, quét qua phía điểm m. */
function showAngle(h: Runner, c: Pt, a: Pt, b: Pt, u: Pt, sides: Shape[] = [line(c, a), line(c, b)]) {
  const reach = Math.min(dist(c, a), dist(c, b));
  h.show = px => {
    const r = Math.max(45 * px, Math.min(reach * 0.5, 160 * px)), d = dim(px, { kind: 'angular', p1: a, p2: b, p4: c, p3: add(c, mul(u, r)) });
    return dimArc(d).sw > 1e-9 ? [...sides, d] : sides;
  };
}
/** Góc không quá 180° giữa hai tia. */
function between(h: Runner, c: Pt, a: Pt, b: Pt, note: (v: number) => string) {
  const u = unit(sub(a, c)), v = unit(sub(b, c)), w = Math.atan2(Math.abs(cross(u, v)), dot(u, v)), m = add(u, v);
  showAngle(h, c, a, b, Math.hypot(m.x, m.y) > 1e-9 ? unit(m) : pt(-u.y, u.x));
  h.log(tr`Góc = ${angText(w)}${note(w)}`);
}
function* angle(h: Runner): G<void> {
  const a = yield* pickAs(h, tr('Chọn cung, đường tròn hoặc đường thẳng, Enter để chỉ đỉnh góc'), a => round(a.e, a.p) ?? straight(a), '', { opts: { V: tr('Đỉnh và hai điểm') } });
  if (!isPick(a)) {
    const c = yield* askPt(tr('Đỉnh góc'));
    if (!isPt(c)) return;
    const p = yield* askPt(tr('Điểm trên cạnh thứ nhất'), { base: c, preview: q => [line(c, q)] });
    if (!isPt(p) || same(p, c)) return;
    const q = yield* askPt(tr('Điểm trên cạnh thứ hai'), { base: c, preview: q => [line(c, p), line(c, q)] });
    if (isPt(q) && !same(q, c)) between(h, c, p, q, v => tr`, góc ngoài = ${num(360 - v / deg)}°`);
    return;
  }
  const o = round(a.e, a.p);
  if (o && a.e.type === 'circle') {
    const p = polar(o.c, o.r, ang(sub(a.p, o.c))), s = yield* askPt(tr('Điểm thứ hai của góc'), { base: o.c, preview: q => [line(o.c, p), line(o.c, q)] });
    if (isPt(s) && !same(s, o.c)) between(h, o.c, p, polar(o.c, o.r, ang(sub(s, o.c))), v => tr`, góc ngoài = ${num(360 - v / deg)}°`);
    return;
  }
  if (o) { // cung: góc ở tâm
    const g = (a.e.type === 'arc' ? prims(a.e)[0] : o) as ArcP, m = primAt(g, 0.5);
    showAngle(h, g.c, primAt(g, 0), primAt(g, 1), unit(sub(m, g.c)));
    h.log(tr`Góc ở tâm = ${angText(Math.abs(g.sw))}, bán kính = ${num(g.r)}, chiều dài cung = ${num(Math.abs(g.sw) * g.r)}`);
    return;
  }
  const l = straight(a), b = yield* pickAs(h, tr('Chọn đường thẳng thứ hai'), straight, '');
  if (!isPick(b)) return;
  const m = b.v, d1 = unit(sub(l.b, l.a)), d2 = unit(sub(m.b, m.a)), k = cross(d1, d2);
  if (Math.abs(k) < 1e-9) { h.log(tr`Hai đường song song, góc = 0°, cách nhau ${num(Math.abs(cross(d1, sub(m.a, l.a))))}`); h.show = null; return; }
  const c = add(l.a, mul(d1, cross(sub(m.a, l.a), d2) / k));
  // Lấy phía của mỗi đường mà người dùng đã bấm
  const side = (s: { a: Pt; b: Pt }, u: Pt, p: Pt) => { const far = dist(c, s.a) > dist(c, s.b) ? s.a : s.b, t = dot(sub(p, c), u); return Math.abs(t) > 1e-6 * dist(s.a, s.b) ? add(c, mul(u, Math.sign(t) * Math.max(Math.abs(t), dot(sub(far, c), u) * Math.sign(t)))) : far; };
  between(h, c, side(l, d1, a.p), side(m, d2, b.p), v => tr`, góc bù = ${num(180 - v / deg)}°`);
}
function* distance(h: Runner): G<void> {
  const a = yield* askPt(tr('Điểm thứ nhất'));
  if (!isPt(a)) return;
  const b = yield* askPt(tr('Điểm thứ hai'), { base: a, preview: q => [line(a, q)] });
  if (!isPt(b)) return;
  h.show = px => (same(a, b) ? [] : [dim(px, { kind: 'aligned', p1: a, p2: b, p3: mid(a, b) })]);
  h.log(tr`Khoảng cách = ${num(dist(a, b))}, ΔX = ${num(h.flat(sub(b, a)).x)}, ΔY = ${num(h.flat(sub(b, a)).y)}, góc = ${num(norm(ang(h.flat(sub(b, a)))) / deg)}°`);
}
function* radius(h: Runner): G<void> {
  const a = yield* pickAs(h, tr('Chọn cung hoặc đường tròn'), a => round(a.e, a.p), tr('Đối tượng không phải cung hay đường tròn.'));
  if (!isPick(a)) return;
  const o = a.v;
  const u = same(a.p, o.c) ? pt(1, 0) : unit(sub(a.p, o.c)), p = add(o.c, mul(u, o.r));
  h.show = px => [dim(px, { kind: 'radius', p1: o.c, p2: p, p3: add(p, mul(u, 30 * px)) })];
  h.log(tr`Bán kính = ${num(o.r)}, đường kính = ${num(o.r * 2)}`);
}
function* region(h: Runner): G<void> {
  const a = yield* pickOne(h, tr('Chọn hình kín, Enter để chỉ từng điểm'), { opts: { P: tr('Theo điểm') } });
  const done = (s: Shape, v: number, len: number) => { h.show = () => [s]; h.log(tr`Diện tích = ${num(v)}, chu vi = ${num(len)}`); };
  if (isPick(a)) {
    const v = trueArea(a.e as Shape);
    if (v === null) h.log(tr('Đối tượng không tạo thành vùng. Dùng J để nối các đoạn trước, hoặc đo theo điểm.'), true); else done(a.e, v, trueLen(a.e as Shape));
    return;
  }
  const ps: Pt[] = [];
  for (;;) {
    const q = yield* askPt(ps.length ? tr`Điểm tiếp theo, Enter để tính (${ps.length} điểm)` : tr('Điểm góc thứ nhất'), { base: ps.at(-1), preview: q => (ps.length ? [poly([...ps, q], true)] : []) });
    if (!isPt(q)) break;
    ps.push(q);
  }
  if (ps.length < 3) { if (ps.length) h.log(tr('Cần ít nhất 3 điểm.'), true); return; }
  const s = poly(ps, true); done(s, area(s) ?? 0, curveLen(s));
}
/** DIST: hai điểm, hoặc cộng dồn nhiều điểm (M). */
export function* distCmd(h: Runner): Cmd {
  const a = yield* askPt(tr('Điểm thứ nhất'));
  if (!isPt(a)) return;
  const b = yield* askPt(tr('Điểm thứ hai'), { base: a, opts: { M: tr('Nhiều điểm') }, preview: q => [line(a, q)] });
  if (isPt(b)) { h.log(tr`Khoảng cách = ${num(dist(a, b))}, ΔX = ${num(h.flat(sub(b, a)).x)}, ΔY = ${num(h.flat(sub(b, a)).y)}, góc = ${num(norm(ang(h.flat(sub(b, a)))) / deg)}°`); return; }
  if (!b) return;
  const ps = [a], total = () => ps.slice(1).reduce((s, p, i) => s + dist(ps[i], p), 0);
  for (;;) {
    const q = yield* askPt(tr`Điểm tiếp theo, Enter để kết thúc (tổng ${num(total())})`, { base: ps[ps.length - 1], opts: ps.length > 1 ? { U: tr('Lùi') } : undefined, preview: q => [poly([...ps, q])] });
    if (!q) break;
    if (isPt(q)) ps.push(q); else if ('opt' in q) { ps.pop(); h.last = ps[ps.length - 1]; }
  }
  h.log(tr`Tổng khoảng cách = ${num(total())} qua ${ps.length} điểm`);
}
/** AREA: chỉ các góc, chọn đối tượng (O), cộng (A) và trừ (S) dồn nhiều vùng. */
export function* areaCmd(h: Runner): Cmd {
  let sign = 0, sum = 0, obj = false;
  const shown: Shape[] = [];
  const got = (s: Shape, v: number, l: number) => {
    h.log(tr`Diện tích = ${num(v)}, chu vi = ${num(l)}`);
    if (sign) { sum += sign * v; shown.push(s); h.show = () => [...shown]; h.log(tr`Tổng diện tích = ${num(sum)}`); }
  };
  for (;;) {
    const mode = sign ? tr` (${sign > 0 ? tr('CỘNG') : tr('TRỪ')}, tổng ${num(sum)})` : '', sw = { ...(sign <= 0 && { A: tr('Cộng dồn') }), ...(sign >= 0 && { S: tr('Trừ') }) };
    if (obj) {
      const s = yield* pickOne(h, tr`Chọn hình kín${sign ? tr(', Enter để chỉ điểm') : ''}${mode}`);
      if (!isPick(s)) { obj = false; if (sign) continue; return; }
      const v = trueArea(s.e as Shape);
      if (v === null) h.log(tr('Đối tượng không tạo thành vùng. Dùng J để nối các đoạn trước.'), true); else { got(s.e, v, trueLen(s.e as Shape)); if (!sign) return; }
      continue;
    }
    const a = yield* askPt(tr`Góc thứ nhất, Enter để ${sign ? tr('kết thúc') : tr('chọn đối tượng')}${mode}`, { opts: { O: tr('Đối tượng'), ...sw } });
    if (!a) { if (sign) return; obj = true; continue; }
    if (!isPt(a)) { if ('opt' in a) { if (a.opt === 'O') obj = true; else sign = a.opt === 'A' ? 1 : -1; } continue; }
    const ps = [a];
    for (;;) {
      const q = yield* askPt(tr`Góc tiếp theo, Enter để tính (${ps.length} điểm)`, { base: ps[ps.length - 1], opts: ps.length > 1 ? { U: tr('Lùi') } : undefined, preview: q => [poly([...ps, q], true)] });
      if (!q) break;
      if (isPt(q)) ps.push(q); else if ('opt' in q) { ps.pop(); h.last = ps[ps.length - 1]; }
    }
    if (ps.length > 2) { const s = poly(ps, true); got(s, area(s) ?? 0, curveLen(s)); } else h.log(tr('Cần ít nhất 3 điểm.'), true);
    if (!sign) return;
  }
}
const RUN: Record<string, (h: Runner) => G<void>> = { D: distance, R: radius, A: angle, AR: region };
/** Đo liên tiếp; Enter đo tiếp cùng kiểu, Esc hoặc X để thoát. */
const measure = (start?: string) => function* (h: Runner): Cmd {
  let k = start ?? (yield* askOpt(tr('Đo'), MODES, 'D'));
  while (k !== 'X') {
    h.show = null;
    yield* RUN[k](h);
    k = yield* askOpt(tr('Đo tiếp'), MODES, k);
  }
};
const T = tr('Công cụ');
export const MEASURE: Command[] = [
  { name: 'MEASUREGEOM', aliases: ['MEA'], label: tr('Đo hình học'), group: T, run: measure() },
  { name: 'MEASUREANGLE', aliases: ['DOGOC'], label: tr('Đo góc'), group: T, run: measure('A') },
  { name: 'MEASURERADIUS', aliases: ['DOBK'], label: tr('Đo bán kính'), group: T, run: measure('R') },
];
