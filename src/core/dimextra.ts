/** Lệnh thêm phần phụ cho kích thước: DIMBREAK, DIMJOGGED, DIMJOGLINE, DIMINSPECT. */
import { tr } from './lang';
import { add, dist, dot, mid, mul, perp, pt, Pt, sub, unit } from './geom';
import { DimS, Entity, Shape, bbox, prims, nearest, textBox } from './entities';
import { flatOf } from './ucs';
import { G, askOpt, askPt, isPt, select } from './ask';
import { isPick, pickOne } from './commands2';
import { expand } from './blocks';
import { dimGeo, styleOf } from './dimgeo';
import { DimE, DimX, crossings } from './dimx';
import { addDim } from './dimbond';
import * as O from './ops';
import type { Cmd, Command, Runner } from './runner';

const err = (s: string): never => { throw new O.OpError(s); }, K = tr('Kích thước'), isDim = (e?: Entity): e is DimE => e?.type === 'dim';
/** Đổi phần thêm; mục undefined thì bỏ. */
export function setX(e: DimE, p: Partial<DimX>): DimE { const x = Object.fromEntries(Object.entries({ ...e.x, ...p }).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length))) as DimX, { x: _, ...g } = e; return Object.keys(x).length ? { ...g, x } : g; }
/** Nét của một đối tượng bất kỳ dùng để tìm chỗ cắt. */
const lines = (e: Entity): Shape[] => (e.type === 'dim' ? O.explode(e)!.filter(s => s.type === 'line' || s.type === 'arc') : e.type === 'insert' ? expand(e) as Shape[] : e.type === 'viewport' || e.type === 'hatch' || e.type === 'text' ? [] : [e as Shape]);
function* cDimBreak(h: Runner): Cmd {
  const pre = [...h.sel].map(i => h.doc.get(i)).filter(isDim); let ds = pre;
  if (!ds.length) { h.sel.clear(); const a = yield* pickOne(h, tr('Chọn kích thước cần ngắt'), { opts: { M: tr('Nhiều kích thước') } }); if (!a) return; if (isPick(a)) { if (!isDim(a.e)) return err(tr('Hãy chọn một kích thước.')); ds = [a.e]; } else { ds = (yield* select(h, tr('Chọn các kích thước cần ngắt, Enter để tiếp tục'))).filter(isDim); if (!ds.length) return err(tr('Phần chọn không có kích thước nào.')); } }
  h.sel.clear(); const one = ds.length === 1, bare = (e: DimE) => setX(e, { brk: undefined });
  const a = one ? yield* pickOne(h, tr('Chọn đối tượng cắt ngang kích thước, Enter để tự tìm'), { opts: { A: tr('Tự tìm'), M: tr('Hai điểm'), R: tr('Bỏ chỗ ngắt') } }) : yield* askOpt(tr('Ngắt các kích thước'), { A: tr('Tự tìm'), R: tr('Bỏ chỗ ngắt') }, 'A');
  if (a === 'R') { for (const e of ds) h.doc.replace(e.id, bare(e)); return; }
  if (a === 'M') { const e = ds[0], p = yield* askPt(tr('Điểm đầu chỗ ngắt')); if (!isPt(p)) return; const q = yield* askPt(tr('Điểm cuối chỗ ngắt'), { base: p }); if (!isPt(q) || dist(p, q) < 1e-9) return; h.doc.replace(e.id, setX(e, { brk: [...(e.x?.brk ?? []), { c: mid(p, q), r: dist(p, q) / 2 }] })); return; }
  let n = 0;
  for (const e of ds) {
    const g = dimGeo(bare(e)), r = e.h * 0.75, by = isPick(a) ? [a.e] : h.doc.near(bbox(e), 1e-6).filter(o => o.id !== e.id), ps = crossings(g, by.flatMap(lines)); n += ps.length;
    if (ps.length) h.doc.replace(e.id, setX(e, { brk: [...(isPick(a) ? e.x?.brk ?? [] : []), ...ps.map(c => ({ c, r }))] })); else if (!isPick(a) && e.x?.brk) h.doc.replace(e.id, bare(e));
  }
  h.log(n ? tr`Đã ngắt ${n} chỗ. Dời đối tượng cắt ngang thì chạy lại DIMBREAK.` : tr('Không có đối tượng nào cắt ngang kích thước.'), !n);
}
function* cDimJogged(h: Runner): Cmd {
  const a = yield* pickOne(h, tr('Chọn cung hoặc đường tròn')); if (!isPick(a)) return;
  const ps = prims(a.e), k = ps[Math.min(ps.length - 1, Math.max(0, Math.floor(nearest(a.e, a.p)?.u ?? 0)))]; if (k?.k !== 'a') return err(tr('Đối tượng không phải đường tròn hay cung.'));
  const o = k.c, r = k.r, base = (q: Pt): DimS => { const u = dist(q, o) > 1e-9 ? unit(sub(q, o)) : { x: 1, y: 0 }; return { type: 'dim', kind: 'radius', p1: o, p2: add(o, mul(u, r)), p3: q, rot: 0, ...flatOf(h.ucs), ...h.doc.dimProps('radius') }; };
  const c = yield* askPt(tr('Tâm thay thế')); if (!isPt(c)) return;
  const turn = ((h.doc.dimProps('radius').ov?.jog ?? h.doc.dimProps('radius').ds?.jog ?? 45) * Math.PI) / 180;
  /**
   * Theo AutoCAD: q gần tâm thay thế hơn điểm trên cung cùng phương thì chữ ở đúng q, không thì phương và chỗ chữ là điểm chia 3:1 giữa điểm trên cung và tâm thay thế.
   * Giữa đoạn gập m nằm trên đường cách đều hai đường kia, cách X một khoảng bằng từ X tới j. X và E là hai đầu của chỗ m được nằm; j xa một trong hai đầu hơn đoạn XE thì m về giữa.
   */
  const mk = (q: Pt, j?: Pt): DimS => {
    const dir = (p: Pt) => (dist(p, o) > 1e-9 ? unit(sub(p, o)) : pt(1, 0)), tip = (w: Pt) => add(o, mul(w, r)); let u = dir(q); if (!(dist(q, c) < dist(tip(u), c))) { q = add(mul(tip(u), 0.75), mul(c, 0.25)); u = dir(q); }
    const n = perp(u), v = sub(c, o), f = tip(u), g = r > dot(v, u) ? 1 : -1, p = dot(v, n) / 2, k = (g * Math.abs(p)) / Math.tan(turn), P = (a: number, b: number) => add(o, add(mul(u, a), mul(n, b))), x = dot(v, u) - k, X = P(x, p), E = P(r + k, p), l = dist(X, E);
    const m = j && dist(j, X) < l && dist(j, E) < l ? P(x + g * dist(j, X), p) : mid(c, f), d: DimS = { ...base(q), p2: f, x: { jog: { c, j: m } } };
    // Chữ nằm ngoài đoạn từ chỗ gập tới cung thì về giữa đoạn đó, trừ mũi tên
    const t = dot(sub(q, o), u), s = dot(sub(m, o), u) - k, { s: st, k: z } = styleOf(d), b = textBox(dimGeo(d).text), w = (b.x1 - b.x0) / 2; return g * (s - t) > w || g * (t - r) > 0 ? { ...d, p3: P((s + r - g * st.asz * z) / 2, 0) } : d;
  };
  const q = yield* askPt(tr('Vị trí đường kích thước'), { noSnap: true, preview: q => [mk(q)] }); if (!isPt(q)) return;
  const j = yield* askPt(tr('Vị trí chỗ gập'), { noSnap: true, preview: j => [mk(q, j)] }); addDim(h.doc, mk(q, isPt(j) ? j : undefined));
}
const straight = (e?: Entity): e is DimE => isDim(e) && (e.kind === 'linear' || e.kind === 'aligned');
function* cJogLine(h: Runner): Cmd {
  const a = yield* pickOne(h, tr('Chọn kích thước cần thêm dấu gập'), { opts: { R: tr('Bỏ dấu gập') } }); if (!a) return;
  if (a === 'R') { const b = yield* pickOne(h, tr('Chọn kích thước cần bỏ dấu gập')); if (isPick(b) && isDim(b.e)) h.doc.replace(b.e.id, setX(b.e, { line: undefined })); return; }
  if (!isPick(a)) return; const e = a.e; if (!straight(e)) return err(tr('Hãy chọn một kích thước thẳng.'));
  const own = (): Pt => { const g = dimGeo(setX(e, { line: undefined })), l = g.segs.slice(g.ne).sort((p, q) => dist(q[0], q[1]) - dist(p[0], p[1]))[0]; if (!l) return e.p3; const u = unit(sub(l[1], l[0])), n = dist(l[0], l[1]), t = dot(sub(g.at, l[0]), u); return add(l[0], mul(u, t > n * 0.1 && t < n * 0.9 ? t / 2 : n / 2)); }; // giữa chữ và đường gióng, không đè lên chữ
  const q = yield* askPt(tr('Vị trí dấu gập, Enter để tự đặt'), { noSnap: true, preview: q => [setX(e, { line: q })] }); h.doc.replace(e.id, setX(e, { line: isPt(q) ? q : own() }));
}
function* text(msg: string, def: string): G<string> { const a = yield { kind: 'text', free: true, msg, def }; const s = a && 'text' in a ? a.text.trim() : def; return s === '.' ? '' : s; }
function* cInspect(h: Runner): Cmd {
  const o = yield* askOpt(tr('Khung kiểm tra'), { A: tr('Thêm'), R: tr('Bỏ') }, 'A'); let ds = [...h.sel].map(i => h.doc.get(i)).filter(isDim);
  if (!ds.length) { h.sel.clear(); ds = (yield* select(h, tr('Chọn các kích thước, Enter để tiếp tục'))).filter(isDim); } if (!ds.length) return err(tr('Phần chọn không có kích thước nào.'));
  if (o === 'R') { for (const e of ds) h.doc.replace(e.id, setX(e, { insp: undefined })); return; }
  const was = ds[0].x?.insp, k = yield* askOpt(tr('Dạng khung'), { R: tr('Đầu tròn'), A: tr('Đầu nhọn'), N: tr('Không khung') }, was ? ['N', 'R', 'A'][was.k] : 'R'), label = yield* text(tr('Nhãn, gõ . để bỏ trống'), was ? was.label || '.' : '.'), rate = yield* text(tr('Tỷ lệ kiểm tra, gõ . để bỏ trống'), was ? was.rate || '.' : '100%');
  for (const e of ds) h.doc.replace(e.id, setX(e, { insp: { k: k === 'R' ? 1 : k === 'A' ? 2 : 0, label, rate } }));
}
export const DIMEXTRA: Command[] = [
  { name: 'DIMBREAK', aliases: [], label: tr('Ngắt kích thước chỗ giao'), group: K, run: cDimBreak },
  { name: 'DIMJOGGED', aliases: ['DJO', 'JOG'], label: tr('Bán kính gập'), group: K, run: cDimJogged },
  { name: 'DIMJOGLINE', aliases: ['DJL'], label: tr('Gập đường kích thước'), group: K, run: cJogLine },
  { name: 'DIMINSPECT', aliases: [], label: tr('Kích thước kiểm tra'), group: K, run: cInspect },
];
