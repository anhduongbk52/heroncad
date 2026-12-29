/** Các lệnh bổ sung ngoài AutoCAD: ghép hình, cắt theo khung, chia đoạn, chọn chuỗi nét, căn hàng, sửa đỉnh. */
import { cropOf, imgUv } from './image';
import { sizeLead } from './leader';
import { tr } from './lang';
import { Prim, Pt, TAU, add, ang, boxOf, bulgePrim, cross, dist, dot, inBox, intersect, mul, norm, onPrim, perp, polar, primAt, primTangent, pt, same, sub, unit } from './geom';
import { Entity, PolyS, Shape, Vtx, area, bbox, curveLen, edges, isClosed, line, nearest, poly, prims, uTol } from './entities';
import { wid, widAt } from './width';
import * as O from './ops';
import { G, askNum, askOpt, askPt, clone, deg, isPt, moved, num, rect, select, strip, swap } from './ask';
import { atLength, isPick, pickOne } from './commands2';
import { flatten, inside } from './hatch';
import { buildRegions, regionAt } from './region';
import type { Cmd, Command, Runner } from './runner';

const closedPoly = (v: Vtx[]): PolyS => ({ type: 'poly', closed: true, v });

// ---------- Ghép hình ----------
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
/** Các vòng kín của một đối tượng, null nếu đối tượng không kín. */
function loopsOf(e: Shape): Vtx[][] | null {
  if (e.type === 'poly') return e.closed || same(e.v[0], e.v[e.v.length - 1], 1e-5) ? [e.v] : null;
  if (!isClosed(e)) return null;
  const r = buildRegions(edges(e)).find(l => l.area > 0);
  return r ? [r.v] : null;
}
const boolCmd = (op: BoolOp) => function* (h: Runner): Cmd {
  const ask = function* (msg: string, not: Entity[] = []): G<Entity[]> {
    const es = (yield* select(h, msg)).filter(e => !not.includes(e)), ok = es.filter(e => loopsOf(e as Shape));
    h.sel.clear();
    if (ok.length < es.length) h.log(tr`Bỏ qua ${es.length - ok.length} đối tượng không kín. Dùng J để nối trước.`, true);
    return ok;
  };
  const two = op === 'not', a = yield* ask(two ? tr('Chọn hình được giữ lại, Enter để tiếp tục') : tr('Chọn các hình kín, Enter để tiếp tục'));
  if (!a.length) return;
  const b = two ? yield* ask(tr('Chọn hình cần trừ đi, Enter để tiếp tục'), a) : [];
  if (two ? !b.length : a.length < 2) throw new O.OpError(tr('Cần ít nhất hai hình kín.'));
  const ls = (es: Entity[]) => es.map(e => loopsOf(e as Shape)!), res = two ? combine(ls(a), ls(b), op) : op === 'or' ? combine(ls(a), [], op)
    : ls(a).slice(1).reduce((r, l) => combine([r], [l], op), ls(a)[0]);
  if (!res.length) throw new O.OpError(op === 'and' ? tr('Các hình không có phần chung.') : tr('Kết quả rỗng, giữ nguyên các hình cũ.'));
  h.doc.remove([...a, ...b].map(e => e.id));
  res.forEach(v => h.doc.add(closedPoly(v), strip(a[0])));
  const S = res.map(v => ({ v, s: signed(v) })), holes = S.filter(x => x.s < 0).length;
  h.log(tr`Đã ghép thành ${res.length - holes} hình${holes ? tr` và ${holes} lỗ` : ''}, diện tích = ${num(S.reduce((t, x) => t + x.s, 0))}.`);
};
const signed = (v: Vtx[]) => { const f = flatten(v), s = f.reduce((t, p, i) => t + cross(p, f[(i + 1) % f.length]), 0); return Math.sign(s) * (area(closedPoly(v)) ?? 0); };

// ---------- Vẽ ----------
function* cStar(h: Runner): Cmd {
  const n = yield* askNum(tr('Số cánh'), 5, v => Number.isInteger(v) && v >= 3 && v <= 512);
  if (!n) return;
  const c = yield* askPt(tr('Tâm hình sao'));
  if (!isPt(c)) return;
  const mk = (R: number, a: number, r: number) => poly(Array.from({ length: 2 * n }, (_, i) => polar(c, i % 2 ? r : R, a + (i * Math.PI) / n)), true);
  const p = yield* askPt(tr('Đỉnh cánh'), { base: c, num: true, preview: q => (same(c, q) ? [] : [mk(dist(c, q), ang(sub(q, c)), dist(c, q) / 2)]) });
  const R = isPt(p) ? dist(c, p) : p && 'num' in p ? p.num : 0, a = isPt(p) ? ang(sub(p, c)) : Math.PI / 2;
  if (R <= 0) return;
  const q = yield* askPt(tr('Bán kính trong, Enter để lấy một nửa'), { base: c, num: true, preview: q => (same(c, q) ? [] : [mk(R, a, dist(c, q))]) });
  const r = isPt(q) ? dist(c, q) : q && 'num' in q ? q.num : R / 2;
  if (r > 0) h.doc.add(mk(R, a, r));
}

// ---------- Hiệu chỉnh ----------
/** Phần của e nằm trong khung; null nếu loại này không cắt được. */
export function clipTo(e: Shape, a: Pt, b: Pt): Shape[] | null {
  const box = boxOf([a, b]), eb = bbox(e);
  if (eb.x0 >= box.x0 && eb.x1 <= box.x1 && eb.y0 >= box.y0 && eb.y1 <= box.y1) return [e];
  if (e.type === 'hatch') { const l = combine([e.loops], [[rect(pt(box.x0, box.y0), pt(box.x1, box.y1)).v]], 'and'); return l.length ? [{ ...e, loops: l }] : []; }
  if (e.type === 'wipe') return combine([[rect(a, b).v]], [[poly(e.v, true).v]], 'and').map(v => ({ ...e, v: v.map(p => pt(p.x, p.y)) }));
  if (e.type === 'image') return combine([[poly([box.x0, box.x1].flatMap((x, i) => (i ? [pt(x, box.y1), pt(x, box.y0)] : [pt(x, box.y0), pt(x, box.y1)])).map(q => imgUv(e, q)), true).v]], [[poly(cropOf(e), true).v]], 'and').map(v => ({ ...e, clip: v.map(p => pt(p.x, p.y)), uncut: undefined }));
  if (e.type === 'point') return [];
  const ps = prims(e);
  if (!ps.length) return O_in(e, a, b) ? null : [];
  const frame = prims(rect(a, b)), n = ps.length, us: number[] = [];
  ps.forEach((p: Prim, i) => { for (const f of frame) for (const x of intersect(p, f)) { const s = onPrim(p, x); if (s !== null) us.push(i + s); } });
  const cuts = [...new Set([0, ...us, n])].sort((x, y) => x - y).filter((u, i, l) => !i || u - l[i - 1] > uTol(e)), at = (u: number) => { const i = Math.min(n - 1, Math.floor(u)); return primAt(ps[i], u - i); };
  const parts = cuts.slice(1).map((u, i) => [cuts[i], u]).filter(([u, v]) => inBox(box, at((u + v) / 2))), out: [number, number][] = [];
  for (const [u, v] of parts) { const l = out[out.length - 1]; if (l && l[1] === u) l[1] = v; else out.push([u, v]); }
  if (isClosed(e) && out.length > 1 && out[0][0] === 0 && out[out.length - 1][1] === cuts[cuts.length - 1]) { out[0][0] = out.pop()![0]; }
  if (isClosed(e) && out.length === 1 && out[0][0] === 0 && out[0][1] === n) return [e];
  return out.map(([u, v]) => O.subCurve(e, u, v));
}
const O_in = (e: Shape, a: Pt, b: Pt) => { const x = bbox(e), y = boxOf([a, b]); return x.x0 <= y.x1 && y.x0 <= x.x1 && x.y0 <= y.y1 && y.y0 <= x.y1; };
function* cClip(h: Runner): Cmd {
  const es = yield* select(h, tr('Chọn đối tượng cần cắt gọn, Enter để tiếp tục'));
  if (!es.length) return;
  const a = yield* askPt(tr('Góc thứ nhất của khung giữ lại'));
  if (!isPt(a)) return;
  const b = yield* askPt(tr('Góc đối diện'), { rect: a, preview: q => [rect(a, q)] });
  if (!isPt(b) || a.x === b.x || a.y === b.y) return;
  let whole = 0;
  for (const e of es) { const r = clipTo(e as Shape, a, b); if (!r) whole++; else if (r[0] !== e) swap(h, e, r); }
  h.sel.clear();
  if (whole) h.log(tr`${whole} chữ, kích thước hoặc khối nằm vắt qua khung được giữ nguyên. Dùng X để phân rã khối trước khi cắt.`);
}
function* cSplit(h: Runner): Cmd {
  const a = yield* pickOne(h, tr('Chọn đường cần chia thành các đoạn rời'));
  if (!isPick(a)) return;
  const e = a.e as Shape, L = curveLen(e);
  if (!L) throw new O.OpError(tr('Đối tượng này không chia được.'));
  const n = yield* askNum(tr('Số đoạn'), 2, v => Number.isInteger(v) && v >= 2 && v <= 10000);
  if (!n) return;
  const N = prims(e).length, us = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? 0 : i === n ? N : nearest(e, atLength(e, (L * i) / n).p)!.u));
  swap(h, a.e, us.slice(1).map((u, i) => O.subCurve(e, us[i], u)));
  h.log(tr`Đã chia thành ${n} đoạn, mỗi đoạn dài ${num(L / n)}.`);
}
function* cMoveRotate(h: Runner): Cmd {
  const es = yield* select(h);
  if (!es.length) return;
  const a = yield* askPt(tr('Điểm gốc'));
  if (!isPt(a)) return;
  const b = yield* askPt(tr('Điểm đến'), { base: a, preview: q => moved(es, O.translate(sub(q, a))) });
  if (!isPt(b)) return;
  const to = (t: number) => O.compose(O.rotation(b, t), O.translate(sub(b, a)));
  let copy = false;
  for (;;) {
    const r = yield* askPt(tr('Góc xoay (độ), Enter là 0'), { base: b, num: true, turn: true, opts: copy ? undefined : { C: tr('Sao chép') }, preview: q => (same(b, q) ? [] : [line(b, q), ...moved(es, to(ang(sub(q, b))))]) });
    if (r && 'opt' in r) { copy = true; continue; }
    const m = to(isPt(r) ? ang(sub(r, b)) : r ? r.num * deg : 0);
    if (copy) clone(h, es, m); else es.forEach(e => h.doc.replace(e.id, O.transform(e as Shape, m)));
    return;
  }
}
function* cScaleText(h: Runner): Cmd {
  const es = (yield* select(h, tr('Chọn các chữ, Enter để tiếp tục'))).filter(e => e.type === 'text' || (e.type === 'leader' && e.text));
  if (!es.length) throw new O.OpError(tr('Chưa chọn chữ nào.'));
  const a = yield { kind: 'value', msg: tr`Chiều cao mới cho ${es.length} chữ`, num: true, def: num(h.mem.textH), opts: { M: tr('Theo chữ mẫu'), S: tr('Theo hệ số') } };
  let f = (_: number) => h.mem.textH;
  if (a && 'num' in a) { if (a.num <= 0) throw new O.OpError(tr('Chiều cao phải lớn hơn 0.')); const v = a.num; f = () => v; }
  else if (a && 'opt' in a && a.opt === 'S') { const k = yield* askNum(tr('Hệ số'), 1, v => v > 0); f = v => v * k!; }
  else if (a && 'opt' in a) { const m = yield* pickOne(h, tr('Chọn chữ mẫu')); if (!isPick(m)) return; if (m.e.type !== 'text') throw new O.OpError(tr('Đối tượng mẫu không phải chữ.')); const v = m.e.h; f = () => v; }
  for (const e of es) if (e.type === 'text') h.doc.replace(e.id, { ...e, h: f(e.h) }); else if (e.type === 'leader') h.doc.replace(e.id, sizeLead(e, f(e.text!.h)));
  h.log(tr`Đã đổi cỡ ${es.length} chữ.`);
}
const SIDES: Record<string, string> = { L: tr('Mép trái'), C: tr('Giữa theo ngang'), R: tr('Mép phải'), T: tr('Mép trên'), M: tr('Giữa theo dọc'), B: tr('Mép dưới'), H: tr('Dàn đều theo ngang'), V: tr('Dàn đều theo dọc') };
function* cAlignObj(h: Runner): Cmd {
  const es = yield* select(h, tr('Chọn các đối tượng cần căn, Enter để tiếp tục'));
  if (es.length < 2) throw new O.OpError(tr('Cần ít nhất hai đối tượng.'));
  const k = yield* askOpt(tr('Căn theo'), SIDES, 'L'), at = (e: Entity) => { const b = bbox(e); return { L: b.x0, C: (b.x0 + b.x1) / 2, H: (b.x0 + b.x1) / 2, R: b.x1, B: b.y0, M: (b.y0 + b.y1) / 2, V: (b.y0 + b.y1) / 2, T: b.y1 }[k]!; };
  const hor = 'LCRH'.includes(k), go = (e: Entity, v: number) => { const d = v - at(e); if (Math.abs(d) > 1e-12) h.doc.replace(e.id, O.transform(e as Shape, O.translate(hor ? pt(d, 0) : pt(0, d)))); };
  if (k === 'H' || k === 'V') {
    if (es.length < 3) throw new O.OpError(tr('Dàn đều cần ít nhất ba đối tượng.'));
    // Hai đối tượng ngoài cùng đứng yên, khe hở giữa các đối tượng bằng nhau
    const o = [...es].sort((a, b) => at(a) - at(b)), size = (e: Entity) => { const b = bbox(e); return hor ? b.x1 - b.x0 : b.y1 - b.y0; }, f = o[0], l = o[o.length - 1];
    const gap = (at(l) - size(l) / 2 - (at(f) + size(f) / 2) - o.slice(1, -1).reduce((s, e) => s + size(e), 0)) / (o.length - 1);
    let x = at(f) + size(f) / 2;
    for (const e of o.slice(1, -1)) { go(e, x + gap + size(e) / 2); x += gap + size(e); }
    return;
  }
  const m = yield* pickOne(h, tr('Chọn đối tượng làm mốc (đứng yên)'));
  if (isPick(m)) { const v = at(m.e); es.forEach(e => { if (e.id !== m.e.id) go(e, v); }); }
}

// ---------- Đỉnh đa tuyến ----------
/** Thêm đỉnh p vào cạnh gần q; p nằm trên cung thì hai nửa giữ nguyên độ cong. */
export function addVertex(e: PolyS, q: Pt, p: Pt): PolyS {
  const n = prims(e).length, i = Math.min(n - 1, Math.floor(nearest(e, q)!.u)), g = prims(e)[i], v = e.v.map(x => ({ ...x }));
  const s = g.k === 'a' ? onPrim(g, p) : null, b = g.k === 'a' && s !== null ? [Math.tan((g.sw * s) / 4), Math.tan((g.sw * (1 - s)) / 4)] : [0, 0];
  const k = nearest(e, p)!, at = Math.floor(k.u) === i ? k.u - i : 0.5, { x, y } = v[i]; // chia bề rộng theo vị trí đỉnh mới
  v[i] = { x, y, b: b[0], ...widAt(e.v[i], 0, at) }; v.splice(i + 1, 0, { ...p, b: b[1], ...widAt(e.v[i], at, 1) });
  return { ...e, v };
}
export function delVertex(e: PolyS, q: Pt): PolyS {
  if (e.v.length <= (e.closed ? 3 : 2)) throw new O.OpError(tr('Đa tuyến không còn đỉnh thừa để xóa.'));
  const i = e.v.reduce((b, p, k) => (dist(p, q) < dist(e.v[b], q) ? k : b), 0), v = e.v.map(x => ({ ...x }));
  if (e.closed || i > 0) { const h = (i - 1 + v.length) % v.length, { x, y, w0 } = v[h]; v[h] = { x, y, b: 0, ...wid(w0, i < v.length - 1 || e.closed ? v[i].w1 : 0) }; }
  v.splice(i, 1);
  if (!e.closed) v[v.length - 1].b = 0;
  return { ...e, v };
}
function* cAddVertex(h: Runner): Cmd {
  for (;;) {
    const a = yield* pickOne(h, tr('Chọn cạnh đa tuyến cần thêm đỉnh, Enter để kết thúc'));
    if (!isPick(a)) return;
    const e = a.e;
    if (e.type !== 'poly') { h.log(tr('Hãy chọn đa tuyến. Dùng PE để đổi đoạn thẳng thành đa tuyến.'), true); continue; }
    const q = yield* askPt(tr('Vị trí đỉnh mới, Enter để đặt ngay trên cạnh'), { preview: q => [addVertex(e, a.p, q)] });
    h.doc.replace(e.id, addVertex(e, a.p, isPt(q) ? q : nearest(e, a.p)!.p));
  }
}
function* cDelVertex(h: Runner): Cmd {
  for (;;) {
    const a = yield* pickOne(h, tr('Chọn đa tuyến gần đỉnh cần xóa, Enter để kết thúc'), { preview: (id, p) => { const e = h.doc.get(id)!; try { return e.type === 'poly' ? [delVertex(e, p)] : []; } catch { return []; } } });
    if (!isPick(a)) return;
    if (a.e.type !== 'poly') { h.log(tr('Hãy chọn đa tuyến.'), true); continue; }
    try { h.doc.replace(a.e.id, delVertex(a.e, a.p)); } catch (x) { if (!(x instanceof O.OpError)) throw x; h.log(x.message, true); }
  }
}

// ---------- Chọn và đo ----------
/** Các đối tượng nối đầu nhau liên tiếp với id. */
export function chainOf(es: Entity[], id: number, tol = 1e-4): number[] {
  const ends = (e: Entity): Pt[] => { const ps = isClosed(e) || e.type === 'xline' ? [] : prims(e); return ps.length ? [primAt(ps[0], 0), primAt(ps[ps.length - 1], 1)] : []; };
  const grid = new Map<string, { id: number; p: Pt }[]>(), key = (x: number, y: number) => `${x},${y}`, c = (v: number) => Math.floor(v / (tol * 4)), all = new Map(es.map(e => [e.id, ends(e)]));
  for (const [i, ps] of all) for (const p of ps) { const k = key(c(p.x), c(p.y)); grid.set(k, [...(grid.get(k) ?? []), { id: i, p }]); }
  const got = new Set([id]), todo = [id];
  while (todo.length) for (const p of all.get(todo.pop()!) ?? []) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of grid.get(key(c(p.x) + i, c(p.y) + j)) ?? []) if (!got.has(o.id) && same(o.p, p, tol)) { got.add(o.id); todo.push(o.id); }
  return [...got];
}
const free = (h: Runner) => h.doc.visible().filter(e => h.doc.isEditable(e));
function* cSelChain(h: Runner): Cmd {
  const a = yield* pickOne(h, tr('Chọn một nét trong chuỗi nối đầu nhau'));
  if (!isPick(a)) return;
  const ids = chainOf(free(h), a.e.id);
  ids.forEach(i => h.sel.add(i));
  h.log(tr`Đã chọn ${ids.length} đối tượng nối nhau.`);
}
function* cInvert(h: Runner): Cmd { h.sel = new Set(free(h).map(e => e.id).filter(i => !h.sel.has(i))); h.log(tr`Đang chọn ${h.sel.size} đối tượng.`); }
function* cSumLength(h: Runner): Cmd {
  const es = (yield* select(h, tr('Chọn các đường cần cộng chiều dài, Enter để tính'))).filter(e => prims(e).length && e.type !== 'xline'), by = new Map<string, { n: number; l: number }>();
  if (!es.length) throw new O.OpError(tr('Chưa chọn đường nào đo được chiều dài.'));
  for (const e of es) { const s = by.get(e.layer) ?? { n: 0, l: 0 }; s.n++; s.l += curveLen(e); by.set(e.layer, s); }
  if (by.size > 1) for (const [k, s] of [...by].sort((a, b) => b[1].l - a[1].l).slice(0, 20)) h.log(tr`  ${k}: ${s.n} đường, dài ${num(s.l)}`);
  h.log(tr`Tổng chiều dài ${es.length} đường = ${num([...by.values()].reduce((s, x) => s + x.l, 0))}`);
}

const D = tr('Vẽ'), M = tr('Hiệu chỉnh'), T = tr('Công cụ');
export const MORE4: Command[] = [
  { name: 'UNION', aliases: ['UNI'], label: tr('Hợp hình'), group: M, run: boolCmd('or') },
  { name: 'SUBTRACT', aliases: ['SU'], label: tr('Trừ hình'), group: M, run: boolCmd('not') },
  { name: 'INTERSECT', aliases: ['IN'], label: tr('Lấy phần chung'), group: M, run: boolCmd('and') },
  { name: 'XOR', aliases: [], label: tr('Bỏ phần chung'), group: M, run: boolCmd('xor') },
  { name: 'STAR', aliases: [], label: tr('Hình sao'), group: D, run: cStar },
  { name: 'CLIP', aliases: ['CATKHUNG'], label: tr('Cắt theo khung'), group: M, run: cClip },
  { name: 'SPLITEQUAL', aliases: ['CHIADOAN'], label: tr('Chia thành đoạn rời'), group: M, run: cSplit },
  { name: 'MOVEROTATE', aliases: ['MR'], label: tr('Di chuyển và xoay'), group: M, run: cMoveRotate },
  { name: 'SCALETEXT', aliases: [], label: tr('Đổi cỡ chữ'), group: M, run: cScaleText },
  { name: 'ALIGNOBJ', aliases: ['CANHANG', 'TEXTALIGN'], label: tr('Căn hàng'), group: M, run: cAlignObj },
  { name: 'ADDVERTEX', aliases: ['THEMDINH'], label: tr('Thêm đỉnh'), group: M, run: cAddVertex },
  { name: 'DELVERTEX', aliases: ['XOADINH'], label: tr('Xóa đỉnh'), group: M, run: cDelVertex },
  { name: 'SELCHAIN', aliases: ['SELECTCHAIN'], label: tr('Chọn chuỗi nét'), group: T, run: cSelChain },
  { name: 'INVERTSEL', aliases: ['DAOCHON'], label: tr('Đảo chọn'), group: T, run: cInvert },
  { name: 'SUMLENGTH', aliases: ['TONGDAI'], label: tr('Tổng chiều dài'), group: T, run: cSumLength },
];
