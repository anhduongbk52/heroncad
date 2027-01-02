/** XCLIP: cắt hình của một lần chèn khối hay xref theo đường bao, định nghĩa khối giữ nguyên. */
import { tr } from './lang';
import { Box, Pt, boxOf, inBox, overlap, polar, pt } from './geom';
import { Cut, DimS, Entity, InsertS, Shape, TextS, arcShape, bbox, curveAt, dimGeo, isClosed, line, poly, prims, textBox } from './entities';
import { filled, flatten, inside } from './hatch';
import { cropOf, imgUv } from './image';
import { leadParts } from './leader';
import { combine } from './bool';
import * as O from './ops';
import { G, askOpt, askPt, isPt, select } from './ask';
import { isPick, pickOne } from './commands2';
import { insertMat } from './blocks';
import type { Cmd, Command, Runner } from './runner';

/** Phần của đường e nằm trong (hoặc ngoài, khi inv) đa giác ring. */
function clipCurve(e: Shape, ring: Pt[], inv: boolean): Shape[] {
  const n = prims(e).length, ok = (q: Pt) => inside([ring], q) !== inv, us = O.cutsOf(e, [poly(ring, true)]), closed = isClosed(e);
  if (!us.length) return ok(curveAt(e, n / 2 + (n % 2 ? 0 : 0.37))) ? [e] : [];
  const ends = closed ? [...us, us[0] + n] : [0, ...us, n], at = (u: number) => curveAt(e, u >= n ? u - n : u), keep: [number, number][] = [];
  for (let i = 0; i + 1 < ends.length; i++) {
    const [a, b] = [ends[i], ends[i + 1]]; if (b - a < 1e-9 || !ok(at((a + b) / 2))) continue;
    const l = keep[keep.length - 1]; if (l && l[1] === a) l[1] = b; else keep.push([a, b]);
  }
  if (closed && keep.length > 1 && keep[0][0] === ends[0] && keep[keep.length - 1][1] === ends[ends.length - 1]) keep[0][0] = keep.pop()![0] - n;
  if (keep.length === 1 && keep[0][1] - keep[0][0] > n - 1e-9) return [e];
  return keep.map(([a, b]) => (closed ? O.subCurve(e, (a + n) % n, b > n ? b - n : b <= 0 ? b + n : b) : O.subCurve(e, a, b)));
}
/** Các nét của một kích thước nằm vắt qua biên. Màu đặt riêng cho từng phần được giữ. */
function dimParts(e: DimS & Entity): Entity[] {
  const g = dimGeo(e), { id, layer, color, ltype, lw, lts, tra, inv, cl, tl, wl, under } = e, by = { id, layer, color, ltype, lw, lts, tra, inv, cl, tl, wl, under };
  const put = (s: Shape, c: number): Entity => { const p = { ...s, ...by } as Entity; if (c === 256) { delete p.color; delete p.cl; } else if (c) p.color = c; return p; }, tri = (t: Pt[]) => poly(t, true).v;
  return [...g.segs.map(([a, b], i) => put(line(a, b), g.clr[i < g.ne ? 1 : 0])), ...g.arcs.map(a => put(arcShape(a), g.clr[0])), ...g.deco.map(([a, b]) => put(line(a, b), g.clr[0])),
    ...(g.tris.length ? [put({ type: 'hatch', pattern: 'SOLID', scale: 1, angle: 0, lines: [], loops: g.tris.map(tri) }, g.clr[0])] : []), ...[g.text, ...g.more].map(t => put(t, g.clr[2]))];
}
const middle = (t: TextS) => { const b = textBox(t), x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, c = Math.cos(t.rot), s = Math.sin(t.rot); return pt(t.p.x + x * c - y * s, t.p.y + x * s + y * c); };
/** Chữ vắt qua biên thì giữ hay bỏ cả chữ, tùy giữa chữ nằm phía nào. */
export function clipOne(e: Entity, ring: Pt[], inv: boolean, rb: Box = boxOf(ring)): Entity[] {
  if (e.type === 'xline') return clipCurve(e, ring, inv).map(s => ({ ...e, ...s }) as Entity);
  const b = bbox(e); if (!overlap(b, rb)) return inv ? [e] : [];
  const as = (s: Shape): Entity => { const { type, ...g } = s, { id, layer, color, ltype, lw, lts, tra, inv: hid, cl, tl, wl, under } = e, p = { id, layer, color, ltype, lw, lts, tra, inv: hid, cl, tl, wl, under }; for (const k of Object.keys(p) as (keyof typeof p)[]) if (p[k] === undefined) delete p[k]; return { type, ...g, ...p } as Entity; };
  const area = (loops: Pt[][]) => combine([loops.map(l => poly(l, true).v)], [[poly(ring, true).v]], inv ? 'not' : 'and');
  switch (e.type) {
    case 'text': return inside([ring], middle(e)) !== inv ? [e] : [];
    case 'point': return inside([ring], e.p) !== inv ? [e] : [];
    case 'dim': case 'leader': {
      const us = [pt(b.x0, b.y0), pt(b.x1, b.y0), pt(b.x1, b.y1), pt(b.x0, b.y1)], whole = us.every(p => inside([ring], p)) && !ring.some(p => inBox(b, p));
      if (whole) return inv ? [] : [e];
      return (e.type === 'dim' ? dimParts(e) : leadParts(e).map(as)).flatMap(p => clipOne(p, ring, inv, rb));
    }
    case 'hatch': { const l = combine([filled(e)], [[poly(ring, true).v]], inv ? 'not' : 'and'), { bond, isl, fl, ...g } = e; return l.length ? [{ ...g, loops: l }] : []; }
    case 'wipe': return area([e.v]).map(v => ({ ...e, v: v.map(p => pt(p.x, p.y)) }));
    case 'image': { const uv = combine([[poly(cropOf(e), true).v]], [[poly(ring.map(p => imgUv(e, p)), true).v]], inv ? 'not' : 'and'), { uncut, ...g } = e; return uv.map(v => ({ ...g, clip: v.map(p => pt(p.x, p.y)) })); }
    case 'viewport': case 'insert': return [e];
    default: { const ps = clipCurve(e, ring, inv); return ps.length === 1 && ps[0] === e ? [e] : ps.map(as); }
  }
}
/** Cắt mọi hình trong es theo vùng cắt của khối; m: từ định nghĩa khối ra bản vẽ. */
export function clipAll(es: Entity[], cut: Cut, m: O.Mat): Entity[] { const ring = cut.v.map(p => O.apply(m, p)), rb = boxOf(ring); return es.flatMap(e => clipOne(e, ring, !!cut.inv, rb)); }

/** Đường bao của một vùng cắt có phần ẩn ở trong: một đa giác liền gồm khung ngoài b và rãnh nối vào lỗ, phần mềm nào cũng hiểu. */
export function keyhole(v: Pt[], b: Box): Pt[] {
  const all = boxOf([...v, pt(b.x0, b.y0), pt(b.x1, b.y1)]), g = Math.max(all.x1 - all.x0, all.y1 - all.y0, 1) * 0.1, x0 = all.x0 - g, y0 = all.y0 - g, x1 = all.x1 + g, y1 = all.y1 + g;
  let s = 0; v.forEach((p, i) => { const q = v[(i + 1) % v.length]; s += p.x * q.y - q.x * p.y; }); const w = s > 0 ? [...v].reverse() : v, i = w.reduce((k, p, j) => (p.x < w[k].x ? j : k), 0), r = [...w.slice(i), ...w.slice(0, i)], y = r[0].y;
  return [pt(x0, y), pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1), pt(x0, y), ...r, r[0]];
}

const err = (m: string): never => { throw new O.OpError(m); };
const canClip = (e: Entity): e is Entity & InsertS => e.type === 'insert' && !e.def.tab && !e.def.tol;
/** Hỏi đường bao: chữ nhật, đa giác, hoặc đa tuyến có sẵn (cung được chia thành đoạn thẳng). */
export function* askRing(h: Runner): G<Pt[] | null> {
  const how = yield* askOpt(tr('Kiểu vùng cắt'), { P: tr('Đa giác'), S: tr('Chọn đa tuyến'), R: tr('Chữ nhật') }, 'R');
  if (how === 'R') { const a = yield* askPt(tr('Góc thứ nhất')); if (!isPt(a)) return null; const b = yield* askPt(tr('Góc đối diện'), { rect: a, rot: h.ucs.a }); if (!isPt(b)) return null; const d = h.flat(pt(b.x - a.x, b.y - a.y)); return Math.abs(d.x) < 1e-9 || Math.abs(d.y) < 1e-9 ? err(tr('Vùng cắt phải có diện tích.')) : h.corners(a, b); }
  if (how === 'S') { const s = yield* pickOne(h, tr('Chọn đa tuyến kín')); if (!isPick(s)) return null; return s.e.type === 'circle' ? Array.from({ length: 72 }, (_, i) => polar((s.e as { c: Pt }).c, (s.e as { r: number }).r, (i * Math.PI) / 36)) : s.e.type === 'poly' && s.e.v.length > 2 ? flatten(s.e.v) : err(tr('Biên phải là đa tuyến hoặc đường tròn.')); }
  const ps: Pt[] = [];
  for (;;) {
    const n = ps.length, a = yield* askPt(n > 2 ? tr('Điểm tiếp theo, Enter để khép kín') : n ? tr('Điểm tiếp theo') : tr('Điểm đầu'), { ...(n && { base: ps[n - 1], opts: { U: tr('Lùi một điểm') }, preview: (q: Pt) => [poly([...ps, q], n > 1)] }) });
    if (isPt(a)) ps.push(a); else if (a && 'opt' in a) ps.pop(); else break;
  }
  return ps.length > 2 ? ps : null;
}
function* cXclip(h: Runner): Cmd {
  const es = (yield* select(h, tr('Chọn khối hoặc bản vẽ tham chiếu cần cắt, Enter để tiếp tục'))).filter(canClip); if (!es.length) return err(tr('Phần chọn không có khối hay bản vẽ tham chiếu nào.'));
  const o = yield* askOpt(tr('Cắt khối'), { ON: tr('Bật'), OFF: tr('Tắt'), D: tr('Bỏ vùng cắt'), P: tr('Vẽ đa tuyến theo vùng cắt'), I: tr('Đảo vùng cắt'), N: tr('Vùng cắt mới') }, 'N'), had = es.filter(e => e.cut);
  const set = (e: Entity & InsertS, cut?: Cut) => { const { cut: _, ...g } = e; h.doc.replace(e.id, cut ? { ...g, cut } : g); };
  if (o === 'N') {
    if (had.length && (yield* askOpt(tr('Khối đã có vùng cắt. Bỏ vùng cũ?'), { Y: tr('Có'), N: tr('Không') }, 'Y')) === 'N') return;
    const r = yield* askRing(h); if (!r) return;
    for (const e of es) { const m = O.invert(insertMat(e)); if (m) set(e, { v: r.map(p => O.apply(m, p)) }); }
    h.sel.clear(); h.log(tr`Đã cắt ${es.length} khối.`); return;
  }
  if (!had.length) return err(tr('Khối này chưa có vùng cắt.'));
  for (const e of had) {
    const c = e.cut!, { off, inv, ...bare } = c;
    if (o === 'D') set(e); else if (o === 'ON') set(e, { ...bare, ...(inv && { inv }) }); else if (o === 'OFF') set(e, { ...c, off: true });
    else if (o === 'I') set(e, { ...bare, ...(off && { off }), ...(!inv && { inv: true as const }) });
    else { const m = insertMat(e); h.doc.add(poly(c.v.map(p => O.apply(m, p)), true)); }
  }
  h.sel.clear();
}
export const XCLIP: Command[] = [{ name: 'XCLIP', aliases: ['XC'], label: tr('Cắt khối, xref'), group: tr('Chèn'), run: cXclip }];
