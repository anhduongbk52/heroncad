/** Đường dẫn (MLEADER, LEADER): một đối tượng gồm các nét có mũi tên, đoạn ngang và chữ. */
import { FONTS } from './style';
import { Pt, add, boxOf, dist, dot, mul, perp, pt, sub, unit } from './geom';
import { Entity, Props, Shape, TextS, bbox, poly, textCorners } from './entities';
import { fitSpline, mkSpline } from './spline';
import { mkHatch } from './hatch';
import { scaling, transform, translate } from './ops';

/** Một nhánh: các nét đi từ mũi tên (điểm đầu) tới điểm nối p, rồi đoạn ngang dài land theo hướng u. */
export interface Arm { p: Pt; u: Pt; land: number; lines: Pt[][] }
/** z: cỡ mũi tên. tip: tên khối đầu mũi tên của AutoCAD, bỏ trống là mũi tên đặc. old: kiểu LEADER đời cũ. */
export interface LeadS { type: 'leader'; arms: Arm[]; z: number; tip?: string; curved?: boolean; text?: TextS; old?: boolean }

export const NO_TIP = '_NONE';
export const landEnd = (a: Arm) => add(a.p, mul(a.u, a.land));
/** Các điểm của một nét, tính cả đoạn ngang. */
export const leadPath = (a: Arm, l: Pt[]) => [...l, a.p, ...(a.land > 0 ? [landEnd(a)] : [])].filter((p, i, v) => !i || dist(p, v[i - 1]) > 1e-9);

function arrow(v: Pt[], z: number, tip = ''): Shape | null {
  if (!(z > 0) || /NONE/.test(tip) || dist(v[0], v[1]) < 2 * z - 1e-9) return null; // đoạn đầu quá ngắn: AutoCAD cũng bỏ mũi tên
  const [a] = v, u = unit(sub(v[1], a));
  if (/DOT/.test(tip)) { const q = z / (/SMALL/.test(tip) ? 8 : 2); return mkHatch([[{ x: a.x - q, y: a.y, b: 1 }, { x: a.x + q, y: a.y, b: 1 }]], 'SOLID', 1, 0); }
  const n = mul(perp(u), z / 6), b = add(a, mul(u, z));
  return mkHatch([poly([a, add(b, n), sub(b, n)], true).v], 'SOLID', 1, 0);
}
/** Nét cong: như AutoCAD, đi thẳng tới cuối đoạn ngang và tiếp tuyến với đoạn đó. */
function bend(a: Arm, l: Pt[]) {
  const q = landEnd(a), ps = [...l, a.land > 0 ? q : a.p];
  if (ps.length > 2) return fitSpline(ps, false, a.land > 0 ? [unit(sub(ps[1], ps[0])), a.u] : undefined);
  if (!(a.land > 0)) return null;
  const d = dist(ps[0], q) / 3;
  return mkSpline(3, [0, 0, 0, 0, 1, 1, 1, 1], [ps[0], add(ps[0], mul(unit(sub(a.p, ps[0])), d)), sub(q, mul(a.u, d)), q]);
}
let cache = new WeakMap<LeadS, Shape[]>(); FONTS.reset.push(() => { cache = new WeakMap(); });
/** Các hình tạo nên đường dẫn: mũi tên, nét, chữ. */
export function leadParts(e: LeadS): Shape[] {
  let out = cache.get(e);
  if (out) return out;
  out = [];
  for (const a of e.arms) for (const l of a.lines) {
    const v = leadPath(a, l);
    if (v.length < 2) continue;
    const t = arrow(v, e.z, e.tip);
    if (t) out.push(t);
    out.push((e.curved && bend(a, l)) || poly(v));
  }
  if (e.text) out.push(e.text);
  cache.set(e, out);
  return out;
}
/** Như leadParts, kèm layer, màu và kiểu nét của đường dẫn. */
export const leadEnts = (e: LeadS & Partial<Props> & { id?: number }): Entity[] => leadParts(e).map(s => ({ ...s, layer: e.layer ?? '0', color: e.color, ltype: e.ltype, lw: e.lw, ...(e.under && { under: e.under }), ...(e.cl !== undefined && { cl: e.cl }), ...(e.tl !== undefined && { tl: e.tl }), ...(e.wl !== undefined && { wl: e.wl }), ...(e.lts !== undefined && { lts: e.lts }), id: e.id ?? 0 }) as Entity);

const textBounds = (t: TextS) => boxOf(textCorners(t));
/** Nhánh duy nhất nằm ngang thì đổi được bên khi kéo chữ sang phía kia của mũi tên. */
const level = (e: LeadS) => !!e.text && Math.abs(Math.sin(e.text.rot)) < 1e-9 && e.arms.every(a => a.land > 0 && Math.abs(a.u.y) < 1e-9);
const gapOf = (e: LeadS, a: Arm) => { const b = textBounds(e.text!), x = landEnd(a).x; return a.u.x > 0 ? b.x0 - x : x - b.x1; };
/** Đặt điểm nối của nhánh sát mép chữ, ở bên phải (g = -1) hoặc bên trái chữ (g = 1). */
const attach = (t: TextS, a: Arm, g: number, gap: number): Arm => { const b = textBounds(t); return { ...a, u: pt(g, 0), p: pt(g > 0 ? b.x0 - gap - a.land : b.x1 + gap + a.land, a.p.y) }; };
/** Phía của mũi tên so với chữ: 1 là bên trái, -1 là bên phải, 0 là nằm trong bề ngang chữ. */
const side = (e: LeadS) => { const b = textBounds(e.text!), l = e.arms[0].lines[0], x = l[l.length - 1].x; return x < b.x0 ? 1 : x > b.x1 ? -1 : 0; };

/** Dời chữ cùng điểm nối, đầu mũi tên đứng yên. */
export function slideLead(e: LeadS, d: Pt): LeadS {
  const n: LeadS = { ...e, arms: e.arms.map(a => ({ ...a, p: add(a.p, d) })), ...(e.text && { text: { ...e.text, p: add(e.text.p, d) } }) };
  if (!level(e) || e.arms.length !== 1 || !e.arms[0].lines.length) return n;
  const g = side(n), a = n.arms[0];
  return g && g !== side(e) && g !== Math.sign(a.u.x) ? { ...n, arms: [attach(n.text!, a, g, gapOf(e, e.arms[0]))] } : n;
}
/** Đổi chữ; nhánh nối vào mép chữ nào thì đi theo mép đó. */
export function retext(e: LeadS, t: TextS | undefined): LeadS {
  const { text, ...g } = e;
  if (!t) return g;
  if (!text || !level(e) || !level({ ...e, text: t })) return { ...g, text: t };
  return { ...g, text: t, arms: e.arms.map(a => attach(t, a, Math.sign(a.u.x), gapOf(e, a))) };
}
/** Đổi cỡ chữ; mũi tên, đoạn ngang và khoảng cách tới chữ co giãn theo. */
export function sizeLead(e: LeadS, h: number): LeadS {
  const k = h / (e.text?.h ?? e.z), o = e.arms[0] && landEnd(e.arms[0]);
  if (!(k > 0) || !Number.isFinite(k) || !o) return e;
  const text = e.text && transform(e.text, scaling(o, k)), arms = e.arms.map((a, i) => ({ ...a, land: a.land * k, ...(i && { p: transform({ type: 'point' as const, p: a.p }, scaling(o, k)).p }) }));
  const d = sub(landEnd(arms[0]), o); // giữ nguyên điểm nối của nhánh đầu
  return { ...e, z: e.z * k, arms: arms.map((a, i) => (i ? { ...a, p: add(a.p, d) } : a)), ...(text && { text: transform(text, translate(d)) }) };
}
/** Đường dẫn mới theo cỡ chữ h: ps đi từ mũi tên tới điểm nối, chữ nằm phía ngoài. */
export function mkLead(ps: Pt[], h: number, o: { s?: string; bare?: boolean; curved?: boolean; look?: Partial<TextS> } = {}): LeadS {
  const p = ps[ps.length - 1], g = p.x < ps[ps.length - 2].x - 1e-9 ? -1 : 1, a: Arm = { p, u: pt(g, 0), land: o.s ? h * 2 : 0, lines: [ps.slice(0, -1)] }, q = landEnd(a);
  return { type: 'leader', arms: [a], z: h, ...(o.bare && { tip: NO_TIP }), ...(o.curved && { curved: true }), ...(o.s && { text: { type: 'text', p: pt(q.x + (g * h) / 2, q.y + h / 2), h, rot: 0, s: o.s, ha: g < 0 ? 2 : 0, va: 3, ...o.look } }) };
}
/** Thêm một mũi tên; mũi tên ở phía bên kia chữ thì mở nhánh mới từ mép đó. */
export function addTip(e: LeadS, q: Pt): LeadS {
  if (level(e)) {
    const b = textBounds(e.text!), g = q.x < b.x0 ? 1 : q.x > b.x1 ? -1 : 0, i = e.arms.findIndex(a => Math.sign(a.u.x) === g);
    if (g && i < 0) return { ...e, arms: [...e.arms, { ...attach(e.text!, e.arms[0], g, gapOf(e, e.arms[0])), lines: [[q]] }] };
    if (i >= 0) return { ...e, arms: e.arms.map((a, k) => (k === i ? { ...a, lines: [...a.lines, [q]] } : a)) };
  }
  const i = e.arms.reduce((m, a, k) => (dist(a.p, q) < dist(e.arms[m].p, q) ? k : m), 0);
  return { ...e, arms: e.arms.map((a, k) => (k === i ? { ...a, lines: [...a.lines, [q]] } : a)) };
}
/** Bỏ nét gần q nhất; null nếu chỉ còn một nét. */
export function dropTip(e: LeadS, q: Pt): LeadS | null {
  if (e.arms.reduce((n, a) => n + a.lines.length, 0) < 2) return null;
  let best = [0, 0], bd = Infinity;
  e.arms.forEach((a, i) => a.lines.forEach((l, j) => { const v = [...l, a.p]; for (let k = 1; k < v.length; k++) { const s = sub(v[k], v[k - 1]), t = Math.min(1, Math.max(0, dot(sub(q, v[k - 1]), s) / (dot(s, s) || 1))), d = dist(q, add(v[k - 1], mul(s, t))); if (d < bd) { bd = d; best = [i, j]; } } }));
  const arms = e.arms.map((a, i) => (i === best[0] ? { ...a, lines: a.lines.filter((_, j) => j !== best[1]) } : a)).filter(a => a.lines.length);
  return { ...e, arms };
}
export const mapLead = (e: LeadS, M: (p: Pt) => Pt, V: (u: Pt) => Pt, k: number, text?: TextS): LeadS => ({ ...e, z: e.z * k, arms: e.arms.map(a => { const w = V(a.u), l = Math.hypot(w.x, w.y); return { p: M(a.p), u: l > 1e-12 ? unit(w) : a.u, land: a.land * l, lines: a.lines.map(v => v.map(M)) }; }), ...(text && { text }) });

// ---------- Điểm nắm: các đỉnh của từng nét, rồi điểm nối của từng nhánh, cuối cùng là chữ ----------
export const leadGrips = (e: LeadS): Pt[] => [...e.arms.flatMap(a => a.lines.flat()), ...e.arms.map(a => a.p), ...(e.text ? [e.text.p] : [])];
export function moveLeadGrip(e: LeadS, i: number, p: Pt): LeadS {
  const n = e.arms.reduce((s, a) => s + a.lines.flat().length, 0), old = leadGrips(e)[i];
  if (!old) return e;
  if (i >= n) return !e.text && e.arms.length > 1 ? { ...e, arms: e.arms.map((a, k) => (k === i - n ? { ...a, p } : a)) } : slideLead(e, sub(p, old));
  let c = 0;
  return { ...e, arms: e.arms.map(a => ({ ...a, lines: a.lines.map(l => l.map(q => (c++ === i ? p : q))) })) };
}
export function stretchLead(e: LeadS, inside: (p: Pt) => boolean, d: Pt): LeadS {
  const n: LeadS = { ...e, arms: e.arms.map(a => ({ ...a, lines: a.lines.map(l => l.map(q => (inside(q) ? add(q, d) : q))) })) };
  if (e.text) return inside(e.text.p) ? { ...slideLead(e, d), arms: slideLead(n, d).arms } : n;
  return { ...n, arms: n.arms.map(a => (inside(a.p) ? { ...a, p: add(a.p, d) } : a)) };
}
export const leadBox = (e: LeadS) => { const bs = leadParts(e).map(bbox); return bs.length ? boxOf(bs.flatMap(b => [pt(b.x0, b.y0), pt(b.x1, b.y1)])) : boxOf([e.arms[0]?.p ?? e.text?.p ?? pt(0, 0)]); };
