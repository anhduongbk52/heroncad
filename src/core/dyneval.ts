/** Tính hình của khối động: đổi một tham số thì chạy các hành động gắn với nó trên hình đang có của lần chèn, như AutoCAD. */
import { Pt, TAU, add, ang, dist, dot, mul, norm, perp, polar, pt, sub, unit } from './geom';
import type { AttS, Entity, HatchS, InsertS, Props, Shape, TextS } from './entities';
import { follow, rebond } from './bond';
import { rebondDims } from './dimbond';
import { type BlockDef, insertMat, makeAtts, tagsOf, uses } from './blocks';
import { type Keep, type Klass, type Raw, boundTo, up } from './dynkeep';
import { type DNode, type Pair, type VSet, fromBits, fromText } from './dynnode';
import type { Doc } from './doc';
import type { Mat } from './ops';
import * as O from './ops';
import { tr } from './lang';
const num = (v: number) => String(+v.toFixed(4));

/** Các nút của một định nghĩa khối động. bad: những loại tham số chưa tính được; có loại đó thì khối giữ nguyên hình. */
export interface Graph { list: DNode[]; at: Map<number, DNode>; byH: Map<string, DNode>; bad: string[] }
const graphs = new WeakMap<Keep, Graph>();
const CONS = /^(|(Base|End|)[XY]Delta|(Updated)?(Base|End)|Updated(Base|End)?[XY]|Scale|[XY]Scale|AngleDelta|Flip|UpdatedFlip)$/;
const LABEL: Record<string, () => string> = { HORIZONTALCONSTRAINTPARAMETER: () => tr('ràng buộc kích thước ngang'), VERTICALCONSTRAINTPARAMETER: () => tr('ràng buộc kích thước dọc'), ALIGNEDCONSTRAINTPARAMETER: () => tr('ràng buộc kích thước'), LINEARCONSTRAINTPARAMETER: () => tr('ràng buộc kích thước'), RADIALCONSTRAINTPARAMETER: () => tr('ràng buộc bán kính'), DIAMETRICCONSTRAINTPARAMETER: () => tr('ràng buộc đường kính'), ANGULARCONSTRAINTPARAMETER: () => tr('ràng buộc góc'), PROPERTIESTABLE: () => tr('bảng thuộc tính khối'), USERPARAMETER: () => tr('tham số người dùng') };
export function graphOf(def: BlockDef): Graph | null {
  const k = def.dyn; if (!k) return null; let g = graphs.get(k); if (g) return g;
  const list: DNode[] = [], bad = new Set<string>();
  for (const r of k.raws) { const n = r.k?.dxf ?? r.t; if (!n.startsWith('BLOCK')) continue; const cls = n.slice(5), x = r.t === 'ACAD_PROXY_OBJECT' && !r.c.some(p => p[0] === 100 && p[1].trim() === 'AcDbEvalExpr') ? fromBits(cls, r.c as Pair[]) : fromText(cls, r.c); if (x) list.push(x); else if (cls !== 'PARAMDEPENDENCYBODY') bad.add(LABEL[cls]?.() ?? cls.toLowerCase()); }
  const at = new Map(list.map(n => [n.id, n])); g = { list, at, byH: new Map(list.map(n => [n.h, n])), bad: [] };
  for (const n of list) { if (/ACTION$/.test(n.cls) && n.con?.some(c => !CONS.test(c.name))) bad.add(n.cls.toLowerCase()); if (n.cls === 'SCALEACTION' && n.kind) bad.add(tr('tỷ lệ riêng theo một trục')); if (n.cls === 'ROTATEACTION' && n.ents!.some(h => g!.byH.get(h)?.cls === 'XYPARAMETER')) bad.add(tr('xoay tham số XY')); }
  g.bad.push(...bad); graphs.set(k, g); return g;
}
/** Định nghĩa gốc của lần chèn nếu nó là khối động. */
export const homeOf = (e: InsertS): BlockDef | null => { const d = e.def.of ?? e.def; return d.dyn ? d : null; };

/** Tình trạng hiện tại: điểm của từng tham số và hành động, trạng thái lật, chữ của tham số chọn (trạng thái hiện hình, tra bảng). */
interface State { ents: Entity[]; /** Hình trước khi đổi, để gạch mặt cắt đi theo đường bao. */ was: readonly Entity[]; pts: Map<number, Pt[]>; flip: Map<number, boolean>; str: Map<number, string>; ang: Map<number, number>; log: Op[] }
/** Một thao tác đã làm, ghi vào lịch sử của lần chèn để AutoCAD dựng lại được. */
type Op = { id: number; k: string; v: number | string | Pt | boolean };
const TWO = /^(LINEAR|POLAR|XY|ROTATION|FLIP|ALIGNMENT)PARAMETER$/, ONE = /^(POINT|BASEPOINT|LOOKUP|VISIBILITY)PARAMETER$/, isParam = (n?: DNode): n is DNode => !!n && /PARAMETER$/.test(n.cls);
const start = (n: DNode): Pt[] => (TWO.test(n.cls) ? [n.p!, n.p2!, ...(n.cls === 'ROTATIONPARAMETER' ? [n.q!] : n.cls === 'POLARPARAMETER' ? [add(n.p!, pt(10, 0))] : [])] : ONE.test(n.cls) ? [n.p!] : n.cls === 'ROTATEACTION' || n.cls === 'SCALEACTION' ? [n.q!] : []);
const visOf = (n: DNode, ents: readonly Entity[]) => n.vis!.find(v => ents.every(e => !e.tie || !n.all!.includes(e.tie.h) || v.ents.includes(e.tie.h) === !e.inv)) ?? n.vis![0];
function fresh(d: BlockDef, g: Graph): State {
  const ents = d.ents.map(e => ({ ...e })), st: State = { ents, was: ents, pts: new Map(), flip: new Map(), str: new Map(), ang: new Map(), log: [] };
  for (const n of g.list) { const p = start(n); if (p.length) st.pts.set(n.id, p); if (n.cls === 'FLIPPARAMETER') st.flip.set(n.id, false); if (n.vis?.length) st.str.set(n.id, visOf(n, d.ents).name); }
  look(st, g); return st;
}
// ---------- Đọc giá trị của lần chèn ----------
const kids = (raws: readonly Raw[]) => { const at = new Map(raws.map(r => [up(r.c.find(p => p[0] === 5)![1]), r])); return { at, dict: (r?: Raw) => { const out = new Map<string, Raw>(); let n = ''; for (const [c, v] of r?.c ?? []) if (c === 3) n = v.trim(); else if ((c === 350 || c === 360) && n) { const x = at.get(up(v)); if (x) out.set(n, x); n = ''; } return out; } }; };
const parts = (k: Keep) => { const t = kids(k.raws), top = t.dict(t.at.get(k.roots[0][1])), app = t.dict(top.get('AppDataCache')); return { top, app, data: t.dict(app.get('ACAD_ENHANCEDBLOCKDATA')) }; };
const bodyOf = (r: Raw) => { const i = r.c.findIndex(p => p[0] === 100 && p[1].trim() === 'AcDbXrecord'); return r.c.slice(i + 1).filter((p, j) => j || p[0] !== 280); };
interface Data { head: Pair[]; pts: Pt[]; nz?: number; s?: string; v: number[] }
function dataOf(r: Raw): Data {
  const b = bodyOf(r), h = b[0]?.[0] === 1071 ? 4 : 0, l = b.slice(h), pts: Pt[] = [], v: number[] = []; let nz: number | undefined, s: string | undefined;
  for (let i = 0; i < l.length; i++) { const [c, x] = l[i]; if (c === 10) { const z = parseFloat(l[i + 2]?.[1] ?? '0'), p = pt(parseFloat(x), parseFloat(l[i + 1]?.[1] ?? '0')); if (Math.abs(z) > 0.5 && !p.x && !p.y) nz = z; else pts.push(p); i += 2; } else if (c === 1) s = x; else if (c === 40 || c === 70) v.push(parseFloat(x)); }
  return { head: b.slice(0, h), pts, v, ...(nz !== undefined && { nz }), ...(s !== undefined && { s }) };
}
const history = (r?: Raw): Op[] => { if (!r) return []; const b = bodyOf(r), out: Op[] = []; for (let i = 1; i < b.length; i++) if (b[i][0] === 1071 && b[i + 1]?.[0] === 300) { const id = parseInt(b[i][1], 10), k = b[i + 1][1], [c, x] = b[i + 2] ?? [0, '']; out.push({ id, k, v: c === 11 ? pt(parseFloat(x), parseFloat(b[i + 3]?.[1] ?? '0')) : c === 1 ? x : c === 70 ? parseInt(x, 10) !== 0 : parseFloat(x) }); i += c === 11 ? 4 : 2; } return out; };
function stateOf(e: InsertS, d: BlockDef, g: Graph): State {
  const st = fresh(d, g); if (!e.def.of && !e.rep) return st;
  if (e.def.of) { const byI = new Map(d.ents.flatMap(x => (x.tie?.i !== undefined ? [[x.tie.i, x.tie] as const] : []))), h = d.dyn!.h; st.ents = e.def.ents.map(x => { if (!x.tie || x.tie.d === h) return x; const t = x.tie.i === undefined ? undefined : byI.get(x.tie.i); return t ? { ...x, tie: t } : x; }); st.was = st.ents; }
  if (!e.rep) return st;
  const { app, data } = parts(e.rep);
  for (const [k, r] of data) { const n = g.at.get(+k); if (!n) continue; const v = dataOf(r), w = st.pts.get(n.id); if (w && v.pts.length) st.pts.set(n.id, w.map((p, i) => v.pts[i] ?? p)); if (n.cls === 'FLIPPARAMETER') st.flip.set(n.id, !!v.v[0]); else if (/^(STRETCH|MOVE)ACTION$/.test(n.cls) && v.v.length) st.ang.set(n.id, v.v[0]); if (v.s !== undefined && (n.vis || n.cls === 'LOOKUPPARAMETER')) st.str.set(n.id, v.s); }
  st.log = history(app.get('ACAD_ENHANCEDBLOCKHISTORY')); return st;
}
// ---------- Chạy hành động ----------
const EPS = 1e-9, dirOf = (n: DNode, p: Pt[]) => (dist(p[0], p[1]) > EPS ? unit(sub(p[1], p[0])) : dist(n.p!, n.p2!) > EPS ? unit(sub(n.p2!, n.p!)) : pt(1, 0));
function shift(e: Entity, idx: number[], d: Pt): Entity {
  if (e.type === 'poly') return { ...e, v: O.bend(e.v, e.v.map((q, i) => (idx.includes(i) ? { ...q, ...add(q, d) } : q)), e.closed) };
  if (e.type === 'line') return { ...e, a: idx.includes(0) ? add(e.a, d) : e.a, b: idx.includes(1) ? add(e.b, d) : e.b };
  if (e.type === 'arc' && idx.length === 1) { const q = polar(e.c, e.r, idx[0] ? e.a1 : e.a0), k = e.r * 1e-6; return O.stretch(e, { x0: q.x - k, y0: q.y - k, x1: q.x + k, y1: q.y + k }, d) as Entity; }
  return idx.length ? (O.transform(e as Shape, O.translate(d)) as Entity) : e;
}
/** Áp phép biến đổi cho các đối tượng và tham số có handle trong hs. */
function carry(st: State, g: Graph, hs: readonly string[], m: Mat, spin = 0, depth = 0) {
  const on = new Set(hs); st.ents = st.ents.map(e => (e.tie && on.has(e.tie.h) ? (O.transform(e as Shape, m) as Entity) : e));
  const next: [DNode, Pt[], Pt[]][] = [];
  for (const h of hs) { const n = g.byH.get(h), p = n && st.pts.get(n.id); if (p) { const q = p.map(q => O.apply(m, q)); st.pts.set(n!.id, q); if (n!.chain && isParam(n)) next.push([n!, p, q]); } if (n && spin && /^(STRETCH|MOVE)ACTION$/.test(n.cls)) st.ang.set(n.id, norm((st.ang.get(n.id) ?? n.ang ?? 0) + spin)); }
  // Tham số được phép nối chuỗi thì hành động của nó chạy theo
  for (const [n, a, b] of next) react(st, g, n, a, b, depth + 1);
}
/** Tham số n vừa đổi điểm từ a sang b (lật: f). */
function react(st: State, g: Graph, n: DNode, a: Pt[], b: Pt[], depth = 0) {
  if (depth > 20) return;
  const val = (name: string): number => { const m = /^(Base|End|)([XY])Delta$/.exec(name); if (!m) return 0; const i = m[1] === 'End' ? 1 : 0, d = sub(b[i] ?? b[0], a[i] ?? a[0]); return m[2] === 'X' ? d.x : d.y; };
  for (const x of g.list) {
    if (!/ACTION$/.test(x.cls) || x.cls === 'LOOKUPACTION' || !x.con?.some(c => c.id === n.id)) continue;
    const mv = () => { const d = pt(x.con![0].id === n.id ? val(x.con![0].name) : 0, x.con![1].id === n.id ? val(x.con![1].name) : 0); return O.apply(O.rotation(pt(0, 0), st.ang.get(x.id) ?? x.ang ?? 0), mul(d, x.mul || 1)); };
    /** Tham số khác bị kéo một phần: tính chất của nó đổi, nên hành động của nó chạy tiếp nếu được phép nối chuỗi. */
    const pull = (d: Pt) => { for (const k of x.nbind ?? []) { const t = g.at.get(k.id), p = st.pts.get(k.id); if (!t || !p) continue; const q = p.map((v, i) => (k.i.includes(i) ? add(v, d) : v)); if ((t.cls === 'ROTATIONPARAMETER' || t.cls === 'POLARPARAMETER') && k.i.includes(0) && k.i.includes(1)) q[2] = add(p[2], d); st.pts.set(k.id, q); if (t.chain) react(st, g, t, p, q, depth + 1); } };
    if (x.cls === 'MOVEACTION') { const d = mv(); if (Math.hypot(d.x, d.y) > 0) carry(st, g, x.ents!, O.translate(d), 0, depth); }
    else if (x.cls === 'STRETCHACTION') { const d = mv(); if (!(Math.hypot(d.x, d.y) > 0)) continue; const by = new Map(x.bind!.map(k => [k.h, k.i])); st.ents = st.ents.map(e => { const i = e.tie && by.get(e.tie.h); return i ? shift(e, i, d) : e; }); pull(d); }
    else if (x.cls === 'POLARSTRETCHACTION') {
      const t = ang(sub(b[1], b[0])) - ang(sub(a[1], a[0])), d = add(sub(b[0], a[0]), mul(dirOf(n, b), (dist(b[0], b[1]) - dist(a[0], a[1])) * (x.mul || 1))), r = O.rotation(a[0], t), by = new Map(x.bind!.map(k => [k.h, k.i])), all = new Set(x.whole);
      st.ents = st.ents.map(e => { if (!e.tie) return e; if (all.has(e.tie.h)) return O.transform(e as Shape, r) as Entity; const i = by.get(e.tie.h); if (!i) return e; const go = (q: Pt) => add(O.apply(r, q), d); return e.type === 'line' ? { ...e, a: i.includes(0) ? go(e.a) : e.a, b: i.includes(1) ? go(e.b) : e.b } : e.type === 'poly' ? { ...e, v: e.v.map((q, j) => (i.includes(j) ? { ...q, ...go(q) } : q)) } : (O.transform(e as Shape, O.compose(O.translate(d), r)) as Entity); });
      for (const k of x.nbind!) { const p = st.pts.get(k.id); if (p) st.pts.set(k.id, p.map((q, i) => (k.i.includes(i) ? add(O.apply(r, q), d) : q))); }
    } else if (x.cls === 'ROTATEACTION') { const t = ang(sub(b[1], b[0])) - ang(sub(a[1], a[0])); if (Math.abs(Math.sin(t / 2)) > 1e-12) { const o = x.free ? b[0] : st.pts.get(x.id)![0]; carry(st, g, x.ents!, O.rotation(o, t), t, depth); } if (x.free) st.pts.set(x.id, [b[0]]); }
    else if (x.cls === 'SCALEACTION') { const l = dist(a[0], a[1]), k = l > EPS ? dist(b[0], b[1]) / l : 1; const o = x.free ? a[0] : st.pts.get(x.id)![0]; if (k > EPS && Math.abs(k - 1) > 1e-12) carry(st, g, x.ents!, O.scaling(o, k), 0, depth); if (x.free) { const d = sub(b[0], a[0]); if (Math.hypot(d.x, d.y) > 0) carry(st, g, x.ents!, O.translate(d), 0, depth); st.pts.set(x.id, [b[0]]); } }
    else if (x.cls === 'ARRAYACTION') array(st, x, n, b);
  }
}
/** Mảng: giữ phần tử đầu, chép lại theo chiều dài mới. */
function array(st: State, x: DNode, n: DNode, p: Pt[]) {
  const on = new Set(x.ents), seen = new Set<string>(), first = st.ents.filter(e => e.tie && !e.tie.arr && on.has(e.tie.h) && !seen.has(e.tie.h) && seen.add(e.tie.h)), rest = st.ents.filter(e => !e.tie || !on.has(e.tie.h) || first.includes(e)), v = sub(p[1], p[0]), cnt = (l: number, o: number) => (Math.abs(o) > EPS ? Math.max(1, Math.min(5000, Math.floor(Math.abs(l / o) + 1e-6))) : 1), more: Entity[] = []; let id = st.ents.reduce((m, e) => Math.max(m, e.id), 0);
  const xy = n.cls === 'XYPARAMETER', u = xy ? pt(Math.sign(v.x) || 1, 0) : dirOf(n, p), w = pt(0, Math.sign(v.y) || 1), nx = xy ? cnt(v.x, x.dx!) : cnt(dist(p[0], p[1]), x.dx!), ny = xy ? cnt(v.y, x.dy!) : 1;
  for (let j = 0; j < Math.min(ny, Math.ceil(20000 / nx)); j++) for (let i = 0; i < nx; i++) if (i || j) { const m = O.translate(add(mul(u, i * Math.abs(x.dx!)), mul(w, j * Math.abs(x.dy!)))); for (const e of first) { const { bond, ...c } = O.transform(e as Shape, m) as Entity & HatchS; more.push({ ...c, id: ++id, tie: { ...e.tie!, arr: true } } as Entity); } }
  st.ents = [...rest, ...more];
}
const put = (st: State, g: Graph, n: DNode, b: Pt[]) => { const a = st.pts.get(n.id)!; st.pts.set(n.id, b); react(st, g, n, a, b); };
/** Giá trị nằm trong giới hạn của tham số; from là giá trị ở định nghĩa gốc. */
export function fit(v: number, s: VSet | undefined, from: number): number {
  if (!s) return v; if (s.t & 8 && s.list.length) return [from, ...s.list].reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  if (s.t & 4 && s.inc > 0) { const k = Math.round((v - from) / s.inc); v = from + k * s.inc; if (s.t & 1 && v < s.min - 1e-9) v += Math.ceil((s.min - v) / s.inc - 1e-9) * s.inc; if (s.t & 2 && v > s.max + 1e-9) v -= Math.ceil((v - s.max) / s.inc - 1e-9) * s.inc; return v; }
  if (s.t & 1) v = Math.max(v, s.min); if (s.t & 2) v = Math.min(v, s.max); return v;
}
type Key = 'd' | 'a' | 'x' | 'y' | 'f' | 's';
/** Khung của tham số XY: góc đối diện nằm ở phía nào thì giữ phía đó. */
function setNum(st: State, g: Graph, n: DNode, k: Key, v: number, hold = 0) {
  const p = st.pts.get(n.id)!;
  if (n.cls === 'POINTPARAMETER') { put(st, g, n, [k === 'x' ? pt(v, p[0].y) : pt(p[0].x, v)]); return; }
  if (n.cls === 'XYPARAMETER') { const d = sub(p[1], p[0]), s = sub(n.p2!, n.p!), l = (o: number, w: number) => (Math.sign(o) || Math.sign(w) || 1) * v; put(st, g, n, [p[0], k === 'x' ? pt(p[0].x + l(d.x, s.x), p[1].y) : pt(p[1].x, p[0].y + l(d.y, s.y))]); return; }
  if (k === 'a') { put(st, g, n, [p[0], polar(p[0], dist(p[0], p[1]), ang(sub(p[2], p[0])) + turned(st, g, n) * v), ...p.slice(2)]); return; }
  const u = dirOf(n, p); if (hold === 1) { put(st, g, n, [sub(p[1], mul(u, v)), p[1]]); return; } const keep = p.slice(2);
  if (n.base === 1) { const c = mul(add(p[0], p[1]), 0.5); put(st, g, n, [sub(c, mul(u, v / 2)), add(c, mul(u, v / 2)), ...keep]); } else put(st, g, n, [p[0], add(p[0], mul(u, v)), ...keep]);
}
/** Lật soi gương cả tham số góc, nhưng giá trị của nó giữ nguyên: -1 khi đang bị lật một số lẻ lần. */
/* Pháp tuyến của tham số trong dữ liệu lần chèn cũng đổi dấu theo: AutoCAD dựa vào đó để biết chiều của góc. */
const turned = (st: State, g: Graph, n: DNode) => { let s = 1; for (const x of g.list) if (x.cls === 'FLIPACTION' && x.ents!.includes(n.h) && st.flip.get(x.con![0].id)) s = -s; return s; };
function numOf(st: State, n: DNode, k: Key, g?: Graph): number {
  const p = st.pts.get(n.id)!; if (n.cls === 'POINTPARAMETER') return k === 'x' ? p[0].x : p[0].y; if (n.cls === 'XYPARAMETER') return Math.abs(k === 'x' ? p[1].x - p[0].x : p[1].y - p[0].y);
  if (k === 'a') { const t = norm((g ? turned(st, g, n) : 1) * (ang(sub(p[1], p[0])) - ang(sub(p[2], p[0])))); return TAU - t < 1e-9 ? 0 : t; } return dist(p[0], p[1]);
}
const base0 = (n: DNode, k: Key): number => numOf({ pts: new Map([[n.id, start(n)]]) } as State, n, k);
function setFlip(st: State, g: Graph, n: DNode, on: boolean) {
  if (st.flip.get(n.id) === on) return; st.flip.set(n.id, on); const [a, b] = st.pts.get(n.id)!;
  for (const x of g.list) if (x.cls === 'FLIPACTION' && x.con?.some(c => c.id === n.id)) { const m = O.mirroring(a, dist(a, b) > EPS ? b : add(a, dirOf(n, [a, b]))); carry(st, g, x.ents!, m); for (const h of x.ents!) { const t = g.byH.get(h); if (t && /^(STRETCH|MOVE)ACTION$/.test(t.cls)) st.ang.set(t.id, norm(-(st.ang.get(t.id) ?? t.ang ?? 0))); } }
}
function setVis(st: State, n: DNode, name: string): boolean {
  const v = n.vis!.find(v => v.name === name); if (!v) return false; st.str.set(n.id, name); const all = new Set(n.all), on = new Set(v.ents);
  st.ents = st.ents.map(e => { if (!e.tie || !all.has(e.tie.h) || on.has(e.tie.h) === !e.inv) return e; if (!on.has(e.tie.h)) return { ...e, inv: true as const }; const { inv, ...r } = e; return r as Entity; }); return true;
}
const colKey = (name: string): Key => (/Angle|Rotation/i.test(name) ? 'a' : /Flip/i.test(name) ? 'f' : /String|Visib|State/i.test(name) ? 's' : /X(Distance)?$/i.test(name) ? 'x' : /Y(Distance)?$/i.test(name) ? 'y' : 'd');
const cell = (st: State, g: Graph, c: NonNullable<DNode['cols']>[number], s: string): boolean => {
  const n = g.at.get(c.id); if (!n) return false; const k = colKey(c.name); if (s === '') return true;
  if (n.cls === 'FLIPPARAMETER') return !!st.flip.get(n.id) === (s === n.states![1] || +s === 1); if (n.vis || n.cls === 'LOOKUPPARAMETER') return (st.str.get(n.id) ?? '') === s; return Math.abs(numOf(st, n, k, g) - parseFloat(s)) < 1e-6 * Math.max(1, Math.abs(parseFloat(s)));
};
/** Giá trị hiện của các bảng tra, tính lại từ những tham số khác. */
function look(st: State, g: Graph) { for (const x of g.list) if (x.cls === 'LOOKUPACTION') for (let j = 0; j < x.cols!.length; j++) { const c = x.cols![j]; if (!c.look) continue; const ins = x.cols!.map((c, i) => ({ c, i })).filter(o => !o.c.look), has = (r: string[]) => ins.every(o => cell(st, g, o.c, r[o.i])), old = x.rows!.find(r => r[j] === st.str.get(c.id)), r = old && has(old) ? old : x.rows!.find(has); st.str.set(c.id, r ? r[j] : c.miss); } }
function setLook(st: State, g: Graph, n: DNode, s: string): boolean {
  const x = g.list.find(x => x.cls === 'LOOKUPACTION' && x.cols!.some(c => c.look && c.id === n.id)), j = x?.cols!.findIndex(c => c.look && c.id === n.id) ?? -1, r = x?.rows!.find(r => r[j] === s); if (!x || !r) return false;
  x.cols!.forEach((c, i) => { const t = g.at.get(c.id); if (c.look || !t || r[i] === '') return; const k = colKey(c.name); if (t.cls === 'FLIPPARAMETER') setFlip(st, g, t, r[i] === t.states![1] || +r[i] === 1); else if (t.vis) setVis(st, t, r[i]); else if (t.cls === 'LOOKUPPARAMETER') setLook(st, g, t, r[i]); else if (Number.isFinite(parseFloat(r[i]))) setNum(st, g, t, k, parseFloat(r[i])); });
  st.str.set(n.id, s); return true;
}
// ---------- Tính chất và điểm nắm ----------
export interface DynProp { id: number; key: Key; label: string; desc: string; v: number | string; /** Chọn trong danh sách. */ opts?: string[]; angle?: true; ro?: true }
function live(st: State, g: Graph): Set<string> | null { const n = g.list.find(n => n.vis), v = n?.vis!.find(v => v.name === st.str.get(n.id)); return v?.nodes.length ? new Set([...v.nodes, n!.h]) : null; }
const lists = (s?: VSet, from = 0) => (s && s.t & 8 && s.list.length ? { opts: [...new Set([from, ...s.list].map(v => num(v)))] } : {});
function propsIn(st: State, g: Graph): DynProp[] {
  const on = live(st, g);
  return g.list.flatMap((n): DynProp[] => {
    if (!isParam(n) || !n.show || (on && !on.has(n.h))) return []; const o = { id: n.id, desc: n.desc ?? '' }, l = n.label ?? n.name, nm = (key: Key, label: string, desc = n.desc ?? '', s = n.set): DynProp => ({ ...o, key, label, desc, v: numOf(st, n, key, g), ...lists(s, base0(n, key)) });
    switch (n.cls) {
      case 'LINEARPARAMETER': return [nm('d', l)]; case 'POLARPARAMETER': return [nm('d', l), { ...nm('a', n.label2!, n.desc2, n.set2), angle: true }]; case 'XYPARAMETER': return [nm('x', l), nm('y', n.label2!, n.desc2, n.set2)];
      case 'ROTATIONPARAMETER': return [{ ...nm('a', l), angle: true }]; case 'POINTPARAMETER': return [nm('x', `${l} X`), nm('y', `${l} Y`)];
      case 'FLIPPARAMETER': return [{ ...o, key: 'f', label: l, v: n.states![st.flip.get(n.id) ? 1 : 0], opts: n.states! }]; case 'VISIBILITYPARAMETER': return [{ ...o, key: 's', label: l, v: st.str.get(n.id) ?? '', opts: n.vis!.map(v => v.name) }];
      case 'LOOKUPPARAMETER': { const x = g.list.find(x => x.cls === 'LOOKUPACTION' && x.cols!.some(c => c.look && c.id === n.id)), j = x?.cols!.findIndex(c => c.look && c.id === n.id) ?? -1; return x?.cols![j].ro ? [{ ...o, key: 's', label: l, v: st.str.get(n.id) ?? '', ro: true }] : x ? [{ ...o, key: 's', label: l, v: st.str.get(n.id) ?? '', opts: [...new Set(x.rows!.map(r => r[j]).filter(s => s))] }] : []; }
    }
    return [];
  });
}
export interface DynGrip { id: number; p: Pt; kind: 'move' | 'turn' | 'flip' | 'list' | 'align'; /** Hướng kéo, trong tọa độ bản vẽ. */ dir?: Pt; prop?: DynProp }
/** Vị trí điểm nắm trong khối: điểm của tham số, cộng độ lệch riêng quay theo hướng hiện tại. */
function gripAt(st: State, g: Graph, x: DNode): { p: Pt; n: DNode; end: number } | null {
  const c = x.grips!.map(i => g.at.get(i)?.con?.[0]), n = c[0] && g.at.get(c[0].id); if (!n || !isParam(n)) return null; const end = /End/.test(c[0]!.name) ? 1 : 0, p = st.pts.get(n.id)!, o = sub(x.p!, start(n)[end]); if (Math.hypot(o.x, o.y) < 1e-6) return { p: p[end], n, end };
  if (!n.p2) return { p: add(p[end], o), n, end }; const u = dirOf(n, start(n)), w = dirOf(n, p); return { p: add(p[end], add(mul(w, dot(o, u)), mul(perp(w), dot(o, perp(u))))), n, end };
}
const memo = new WeakMap<InsertS, { props: DynProp[]; grips: DynGrip[] }>();
/** Tính chất và điểm nắm của lần chèn khối động; null nếu không phải khối động hoặc có loại tham số chưa tính được. */
export function dynOf(e: InsertS): { props: DynProp[]; grips: DynGrip[] } | null {
  let r = memo.get(e); if (r) return r; const d = homeOf(e), g = d && graphOf(d); if (!g || g.bad.length) return null;
  const st = stateOf(e, d, g), m = insertMat(e), on = live(st, g), props = propsIn(st, g), grips: DynGrip[] = [];
  for (const x of g.list) if (/GRIP$/.test(x.cls) && (!on || on.has(x.h) || x.cls === 'VISIBILITYGRIP')) { const a = gripAt(st, g, x); if (!a) continue; const p = O.apply(m, a.p), pr = props.find(o => o.id === a.n.id), dir = a.n.p2 && a.n.cls !== 'ROTATIONPARAMETER' ? sub(O.apply(m, add(a.p, mul(dirOf(a.n, st.pts.get(a.n.id)!), a.end || a.n.cls !== 'LINEARPARAMETER' ? 1 : -1))), p) : undefined;
    const kind = x.cls === 'FLIPGRIP' ? 'flip' : x.cls === 'ALIGNMENTGRIP' ? 'align' : x.cls === 'ROTATIONGRIP' ? 'turn' : x.cls === 'LOOKUPGRIP' || x.cls === 'VISIBILITYGRIP' ? 'list' : 'move'; if (kind === 'list' && !pr?.opts) continue; grips.push({ id: x.id, p, kind, ...(dir && { dir }), ...(pr && { prop: pr }) }); }
  memo.set(e, (r = { props, grips })); return r;
}
/** Lý do khối động không chỉnh được trong HeronCAD, hoặc rỗng. */
export const whyDyn = (d: BlockDef): string => { const g = graphOf(d.of ?? d); return g?.bad.length ? tr`Khối động "${(d.of ?? d).name}" có ${g.bad.join(', ')}: dữ liệu và hình được giữ nguyên, nhưng HeronCAD chưa chỉnh được.` : ''; };

// ---------- Ghi kết quả ----------
const HEADS: Record<string, [number, number]> = { POLARPARAMETER: [11323277, 15401870], POLARSTRETCHACTION: [82519608, 111249311], ROTATIONPARAMETER: [50242585, 68333042], FLIPPARAMETER: [6887019, 9372877], FLIPGRIP: [575085, 763560], ROTATEACTION: [4195796, 5656503], LINEARPARAMETER: [18597260, 25303744], STRETCHACTION: [6895636, 9291323], VISIBILITYPARAMETER: [135625452, 184556386], POINTPARAMETER: [11324608, 15407465], MOVEACTION: [1553528, 2094574], SCALEACTION: [2551693, 3435815], XYPARAMETER: [2550941, 3467982], ALIGNMENTPARAMETER: [82446124, 112284408], ALIGNMENTGRIP: [6886097, 9208651], BASEPOINTPARAMETER: [82437801, 112294725], LOOKUPPARAMETER: [18605567, 25317787] };
const REPCLS: Klass = { dxf: 'ACDB_BLOCKREPRESENTATION_DATA', cpp: 'AcDbBlockRepresentationData', app: 'ObjectDBX Classes', fl: '1153', ent: '0' };
const real = (v: number) => { const s = String(+v.toFixed(12)); return /[.e]/.test(s) ? s : s + '.0'; }, P3 = (p: Pt, z = 0): Pair[] => [[10, real(p.x)], [20, real(p.y)], [30, real(z)]];
function save(e: InsertS, d: BlockDef, g: Graph, st: State): Keep {
  const old = e.rep ? parts(e.rep) : null, raws: Raw[] = [], add = (t: string, h: string, own: string, body: Pair[], k?: Klass) => raws.push({ t, c: [[5, h], [102, '{ACAD_REACTORS'], [330, own], [102, '}'], [330, own], ...body], ...(k && { k }) }), dict = (h: string, own: string, l: [string, string][]) => add('DICTIONARY', h, own, [[100, 'AcDbDictionary'], [280, '1'], [281, '1'], ...l.flatMap(([n, x]): Pair[] => [[3, n], [360, x]])]), rec = (h: string, own: string, b: Pair[]) => add('XRECORD', h, own, [[100, 'AcDbXrecord'], [280, '1'], ...b]);
  const rows: [string, Pair[]][] = [], hid = old?.app.get('ACAD_ENHANCEDBLOCKHDATA');
  for (const n of g.list) {
    const o = old?.data.get(String(n.id)), was = o && dataOf(o), h = HEADS[n.cls], head: Pair[] = was ? was.head : h ? [[1071, String(h[0])], [1071, String(h[1])], [70, '25'], [70, '104']] : [], p = st.pts.get(n.id), nz: Pair[] = was && was.nz === undefined ? [] : n.p2 ? P3(pt(0, 0), -turned(st, g, n)) : [];
    if (!h) { if (o) rows.push([String(n.id), bodyOf(o)]); continue; }
    if (/PARAMETER$/.test(n.cls)) rows.push([String(n.id), [...head, ...p!.slice(0, 2).flatMap(q => P3(q)), ...(n.p2 ? nz : []), ...p!.slice(2).flatMap(q => P3(q)), ...(n.cls === 'FLIPPARAMETER' ? [[70, st.flip.get(n.id) ? '1' : '0'] as Pair] : []), ...(n.vis || n.cls === 'LOOKUPPARAMETER' ? [[1, st.str.get(n.id) ?? ''] as Pair] : [])]]);
    else if (p) rows.push([String(n.id), [...head, ...P3(p[0])]]); else if (/^(STRETCH|MOVE|POLARSTRETCH)ACTION$/.test(n.cls)) rows.push([String(n.id), [...head, [40, real(st.ang.get(n.id) ?? n.ang ?? 0)]]]);
    else if (n.cls === 'FLIPGRIP') { /* Cờ đầu: nút này đang bị một phép lật khác soi gương. Cờ sau: chính nó đang lật. */ const f = g.at.get(n.action ?? 0)?.con?.[0].id ?? g.list.find(q => q.cls === 'FLIPPARAMETER' && q.grips![0] === n.id)?.id, fp = g.at.get(f ?? -1); rows.push([String(n.id), [...head, [70, fp && turned(st, g, fp) < 0 ? '1' : '0'], [70, f && st.flip.get(f) ? '1' : '0']]]); } else if (o) rows.push([String(n.id), bodyOf(o)]);
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const log: Pair[] = [[1070, '2'], ...st.log.flatMap((o): Pair[] => [[1071, String(o.id)], [300, o.k], ...(typeof o.v === 'number' ? [[40, real(o.v)] as Pair] : typeof o.v === 'string' ? [[1, o.v] as Pair] : typeof o.v === 'boolean' ? [[70, o.v ? '1' : '0'] as Pair] : ([[11, real(o.v.x)], [21, real(o.v.y)], [31, '0.0']] as Pair[]))])];
  dict('K1', 'K0', [['AcDbRepData', 'K2'], ['AppDataCache', 'K3']]); add(REPCLS.dxf, 'K2', 'K1', [[100, 'AcDbBlockRepresentationData'], [70, '1'], [340, d.dyn!.h]], REPCLS);
  dict('K3', 'K1', [['ACAD_ENHANCEDBLOCKDATA', 'K4'], ...(hid ? [['ACAD_ENHANCEDBLOCKHDATA', 'K6'] as [string, string]] : []), ['ACAD_ENHANCEDBLOCKHISTORY', 'K5']]); dict('K4', 'K3', rows.map(([n], i) => [n, `KD${i}`])); rows.forEach(([, b], i) => rec(`KD${i}`, 'K4', b)); if (hid) rec('K6', 'K3', bodyOf(hid)); rec('K5', 'K3', log);
  return { h: 'KI', x: 'K0', roots: [['AcDbBlockRepresentation', 'K1']], raws, to: d.dyn!.h };
}
/** Lần chèn mới từ tình trạng st. Tên khối ẩn danh do nơi đưa vào bản vẽ đặt. */
function build(e: InsertS, d: BlockDef, g: Graph, st: State): InsertS {
  look(st, g); if (st.ents.some(x => x.type === 'hatch' && x.bond)) { const now = new Map(st.ents.map(x => [x.id, x])), had = new Map(st.was.map(x => [x.id, x])); st.ents = st.ents.map(x => (x.type === 'hatch' && x.bond ? follow(x, i => now.get(i), i => had.get(i), () => true) : x)); }
  const ents = st.ents.map((x, i) => ({ ...x, id: i + 1 })); rebond(st.ents, ents); rebondDims(st.ents, ents); const def: BlockDef = { name: '*U', base: d.base, ents, of: d }, n: InsertS = { ...e, def, rep: save(e, d, g, st) }; if (!e.att?.length) return n;
  const was = new Map(tagsOf(e.def).map(t => [t.tag, t])), now = new Map(tagsOf(def).map(t => [t.tag, t])), at = (t?: Entity & TextS) => t && JSON.stringify([t.p, t.rot, t.h, t.inv]), made = makeAtts(n, (t, v) => e.att!.find(a => a.tag === t)?.s ?? v);
  return { ...n, att: e.att.map((a): AttS & Props => { const w = was.get(a.tag), q = now.get(a.tag), m = made?.find(x => x.tag === a.tag); if (!w || !q || !m || at(w) === at(q)) return a; const { inv, ...r } = { ...m, ...(a.fld && { fld: a.fld }) } as AttS & Props; return q.inv ? { ...r, inv: true as const } : r; }) };
}
const open = (e: InsertS) => { const d = homeOf(e), g = d && graphOf(d); return g && !g.bad.length ? { d, g, st: stateOf(e, d, g) } : null; };
const setIn = (st: State, g: Graph, n: DNode, key: Key, v: number | string): boolean => {
  if (key === 'f') { const on = v === n.states?.[1] || v === 1; if (!on && v !== n.states?.[0] && v !== 0) return false; setFlip(st, g, n, on); return true; }
  if (key === 's') return n.vis ? setVis(st, n, String(v)) : !g.list.some(x => x.cols?.some(c => c.look && c.ro && c.id === n.id)) && setLook(st, g, n, String(v));
  const x = typeof v === 'number' ? v : parseFloat(v); if (!Number.isFinite(x)) return false; const set = key === 'y' || (key === 'a' && n.cls === 'POLARPARAMETER') ? n.set2 : n.set, w = n.cls === 'POINTPARAMETER' ? x : fit(x, set, base0(n, key)); if ((key === 'd' || key === 'x' || key === 'y') && n.cls !== 'POINTPARAMETER' && w < 0) return false; setNum(st, g, n, key, w); return true;
};
/** Đổi một tính chất. Trả null khi giá trị không hợp lệ. */
export function setDyn(e: InsertS, id: number, key: Key, v: number | string): InsertS | null {
  const o = open(e), n = o?.g.at.get(id); if (!o || !n || !setIn(o.st, o.g, n, key, v)) return null; const p = propsIn(o.st, o.g).find(p => p.id === id && p.key === key); if (p) o.st.log = [...o.st.log.filter(l => l.id !== id || l.k !== p.label), { id, k: p.label, v: key === 'f' ? !!o.st.flip.get(id) : p.v }]; return build(e, o.d, o.g, o.st);
}
/** Kéo điểm nắm tới q (tọa độ bản vẽ). */
export function dragDyn(e: InsertS, grip: number, q: Pt): InsertS | null {
  const o = open(e), x = o?.g.at.get(grip), a = o && x && gripAt(o.st, o.g, x), inv = O.invert(insertMat(e)); if (!o || !x || !a || !inv) return null; const { st, g } = o, n = a.n, p = st.pts.get(n.id)!, t = add(O.apply(inv, q), sub(p[a.end], a.p)); if (!pullTo(st, g, n, a.end, t)) return null;
  st.log = [...st.log.filter(l => l.id !== grip), { id: grip, k: 'GRIPLOC', v: st.pts.get(n.id)![a.end] }]; return build(e, o.d, g, st);
}
function pullTo(st: State, g: Graph, n: DNode, end: number, t: Pt): boolean {
  const p = st.pts.get(n.id)!, d = sub(t, p[0]);
  switch (n.cls) {
    case 'POINTPARAMETER': put(st, g, n, [t]); return true;
    case 'LINEARPARAMETER': { const u = dirOf(n, p), f = base0(n, 'd'); if (n.base === 1) { const c = mul(add(p[0], p[1]), 0.5); setNum(st, g, n, 'd', Math.max(0, fit(2 * dot(sub(t, c), end ? u : mul(u, -1)), n.set, f))); } else if (end) setNum(st, g, n, 'd', Math.max(0, fit(dot(d, u), n.set, f))); else setNum(st, g, n, 'd', Math.max(0, fit(dot(sub(p[1], t), u), n.set, f)), 1); return true; }
    case 'ROTATIONPARAMETER': if (dist(t, p[0]) < EPS) return false; setNum(st, g, n, 'a', fit(norm(turned(st, g, n) * (ang(d) - ang(sub(p[2], p[0])))), n.set, base0(n, 'a'))); return true;
    case 'POLARPARAMETER': { if (!end || dist(t, p[0]) < EPS) return false; const r = Math.max(0, fit(dist(t, p[0]), n.set, base0(n, 'd'))); const s = turned(st, g, n), o = ang(sub(p[2], p[0])); put(st, g, n, [p[0], polar(p[0], r, o + s * fit(norm(s * (ang(d) - o)), n.set2, base0(n, 'a'))), p[2]]); return true; }
    case 'XYPARAMETER': { if (!end) return false; const s = sub(n.p2!, n.p!), one = (v: number, w: number, set: VSet | undefined, f: number) => (Math.sign(w) || 1) * Math.max(0, fit(v * (Math.sign(w) || 1), set, f)); put(st, g, n, [p[0], pt(p[0].x + one(d.x, s.x, n.set, base0(n, 'x')), p[0].y + one(d.y, s.y, n.set2, base0(n, 'y')))]); return true; }
  }
  return false;
}
/** Dựng lại lần chèn từ định nghĩa d bằng cách làm lại lịch sử của nó; dùng khi khối gốc vừa được sửa. */
export function replay(e: InsertS, d: BlockDef): InsertS | null {
  const g = graphOf(d), old = open(e); if (!g || g.bad.length || !old) return null; const st = fresh(d, g), log = old.st.log.length ? old.st.log : propsIn(old.st, old.g).map((p): Op => ({ id: p.id, k: p.label, v: p.key === 'f' ? !!old.st.flip.get(p.id) : p.v }));
  for (const l of log) {
    const x = g.at.get(l.id); if (!x) continue; if (l.k === 'GRIPLOC' && typeof l.v === 'object') { const a = gripAt(st, g, x); if (a) pullTo(st, g, a.n, a.end, l.v); continue; }
    if (l.k === 'GRIPFLIP') { const a = gripAt(st, g, x); if (a) setFlip(st, g, a.n, !!l.v); continue; }
    const p = propsIn(st, g).find(p => p.id === l.id && p.label === l.k) ?? propsIn({ ...st, str: new Map() }, g).find(p => p.id === l.id && p.label === l.k), key = p?.key ?? (x.cls === 'FLIPPARAMETER' ? 'f' : x.vis || x.cls === 'LOOKUPPARAMETER' ? 's' : x.cls === 'ROTATIONPARAMETER' ? 'a' : 'd'); if (typeof l.v !== 'object') setIn(st, g, x, key, typeof l.v === 'boolean' ? (l.v ? 1 : 0) : l.v);
  }
  st.log = log; look(st, g); return build(e, d, g, st);
}
/** Thay hình của đối tượng id bằng s. Hình riêng vừa tính của khối động được đặt vào một khối ẩn danh mới; khối cũ không còn ai dùng thì bỏ. */
export function place(doc: Doc, id: number, s: Shape) { if (s.type !== 'insert' || !s.def.of || s.def.name !== '*U') { doc.replace(id, s); return; } doc.run(() => { const old = doc.get(id); doc.replace(id, settle(doc, s)); if (old?.type === 'insert') sweep(doc, old.def); }); }
const sweep = (doc: Doc, d: BlockDef) => { if (d.of && doc.block(d.name)) doc.removeBlock(d.name); };
function settle(doc: Doc, n: InsertS): InsertS { let i = 1; while (doc.block(`*U${i}`)) i++; const name = `*U${i}`; doc.defineBlock({ ...n.def, name, of: doc.block(n.def.of!.name) ?? n.def.of! }); return { ...n, def: doc.block(name)! }; }
/** Lần chèn trở về đúng như định nghĩa gốc. */
export function resetDyn(e: InsertS): InsertS | null { const d = homeOf(e); if (!d || (!e.def.of && !e.rep)) return null; const { rep, ...r } = e, n: InsertS = { ...r, def: d }; return e.att?.length ? { ...n, att: makeAtts(n, (t, v) => e.att!.find(a => a.tag === t)?.s ?? v) } : n; }
const shapeOf = (e: Entity): string => { const n = (v: number) => +v.toFixed(6) + 0, p = (q: Pt) => [n(q.x), n(q.y)]; switch (e.type) { case 'line': return JSON.stringify([p(e.a), p(e.b)]); case 'circle': return JSON.stringify([p(e.c), n(e.r)]); case 'arc': return JSON.stringify([p(e.c), n(e.r), n(e.a0), n(e.a1)]); case 'ellipse': return JSON.stringify([p(e.c), p(e.mj), n(e.ratio), n(e.a0), n(e.a1)]); case 'poly': return JSON.stringify([e.closed, e.v.map(v => [...p(v), n(v.b)])]); case 'spline': return JSON.stringify([e.c.map(p), e.knots.map(n)]); case 'point': return JSON.stringify(p(e.p)); default: return ''; } };
/** Lý do không lưu được khối old với hình mới ents, hoặc null. HeronCAD chưa tính lại được ràng buộc hình học: nét đang bị ràng buộc mà mất hay đổi hình thì ràng buộc trỏ vào chỗ trống, và AutoCAD xóa luôn tham số khi sửa lỗi file. */
export function tiedDown(old: BlockDef | null | undefined, ents: readonly Entity[]): string | null {
  const k = old?.dyn, hs = k && boundTo(k); if (!k || !hs?.size) return null; const now = new Map(ents.flatMap(e => (e.tie?.d === k.h ? [[e.tie.h, e] as const] : []))); let n = 0;
  for (const e of old!.ents) if (e.tie?.d === k.h && hs.has(e.tie.h)) { const x = now.get(e.tie.h); if (!x || x.type !== e.type || shapeOf(x) !== shapeOf(e)) n++; }
  return n ? tr`Khối "${old!.name}" có ràng buộc hình học và ${n} đối tượng đang bị ràng buộc đã bị xóa hoặc đổi hình. Lưu như vậy sẽ hỏng tham số của khối, nên HeronCAD chưa lưu. Hãy hoàn tác phần đó; các đối tượng khác vẫn thêm và sửa được.` : null;
}
/** Dấu của các đối tượng trong định nghĩa khối động vừa sửa: mỗi dấu chỉ thuộc một đối tượng, đối tượng mới có dấu mới. */
export function stampAll(d: BlockDef): BlockDef {
  const seen = new Set<string>(); let i = d.ents.reduce((m, e) => Math.max(m, e.tie?.i ?? 0), 0), dirty = false;
  const ents = d.ents.map(e => { if (e.tie?.d === d.dyn!.h && !seen.has(e.tie.h)) { seen.add(e.tie.h); return e; } dirty = true; i++; return { ...e, tie: { d: d.dyn!.h, h: `N${i}`, i } }; }); return dirty ? { ...d, ents } : d;
}
const LOOK = new Set(['layer', 'color', 'ltype', 'lw', 'cl', 'tl', 'wl', 'under', 'lts', 'tra', 'xd', 'inv']), BARE = new Set(['id', 'tie', 'bond']);
const same = (a: unknown, b: unknown) => { const s = (v: unknown) => JSON.stringify(v, (k, x) => (k === 'id' || k === 'bond' || k === 'tie' ? undefined : k === 'def' ? x?.name : typeof x === 'number' ? +x.toFixed(6) + 0 : x)); return a === b || s(a) === s(b); };
/** Khối gốc đổi từ was sang now mà chưa tính lại được tham số: đưa các chỗ khác nhau vào hình riêng v. Đối tượng mới không thuộc tham số nào nên nằm đúng chỗ vẽ trong khối gốc. ok = false khi có chỗ không đưa vào được mà vẫn chắc là đúng hình. */
function patch(v: BlockDef, was: BlockDef, now: BlockDef): { ents: Entity[]; ok: boolean } {
  const key = (e: Entity) => (e.tie?.d === was.dyn!.h ? e.tie.h : ''), old = new Map(was.ents.map(e => [key(e), e])), cur = new Map(now.ents.map(e => [key(e), e])), bound = v.net ? boundTo(v.net) : new Set<string>(), at = new Map<number, Entity[]>(); old.delete('');
  for (const e of v.ents) if (e.tie?.i !== undefined) at.set(e.tie.i, [...(at.get(e.tie.i) ?? []), e]);
  const to = new Map<Entity, Entity | null>(); let ok = true;
  for (const [h, a] of old) {
    const b = cur.get(h); if (b === a) continue; const ks = b ? [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => !BARE.has(k) && !same(a[k as keyof Entity], b[k as keyof Entity])) : [], form = ks.filter(k => !LOOK.has(k)); if (b && !ks.length) continue;
    const mine = a.tie!.i === undefined ? undefined : at.get(a.tie!.i); if (!mine) { ok = false; continue; }
    for (const x of mine) {
      // Đối tượng đã bị tham số đổi khác khối gốc thì không biết hình mới phải ra sao
      const still = x.type === a.type && Object.keys({ ...a, ...x }).every(k => LOOK.has(k) || BARE.has(k) || same(a[k as keyof Entity], x[k as keyof Entity]));
      if ((!b || form.length) && x.tie && bound.has(x.tie.h) || (form.length && !still)) { ok = false; continue; }
      if (!b) { to.set(x, null); continue; }
      const n = { ...(form.length ? b : x), id: x.id, tie: x.tie } as Entity & Record<string, unknown>; if (form.length) { delete n.bond; for (const k of LOOK) if (k in x) n[k] = x[k as keyof Entity]; else delete n[k]; }
      for (const k of ks) if (LOOK.has(k)) { if (k in b) n[k] = b[k as keyof Entity]; else delete n[k]; } to.set(x, n);
    }
  }
  let id = v.ents.reduce((m, e) => Math.max(m, e.id), 0); const more = now.ents.filter(e => !old.has(key(e))).map(e => { const n = { ...e, id: ++id } as Entity & { bond?: unknown }; delete n.bond; return n as Entity; });
  return { ents: to.size || more.length ? [...v.ents.flatMap(e => { const n = to.get(e); return n === undefined ? [e] : n ? [n] : []; }), ...more] : v.ents, ok };
}
/** Chuẩn bị dựng lại hình riêng của các lần chèn khi khối động def sắp được thay; gọi hàm trả về sau khi đã thay. Số chỗ chèn còn giữ hình cũ được cộng vào doc.behind. */
export function regrow(doc: Doc, def: BlockDef): () => void {
  const mine = (e: Entity): e is Entity & InsertS => e.type === 'insert' && !!e.def.of && e.def.of.name.toLowerCase() === def.name.toLowerCase(), next = (e: InsertS): InsertS | null => (def.dyn ? replay(e, def) : resetDyn({ ...e, def: { ...e.def, of: { ...def, dyn: e.def.of!.dyn } } }));
  const top = doc.every().filter(mine).map(e => [e.id, next(e)] as const), deep = doc.blocks.filter(b => !b.xref && b.ents.some(mine)).map(b => [b.name, new Map(b.ents.filter(mine).map(e => [e.id, next(e)]))] as const), was = doc.blocks.filter(b => b.of?.name.toLowerCase() === def.name.toLowerCase());
  const fix = (n: InsertS): InsertS => (def.dyn ? settle(doc, n) : { ...n, def: doc.block(def.name)! });
  const old = doc.block(def.name)!, stuck = !!def.dyn && !!graphOf(def)?.bad.length;
  return () => {
    if (stuck) for (const b of was) { const v = doc.block(b.name), n = doc.blockCount(b.name) || +doc.blocks.some(o => uses(o, b.name)); if (!v || !n) continue; const r = old.dyn === def.dyn ? patch(v, old, doc.block(def.name)!) : null; if (r && r.ents !== v.ents) doc.redefine(b.name, r.ents); if (!r?.ok) doc.behind += n; }
    for (const [id, n] of top) if (n) doc.replace(id, fix(n));
    for (const [name, m] of deep) { const b = doc.block(name); if (b && [...m.values()].some(n => n)) doc.redefine(name, b.ents.map(e => { const n = m.get(e.id); return n && e.type === 'insert' ? ({ ...e, ...fix(n) } as Entity) : e; })); }
    for (const b of was) sweep(doc, b);
  };
}
/** Điểm nắm của hình, thêm các điểm nắm của khối động vào cuối. */
export function gripsOf(e: Shape): (O.Grip & { dyn?: DynGrip })[] { const l = O.grips(e), d = e.type === 'insert' ? dynOf(e)?.grips.filter(g => g.kind !== 'align') : null; return d?.length ? [...l, ...d.map(g => ({ ...g.p, dyn: g }))] : l; }
/** Giá trị kế tiếp của điểm nắm bấm một cái là đổi. */
export const flipDyn = (e: InsertS, g: DynGrip): InsertS | null => (g.prop?.opts ? setDyn(e, g.prop.id, g.prop.key, g.prop.opts[(g.prop.opts.indexOf(String(g.prop.v)) + 1) % g.prop.opts.length]) : null);
