/** Công cụ cho bản vẽ kỹ thuật: đánh số chi tiết, ký hiệu cắt lìa, chữ theo đường, thống kê khối, tiếp tuyến, đặc trưng tiết diện. */
import { nameOf } from './blocks';
import { tr } from './lang';
import { Pt, TAU, add, ang, bulgePrim, cross, dist, intersect, mid, mul, norm, perp, polar, primAt, primLen, primNearest, pt, same, sub, unit } from './geom';
import { DimS, Entity, PolyS, Shape, TextS, Vtx, area, curveLen, edges, isClosed, line, metrics, nearest, poly, prims, styled } from './entities';
import * as O from './ops';
import { G, askNum, askOpt, askPt, circle, isPt, num, others, rect, select, strip, swap, askDist } from './ask';
import { atLength, isPick, pickOne, round } from './commands2';
import { fieldsOf, tableCmd, updateFields } from './table';
import { generated } from './clip';
import { flatten, inside, mkHatch } from './hatch';
import { buildRegions } from './region';
import type { Cmd, Command, Runner } from './runner';

function* askFree(msg: string): G<string | null> { const a = yield { kind: 'text', msg, free: true }; return a && 'text' in a ? a.text : null; }
function* askText(msg: string, def?: string): G<string | null> { const a = yield { kind: 'text', msg, def }; return a && 'text' in a ? a.text : null; }
const label = (p: Pt, s: string, h: number): Shape => ({ type: 'text', p, h, rot: 0, s, ha: 1, va: 2 });
const arrow = (a: Pt, b: Pt, z: number): Shape => { const u = unit(sub(b, a)), n = mul(perp(u), z / 6), q = add(a, mul(u, z)); return mkHatch([poly([a, add(q, n), sub(q, n)], true).v], 'SOLID', 1, 0); };

// ---------- Đánh số ----------
const bal = { next: 1, step: 1, ring: true, lead: true, pre: '' };
function* cNumber(h: Runner): Cmd {
  const done: { ids: number[]; n: number }[] = [];
  bal.next = (yield* askNum(tr('Số bắt đầu'), bal.next, Number.isInteger))!;
  for (;;) {
    const z = h.mem.textH, s = `${bal.pre}${bal.next}`, r = Math.max(z * 1.3, metrics.width(s, z, styled(h.doc.textStyle)) / 2 + z * 0.5);
    const mark = (c: Pt) => [...(bal.ring ? [circle(c, r)] : []), label(c, s, z)];
    const opts = { L: bal.lead ? tr('Bỏ đường dẫn') : tr('Có đường dẫn'), C: bal.ring ? tr('Bỏ vòng tròn') : tr('Có vòng tròn'), H: tr('Cỡ chữ'), P: tr('Tiền tố'), B: tr('Bước nhảy'), ...(done.length && { U: tr('Lùi') }) };
    const a = yield* askPt(bal.lead ? tr`Số ${s}: điểm mũi tên chỉ vào, Enter để kết thúc` : tr`Vị trí số ${s}, Enter để kết thúc`, { opts, preview: q => (bal.lead ? [] : mark(q)) });
    if (!a) return;
    if (!isPt(a)) {
      if (!('opt' in a)) continue;
      if (a.opt === 'L') bal.lead = !bal.lead; else if (a.opt === 'C') bal.ring = !bal.ring;
      else if (a.opt === 'H') h.mem.textH = (yield* askDist(h, tr('Chiều cao chữ'), z, v => v > 0))!;
      else if (a.opt === 'B') bal.step = (yield* askNum(tr('Bước nhảy'), bal.step, v => Number.isInteger(v) && v !== 0))!;
      else if (a.opt === 'P') bal.pre = ((yield* askText(tr('Tiền tố, để trống nếu không dùng'), '')) ?? '').trim();
      else { const l = done.pop()!; h.doc.remove(l.ids); bal.next = l.n; }
      continue;
    }
    const all = (q: Pt): Shape[] => { if (!bal.lead) return mark(a); const d = dist(a, q), gap = bal.ring ? r : r * 0.9; return [...mark(q), ...(d > gap + z ? [arrow(a, q, z), line(a, add(q, mul(unit(sub(a, q)), gap)))] : [])]; };
    const q = bal.lead ? yield* askPt(tr`Vị trí số ${s}`, { base: a, preview: all }) : a;
    if (!isPt(q)) return;
    done.push({ ids: all(q).map(e => h.doc.add(e)), n: bal.next }); bal.next += bal.step;
  }
}

// ---------- Ký hiệu ----------
let breakSize = 0;
/** Đường cắt lìa: đoạn thẳng có nét gãy ở giữa, vượt ra hai đầu một chút. */
export function breakLine(a: Pt, b: Pt, z: number): PolyS {
  const u = unit(sub(b, a)), n = mul(perp(u), z), m = mid(a, b), at = (k: number, s = 0) => add(add(m, mul(u, k * z)), mul(n, s));
  return poly([add(a, mul(u, -z / 2)), at(-0.5), at(-0.25, 1), at(0.25, -1), at(0.5), add(b, mul(u, z / 2))]);
}
function* cBreakLine(h: Runner): Cmd {
  const z = () => breakSize || h.mem.textH;
  let a: Pt;
  for (;;) {
    const q = yield* askPt(tr`Điểm đầu (cỡ ký hiệu ${num(z())})`, { opts: { S: tr('Cỡ ký hiệu') } });
    if (!q) return;
    if (isPt(q)) { a = q; break; }
    breakSize = (yield* askDist(h, tr('Cỡ ký hiệu'), z(), v => v > 0))!;
  }
  const b = yield* askPt(tr('Điểm cuối'), { base: a, preview: q => (same(a, q) ? [] : [breakLine(a, q, z())]) });
  if (isPt(b) && !same(a, b)) { if (dist(a, b) <= z()) throw new O.OpError(tr('Hai điểm quá gần so với cỡ ký hiệu. Dùng S để giảm cỡ.')); h.doc.add(breakLine(a, b, z())); }
}
/** Chữ chạy theo đường, căn giữa tại điểm gần q; đường thẳng cho một dòng chữ, đường cong cho từng ký tự. */
export function textAlong(e: Shape, q: Pt, s: string, h: number, st: ReturnType<typeof styled> = {}): TextS[] {
  const hit = nearest(e, q), L = curveLen(e);
  if (!hit || !L) throw new O.OpError(tr('Đối tượng này không đặt chữ theo được.'));
  const chars = [...s], w = chars.map(c => metrics.width(c, h, st) * (st.wf ?? 1)), W = w.reduce((a, b) => a + b, 0);
  if (W > L) throw new O.OpError(tr`Chữ dài ${num(W)}, đường chỉ dài ${num(L)}. Hãy giảm cỡ chữ.`);
  const ps = prims(e), i = Math.min(ps.length - 1, Math.floor(hit.u)), closed = isClosed(e);
  let c = ps.slice(0, i).reduce((a, p) => a + primLen(p), 0) + primLen(ps[i]) * (hit.u - i);
  if (!closed) c = Math.max(W / 2, Math.min(L - W / 2, c));
  const at = (x: number) => atLength(e, closed ? ((x % L) + L) % L : x), g = at(c), back = g.t.x < -1e-9 || (Math.abs(g.t.x) < 1e-9 && g.t.y < 0), dir = back ? -1 : 1;
  // Chữ nằm phía điểm bấm; phía dưới đường thì hạ xuống để không đè nét
  const up = mul(perp(unit(g.t)), dir), low = dist(q, hit.p) > 1e-9 && (q.x - hit.p.x) * up.x + (q.y - hit.p.y) * up.y < 0, off = low ? -h * 1.35 : h * 0.35;
  const put = (x: number, str: string): TextS => { const { p, t } = at(x), u = mul(unit(t), dir), n = perp(u); return { type: 'text', p: add(p, mul(n, off)), h, rot: norm(ang(u)), s: str, ha: 1, va: 0, ...st }; };
  if (e.type === 'line' || (e.type === 'poly' && ps[i].k === 's' && Math.abs(at(c - W / 2).t.x * g.t.y - at(c - W / 2).t.y * g.t.x) + Math.abs(at(c + W / 2).t.x * g.t.y - at(c + W / 2).t.y * g.t.x) < 1e-6)) return [put(c, s)];
  let x = c - (dir * W) / 2;
  return chars.flatMap((ch, k) => { const m = x + (dir * w[k]) / 2; x += dir * w[k]; return ch.trim() ? [put(m, ch)] : []; });
}
function* cTextAlong(h: Runner): Cmd {
  const s = (yield* askFree(tr('Nội dung chữ')))?.trim();
  if (!s) return;
  h.mem.textH = (yield* askDist(h, tr('Chiều cao chữ'), h.mem.textH, v => v > 0))!;
  const mk = (e: Shape, p: Pt) => textAlong(e, p, s, h.mem.textH, styled(h.doc.textStyle));
  const a = yield* pickOne(h, tr('Chọn đường, bấm chỗ đặt giữa chữ (phía trên hoặc phía dưới đường)'), { preview: (id, p) => { try { return mk(h.doc.get(id)!, p); } catch { return []; } } });
  if (isPick(a)) mk(a.e as Shape, a.p).forEach(t => h.doc.add(t));
}

// ---------- Tiếp tuyến, cắt, khe hở ----------
type Ring = { c: Pt; r: number };
/** Các đoạn tiếp xúc hai đường tròn; bán kính 0 nghĩa là điểm. */
export function tangents(a: Ring, b: Ring): [Pt, Pt][] {
  const d = dist(a.c, b.c), t = ang(sub(b.c, a.c)), out: [Pt, Pt][] = [];
  if (d < 1e-9) return out;
  for (const k of a.r && b.r ? [1, -1] : [1]) {
    const c = (a.r - k * b.r) / d;
    if (Math.abs(c) > 1) continue;
    for (const s of Math.abs(c) > 1 - 1e-12 ? [1] : [1, -1]) { const u = polar(pt(0, 0), 1, t + s * Math.acos(c)), p = add(a.c, mul(u, a.r)), q = add(b.c, mul(u, k * b.r)); if (!same(p, q)) out.push([p, q]); }
  }
  return out;
}
function* cTangent(h: Runner): Cmd {
  const one = function* (msg: string): G<(Ring & { at: Pt }) | null> {
    const a = yield* pickOne(h, msg, { opts: { P: tr('Từ một điểm') } });
    if (isPick(a)) { const o = round(a.e, a.p); if (!o) throw new O.OpError(tr('Đối tượng không phải đường tròn hay cung.')); return { c: o.c, r: o.r, at: a.p }; }
    if (!a) return null;
    const p = yield* askPt(tr('Điểm mà tiếp tuyến đi qua'));
    return isPt(p) ? { c: p, r: 0, at: p } : null;
  };
  const a = yield* one(tr('Chọn đường tròn thứ nhất, gần chỗ tiếp xúc'));
  if (!a) return;
  const b = yield* one(tr('Chọn đường tròn thứ hai, gần chỗ tiếp xúc'));
  if (!b) return;
  const l = tangents(a, b).sort((x, y) => dist(x[0], a.at) + dist(x[1], b.at) - dist(y[0], a.at) - dist(y[1], b.at))[0];
  if (!l) throw new O.OpError(tr('Không có tiếp tuyến chung.'));
  h.doc.add(line(l[0], l[1])); h.log(tr`Tiếp tuyến dài ${num(dist(l[0], l[1]))}.`);
}
/** Giữ đoạn được bấm, cắt hoặc kéo cả hai đầu tới nét gần nhất. */
export function autoTrim(e: Shape, q: Pt, near: Shape[], all: Shape[]): Shape | null {
  const t = O.trimAt(e, q, near);
  if (isClosed(e)) return t?.cut ?? null;
  let r: Shape = t?.cut ?? e;
  const p = prims(r), ends = p.length ? [primAt(p[0], 0), primAt(p[p.length - 1], 1)] : [], hits = near.flatMap(edges), n = p.length;
  ends.forEach((x, i) => { if (!hits.some(k => primNearest(k, x).d < 1e-6)) r = O.extendTo(r, primAt(i ? p[n - 1] : p[0], i ? 0.999 : 0.001), all) ?? r; });
  return r === e ? null : r;
}
function* cAutoTrim(h: Runner): Cmd {
  const go = (e: Entity, p: Pt) => autoTrim(e as Shape, p, others(h, e), h.doc.visible().filter(o => o.id !== e.id));
  for (;;) {
    const a = yield* pickOne(h, tr('Chọn đoạn cần giữ, hai đầu sẽ khớp tới nét gần nhất, Enter để kết thúc'), { preview: (id, p) => { const r = go(h.doc.get(id)!, p); return r ? [r] : []; } });
    if (!isPick(a)) return;
    const r = go(a.e, a.p);
    if (r) h.doc.replace(a.e.id, r); else h.log(tr('Không có nét nào để khớp tới.'), true);
  }
}
let gapW = 5;
function* cGap(h: Runner): Cmd {
  const cut = (e: Shape, q: Pt) => {
    const L = curveLen(e), hit = nearest(e, q);
    if (!hit || !L || e.type === 'xline') throw new O.OpError(tr('Đối tượng này không tạo khe hở được.'));
    if (gapW >= L) throw new O.OpError(tr('Khe hở dài hơn cả đường.'));
    const ps = prims(e), i = Math.min(ps.length - 1, Math.floor(hit.u)), c = ps.slice(0, i).reduce((a, p) => a + primLen(p), 0) + primLen(ps[i]) * (hit.u - i), w = (x: number) => (isClosed(e) ? ((x % L) + L) % L : Math.max(0, Math.min(L, x)));
    return O.breakAt(e, atLength(e, w(c - gapW / 2)).p, atLength(e, w(c + gapW / 2)).p);
  };
  for (;;) {
    const a = yield* pickOne(h, tr`Bấm giữa khe hở trên đường (rộng ${num(gapW)}), Enter để kết thúc`, { opts: { W: tr('Bề rộng') }, preview: (id, p) => { try { return cut(h.doc.get(id)!, p); } catch { return []; } } });
    if (!a) return;
    if (!isPick(a)) { gapW = (yield* askDist(h, tr('Bề rộng khe hở'), gapW, v => v > 0))!; continue; }
    try { swap(h, a.e, cut(a.e as Shape, a.p)); } catch (x) { if (!(x instanceof O.OpError)) throw x; h.log(x.message, true); }
  }
}
function* cBox(h: Runner): Cmd {
  const es = yield* select(h), b = O.boundsOf(es as Shape[]);
  if (!b) return;
  const m = (yield* askDist(h, tr('Khoảng hở quanh đối tượng'), 0, v => v >= 0))!;
  h.doc.add(rect(pt(b.x0 - m, b.y0 - m), pt(b.x1 + m, b.y1 + m)));
  h.log(tr`Kích thước bao ${num(b.x1 - b.x0)} × ${num(b.y1 - b.y0)}.`);
}

// ---------- Đo và thống kê ----------
/** Khoảng cách ngắn nhất giữa hai đường: lấy mẫu rồi chiếu qua lại. */
export function gapOf(a: Shape, b: Shape): [Pt, Pt] | null {
  const A = edges(a), B = edges(b);
  if (!A.length || !B.length) return null;
  for (const p of A) for (const q of B) { const x = intersect(p, q)[0]; if (x) return [x, x]; }
  const to = (ps: typeof A, q: Pt) => ps.reduce<{ p: Pt; d: number }>((m, p) => { const n = primNearest(p, q); return n.d < m.d ? n : m; }, { p: q, d: Infinity });
  const seeds = [...A.flatMap(p => Array.from({ length: 25 }, (_, i) => primAt(p, i / 24))), ...B.flatMap(p => Array.from({ length: 25 }, (_, i) => to(A, primAt(p, i / 24)).p))].map(p => ({ p, ...{ d: to(B, p).d } })).sort((x, y) => x.d - y.d).slice(0, 6);
  let best: [Pt, Pt] | null = null;
  for (const s of seeds) { let p = s.p, q = to(B, p).p; for (let i = 0; i < 200; i++) { const n = to(A, q).p, m = to(B, n).p, stop = dist(n, p) < 1e-10; p = n; q = m; if (stop) break; } if (!best || dist(p, q) < dist(...best)) best = [p, q]; }
  return best;
}
function* cGapDist(h: Runner): Cmd {
  for (;;) {
    const a = yield* pickOne(h, tr('Chọn đối tượng thứ nhất, Enter để kết thúc'));
    if (!isPick(a)) return;
    const b = yield* pickOne(h, tr('Chọn đối tượng thứ hai'), { opts: { P: tr('Tới một điểm') } });
    if (!b) return;
    let r: [Pt, Pt] | null;
    if (isPick(b)) r = gapOf(a.e as Shape, b.e as Shape);
    else { const q = yield* askPt(tr('Điểm')); if (!isPt(q)) return; const n = edges(a.e as Shape).map(p => primNearest(p, q)).sort((x, y) => x.d - y.d)[0]; r = n ? [n.p, q] : null; }
    if (!r) { h.log(tr('Đối tượng này không đo được khoảng cách.'), true); continue; }
    const [p, q] = r;
    h.show = px => (same(p, q) ? [] : [{ type: 'dim', kind: 'aligned', p1: p, p2: q, p3: mid(p, q), rot: 0, h: 13 * px, dec: 2 } as DimS]);
    h.log(same(p, q) ? tr('Hai đối tượng chạm nhau, khoảng cách = 0') : tr`Khoảng cách ngắn nhất = ${num(dist(p, q))}, ΔX = ${num(h.flat(sub(q, p)).x)}, ΔY = ${num(h.flat(sub(q, p)).y)}`);
  }
}
export interface Section { A: number; c: Pt; ix: number; iy: number; ixy: number; per: number }
/** Đặc trưng của tiết diện; vòng nằm trong vòng khác được tính là lỗ. Mô men quán tính lấy với trục qua trọng tâm. */
export function section(ls: Vtx[][]): Section {
  const fine = ls.map(v => v.flatMap((p, i): Pt[] => { const g = bulgePrim(p, v[(i + 1) % v.length], p.b); if (g.k === 's') return [pt(p.x, p.y)]; const n = Math.ceil(Math.abs(g.sw) / 0.0005); return Array.from({ length: n }, (_, j) => primAt(g, j / n)); }));
  const o = fine[0][0], flat = ls.map(v => [flatten(v)]);
  let A = 0, X = 0, Y = 0, xx = 0, yy = 0, xy = 0;
  fine.forEach((f, i) => {
    const depth = flat.filter((l, j) => j !== i && inside(l, f[0])).length % 2 ? -1 : 1;
    let a = 0, x = 0, y = 0, ix = 0, iy = 0, ip = 0;
    f.forEach((p0, k) => { const p = sub(p0, o), q = sub(f[(k + 1) % f.length], o), c = cross(p, q); a += c / 2; x += (c * (p.x + q.x)) / 6; y += (c * (p.y + q.y)) / 6; ix += (c * (p.y * p.y + p.y * q.y + q.y * q.y)) / 12; iy += (c * (p.x * p.x + p.x * q.x + q.x * q.x)) / 12; ip += (c * (p.x * q.y + 2 * p.x * p.y + 2 * q.x * q.y + q.x * p.y)) / 24; });
    const s = Math.sign(a) * depth;
    A += s * a; X += s * x; Y += s * y; xx += s * ix; yy += s * iy; xy += s * ip;
  });
  const c = pt(X / A, Y / A);
  return { A, c: add(c, o), ix: xx - A * c.y * c.y, iy: yy - A * c.x * c.x, ixy: xy - A * c.x * c.y, per: ls.reduce((s, v) => s + curveLen({ type: 'poly', closed: true, v } as PolyS), 0) };
}
function* cMassProp(h: Runner): Cmd {
  const es = (yield* select(h, tr('Chọn biên tiết diện (vòng nằm trong là lỗ), Enter để tính'))).filter(e => isClosed(e as Shape));
  if (!es.length) throw new O.OpError(tr('Chưa chọn hình kín nào. Dùng J để nối các đoạn trước.'));
  const s = section(es.map(e => (e.type === 'poly' ? e.v : buildRegions(edges(e as Shape)).find(l => l.area > 0)!.v))), g = (v: number) => (Math.abs(v) >= 1e7 ? v.toExponential(5) : num(v));
  h.log(tr`Diện tích = ${g(s.A)}, chu vi = ${num(s.per)}`);
  h.log(tr`Trọng tâm = ${num(s.c.x)}, ${num(s.c.y)}`);
  h.log(tr`Mô men quán tính qua trọng tâm: Ix = ${g(s.ix)}, Iy = ${g(s.iy)}, Ixy = ${g(Math.abs(s.ixy) < 1e-9 * (s.ix + s.iy) ? 0 : s.ixy)}`);
  h.log(tr`Bán kính quán tính: rx = ${num(Math.sqrt(s.ix / s.A))}, ry = ${num(Math.sqrt(s.iy / s.A))}`);
  if ((yield* askOpt(tr('Đánh dấu trọng tâm trên bản vẽ?'), { Y: tr('Có'), N: tr('Không') }, 'N')) === 'Y') h.doc.add({ type: 'point', p: s.c });
}
/** Đếm khối theo tên và giá trị thuộc tính, rồi đặt thành bảng. */
function* cBlockList(h: Runner): Cmd {
  const use = (es: Entity[]) => es.flatMap(e => (e.type === 'insert' && !generated(e.def) && !/^BANG_ACAD_\d+$/i.test(e.def.name) ? [e] : [])), sel = [...h.sel].flatMap(i => h.doc.get(i) ?? []), ins = use(sel.length ? sel : h.doc.visible());
  if (!ins.length) throw new O.OpError(tr('Không có khối nào để thống kê.'));
  const by = new Map<string, number>();
  for (const e of ins) by.set(nameOf(e.def), (by.get(nameOf(e.def)) ?? 0) + 1);
  const rows = [...by].sort((a, b) => a[0].localeCompare(b[0], 'vi', { numeric: true })).map(([k, n], i) => [String(i + 1), k, String(n)]);
  h.log(tr`${by.size} loại khối, ${ins.length} khối${sel.length ? tr(' trong phần chọn') : tr(' trên các layer đang hiện')}.`);
  h.sel.clear();
  yield* tableCmd(h, { title: tr('THỐNG KÊ KHỐI'), h: h.mem.textH, cols: [{ w: null, al: 1 }, { w: null, al: 0 }, { w: null, al: 1 }], rows: [['STT', tr('Tên khối'), tr('Số lượng')], ...rows] });
}

const D = tr('Vẽ'), M = tr('Hiệu chỉnh'), T = tr('Công cụ'), K = tr('Kích thước');
function* cUpdateField(h: Runner): Cmd {
  const es = h.sel.size ? [...h.sel].map(i => h.doc.get(i)!).filter(Boolean) : yield* select(h, tr('Chọn đối tượng có trường, gõ ALL để chọn hết'));
  if (!es.length) return;
  if (!es.some(e => fieldsOf(e).length)) return h.log(tr('Không có trường nào trong các đối tượng đã chọn.'), true);
  const r = updateFields(h.doc, false, es);
  h.log(tr`Đã tính lại ${r.found} trường, ${r.changed} đối tượng thay đổi.`);
}
export const MORE5: Command[] = [
  { name: 'UPDATEFIELD', aliases: [], label: tr('Cập nhật trường'), group: T, run: cUpdateField },
  { name: 'NUMBER', aliases: ['DANHSO', 'COUNTER', 'BALLOON'], label: tr('Đánh số chi tiết'), group: K, run: cNumber },
  { name: 'BREAKLINE', aliases: ['CATLIA'], label: tr('Ký hiệu cắt lìa'), group: D, run: cBreakLine },
  { name: 'TEXTALONG', aliases: ['ARCTEXT', 'CHUTHEODUONG'], label: tr('Chữ theo đường'), group: D, run: cTextAlong },
  { name: 'LINETAN', aliases: ['TIEPTUYEN'], label: tr('Tiếp tuyến'), group: D, run: cTangent },
  { name: 'AUTOTRIM', aliases: ['AX', 'KHOPDAU'], label: tr('Khớp hai đầu'), group: M, run: cAutoTrim },
  { name: 'BREAKGAP', aliases: ['KHEHO'], label: tr('Tạo khe hở'), group: M, run: cGap },
  { name: 'BOUNDINGBOX', aliases: ['KHUNGBAO'], label: tr('Khung bao'), group: D, run: cBox },
  { name: 'DISTOBJ', aliases: ['DOKHE'], label: tr('Đo khe hở'), group: T, run: cGapDist },
  { name: 'MASSPROP', aliases: ['TIETDIEN'], label: tr('Đặc trưng tiết diện'), group: T, run: cMassProp },
  { name: 'BLOCKLIST', aliases: ['BCOUNT', 'THONGKE', 'COUNT'], label: tr('Thống kê khối'), group: T, run: cBlockList },
];
