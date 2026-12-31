/** In nhiều khung (MULTIPLOT): nhận ra các tờ từ khung, khối và hình chữ nhật được chọn; tự chọn khổ và hướng giấy. */
import { tr } from './lang';
import type { Doc } from './doc';
import type { Entity, InsertS, Shape } from './entities';
import type { Cmd, Runner } from './runner';
import type { Ink } from './ctb';
import { printable } from './doc';
import { bbox } from './entities';
import { expand, insertMat, nameOf, partOn } from './blocks';
import { valuesOf } from './frame';
import { Pt, add, ang, dist, dot, mul, norm, polar, pt, sub } from './geom';
import { apply as applyP, boundsOf, rotation, transform } from './ops';
import { PAPERS, Plot, SCALES, plotSheet, scaleText } from './plot';
import { isPick, pickOne } from './commands2';

/** Một tờ trên bản vẽ. c: tâm; rot: hướng đọc; w, h: bề ngang và cao khi đọc xuôi, theo đơn vị bản vẽ. */
export interface Sheet { id: number; sp: number; label: string; c: Pt; rot: number; w: number; h: number; /** Khung của HeronCAD: đã biết khổ và tỷ lệ. */ frame?: { paper: string; k: number } }
export interface SheetOpts { /** Trống: tự nhận. */ paper: string; /** Khổ dùng khi không nhận ra. */ other: string; margin: number; /** null: tự chọn. */ scale: number | null; turn: '' | 'L' | 'P' }

const Q = Math.PI / 2;
/** Hình chữ nhật của bốn đỉnh theo thứ tự, hoặc null. rot trong [0, 90 độ). */
function rectOf(v: Pt[]): { c: Pt; rot: number; w: number; h: number } | null {
  const [a, b, c, d] = v, u = sub(b, a), t = sub(d, a), w = dist(a, b), h = dist(a, d); if (!(w > 0 && h > 0) || !Number.isFinite(w * h)) return null;
  const tol = 1e-3 * Math.max(w, h); if (Math.abs(dot(u, t)) > 1e-3 * w * h || dist(add(b, t), c) > tol) return null;
  return aim({ c: mul(add(a, c), 0.5), rot: ang(u), w, h }, 0);
}
/** Cùng hình chữ nhật, gọi hướng đọc là hướng cạnh gần góc want nhất. */
function aim<T extends { rot: number; w: number; h: number }>(r: T, want: number): T {
  const k = Math.round((want - r.rot) / Q), odd = Math.abs(k) % 2 === 1; return { ...r, rot: tidy(r.rot + k * Q), w: odd ? r.h : r.w, h: odd ? r.w : r.h };
}
/** Góc trong (-180, 180], bỏ sai số quanh các góc vuông. */
const tidy = (a: number) => { let r = norm(a); if (r > Math.PI + 1e-9) r -= 2 * Math.PI; const q = Math.round(r / Q) * Q; return Math.abs(r - q) < 1e-6 ? q : r; };
type Rect = NonNullable<ReturnType<typeof rectOf>>;
export function polyRect(e: Shape): Rect | null {
  if (e.type !== 'poly') return null; let v = e.v; const n = v.length;
  if (n === 5 && dist(v[0], v[4]) <= 1e-6 * (dist(v[0], v[1]) + dist(v[1], v[2]))) v = v.slice(0, 4); else if (n !== 4 || !e.closed) return null;
  return v.some(p => p.b) ? null : rectOf(v);
}
/** Khung ghép từ bốn đoạn thẳng, nằm theo góc rot. */
function lineRect(es: Entity[], rot: number): Rect | null {
  const m = rotation(pt(0, 0), -rot), H: [number, number, number][] = [], V: typeof H = [];
  const put = (p: Pt, q: Pt) => { const a = applyP(m, p), b = applyP(m, q), L = dist(a, b), t = 1e-4 * L; if (!L) return; if (Math.abs(a.y - b.y) <= t) H.push([Math.min(a.x, b.x), Math.max(a.x, b.x), (a.y + b.y) / 2]); else if (Math.abs(a.x - b.x) <= t) V.push([Math.min(a.y, b.y), Math.max(a.y, b.y), (a.x + b.x) / 2]); };
  for (const e of es) if (e.type === 'line') put(e.a, e.b); else if (e.type === 'poly') e.v.forEach((p, i) => { const q = e.v[i + 1] ?? (e.closed ? e.v[0] : null); if (q && !p.b) put(p, q); });
  const long = (l: typeof H) => l.sort((a, b) => b[1] - b[0] - (a[1] - a[0])).slice(0, 120), hs = long(H), vs = long(V); let best: Rect | null = null;
  for (const [i, a] of hs.entries()) for (const b of hs.slice(i + 1)) {
    const x0 = a[0], x1 = a[1], y0 = Math.min(a[2], b[2]), y1 = Math.max(a[2], b[2]), w = x1 - x0, h = y1 - y0, t = 1e-3 * Math.max(w, h);
    if (!(h > t) || Math.abs(b[0] - x0) > t || Math.abs(b[1] - x1) > t || (best && w * h <= best.w * best.h) || ![x0, x1].every(x => vs.some(v => Math.abs(v[2] - x) <= t && v[0] <= y0 + t && v[1] >= y1 - t))) continue;
    best = { c: applyP(rotation(pt(0, 0), rot), pt((x0 + x1) / 2, (y0 + y1) / 2)), rot, w, h };
  }
  return best;
}
const local = (s: { c: Pt; rot: number }, p: Pt) => applyP(rotation(pt(0, 0), -s.rot), sub(p, s.c));
const holds = (s: Rect, p: Pt, t = 1e-3 * Math.max(s.w, s.h)) => { const q = local(s, p); return Math.abs(q.x) <= s.w / 2 + t && Math.abs(q.y) <= s.h / 2 + t; };
const midOf = (e: Shape) => { const b = bbox(e); return pt((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2); };
export const corners = (s: { c: Pt; rot: number; w: number; h: number }): Pt[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => add(s.c, add(polar(pt(0, 0), (x * s.w) / 2, s.rot), polar(pt(0, 0), (y * s.h) / 2, s.rot + Q))));

/** Hướng chữ chiếm phần lớn trong khung; null khi không có chữ hoặc không rõ. */
function reading(es: Shape[], r: Rect): number | null {
  const n = [0, 0, 0, 0]; let all = 0;
  for (const e of es) if (e.type === 'text' && e.s && holds(r, midOf(e))) { const k = (e.rot - r.rot) / Q, q = Math.round(k); all += e.s.length; if (Math.abs(k - q) < 0.02) n[((q % 4) + 4) % 4] += e.s.length; }
  const i = n.indexOf(Math.max(...n)); return all && n[i] > all * 0.6 ? r.rot + i * Q : null;
}
function ofInsert(d: Doc, e: Entity & InsertS): Omit<Sheet, 'id' | 'sp' | 'label'> | null {
  const own = /^KHUNG (A[0-4]) (NGANG|DUNG)$/i.exec(e.def.name), k = Math.abs(e.sx);
  if (own && Math.abs(k - Math.abs(e.sy)) <= 1e-9 * k) {
    const paper = own[1].toUpperCase(), [a, b] = PAPERS[paper], [w, h] = own[2].toUpperCase() === 'NGANG' ? [b, a] : [a, b], m = insertMat(e), r = rectOf([pt(0, 0), pt(w, 0), pt(w, h), pt(0, h)].map(p => applyP(m, p)));
    if (r) return { ...aim(r, facing(expand(e), e, r)), frame: { paper, k } };
  }
  const es = expand(e).filter(x => partOn(x, d.vis())), ink = es.filter(x => !['wipe', 'point', 'xline'].includes(x.type) && printable(d.layer(x.layer)));
  // Nét khung có khi nằm ở layer không in, nên khung tìm trong mọi nét thấy được
  let r: Rect | null = null; for (const x of es) { const q = polyRect(x); if (q && (!r || q.w * q.h > r.w * r.h)) r = q; }
  const l = lineRect(es, e.rot); if (l && (!r || l.w * l.h > r.w * r.h * 1.0001)) r = l;
  // Ô nhỏ bên trong một ký hiệu không phải khung: khung phải ôm phần lớn hình của khối
  if (r && ink.filter(x => holds(r!, midOf(x))).length * 2 >= ink.length) return aim(r, facing(es, e, r));
  const body = ink.filter(x => !(x.type === 'text' && x.tag)), b = boundsOf((body.length ? body : ink).map(x => transform(x as Shape, rotation(pt(0, 0), -e.rot)))); if (!b) return null;
  const w = b.x1 - b.x0, h = b.y1 - b.y0; if (!(w > 0 && h > 0)) return null;
  const s = { c: applyP(rotation(pt(0, 0), e.rot), pt((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2)), rot: e.rot, w, h }; return aim(s, facing(es, e, s));
}
/** Khối thường đọc theo góc chèn; khối bị lật thì theo hướng chữ trong nó, không có chữ thì theo hướng gần xuôi nhất. */
const facing = (es: Shape[], e: InsertS, r: Rect) => (e.sx * e.sy > 0 ? e.rot + (e.sx < 0 ? Math.PI : 0) : reading(es, r) ?? 0);

export interface Found { sheets: Sheet[]; /** Đối tượng không phải khung. */ skipped: number; /** Khung nằm trong khung khác. */ nested: number }
export function sheetsOf(d: Doc, es: Entity[]): Found {
  let skipped = 0, nested = 0, texts: Entity[] | null = null; const all: (Sheet & { plain: boolean })[] = [];
  for (const e of es) {
    let r: Omit<Sheet, 'id' | 'sp' | 'label'> | null = null; if (e.type === 'insert') r = ofInsert(d, e);
    else { const p = polyRect(e); if (p) { texts ??= d.list(e.sp ?? 0).filter(x => d.isVisible(x)).flatMap((x): Entity[] => (x.type === 'insert' ? expand(d.face(x) as typeof x) : [x])).filter(x => x.type === 'text'); r = aim(p, reading(texts, p) ?? 0); } }
    if (!r) { skipped++; continue; }
    const v = e.type === 'insert' ? valuesOf(e) : {}; all.push({ ...r, id: e.id, sp: e.sp ?? 0, plain: e.type !== 'insert', label: v.SO_BAN_VE || v.TEN_BAN_VE || (e.type === 'insert' && !nameOf(e.def).startsWith('*') ? nameOf(e.def) : '') });
  }
  const inside = (a: Sheet, b: Sheet) => corners(a).every(p => holds(b, p)), out: typeof all = [];
  // Đường bao vẽ quanh nhiều khung của HeronCAD không phải là một tờ
  const big = all.filter(b => !(b.plain && all.some(a => a.frame && a !== b && a.w * a.h < b.w * b.h * 0.9 && inside(a, b))));
  nested += all.length - big.length;
  for (const a of big.sort((a, b) => Number(!!b.frame) - Number(!!a.frame) || b.w * b.h - a.w * a.h)) if (out.some(b => a.sp === b.sp && inside(a, b))) nested++; else { const at = out.findIndex(b => a.sp === b.sp && b.plain && inside(b, a)); if (at >= 0) { nested++; out.splice(at, 1); } out.push(a); }
  // Các tờ cùng tên khối thì đánh số để phân biệt trong danh sách và tên file
  const seen = new Map<string, number>(), many = (s: string) => out.filter(x => x.label === s).length > 1, nth = (s: string) => { const n = (seen.get(s) ?? 0) + 1; seen.set(s, n); return n; };
  return { sheets: inOrder(out).map(({ plain: _, ...s }, i) => ({ ...s, label: !s.label ? tr`Trang ${i + 1}` : many(s.label) ? `${s.label} (${nth(s.label)})` : s.label })), skipped, nested };
}
/** Trên xuống dưới, trái sang phải; các khung lệch nhau ít vẫn là một hàng. */
export function inOrder<T extends { c: Pt; rot: number; w: number; h: number }>(l: T[]): T[] {
  const tall = (s: T) => { const y = corners(s).map(p => p.y); return Math.max(...y) - Math.min(...y); }, rest = [...l].sort((a, b) => b.c.y - a.c.y), out: T[] = [];
  while (rest.length) { const top = rest[0], row = rest.filter(s => Math.abs(top.c.y - s.c.y) <= Math.min(tall(top), tall(s)) / 2); out.push(...row.sort((a, b) => a.c.x - b.c.x)); for (const s of row) rest.splice(rest.indexOf(s), 1); }
  return out;
}

/** Các khổ và tỷ lệ thu nhỏ chuẩn khớp với cỡ của khung. */
export function guess(s: Pick<Sheet, 'w' | 'h' | 'frame'>): { paper: string; k: number }[] {
  if (s.frame) return [{ paper: s.frame.paper, k: 1 / s.frame.k }];
  const a = Math.min(s.w, s.h), b = Math.max(s.w, s.h);
  return Object.entries(PAPERS).flatMap(([paper, [p, q]]) => SCALES.filter(([, k]) => k <= 1 && Math.abs((a * k) / p - 1) < 0.005 && Math.abs((b * k) / q - 1) < 0.005).map(([, k]) => ({ paper, k })));
}
export interface Fitted { paper: string; w: number; h: number; margin: number; k: number; clipped: boolean; /** Khổ giấy chỉ là khổ mặc định. */ unsure: boolean; label: string }
export function fitSheet(s: Sheet, o: SheetOpts): Fitted {
  const g = guess(s), hit = o.paper ? g.find(x => x.paper === o.paper) : g.length === 1 ? g[0] : g.find(x => x.paper === o.other), paper = o.paper || hit?.paper || o.other, [a, b] = PAPERS[paper] ?? PAPERS.A3;
  // Gần vuông thì luôn in ngang, để vài phần nghìn sai số không làm các trang lúc ngang lúc đứng
  const wide = o.turn ? o.turn === 'L' : s.w >= s.h * 0.99, [w, h] = wide ? [b, a] : [a, b], exact = !!hit && wide === s.w >= s.h && (o.scale === null || Math.abs(o.scale / hit.k - 1) < 1e-6), margin = exact ? 0 : o.margin;
  const aw = w - 2 * margin, ah = h - 2 * margin, k = o.scale ?? (exact ? hit!.k : Math.min(aw / s.w, ah / s.h)), clipped = !exact && (s.w * k > aw + 0.01 || s.h * k > ah + 0.01);
  return { paper, w, h, margin, k, clipped, unsure: !o.paper && !hit, label: `${paper} ${wide ? tr('ngang') : tr('đứng')}, ${scaleText(k)}` };
}
export function plotFramed(d: Doc, s: Sheet, o: SheetOpts, ink: Ink): Plot { const f = fitSheet(s, o); return { ...plotSheet(d, s, { w: f.w, h: f.h, margin: f.margin, k: f.k, ink }), clipped: f.clipped }; }
/** Xoay hình trên giấy một phần tư vòng, ngược chiều kim đồng hồ. */
export const quarter = (s: Sheet): Sheet => ({ ...s, rot: tidy(s.rot - Q), w: s.h, h: s.w });

/** Phần chọn của lệnh MULTIPLOT. */
export function* cSheets(h: Runner, done: (f: Found) => void): Cmd {
  while (!h.sel.size) {
    const a = yield { kind: 'select', msg: tr('Quét chọn các khung, khối hoặc hình chữ nhật cần in, Enter để tiếp tục'), opts: { B: tr('Cùng tên khối') } };
    if (!a || !('opt' in a)) break;
    const p = yield* pickOne(h, tr('Chọn một khối mẫu')); if (!isPick(p)) continue;
    if (p.e.type !== 'insert') { h.log(tr('Đối tượng này không phải khối.'), true); continue; }
    const n = nameOf(p.e.def).toLowerCase(); for (const e of h.doc.visible()) if (e.type === 'insert' && nameOf(e.def).toLowerCase() === n) h.sel.add(e.id);
  }
  const es = [...h.sel].flatMap(i => h.doc.get(i) ?? []); if (!es.length) return;
  const f = sheetsOf(h.doc, es);
  if (f.skipped) h.log(tr`Bỏ qua ${f.skipped} đối tượng không phải khung.`); if (f.nested) h.log(tr`Bỏ qua ${f.nested} khung lồng nhau.`);
  if (!f.sheets.length) { h.log(tr('Không có khung nào để in trong các đối tượng đã chọn.'), true); return; }
  h.sel.clear(); done(f);
}
