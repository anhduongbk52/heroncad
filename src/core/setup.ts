/** Lệnh thiết lập bản vẽ, layer, khung nhìn và so sánh hai bản vẽ. */
import { tr } from './lang';
import { Box, Pt, ang, boxOf, dist, overlap, pt, sub } from './geom';
import { Entity, PolyS, Shape, bbox, poly } from './entities';
import { G, askNum, askOpt, askPt, askText, isPt, num, rect } from './ask';
import { isPick, pickOne } from './commands2';
import { expand } from './blocks';
import { isDep } from './refs';
import { fitSpline } from './spline';
import { isVp } from './commands7';
import { ViewportS, paperName, reframe, roundLoop, toModel } from './vport';
import { Doc, Layer, mkLayer } from './doc';
import * as O from './ops';
import type { Cmd, Command, Runner } from './runner';

const err = (s: string): never => { throw new O.OpError(s); };
const L = 'Layer', V = tr('Layout', 'nhóm'), T = tr('Công cụ');
/** Mẫu tên có * và ? của AutoCAD, nhiều mẫu cách nhau bằng dấu phẩy. */
export const wild = (s: string) => { const rs = s.split(',').map(x => x.trim()).filter(Boolean).map(x => new RegExp(`^${x.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i')); return (n: string) => rs.some(r => r.test(n)); };

// ---------- Thiết lập ----------
/** Mã INSUNITS theo chữ người dùng gõ. */
export const UNITS: [string, number, string][] = [['MM', 4, tr('Milimét')], ['CM', 5, tr('Centimét')], ['M', 6, tr('Mét')], ['IN', 1, tr('Inch')], ['FT', 2, tr('Foot')], ['U', 0, tr('Không đơn vị')]];
const setVar = (h: Runner, p: Record<string, [number, string][]>) => { h.doc.vars = { ...h.doc.vars, ...p }; };
function* cUnits(h: Runner): Cmd {
  const d = h.doc, u = UNITS.find(x => x[1] === d.units), whole = (n: number) => Number.isInteger(n) && n >= 0 && n <= 8;
  const o = yield* askOpt(tr('Đơn vị bản vẽ'), Object.fromEntries(UNITS.map(([k, , s]) => [k, s])), u?.[0] ?? 'MM');
  const p = yield* askNum(tr('Số chữ số lẻ của chiều dài (0 đến 8)'), d.digits('LUPREC') ?? 4, whole), a = yield* askNum(tr('Số chữ số lẻ của góc (0 đến 8)'), d.digits('AUPREC') ?? 0, whole);
  if (u || o !== 'MM') d.units = UNITS.find(x => x[0] === o)![1];
  setVar(h, { LUNITS: [[70, '2']], AUNITS: [[70, '0']], LUPREC: [[70, String(p)]], AUPREC: [[70, String(a)]] });
  h.log(tr`Đơn vị ${UNITS.find(x => x[1] === d.units)?.[2] ?? d.units}, chiều dài ${p!} số lẻ, góc ${a!} số lẻ. Hình đã vẽ giữ nguyên kích thước.`);
}
function* cLimits(h: Runner): Cmd {
  const d = h.doc; if (d.layout && !d.vp) return err(tr('Giới hạn chỉ đặt cho mô hình. Hãy mở tab Model trước.'));
  const now = d.limits, a = yield* askPt(tr`Góc dưới trái (đang là ${num(now.x0)},${num(now.y0)})`, { opts: { ON: tr('Bật'), OFF: tr('Tắt') } });
  if (a && 'opt' in a) { setVar(h, { LIMCHECK: [[70, a.opt === 'ON' ? '1' : '0']] }); h.log(a.opt === 'ON' ? tr('Đã bật: không nhận điểm nằm ngoài giới hạn.') : tr('Đã tắt kiểm tra giới hạn.')); return; }
  const p = isPt(a) ? a : pt(now.x0, now.y0), b = yield* askPt(tr`Góc trên phải (đang là ${num(now.x1)},${num(now.y1)})`, { rect: p }), q = isPt(b) ? b : pt(now.x1, now.y1);
  if (q.x <= p.x || q.y <= p.y) return err(tr('Góc trên phải phải nằm phía trên, bên phải góc dưới trái.'));
  const w = (v: Pt): [number, string][] => [[10, String(v.x)], [20, String(v.y)]];
  setVar(h, { LIMMIN: w(p), LIMMAX: w(q) }); h.log(tr`Giới hạn bản vẽ: ${num(q.x - p.x)} x ${num(q.y - p.y)}. Gõ Z rồi A để xem.`);
}

// ---------- Layer ----------
function* cLaywalk(h: Runner): Cmd {
  const all = h.doc.layers, on = (keep: (n: string) => boolean) => { for (const l of all) { const v = keep(l.name); if (h.doc.layer(l.name).visible !== v || (v && l.frozen)) h.doc.updateLayer(l.name, { visible: v, ...(v && { frozen: undefined }) }); } }, back = () => { for (const l of all) h.doc.updateLayer(l.name, { visible: l.visible, frozen: l.frozen }); };
  const count = new Map<string, number>(); for (const e of h.doc.every()) count.set(e.layer, (count.get(e.layer) ?? 0) + 1);
  h.log(tr`Có ${all.length} layer: ${all.slice(0, 60).map(l => `${l.name} (${count.get(l.name) ?? 0})`).join(', ')}${all.length > 60 ? '...' : ''}`);
  let at = -1, show: string[] = [];
  for (;;) {
    const a = yield { kind: 'text', msg: tr('Layer cần xem (nhận *, dấu phẩy), + và - để đi lần lượt, S để chọn đối tượng, K để giữ kết quả, Enter để trả lại như cũ') }, s = a && 'text' in a ? a.text.trim() : '';
    if (!s) { back(); return; }
    if (/^k$/i.test(s) && !all.some(l => /^k$/i.test(l.name))) { if (show.length && !show.includes(h.doc.current)) h.doc.setCurrent(show.find(n => !isDep(n)) ?? h.doc.current); h.log(tr('Đã giữ các layer đang hiện. Gõ LAYERP để quay lại.')); return; }
    if (s === '+' || s === '-') { at = (at + (s === '+' ? 1 : at < 0 ? 0 : -1) + all.length) % all.length; show = [all[at].name]; }
    else if (/^s$/i.test(s) && !all.some(l => /^s$/i.test(l.name))) { back(); const p = yield* pickOne(h, tr('Chọn đối tượng để lấy layer')); if (!isPick(p)) { back(); return; } show = [p.e.layer]; }
    else { show = all.map(l => l.name).filter(wild(s)); if (!show.length) { h.log(tr`Không có layer "${s}".`, true); continue; } }
    on(n => show.includes(n)); h.log(tr`Đang hiện: ${show.slice(0, 20).join(', ')}${show.length > 20 ? '...' : ''} (${show.reduce((t, n) => t + (count.get(n) ?? 0), 0)} đối tượng)`);
  }
}
/** Đưa mọi thứ trên layer from sang layer to theo mẫu; layer 0 thì chỉ chuyển đối tượng, không xóa. */
function translate(d: Doc, from: string, to: Layer, lts?: Record<string, number[]>) {
  if (lts?.[to.ltype] && !d.ltypes[to.ltype]) d.ltypes[to.ltype] = lts[to.ltype];
  const own = d.layers.find(l => l.name.toLowerCase() === to.name.toLowerCase()), look = { color: to.color, ltype: d.ltypes[to.ltype] ? to.ltype : 'CONTINUOUS', lw: to.lw, noPlot: to.noPlot };
  if (own) { d.updateLayer(own.name, look); if (own.name === from) return; } else d.addLayer({ ...mkLayer(to.name), ...look });
  const name = own?.name ?? to.name;
  if (from === '0') d.setProps(d.every().filter(e => e.layer === '0').map(e => e.id), { layer: name });
  else { if (d.current === from) d.setCurrent(name); d.relayer(from, name); }
}
function* cLaytrans(h: Runner, src?: { doc: Doc; name: string }): Cmd {
  const d = h.doc, goal = (src?.doc.layers ?? d.layers).filter(l => !isDep(l.name)); let n = 0;
  h.log(src ? tr`Layer mẫu trong ${src.name}: ${goal.map(l => l.name).join(', ')}` : tr`Layer trong bản vẽ: ${goal.map(l => l.name).join(', ')}`);
  for (;;) {
    const a = yield* askText(src ? tr('Layer cũ cần chuyển (nhận *), S để khớp các layer cùng tên, Enter để kết thúc') : tr('Layer cũ cần chuyển (nhận *), F để lấy layer mẫu từ file khác, Enter để kết thúc')); if (!a) break;
    if (!src && /^f$/i.test(a) && !d.layers.some(l => /^f$/i.test(l.name))) { if (!h.io) return err(tr('Chỉ dùng được trong cửa sổ HeronCAD.')); h.io.other((doc, name) => h.exec(h.find('LAYTRANS')!, cLaytrans(h, { doc, name }))); return; }
    if (src && /^s$/i.test(a) && !d.layers.some(l => /^s$/i.test(l.name))) { let k = 0; for (const g of goal) { const own = d.layers.find(l => l.name.toLowerCase() === g.name.toLowerCase()); if (own) { translate(d, own.name, g, src.doc.ltypes); k++; } } n += k; h.log(tr`Đã khớp ${k} layer cùng tên.`); continue; }
    const from = d.layers.map(l => l.name).filter(x => !isDep(x)).filter(wild(a)); if (!from.length) { h.log(tr`Không có layer "${a}".`, true); continue; }
    const b = yield* askText(tr`Chuyển ${from.length} layer sang layer nào`); if (!b) continue;
    const to = goal.find(l => l.name.toLowerCase() === b.toLowerCase()) ?? (src ? undefined : /[<>/\\":;?*|=,`]/.test(b) ? undefined : mkLayer(b)); if (!to) { h.log(tr`Không có layer "${b}".`, true); continue; }
    for (const f of from) if (f.toLowerCase() !== to.name.toLowerCase() || src) { translate(d, f, to, src?.doc.ltypes); n++; }
  }
  if (n) h.log(tr`Đã chuyển ${n} layer.`);
}

// ---------- Khung nhìn ----------
function* pickVp(h: Runner, msg: string): G<(Entity & ViewportS) | null> {
  if (!h.doc.layout) err(tr('Lệnh này dùng trong layout. Hãy bấm tab Layout1 ở dưới màn hình trước.')); if (h.doc.vp) h.go(h.doc.tab);
  const own = [...h.sel].map(i => h.doc.get(i)).filter(isVp), all = h.doc.viewports(); if (own.length === 1) { h.sel.clear(); return own[0]; }
  if (all.length === 1) return all[0]; h.sel.clear();
  const p = yield* pickOne(h, msg); return !isPick(p) ? null : isVp(p.e) ? p.e : err(tr('Đối tượng không phải khung nhìn.'));
}
function* cVpclip(h: Runner): Cmd {
  const e = yield* pickVp(h, tr('Chọn khung nhìn cần cắt')); if (!e) return;
  const set = (v: { x: number; y: number; b: number }[]) => h.doc.replace(e.id, { ...reframe(e, bbox({ type: 'poly', closed: true, v })), clip: v });
  const a = yield* askOpt(tr('Biên mới của khung nhìn'), { O: tr('Từ đối tượng'), P: tr('Đa giác'), ...(e.clip && { D: tr('Bỏ vùng cắt') }) }, 'P');
  if (a === 'D') { const { clip: _, ...g } = e; h.doc.replace(e.id, g); return; }
  if (a === 'O') {
    const p = yield* pickOne(h, tr('Chọn đa tuyến kín hoặc đường tròn')); if (!isPick(p)) return;
    const v = p.e.type === 'circle' ? roundLoop(p.e.c, p.e.r) : p.e.type === 'poly' && p.e.closed && p.e.v.length > 2 ? p.e.v.map(({ x, y, b }) => ({ x, y, b })) : err(tr('Biên khung nhìn phải là đa tuyến kín hoặc đường tròn.')); h.doc.remove(p.e.id); set(v); return;
  }
  const ps: Pt[] = [];
  for (;;) { const n = ps.length, q = yield* askPt(n > 2 ? tr('Điểm tiếp theo, Enter để khép kín') : n ? tr('Điểm tiếp theo') : tr('Điểm đầu'), { ...(n && { base: ps[n - 1], opts: { U: tr('Lùi một điểm') }, preview: (r: Pt) => [poly([...ps, r], n > 1)] }) }); if (isPt(q)) ps.push(q); else if (q && 'opt' in q) ps.pop(); else break; }
  if (ps.length > 2) set(poly(ps, true).v);
}
/** Đưa điểm s1 (thấy qua khung, tọa độ giấy) về d1; có cặp thứ hai thì xoay và co giãn theo. */
export function alignVp(e: ViewportS, s1: Pt, d1: Pt, s2?: Pt, d2?: Pt): ViewportS {
  const m1 = toModel(e, s1); let k = e.k, tw = e.tw ?? 0;
  if (s2 && d2) { const m2 = toModel(e, s2); if (dist(m1, m2) < 1e-9 || dist(d1, d2) < 1e-9) return err(tr('Hai điểm trùng nhau.')); k = dist(d1, d2) / dist(m1, m2); tw = ang(sub(d2, d1)) - ang(sub(m2, m1)); }
  tw = ((tw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); if (tw < 1e-9 || tw > 2 * Math.PI - 1e-9) tw = 0;
  const { tw: _, ...g } = e, n: ViewportS = { ...g, k, vc: pt(0, 0), ...(tw && { tw }) }; return { ...n, vc: sub(m1, toModel(n, d1)) };
}
function* cAlignspace(h: Runner): Cmd {
  const e = yield* pickVp(h, tr('Chọn khung nhìn cần gióng')); if (!e) return; if (e.lock) return err(tr('Khung nhìn đang khóa tỷ lệ.'));
  const s1 = yield* askPt(tr('Điểm thứ nhất trên hình trong khung nhìn')); if (!isPt(s1)) return; const d1 = yield* askPt(tr('Vị trí của điểm đó trên giấy'), { base: s1 }); if (!isPt(d1)) return;
  const s2 = yield* askPt(tr('Điểm thứ hai trên hình, Enter để chỉ dời')); let n: ViewportS;
  if (isPt(s2)) { const d2 = yield* askPt(tr('Vị trí của điểm thứ hai trên giấy'), { base: s2 }); if (!isPt(d2)) return; n = alignVp(e, s1, d1, s2, d2); } else n = alignVp(e, s1, d1);
  h.doc.replace(e.id, n); if (n.tw && !e.tw) h.log(tr('Hình trong khung đã bị xoay: chỉ sửa được hình ở tab Model.'));
}
function* cPsetupin(h: Runner, src?: { doc: Doc; name: string }): Cmd {
  if (!src) { if (!h.io) return err(tr('Chỉ dùng được trong cửa sổ HeronCAD.')); h.io.other((doc, name) => h.exec(h.find('PSETUPIN')!, cPsetupin(h, { doc, name }))); return; }
  const ls = src.doc.layouts, d = h.doc; h.log(tr`Trang trong ${src.name}: ${ls.map(l => `${l.name} (${paperName(l)})`).join(', ')}`);
  const a = yield* askText(tr('Lấy thiết lập của trang nào'), ls[0].name); if (!a) return; const l = ls.find(x => x.name.toLowerCase() === a.toLowerCase()) ?? err(tr`Không có layout "${a}".`);
  const to = yield* askOpt(tr('Áp dụng cho'), { ...(d.layout && { C: tr('Layout đang mở') }), A: tr('Mọi layout'), N: tr('Layout mới') }, d.layout ? 'C' : 'N'), { id: _, name, fresh: __, ...page } = l;
  const put = (id: number) => { const { raw: ___, ctb: ____, ...own } = d.layouts.find(x => x.id === id)!; d.updateLayout(id, { ...own, raw: undefined, ctb: undefined, ...page }); };
  if (to === 'N') h.go(d.addLayout(d.badLayout(name) ? d.layoutName(`${name} (`, ')') : name, page)); else for (const x of to === 'A' ? d.layouts : [d.layout!]) put(x.id);
  h.log(tr`Đã lấy thiết lập trang ${l.name}: khổ ${paperName(l)}.`);
}

// ---------- Vẽ tự do ----------
function* cSketch(h: Runner): Cmd {
  const g = (k: string) => Number(h.doc.vars[k]?.[0]?.[1]), b = h.view.box(); let step = g('SKETCHINC') || Math.max((b.x1 - b.x0) / 300, 1e-6), kind = ['L', 'P', 'S'][g('SKPOLY')] ?? 'P', n = 0;
  for (;;) {
    const a = yield* askPt(tr`Bấm để đặt bút (bước ${num(step)}), Enter để kết thúc`, { noSnap: true, opts: { T: tr('Loại đường'), I: tr('Bước') } }); if (!a) break;
    if ('opt' in a) {
      if (a.opt === 'I') { step = (yield* askNum(tr('Khoảng cách giữa hai điểm ghi'), step, v => v > 0))!; setVar(h, { SKETCHINC: [[40, String(step)]] }); }
      else { kind = yield* askOpt(tr('Loại đường'), { L: tr('Đoạn thẳng'), P: tr('Đa tuyến'), S: tr('Đường cong') }, kind); setVar(h, { SKPOLY: [[70, String('LPS'.indexOf(kind))]] }); } continue;
    }
    if (!isPt(a)) continue;
    // Chuột đi tới đâu ghi tới đó: hình xem trước được gọi mỗi lần con trỏ đổi chỗ
    const ps: Pt[] = [a], z = yield* askPt(tr('Đưa chuột để vẽ, bấm để nhấc bút'), { noSnap: true, preview: q => { if (dist(ps[ps.length - 1], q) >= step && ps.length < 100000) ps.push(q); return [poly([...ps, q])]; } });
    if (isPt(z) && dist(ps[ps.length - 1], z) > step * 1e-3) ps.push(z); if (ps.length < 2) continue;
    if (kind === 'L') for (let i = 1; i < ps.length; i++) h.doc.add({ type: 'line', a: ps[i - 1], b: ps[i] }); else h.doc.add((kind === 'S' && ps.length > 2 && fitSpline(thin(ps, step / 2))) || poly(ps)); n += kind === 'L' ? ps.length - 1 : 1;
  }
  if (n) h.log(tr`Đã ghi ${n} đường.`);
}
/** Bớt điểm gần như thẳng hàng, sai lệch không quá tol. */
export function thin(ps: Pt[], tol: number): Pt[] {
  const keep = new Set([0, ps.length - 1]), todo: [number, number][] = [[0, ps.length - 1]];
  while (todo.length) { const [i, j] = todo.pop()!, a = ps[i], d = sub(ps[j], a), l = Math.hypot(d.x, d.y); let m = 0, k = -1; for (let q = i + 1; q < j; q++) { const v = sub(ps[q], a), s = l > 1e-12 ? Math.abs(v.x * d.y - v.y * d.x) / l : Math.hypot(v.x, v.y); if (s > m) { m = s; k = q; } } if (m > tol) { keep.add(k); todo.push([i, k], [k, j]); } }
  return [...keep].sort((a, b) => a - b).map(i => ps[i]);
}

// ---------- So sánh ----------
/** Dấu vân của một đối tượng: hình và thuộc tính, không kể id; số được làm tròn để hai file ghi từ nguồn khác nhau vẫn khớp. */
export function printer(d: Doc) {
  const defs = new WeakMap<object, string>(), skip = new Set(['id', 'sp', 'bond', 'under', 'cl', 'tl', 'wl', 'fld']);
  const val = (v: unknown, k = ''): unknown => {
    if (typeof v === 'number') { const r = Math.round(v * 1e5); return r === 0 ? 0 : r; } if (!v || typeof v !== 'object') return typeof v === 'string' && k === 'ltype' ? v.toUpperCase() : v;
    if (k === 'def') { const n = v as { name: string; ents?: Entity[] }; if (!n.ents) return n.name; let s = defs.get(n); if (!s) { defs.set(n, n.name); s = `${/^\*/.test(n.name) ? '' : n.name}:${n.ents.map(of).join()}`; defs.set(n, s); } return s; }
    if (k === 'st' || k === 'ds') { const n = (v as { name?: string }).name; return n === 'Standard' ? undefined : n; } if (Array.isArray(v)) return v.map(x => val(x));
    return Object.entries(v).filter(([n, x]) => !skip.has(n) && x !== undefined && x !== false).sort(([x], [y]) => (x < y ? -1 : 1)).map(([n, x]) => [n, val(x, n)]).filter(([, x]) => x !== undefined);
  };
  const of = (e: Entity) => JSON.stringify(val({ ...e, layer: d.layer(e.layer).name.toLowerCase() })); return of;
}
export interface Diff { doc: Doc; mine: number; other: number; both: number; marks: Box[] }
/** Bản vẽ kết quả: phần chỉ có ở a, chỉ có ở b, và phần giống nhau, mỗi loại một layer. So hình trong mô hình. */
export function compare(a: Doc, b: Doc): Diff {
  const pool = new Map<string, Entity[]>(), pa = printer(a), pb = printer(b), A = a.list(0).filter(e => e.type !== 'viewport'), B = b.list(0).filter(e => e.type !== 'viewport'); for (const e of B) { const k = pb(e), l = pool.get(k); if (l) l.push(e); else pool.set(k, [e]); }
  const mine: Entity[] = [], both: Entity[] = []; for (const e of A) (pool.get(pa(e))?.pop() ? both : mine).push(e); const other = [...pool.values()].flat().sort((x, y) => x.id - y.id);
  const out = new Doc(); out.units = a.units; out.ltypes = { ...b.ltypes, ...a.ltypes }; out.setLtscale(a.ltscale);
  const put = (es: Entity[], name: string, color: number) => { out.addLayer(mkLayer(name, color)); for (const e of es) { const src = es === other ? b : a; if (e.type === 'xline') out.add(e as Shape, { layer: name }); else for (const c of e.type === 'insert' ? expand(e) : [e]) { const { bond, fld, color, lw, ltype, ...g } = c as Entity & { bond?: unknown; fld?: unknown }, lt = src.ltypeOf(c); out.add(g as Shape, { layer: name, color: undefined, lw: undefined, ltype: lt === 'CONTINUOUS' ? undefined : lt, lts: c.lts }); } } };
  put(both, 'COMPARE_SAME', 8); put(other, 'COMPARE_OTHER_ONLY', 1); put(mine, 'COMPARE_CURRENT_ONLY', 3);
  const boxes = [...mine, ...other].filter(e => e.type !== 'xline').map(e => bbox(e)), whole = O.boundsOf([...A, ...B].filter(e => e.type !== 'xline') as Shape[]), g = whole ? Math.max(whole.x1 - whole.x0, whole.y1 - whole.y0) * 0.01 : 1, marks: Box[] = [];
  for (let c of boxes.slice(0, 5000).map(x => ({ x0: x.x0 - g, y0: x.y0 - g, x1: x.x1 + g, y1: x.y1 + g }))) { for (let i = 0; i < marks.length;) if (overlap(marks[i], c)) { const m = marks.splice(i, 1)[0]; c = boxOf([pt(m.x0, m.y0), pt(m.x1, m.y1), pt(c.x0, c.y0), pt(c.x1, c.y1)]); i = 0; } else i++; marks.push(c); }
  if (marks.length) { out.addLayer({ ...mkLayer('COMPARE_MARK', 2), noPlot: true }); for (const m of marks) out.add(rect(pt(m.x0, m.y0), pt(m.x1, m.y1)) as PolyS, { layer: 'COMPARE_MARK' }); }
  out.commit(); return { doc: out, mine: mine.length, other: other.length, both: both.length, marks };
}
function* cCompare(h: Runner): Cmd {
  const io = h.io ?? err(tr('Chỉ dùng được trong cửa sổ HeronCAD.')), a = h.doc;
  io.other((b, name) => { const r = compare(a, b); if (!r.mine && !r.other) { h.log(tr`Hai bản vẽ giống nhau (${r.both} đối tượng trong mô hình).`); return; } io.show(r.doc, tr('So sánh')); h.log(tr`So với ${name}: ${r.mine} đối tượng chỉ có ở bản đang mở (xanh), ${r.other} chỉ có ở bản kia (đỏ), ${r.both} giống nhau (xám), ${r.marks.length} chỗ khác được khoanh vàng.`); });
}
export const SETUP: Command[] = [
  { name: 'UNITS', aliases: ['UN', 'DDUNITS', '-UNITS'], label: tr('Đơn vị bản vẽ'), group: T, run: cUnits },
  { name: 'LIMITS', aliases: [], label: tr('Giới hạn bản vẽ'), group: T, run: cLimits },
  { name: 'LAYWALK', aliases: [], label: tr('Xem lần lượt các layer'), group: L, run: cLaywalk },
  { name: 'LAYTRANS', aliases: [], label: tr('Chuyển layer theo mẫu'), group: L, run: h => cLaytrans(h) },
  { name: 'VPCLIP', aliases: [], label: tr('Cắt khung nhìn'), group: V, run: cVpclip },
  { name: 'ALIGNSPACE', aliases: [], label: tr('Gióng hình với giấy'), group: V, run: cAlignspace },
  { name: 'PSETUPIN', aliases: ['-PSETUPIN'], label: tr('Lấy thiết lập trang từ file'), group: V, run: h => cPsetupin(h) },
  { name: 'SKETCH', aliases: [], label: tr('Vẽ tự do'), group: tr('Vẽ'), run: cSketch },
  { name: 'COMPARE', aliases: ['DWGCOMPARE'], label: tr('So sánh hai bản vẽ'), group: T, run: cCompare },
];
