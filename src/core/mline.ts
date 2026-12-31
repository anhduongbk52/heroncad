/** Nét đôi, nét nhiều: kiểu (MLSTYLE), vẽ và sửa chỗ giao (MLEDIT). Mỗi nét là một đa tuyến, cả bộ nằm trong một nhóm. */
import { tr } from './lang';
import { Pt, add, cross, dist, dot, intersect, perp, primAt, primTangent, sub, unit } from './geom';
import { Color, Entity, PolyS, Shape, line, nearest, poly, prims } from './entities';
import { askOpt, askPt, askText, isPt, num, swap } from './ask';
import { Picked, isPick, pickOne } from './commands2';
import { askColor, askLtype } from './commands8';
import type { Doc } from './doc';
import * as O from './ops';
import type { Cmd, Command, Runner } from './runner';

/** o: khoảng cách so với tim, tính theo bề rộng 1. cap: 1 nét chặn ở đầu, 2 ở cuối, 3 cả hai. */
export interface MlStyle { name: string; desc?: string; els: { o: number; color?: Color; ltype?: string }[]; cap?: 0 | 1 | 2 | 3 }
export const ML_STD: MlStyle = { name: 'STANDARD', els: [{ o: 0.5 }, { o: -0.5 }] };
const err = (s: string): never => { throw new O.OpError(s); };
export const mlStyle = (d: Doc) => d.mlStyles.find(s => s.name.toLowerCase() === d.mlCur.toLowerCase()) ?? ML_STD;
/** Các nét của kiểu s đi theo ps; w: bề rộng, j: T nét trên cùng, Z tim, B nét dưới cùng nằm trên đường chỉ. */
export function mlLines(ps: Pt[], w: number, j: string, closed: boolean, s: MlStyle): { s: Shape; p: { color?: Color; ltype?: string } }[] {
  const c = poly(ps, closed), os = s.els.map(e => e.o * w), off = j === 'T' ? -Math.max(...os) : j === 'B' ? -Math.min(...os) : 0, out = s.els.map((e, i) => { const d = os[i] + off; return { s: (Math.abs(d) < 1e-12 ? c : O.offset(c, d)) as Shape, p: { ...(e.color !== undefined && { color: e.color }), ...(e.ltype && { ltype: e.ltype }) } }; });
  if (!closed && s.cap && s.els.length > 1) { const hi = out[os.indexOf(Math.max(...os))].s as PolyS, lo = out[os.indexOf(Math.min(...os))].s as PolyS; for (const [bit, i] of [[1, 0], [2, -1]] as const) if (s.cap & bit) out.push({ s: line(hi.v.at(i)!, lo.v.at(i)!), p: {} }); }
  return out;
}
export const badMl = (d: Doc, n: string) => (!n.trim() || /[<>/\\":;?*|,=` ]/.test(n) ? tr('Tên trống hoặc có ký tự không dùng được.') : d.mlStyles.some(s => s.name.toLowerCase() === n.toLowerCase()) || n.toUpperCase() === 'STANDARD' ? tr`Đã có kiểu "${n}".` : null);
function* cMlstyle(h: Runner): Cmd {
  const d = h.doc, all = () => [ML_STD, ...d.mlStyles.filter(s => s.name.toUpperCase() !== 'STANDARD')], find = (n: string) => all().find(s => s.name.toLowerCase() === n.toLowerCase()) ?? err(tr`Không có kiểu "${n}".`), show = (s: MlStyle) => `${s.name}: ${s.els.map(e => `${num(e.o)}${e.color !== undefined ? ` ${tr('màu')} ${e.color}` : ''}${e.ltype ? ` ${e.ltype}` : ''}`).join('; ')}`;
  h.log(tr`Kiểu nét nhiều hiện hành: ${mlStyle(d).name}. ${all().map(show).join(' | ')}`);
  const o = yield* askOpt(tr('Việc cần làm'), { S: tr('Dùng kiểu có sẵn'), N: tr('Kiểu mới'), D: tr('Xóa kiểu') }, 'S');
  if (o === 'N') {
    const n = yield* askText(tr('Tên kiểu mới')); if (!n) return; const bad = badMl(d, n); if (bad) return err(bad); const els: MlStyle['els'] = [];
    for (;;) {
      const v = yield* askText(els.length ? tr`Khoảng cách của nét thứ ${els.length + 1} so với tim, Enter khi đủ` : tr('Khoảng cách của nét thứ nhất so với tim (bề rộng 1 là từ 0.5 đến -0.5)')); if (!v) break;
      const k = Number(v); if (!Number.isFinite(k)) { h.log(tr`Giá trị "${v}" không hợp lệ.`, true); continue; } if (els.length >= 16) { h.log(tr('Một kiểu có tối đa 16 nét.'), true); break; }
      const c = yield* askColor(), l = yield* askLtype(d); els.push({ o: k, ...(c?.v !== undefined && { color: c.v }), ...(l?.v && { ltype: l.v }) });
    }
    if (!els.length) return; const cap = yield* askOpt(tr('Nét chặn đầu'), { N: tr('Không'), S: tr('Ở đầu'), E: tr('Ở cuối'), B: tr('Cả hai') }, 'N');
    d.mlStyles = [...d.mlStyles, { name: n, els: els.sort((a, b) => b.o - a.o), ...(cap !== 'N' && { cap: ({ S: 1, E: 2, B: 3 } as const)[cap as 'S'] }) }]; d.mlCur = n; h.log(tr`Đã tạo kiểu ${n}, đang dùng cho MLINE.`); return;
  }
  const n = yield* askText(tr('Tên kiểu'), mlStyle(d).name); if (!n) return; const s = find(n);
  if (o === 'S') { d.mlCur = s.name; h.log(tr`Kiểu nét nhiều hiện hành: ${s.name}.`); return; }
  if (s === ML_STD) return err(tr('Không xóa được kiểu STANDARD.')); d.mlStyles = d.mlStyles.filter(x => x !== s); if (d.mlCur.toLowerCase() === s.name.toLowerCase()) d.mlCur = 'STANDARD'; h.log(tr`Đã xóa kiểu ${s.name}. Hình đã vẽ giữ nguyên.`);
}

// ---------- Sửa ----------
type El = { e: Entity & PolyS; o: number };
/** Các nét của bộ tại chỗ bấm, xếp theo khoảng cách sang bên trái hướng t. */
function bundle(h: Runner, a: Picked): { els: El[]; p: Pt; t: Pt } {
  if (a.e.type !== 'poly') return err(tr('Hãy chọn nét đôi vẽ bằng MLINE.'));
  const at = nearest(a.e, a.p)!, ps = prims(a.e), i = Math.min(ps.length - 1, Math.floor(at.u)), t = unit(primTangent(ps[i], at.u - i)), n = perp(t), ids = new Set(h.doc.groupsOf(a.e.id).flatMap(g => g.ids)), els: El[] = [];
  for (const id of ids) { const e = h.doc.get(id); if (e?.type !== 'poly') continue; let best: number | null = null; for (const p of prims(e)) { if (p.k !== 's' || Math.abs(cross(unit(sub(p.b, p.a)), t)) > 1e-6) continue; const u = dot(sub(at.p, p.a), t) / (dot(sub(p.b, p.a), t) || 1); if (u < -1e-6 || u > 1 + 1e-6) continue; const o = dot(sub(p.a, at.p), n); if (best === null || Math.abs(o) < Math.abs(best)) best = o; } if (best !== null) els.push({ e, o: best }); }
  return els.length > 1 ? { els: els.sort((x, y) => x.o - y.o), p: at.p, t } : err(tr('Hãy chọn nét đôi vẽ bằng MLINE.'));
}
/** Vị trí trên e gần q nhất trong các chỗ cắt với c. */
const hit = (e: Shape, c: Shape, q: Pt): number | null => { const us = O.cutsOf(e, [c]), ps = prims(e), at = (u: number) => { const i = Math.min(ps.length - 1, Math.floor(u)); return primAt(ps[i], u - i); }; return us.length ? us.reduce((b, u) => (dist(at(u), q) < dist(at(b), q) ? u : b)) : null; };
/** Bỏ phần giữa hai vị trí. */
function gap(h: Runner, e: Entity & PolyS, a: number | null, b: number | null) {
  if (a === null || b === null) return err(tr('Hai nét đôi phải cắt nhau.')); const lo = Math.min(a, b), hi = Math.max(a, b), n = prims(e).length; if (hi - lo < 1e-9) return;
  swap(h, e, e.closed ? (hi - lo < n / 2 ? [O.subCurve(e, hi, lo)] : [O.subCurve(e, lo, hi)]) : [...(lo > 1e-9 ? [O.subCurve(e, 0, lo)] : []), ...(hi < n - 1e-9 ? [O.subCurve(e, hi, n)] : [])]);
}
/** Giữ phần chứa keep tính từ vị trí u. */
const keepSide = (h: Runner, e: Entity & PolyS, u: number | null, keep: Pt) => { if (u === null) return err(tr('Hai nét đôi phải cắt nhau.')); if (e.closed) return err(tr('Nét đôi kín không cắt được kiểu này.')); const n = prims(e).length, k = nearest(e, keep)!.u; h.doc.replace(e.id, k < u ? O.subCurve(e, 0, u) : O.subCurve(e, u, n)); };
type Set2 = ReturnType<typeof bundle>;
const outer = (s: Set2) => [s.els[0].e, s.els[s.els.length - 1].e] as const;
/** Giao của hai đường tim gần đúng, để biết chỗ giao nào được sửa. */
const meet = (a: Set2, b: Set2): Pt => { const x = intersect({ k: 's', a: a.p, b: add(a.p, a.t) }, { k: 's', a: b.p, b: add(b.p, b.t) }, true, true)[0]; return x ?? err(tr('Hai nét đôi phải cắt nhau.')); };
export function crossing(h: Runner, a: Set2, b: Set2, how: 'C' | 'O' | 'M') {
  const q = meet(a, b), [a0, a1] = outer(a), [b0, b1] = outer(b), ends = (s: Set2) => (e: El) => e === s.els[0] || e === s.els[s.els.length - 1];
  const A = a.els.filter(e => how !== 'M' || ends(a)(e)).map(({ e }) => [e, hit(e, b0, q), hit(e, b1, q)] as const), B = how === 'C' ? [] : b.els.filter(ends(b)).map(({ e }) => [e, hit(e, a0, q), hit(e, a1, q)] as const); for (const [e, u, v] of [...A, ...B]) gap(h, e, u, v);
}
export function tee(h: Runner, a: Set2, b: Set2, how: 'C' | 'O' | 'M') {
  const q = meet(a, b), n = perp(b.t), side = Math.sign(dot(sub(a.p, q), n)) || 1, near = side > 0 ? b.els.length - 1 : 0, face = b.els[near].e, [a0, a1] = outer(a), deep = how === 'M' && b.els.length > 2 ? b.els[near + (side > 0 ? -1 : 1)].e : face;
  const cuts = a.els.map(({ e }, i) => [e, hit(e, i && i < a.els.length - 1 ? deep : face, q)] as const), open = how === 'C' ? null : [hit(face, a0, q), hit(face, a1, q)] as const;
  for (const [e, u] of cuts) keepSide(h, e, u, a.p); if (open) gap(h, face, open[0], open[1]);
}
export function corner(h: Runner, a: Set2, b: Set2) {
  const q = meet(a, b), va = sub(a.p, q), vb = sub(b.p, q), by = (s: Set2, v: Pt) => { const n = perp(s.t), k = Math.sign(dot(v, n)) || 1; return [...s.els].sort((x, y) => k * (x.o - y.o)); }, A = by(a, vb), B = by(b, va); if (A.length !== B.length) return err(tr('Hai bộ phải có cùng số nét.'));
  const cuts = A.map((x, i) => [x.e, B[i].e, hit(x.e, B[i].e, q), hit(B[i].e, x.e, q)] as const); for (const [x, y, u, v] of cuts) { keepSide(h, x, u, a.p); keepSide(h, y, v, b.p); }
}
const TOOLS = () => ({ CC: tr('Giao kín'), OC: tr('Giao hở'), MC: tr('Giao thông'), CT: tr('Chữ T kín'), OT: tr('Chữ T hở'), MT: tr('Chữ T thông'), CJ: tr('Góc'), CA: tr('Cắt một đoạn') });
let tool = 'OC';
function* cMledit(h: Runner): Cmd {
  h.sel.clear(); tool = yield* askOpt(tr('Cách sửa nét đôi'), TOOLS(), tool);
  for (;;) {
    const a = yield* pickOne(h, tool === 'CA' ? tr('Chọn nét đôi tại điểm cắt đầu, Enter để kết thúc') : tool[1] === 'T' ? tr('Chọn nét đôi cần cắt, bấm phía giữ lại, Enter để kết thúc') : tr('Chọn nét đôi thứ nhất, Enter để kết thúc')); if (!isPick(a)) return; const A = bundle(h, a);
    if (tool === 'CA') { const q = yield* askPt(tr('Điểm cắt thứ hai'), { base: A.p }); if (!isPt(q)) return; const end = nearest(a.e, q)!.p; for (const { e } of A.els) gap(h, e, nearest(e, A.p)!.u, nearest(e, end)!.u); continue; }
    const b = yield* pickOne(h, tr('Chọn nét đôi thứ hai')); if (!isPick(b)) return; const B = bundle(h, b); if (A.els.some(x => B.els.some(y => x.e.id === y.e.id && Math.abs(cross(A.t, B.t)) < 1e-6))) return err(tr('Hai nét đôi phải cắt nhau.'));
    if (tool === 'CJ') corner(h, A, B); else (tool[1] === 'C' ? crossing : tee)(h, A, B, tool[0] as 'C');
  }
}
export const MLINES: Command[] = [
  { name: 'MLSTYLE', aliases: [], label: tr('Kiểu nét nhiều'), group: tr('Vẽ'), run: cMlstyle },
  { name: 'MLEDIT', aliases: [], label: tr('Sửa chỗ giao nét đôi'), group: tr('Hiệu chỉnh'), run: cMledit },
];
