/** Bảng (TABLE): một lần chèn mang sẵn nội dung bảng, hình trong khối được sinh từ đó. Kiểu, ô, biên và công thức theo mô hình của AutoCAD. */
import { tr } from './lang';
import { Pt, norm, pt } from './geom';
import { Color, DimS, Entity, InsertS, LINE_GAP, Shape, TextS, bbox, metrics, line, poly, styled } from './entities';
import { TextStyle } from './style';
import { layout, most, runsOf } from './mtext';
import { BlockDef, insertMat, makeAtts } from './blocks';
import { Fld, FldEnv, BAD, CellVal, Res, fmtOf, refText, evalTpl, exactOf, fldOf, mapRefs, hasCode, num, isLocal, local, orphan, rawFld, refsIn, shiftRefs, toFormula } from './field';
import { mkHatch } from './hatch';
import { apply, invert } from './ops';
import { G, askPt, isPt, askDist } from './ask';
import type { Doc } from './doc';
import { Easy, Names, renew, renewed } from './easy';
import type { Runner } from './runner';

export type Al = 0 | 1 | 2;
export interface Col { /** null: rộng theo nội dung. */ w: number | null; al: Al }
/** Bảng đơn giản để nhập nhanh, rows[0] là hàng tiêu đề cột. */
export interface TableData { title: string; cols: Col[]; rows: string[][]; h: number }

/** Căn trong ô: 1-3 trên, 4-6 giữa, 7-9 dưới; trái, giữa, phải. */
export type Al9 = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export interface Edge { off?: boolean; color?: Color; lw?: number }
export type Side = 't' | 'r' | 'b' | 'l';
/** Khối trong ô: k là tỷ lệ khi không tự vừa ô. */
export interface CellBlock { def: BlockDef; k: number; auto?: boolean; vals?: Record<string, string> }
export interface Cell {
  s: string; fld?: Fld;
  /** Chữ gốc có mã định dạng MTEXT, còn đúng khi v bằng s. */
  mt?: { t: string; v: string };
  /** Giá trị số đứng sau chữ hiển thị. */
  num?: { n: number; fmt: string; v: string; /** Số nguyên. */ int?: boolean };
  /** Các giá trị đặt riêng cho ô, không có thì theo kiểu bảng. bg null: không tô. */
  al?: Al9; h?: number; color?: Color; bg?: Color | null; st?: TextStyle; rot?: number; bd?: Partial<Record<Side, Edge>>;
  /** Số hàng, số cột của ô gộp, chỉ có ở ô góc trên bên trái. */
  span?: [number, number]; blk?: CellBlock;
}
/** Kiểu của một loại hàng. bd theo thứ tự: trên, ngang trong, dưới, trái, dọc trong, phải. */
export interface RowStyle { h: number; al: Al9; color?: Color; bg?: Color | null; st?: TextStyle; bd?: Edge[] }
export interface TabStyle { name: string; mh: number; mv: number; up?: boolean; noTitle?: boolean; noHead?: boolean; data: RowStyle; title: RowStyle; head: RowStyle }
export interface Tab { style: TabStyle; mh?: number; mv?: number; up?: boolean; noTitle?: boolean; noHead?: boolean; cols: number[]; rows: number[]; cells: Cell[][]; /** Cách trích số liệu đã sinh ra bảng (dataex.ts). */ ex?: string }
export type RowKind = 'title' | 'head' | 'data';

/** Kiểu Standard của AutoCAD hệ mét, co giãn theo cỡ chữ. */
export const stdStyle = (h = 4.5, name = 'Standard'): TabStyle => ({ name, mh: h / 3, mv: h / 3, data: { h, al: 2 }, title: { h: (h * 4) / 3, al: 5 }, head: { h, al: 5 } });
export const kindOf = (t: Tab, i: number): RowKind => { const nt = t.noTitle ?? t.style.noTitle, nh = t.noHead ?? t.style.noHead; return !nt && !i ? 'title' : !nh && i === (nt ? 0 : 1) ? 'head' : 'data'; };
const marg = (t: Tab) => ({ x: t.mh ?? t.style.mh, y: t.mv ?? t.style.mv });
/** Các ô bị ô gộp khác che, đánh dấu bằng ô che nó. */
export function covers(t: Tab): Map<string, [number, number]> {
  const m = new Map<string, [number, number]>();
  t.cells.forEach((r, i) => r.forEach((c, j) => { if (c.span) for (let a = i; a < Math.min(t.rows.length, i + c.span[0]); a++) for (let b = j; b < Math.min(t.cols.length, j + c.span[1]); b++) if (a !== i || b !== j) m.set(`${a},${b}`, [i, j]); }));
  return m;
}
/** Định dạng MTEXT của phần lớn chữ trong ô, áp cho cả ô: font, cỡ chữ, màu, bề rộng. */
function lead(c: Cell, h: number): { h: number; ff?: string; wf?: number; color?: Color } {
  if (!c.mt || c.mt.v !== c.s || !/\\[fFHCWc]/.test(c.mt.t)) return { h };
  const m = most(runsOf(c.mt.t, h)); return { h: m.h, ...(m.ff && { ff: m.ff }), ...(/\\W/.test(c.mt.t) && { wf: m.wf }), ...(m.color !== undefined && { color: m.color }) };
}
export const lookOf = (t: Tab, i: number, j: number) => { const c = t.cells[i][j], r = t.style[kindOf(t, i)], f = lead(c, c.h ?? r.h), st = { ...styled(c.st ?? r.st), ...(f.ff && { ff: f.ff }), ...(f.wf && { wf: f.wf }) }; return { h: f.h,  al: c.al ?? r.al, color: f.color ?? c.color ?? r.color ?? 0, bg: c.bg === undefined ? r.bg ?? null : c.bg, st, rot: c.rot ?? 0 }; };
const wOf = (s: string, h: number, st: ReturnType<typeof styled>) => metrics.width(s, h, st) * (st.wf ?? 1);
/** Ngắt dòng cho vừa bề rộng; từ dài hơn cả ô thì để nguyên. */
export function wrap(s: string, h: number, st: ReturnType<typeof styled>, room: number): string[] {
  return s.split('\n').flatMap(l => {
    if (wOf(l, h, st) <= room + 1e-6) return [l];
    const out: string[] = []; let cur = '';
    for (const w of l.split(' ')) { const n = cur ? `${cur} ${w}` : w; if (cur && wOf(n, h, st) > room + 1e-6) { out.push(cur); cur = w; } else cur = n; }
    return [...out, cur];
  });
}
const sum = (v: number[], a: number, n: number) => { let s = 0; for (let i = a; i < Math.min(v.length, a + n); i++) s += v[i]; return s; };
const spanOf = (c: Cell): [number, number] => c.span ?? [1, 1];
const upright = (rot: number) => Math.abs(Math.sin(rot)) < 0.5;
/** Chiều cao thật của các hàng: không thấp hơn phần chữ cần. */
export function heights(t: Tab): number[] {
  const m = marg(t), cov = covers(t), out = [...t.rows];
  t.cells.forEach((r, i) => r.forEach((c, j) => {
    if (cov.has(`${i},${j}`) || c.blk) return;
    const [nr, nc] = spanOf(c), L = lookOf(t, i, j), st = L.st, W = sum(t.cols, j, nc) - 2 * m.x;
    const need = (upright(L.rot) || !c.s.trim() ? (() => { const w = wrap(c.s, L.h, st, W), l = layout({ type: 'text', mt: true, p: pt(0, 0), h: L.h, rot: 0, s: w.join('\n'), ha: 0, va: 2, ...st }).at(-1)!; return Math.max(L.h * (4 / 3 + (w.length - 1) * LINE_GAP), l.y + l.low); })() : Math.max(...c.s.split('\n').map(l => wOf(l, L.h, st)))) + 2 * m.y;
    const lack = need - sum(out, i, nr); if (lack > 1e-6) out[Math.min(out.length, i + nr) - 1] += lack;
  }));
  return out;
}
const SI: Record<Side, number> = { t: 0, b: 2, l: 3, r: 5 }, FLIP: Record<Side, Side> = { t: 'b', b: 't', l: 'r', r: 'l' };
/** Biên của một ô: đặt riêng, rồi của ô kề, rồi theo kiểu. */
export function edgeOf(t: Tab, i: number, j: number, s: Side): Edge {
  const own = t.cells[i]?.[j], di = s === 't' ? -1 : s === 'b' ? 1 : 0, dj = s === 'l' ? -1 : s === 'r' ? 1 : 0, by = t.cells[i + di]?.[j + dj], e = own?.bd?.[s] ?? by?.bd?.[FLIP[s]];
  if (e) return e;
  const k = own ? i : i + di, row = t.style[kindOf(t, k)], out = s === 'l' ? !j : s === 'r' ? j === t.cols.length - 1 : false;
  return row.bd?.[(s === 'l' || s === 'r') && !out ? 4 : SI[s]] ?? {};
}
/** Màu 256 trong bảng là theo layer, bỏ trống là theo màu của bảng. */
export const TAB = '*T';
/** Gốc bảng là góc trên bên trái (kiểu đi lên: góc dưới bên trái). */
export function tabDef(t: Tab): BlockDef {
  const ents: Entity[] = [], put = (s: Shape, color: Color = 0) => ents.push({ ...s, layer: '0', ...(color !== 256 && { color }), id: ents.length + 1 } as Entity);
  const R = heights(t), m = marg(t), cov = covers(t), up = t.up ?? t.style.up, xs = [0], ys = [0];
  t.cols.forEach((w, j) => xs.push(xs[j] + w)); R.forEach((h, i) => ys.push(ys[i] + (up ? h : -h)));
  const box = (i: number, j: number) => { const [nr, nc] = spanOf(t.cells[i][j]), a = ys[i], b = ys[Math.min(R.length, i + nr)]; return { x0: xs[j], x1: xs[Math.min(t.cols.length, j + nc)], y0: Math.min(a, b), y1: Math.max(a, b) }; };
  const each = (f: (c: Cell, i: number, j: number) => void) => t.cells.forEach((r, i) => r.forEach((c, j) => { if (!cov.has(`${i},${j}`)) f(c, i, j); }));
  each((_, i, j) => { const { bg } = lookOf(t, i, j), b = box(i, j); if (bg !== null) put(mkHatch([poly([pt(b.x0, b.y0), pt(b.x1, b.y0), pt(b.x1, b.y1), pt(b.x0, b.y1)], true).v], 'SOLID', 1, 0), bg); });
  // Đường kẻ: nối các đoạn liền nhau cùng cách vẽ, bỏ đoạn nằm trong ô gộp
  const root = (i: number, j: number) => (cov.get(`${i},${j}`) ?? [i, j]).join();
  const run = (n: number, edge: (k: number) => Edge | null, draw: (a: number, b: number, c: Color) => void) => { let a = 0, c: Color | null = null; for (let k = 0; k <= n; k++) { const e = k < n ? edge(k) : null, x = e && !e.off ? e.color ?? 0 : null; if (x === c) continue; if (c !== null) draw(a, k, c); a = k; c = x; } };
  for (let i = 0; i <= R.length; i++) run(t.cols.length, j => (i && i < R.length && root(i - 1, j) === root(i, j) ? null : i < R.length ? edgeOf(t, i, j, 't') : edgeOf(t, i - 1, j, 'b')), (a, b, c) => put(line(pt(xs[a], ys[i]), pt(xs[b], ys[i])), c));
  for (let j = 0; j <= t.cols.length; j++) run(R.length, i => (j && j < t.cols.length && root(i, j - 1) === root(i, j) ? null : j < t.cols.length ? edgeOf(t, i, j, 'l') : edgeOf(t, i, j - 1, 'r')), (a, b, c) => put(line(pt(xs[j], ys[a]), pt(xs[j], ys[b])), c));
  each((c, i, j) => {
    const L = lookOf(t, i, j), b = box(i, j), ha = ((L.al - 1) % 3) as Al, row = Math.floor((L.al - 1) / 3), W = b.x1 - b.x0 - 2 * m.x, H = b.y1 - b.y0 - 2 * m.y;
    const x = ha === 0 ? b.x0 + m.x : ha === 1 ? (b.x0 + b.x1) / 2 : b.x1 - m.x, y = row === 0 ? b.y1 - m.y : row === 1 ? (b.y0 + b.y1) / 2 : b.y0 + m.y;
    if (c.blk) {
      const { def } = c.blk, one = bbox({ type: 'insert', def, p: pt(0, 0), sx: 1, sy: 1, rot: 0 }), w = one.x1 - one.x0, h = one.y1 - one.y0, k = c.blk.auto ? Math.min(w > 0 ? W / w : Infinity, h > 0 ? H / h : Infinity) : c.blk.k, z = k > 0 && Number.isFinite(k) ? k : 1;
      const ins: InsertS = { type: 'insert', def, p: pt(x - z * (one.x0 + (w * ha) / 2), y - z * (one.y0 + (h * (2 - row)) / 2)), sx: z, sy: z, rot: 0 }, att = makeAtts(ins, (tag, v) => c.blk!.vals?.[tag] ?? v);
      put({ ...ins, ...(att && { att }) }); return;
    }
    if (!c.s.trim()) return;
    const st = L.st, flat = upright(L.rot), s = flat ? wrap(c.s, L.h, st, W).join('\n') : c.s;
    put({ type: 'text', mt: true, h: L.h, rot: L.rot, s, ...st, ...(flat ? { p: pt(x, y), ha, va: ([3, 2, 1] as const)[row] } : { p: pt((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2), ha: 1, va: 2 }) } as TextS, L.color);
  });
  return { name: TAB, base: pt(0, 0), ents, tab: t };
}
export const tabIns = (t: Tab, p: Pt, rot = 0): InsertS => ({ type: 'insert', def: tabDef(t), p, sx: 1, sy: 1, rot });
export const isTab = (e: Shape | undefined): e is InsertS & { def: BlockDef & { tab: Tab } } => e?.type === 'insert' && !!e.def.tab;
/** Chữ trong hình bảng ứng với ô có trường, theo số thứ tự trong ents. Chỉ nhận khi trong ô có đúng một chữ và chữ đó khớp với ô. */
export function cellTexts(d: BlockDef & { tab: Tab }): Map<number, Cell> {
  const t = d.tab, out = new Map<number, Cell>(), has = t.cells.map(r => r.map(c => !c.blk && !!c.s.trim() && !!fldOf(c))); if (!has.some(r => r.some(x => x))) return out;
  const R = d.asis ? t.rows : heights(t), up = t.up ?? t.style.up, cov = covers(t), xs = [0], ys = [0], bare = (s: string) => s.replace(/\s+/g, ''), at = (v: number[], x: number) => { let a = 0, b = v.length - 1; if (x < -1e-6 || x > v[b] + 1e-6) return -1; while (b - a > 1) { const m = (a + b) >> 1; if (v[m] <= x) a = m; else b = m; } return a; };
  t.cols.forEach((w, j) => xs.push(xs[j] + w)); R.forEach((h, i) => ys.push(ys[i] + h));
  const found = new Map<string, number[]>();
  d.ents.forEach((e, k) => { if (e.type !== 'text') return; const i = at(ys, (e.p.y - d.base.y) * (up ? 1 : -1)), j = at(xs, e.p.x - d.base.x); if (i < 0 || j < 0) return; const key = (cov.get(`${i},${j}`) ?? [i, j]).join(), l = found.get(key); if (l) l.push(k); else found.set(key, [k]); });
  has.forEach((r, i) => r.forEach((x, j) => { const l = x && !cov.has(`${i},${j}`) ? found.get(`${i},${j}`) : undefined, c = t.cells[i][j]; if (l?.length === 1 && bare((d.ents[l[0]] as Entity & TextS).s) === bare(c.s)) out.set(l[0], c); }));
  return out;
}
/** Co giãn mọi kích thước của bảng. */
export function scaleTab(t: Tab, k: number): Tab {
  if (Math.abs(k - 1) < 1e-12) return t;
  const r = (s: RowStyle) => ({ ...s, h: s.h * k }), st = t.style;
  return { ...t, style: { ...st, mh: st.mh * k, mv: st.mv * k, data: r(st.data), title: r(st.title), head: r(st.head) }, ...(t.mh !== undefined && { mh: t.mh * k }), ...(t.mv !== undefined && { mv: t.mv * k }), cols: t.cols.map(w => w * k), rows: t.rows.map(h => h * k), cells: t.cells.map(l => l.map(c => ({ ...c, ...(c.h !== undefined && { h: c.h * k }), ...(c.blk && { blk: { ...c.blk, k: c.blk.k * k } }) }))) };
}
/** Thay nội dung bảng, giữ chỗ đặt. */
export const withTab = <T extends InsertS>(e: T, t: Tab): T => ({ ...e, def: tabDef(t) });

// ---------- Sửa ô, hàng, cột ----------
export const emptyCell = (): Cell => ({ s: '' });
export const setCell = (t: Tab, i: number, j: number, c: Partial<Cell>): Tab => ({ ...t, cells: t.cells.map((r, a) => (a === i ? r.map((x, b) => (b === j ? { ...x, ...c } : x)) : r)) });
/** Thêm (n > 0) trước vị trí at hoặc xóa (n < 0) từ at. Ô gộp và công thức đi theo. */
/** id: bảng này trong bản vẽ, để dời cả những ô tự viết đầy đủ Table(id).A1. */
export function resize(t: Tab, row: boolean, at: number, n: number, id?: number): Tab {
  const size = row ? t.rows : t.cols, cells = t.cells.map(r => r.map(c => ({ ...c })));
  if (n < 0 && size.length + n < 1) return t;
  const k = row ? 0 : 1, end = at - n;
  cells.forEach((r, i) => r.forEach((c, j) => {
    if (c.fld) { const f = fldOf(c), own = f && shiftRefs(f.t, row, at, n), x = own && id !== undefined ? shiftRefs(own, row, at, n, id) : own; if (f && x !== f.t) c.fld = { ...f, t: x! }; }
    if (!c.span) return;
    const p = row ? i : j, q = p + c.span[k], sp: [number, number] = [...c.span];
    if (n > 0) { if (at > p && at < q) sp[k] += n; } else {
      const lost = Math.max(0, Math.min(q, end) - Math.max(p, at));
      sp[k] -= lost;
      if (p >= at && p < end && sp[k] > 0) { const d = row ? cells[end]?.[j] : cells[i]?.[end]; if (d) Object.assign(d, c, { span: sp }); delete c.span; return; } // hàng giữ ô gốc bị xóa: chuyển nội dung sang hàng kế
    }
    if (sp[0] * sp[1] > 1) c.span = sp; else delete c.span;
  }));
  const near = Math.min(Math.max(0, at - 1), size.length - 1), put = <T>(v: T[], mk: (i: number) => T) => (n > 0 ? [...v.slice(0, at), ...Array.from({ length: n }, (_, i) => mk(i)), ...v.slice(at)] : [...v.slice(0, at), ...v.slice(end)]);
  const like = (c?: Cell): Cell => { if (!c) return emptyCell(); const { al, h, color, bg, st } = c; return { s: '', ...(al && { al }), ...(h && { h }), ...(color !== undefined && { color }), ...(bg !== undefined && { bg }), ...(st && { st }) }; };
  return row ? { ...t, rows: put(t.rows, () => t.rows[near]), cells: put(cells, () => t.cells[near].map(c => (kindOf(t, near) === 'data' ? like(c) : emptyCell()))) } : { ...t, cols: put(t.cols, () => t.cols[near]), cells: cells.map((r, i) => put(r, () => like(t.cells[i][near]))) };
}
/** Bỏ gộp mọi ô chạm vào vùng. */
export function unmerge(t: Tab, a: [number, number], b: [number, number]): Tab {
  return { ...t, cells: t.cells.map((r, i) => r.map((c, j) => { if (!c.span || i > b[0] || j > b[1] || i + c.span[0] <= a[0] || j + c.span[1] <= a[1]) return c; const { span, ...o } = c; return o; })) };
}
/** Vùng chọn nới ra cho trọn các ô gộp. */
export function whole(t: Tab, a: [number, number], b: [number, number]): [[number, number], [number, number]] {
  let r: [[number, number], [number, number]] = [[Math.min(a[0], b[0]), Math.min(a[1], b[1])], [Math.max(a[0], b[0]), Math.max(a[1], b[1])]];
  for (let go = true; go;) { go = false; t.cells.forEach((l, i) => l.forEach((c, j) => { if (!c.span) return; const p = i + c.span[0] - 1, q = j + c.span[1] - 1; if (i > r[1][0] || j > r[1][1] || p < r[0][0] || q < r[0][1]) return; const n: typeof r = [[Math.min(r[0][0], i), Math.min(r[0][1], j)], [Math.max(r[1][0], p), Math.max(r[1][1], q)]]; if (n.join() !== r.join()) { r = n; go = true; } })); }
  return r;
}
/** Gộp vùng; giữ nội dung ô đầu, như AutoCAD. */
export function merge(t: Tab, a: [number, number], b: [number, number]): Tab {
  const [p, q] = whole(t, a, b), u = unmerge(t, p, q), n: [number, number] = [q[0] - p[0] + 1, q[1] - p[1] + 1];
  if (n[0] * n[1] < 2) return u;
  return { ...u, cells: u.cells.map((r, i) => r.map((c, j) => (i < p[0] || i > q[0] || j < p[1] || j > q[1] ? c : i === p[0] && j === p[1] ? { ...c, span: n } : emptyCell()))) };
}

// ---------- Công thức và trường trong ô ----------
/** Chữ mới có #### mà chữ đang có thì không: tính ngầm phải giữ chữ đang có, trừ khi chắc là nguồn đã bị xóa (orphan), như AutoCAD. */
const spoils = (v: string, old: string) => v.includes(BAD) && !old.includes(BAD);
const later = (f: Fld, auto: boolean) => auto && /\\AcVar\s+Date\b/i.test(f.t);
/** Bộ tính dùng chung cho nhiều bảng: ô trỏ sang bảng khác được tính theo giá trị mới của bảng đó, vòng tròn thì dừng. */
function calculator(env: FldEnv, auto: boolean) {
  // Bảng chép ra dùng chung ô với bảng gốc, nên kết quả phải nhớ theo từng bảng
  const done = new Map<Tab, Map<Cell, { c: Cell; n?: Res; dead?: boolean }>>(), busy: { t: Tab; c: Cell; dead?: boolean }[] = [], loop = new Map<Tab, Set<Cell>>(), rings: { t: Tab; c: Cell }[][] = [], cov = new Map<Tab, ReturnType<typeof covers>>(), tabs = new Map<number, Tab | undefined>();
  const at = (t: Tab, i: number, j: number): CellVal | null => {
    const x = t.cells[i]?.[j]; if (!x) return null;
    let k = cov.get(t); if (!k) cov.set(t, (k = covers(t)));
    if (k.has(`${i},${j}`)) return { n: null, s: '' };
    const { c, n, dead } = go(t, x); if (dead && busy.length) busy[busy.length - 1].dead = true; if (c.s === BAD && c.fld) return { n: NaN, s: c.s };
    if (n) return { n: n.v, int: n.int, s: c.s };
    return c.num && c.num.v === c.s ? { n: c.num.n, int: c.num.int, s: c.s } : { n: num(c.s), int: /^\s*[-+]?\d+\s*$/.test(c.s), s: c.s };
  };
  const tab = (id: number) => { if (!tabs.has(id)) { const e = env.get(id); tabs.set(id, e?.type === 'insert' ? e.def.tab : undefined); } return tabs.get(id); };
  const other = (id: number, i: number, j: number) => { const o = tab(id); return o ? at(o, i, j) : id >= 0 && !env.get(id) ? null : undefined; }; // bảng nguồn đã xóa: công thức sai, như AutoCAD
  const go = (t: Tab, c: Cell): { c: Cell; n?: Res; /** Trỏ tới nguồn đã xóa, hoặc tính theo ô như vậy. */ dead?: boolean } => {
    let mine = done.get(t); if (!mine) done.set(t, (mine = new Map()));
    const f = fldOf(c), old = mine.get(c);
    if (old || !f || later(f, auto)) return old ?? { c };
    const k = busy.findIndex(b => b.c === c && b.t === t); if (k >= 0) { rings.push(busy.slice(k)); busy.slice(k).forEach(x => { const l = loop.get(x.t); if (l) l.add(x.c); else loop.set(x.t, new Set([x.c])); }); return { c: { ...c, s: BAD } }; } // mọi ô trên vòng đều sai, không ô nào được tính theo chữ cũ của ô kia
    const me: (typeof busy)[number] = { t, c, dead: orphan(f.t, env.get) }; busy.push(me);
    const E: FldEnv = { ...env, other, cell: (i, j) => at(t, i, j) }, got = evalTpl(f.t, E), v = got !== null && loop.get(t)?.has(c) ? BAD : got, keep = v === null || (auto && !me.dead && spoils(v, c.s));
    const n = keep || v === BAD ? null : exactOf(f.t, E);
    busy.pop();
    // Ô có định dạng riêng: dựng lại chữ MTEXT quanh giá trị mới
    const next = (): Cell => { const { mt, ...o } = c, raw = mt?.v === c.s ? rawFld(f, E, c.s) : null; return { ...o, s: v!, fld: { ...f, v: v! }, ...(raw !== null && { mt: { t: raw, v: v! } }) }; };
    const r = { c: keep || v === c.s ? c : next(), ...(n !== null && { n }), ...(me.dead && { dead: true }) };
    mine.set(c, r); return r;
  };
  /** mine: t là nội dung mới của bảng id, chưa ghi vào bản vẽ. */
  const run = (t: Tab, id?: number, mine = false): Tab => {
    if (!t.cells.some(r => r.some(c => c.fld))) return t;
    if (id !== undefined) { if (mine) tabs.set(id, t); else t = tab(id) ?? t; }
    const cells = t.cells.map(r => { const n = r.map(c => go(t, c).c); return n.some((c, j) => c !== r[j]) ? n : r; });
    return cells.some((r, i) => r !== t.cells[i]) ? { ...t, cells } : t;
  };
  return { run, env: { ...env, other }, rings, tabs };
}
/** Môi trường tính theo chữ đang hiện trong các ô, không tính lại ô nào. */
export function seenEnv(env: FldEnv): (t?: Tab) => FldEnv {
  const cov = new Map<Tab, ReturnType<typeof covers>>(), at = (t: Tab, i: number, j: number): CellVal | null => {
    const c = t.cells[i]?.[j]; if (!c) return null;
    let k = cov.get(t); if (!k) cov.set(t, (k = covers(t)));
    return k.has(`${i},${j}`) ? { n: null, s: '' } : c.num && c.num.v === c.s ? { n: c.num.n, int: c.num.int, s: c.s } : { n: c.s === BAD ? NaN : num(c.s), int: /^\s*[-+]?\d+\s*$/.test(c.s), s: c.s };
  };
  const other = (id: number, i: number, j: number) => { const e = env.get(id); return e?.type === 'insert' && e.def.tab ? at(e.def.tab, i, j) : undefined; };
  return t => ({ ...env, other, ...(t && { cell: (i, j) => at(t, i, j) }) });
}
/** Tính lại mọi ô có trường; công thức vòng tròn hoặc sai cho ####, mã không hiểu thì giữ chữ cũ. auto: không thay chữ đang có bằng ####, trừ khi nguồn đã bị xóa. */
/** id: bảng t sẽ thay trong bản vẽ, để bảng khác trỏ về nó thấy nội dung mới. */
export const calcTab = (t: Tab, env: FldEnv, auto = false, id?: number): Tab => calculator(env, auto).run(t, id, true);
/** Các ô tạo thành vòng tròn, theo thứ tự trỏ tới nhau; ô của bảng khác có dấu * ở sau. null: không có vòng nào. */
export function circleIn(t: Tab, env: FldEnv, id?: number): string[] | null {
  const k = calculator(env, false); k.run(t, id, true); if (!k.rings.length) return null;
  const name = (x: { t: Tab; c: Cell }) => { for (let i = 0; i < x.t.cells.length; i++) { const j = x.t.cells[i].indexOf(x.c); if (j >= 0) return refText([i, j]) + (x.t === t ? '' : '*'); } return '?'; };
  const r = k.rings.find(r => r.some(x => x.t === t)) ?? k.rings[0]; return [...r, r[0]].map(name);
}
/** Một lần thêm (n > 0) hoặc xóa hàng, cột của bảng. */
export interface Resized { row: boolean; at: number; n: number }
const shifted = <T extends Shape>(e: T, id: number, ops: readonly Resized[]): T => mapFld(e, f => { if (!refsIn(f.t).includes(id)) return f; const t = ops.reduce((t, o) => shiftRefs(t, o.row, o.at, o.n, id), f.t); return t === f.t ? f : { ...f, t }; });
/** Như env, nhưng các bảng khác đã dời địa chỉ trỏ tới bảng id theo ops: nội dung mới của bảng id chỉ khớp với địa chỉ đã dời. */
export function shiftedEnv(env: FldEnv, id: number | undefined, ops: readonly Resized[]): FldEnv {
  if (id === undefined || !ops.length) return env; const memo = new Map<number, Entity | undefined>();
  return { ...env, get: i => { if (i === id) return env.get(i); if (!memo.has(i)) { const e = env.get(i); memo.set(i, e && shifted(e, id, ops)); } return memo.get(i); } };
}
/** Bảng id vừa đổi hàng, cột: dời địa chỉ trong mọi trường của bản vẽ trỏ tới nó. Bảng id tự lo phần của nó. Trả về số đối tượng được sửa. */
export function shiftOthers(d: Doc, id: number, ops: readonly Resized[]): number {
  let k = 0; if (!ops.length) return 0;
  const fix = <T extends Shape>(e: T): T => shifted(e, id, ops);
  d.run(() => {
    for (const e of d.every()) if (e.id !== id) { const n = fix(e); if (n !== e) { d.replace(e.id, n); k++; } }
    for (const b of d.blocks) if (!b.xref && !b.tol) { const ents = b.ents.map(fix); if (ents.some((e, i) => e !== b.ents[i])) { d.redefine(b.name, ents); k++; } }
  });
  return k;
}
/** Chữ gõ của kích thước kèm trường, để dùng chung cách làm với chữ thường. */
export const dimTxt = (e: DimS) => ({ s: e.text ?? '', ...(e.fld && { fld: e.fld }) });
/** Mọi trường còn hiệu lực trong một đối tượng. */
export function fieldsOf(e: Shape): Fld[] {
  const one = (t?: { s: string; fld?: Fld }) => (t && fldOf(t) ? [t.fld!] : []);
  return e.type === 'text' ? one(e) : e.type === 'dim' ? one(dimTxt(e)) : e.type === 'leader' ? one(e.text) : e.type === 'insert' ? [...(e.att ?? []).flatMap(one), ...(e.def.tab?.cells.flat().flatMap(one) ?? [])] : [];
}
/** Đổi mã của mọi trường trong e, chữ đang hiện giữ nguyên. g trả undefined: bỏ trường. */
export function mapFld<T extends Shape>(e: T, g: (f: Fld) => Fld | undefined): T {
  const txt = <X extends { s: string; fld?: Fld }>(t: X): X => { if (!t.fld) return t; const n = g(t.fld); if (n === t.fld) return t; const { fld, ...o } = t; return (n ? { ...o, fld: n } : o) as X; };
  if (e.type === 'text') return txt(e) as Shape as T;
  if (e.type === 'dim') { if (!e.fld) return e; const n = g(e.fld); if (n === e.fld) return e; const { fld, ...o } = e; return (n ? { ...o, fld: n } : o) as unknown as T; }
  if (e.type === 'leader') { const t = e.text && txt(e.text); return t === e.text ? e : { ...e, text: t }; }
  if (e.type !== 'insert') return e;
  let n: InsertS = e;
  const att = e.att?.map(txt), t = e.def.tab, cells = t?.cells.map(r => r.map(txt));
  if (att?.some((a, i) => a !== e.att![i])) n = { ...n, att };
  if (t && cells!.some((r, i) => r.some((c, j) => c !== t.cells[i][j]))) n = { ...n, def: { ...e.def, tab: { ...t, cells: cells! } } };
  return n as T;
}
/** Đối tượng sang bản vẽ khác: trường trỏ theo id mới; đối tượng không đi cùng thì trường thành chữ thường. */
export const moveRefs = <T extends Shape>(e: T, ids: Map<number, number>) => mapFld(e, f => { const r = refsIn(f.t); return !r.length ? f : r.every(i => !i || ids.has(i)) ? { ...f, t: mapRefs(f.t, i => String(ids.get(+i) ?? 0)) } : undefined; });
/** Đổi id trong mọi trường của e; g trả undefined thì trường đó thành chữ thường. */
export const reRef = <T extends Shape>(e: T, g: (id: number) => number | undefined): T => mapFld(e, f => {
  const r = refsIn(f.t), to = r.map(g); if (to.includes(undefined)) return undefined;
  return to.every((x, i) => x === r[i]) ? f : { ...f, t: mapRefs(f.t, i => (i[0] === '#' ? i : String(g(+i)))) };
});
/** to là bản đặt trong khối của from: trường trỏ tới hình cùng nhóm thì trỏ theo trong khối. */
export function localize(from: readonly Entity[], to: Entity[]) { const at = new Map(from.map((e, i) => [e.id, to[i].id])); to.forEach((e, i) => { to[i] = reRef(e, r => (r > 0 && at.has(r) ? local(at.get(r)!) : r)); }); }
/** Bảng hoặc khung dung sai r vừa bị lật từ was: AutoCAD không để chữ bị ngược. Khung dung sai chỉ quay theo hướng mới; bảng giữ thứ tự cột, nằm gần song song với trục lật thì hàng mọc theo chiều kia, còn lại thì dời điểm chèn sang đầu kia. */
export function unflip(r: Shape, was: Shape): Shape {
  if (r.type === 'dim' && was.type === 'dim' && r.kind === 'ordinate') return { ...r, rot: was.rot, hx: was.hx }; // vẫn đo theo trục X, Y cũ nên số đổi theo chỗ mới, như AutoCAD
  if (r.type !== 'insert' || was.type !== 'insert' || r.sx * r.sy >= 0 || was.sx * was.sy < 0) return r;
  const sy = Math.abs(r.sy); if (r.def.tol) return { ...r, sy };
  const t = r.def.tab; if (!t) return r;
  if (Math.cos(r.rot - was.rot) > -1e-9) return { ...withTab(r, { ...t, up: !(t.up ?? t.style.up) }), sy };
  const w = t.cols.reduce((a, b) => a + b, 0) * r.sx; return { ...r, p: pt(r.p.x + w * Math.cos(r.rot), r.p.y + w * Math.sin(r.rot)), rot: norm(r.rot + Math.PI), sy };
}
/** Tính lại trường. auto: gọi ngầm khi mở, lưu, in; ngày giờ chỉ đổi khi dùng lệnh UPDATEFIELD, như AutoCAD. */
export function updateFields(d: Doc, auto = false, es?: Entity[]): { found: number; changed: number } {
  const base = d.env(); let { run, env } = calculator(base, auto), found = 0, changed = 0;
  const one = <T extends { s: string; fld?: Fld }>(t: T): T => { const f = fldOf(t); if (!f || later(f, auto)) return t; const v = evalTpl(f.t, env, f.v); return v === null || v === t.s || (auto && spoils(v, t.s) && !orphan(f.t, env.get)) ? t : { ...t, s: v, fld: { ...f, v } }; }, dress = (f: Fld, old: string) => { const raw = rawFld(f, env, old); return raw === null ? undefined : { raw, s: f.v }; };
  const words = (t: TextS): TextS => { const n = one(t); if (n === t || !t.rich || t.rich.s !== t.s) return n; const c = dress(n.fld!, t.s); return c ? { ...n, rich: { ...t.rich, ...c } } : n; };
  const renew = (e: Entity, id = e.id): Entity => {
      const k = fieldsOf(e).length; if (!k) return e; found += k;
      let n: Entity = e;
      if (e.type === 'text') n = words(e) as Entity; else if (e.type === 'dim') { const o = dimTxt(e), t = one(o); if (t !== o) n = { ...e, text: t.s, fld: t.fld, ...(e.code && { code: dress(t.fld!, o.s) }) }; } else if (e.type === 'leader' && e.text) { const t = words(e.text); if (t !== e.text) n = { ...e, text: t }; } else if (e.type === 'insert') {
        const att = e.att?.map(one); if (att?.some((a, i) => a !== e.att![i])) n = { ...e, att };
        if (e.def.tab) { const t = run(e.def.tab, id); if (t !== e.def.tab) n = withTab(n as typeof e, t); }
      }
      if (n !== e) changed++;
      return n;
  }, inside = !es;
  d.run(() => {
    for (const e of es ?? d.every()) { const n = renew(e); if (n !== e) d.replace(e.id, n); }
    // Chữ có trường nằm trong định nghĩa khối, như khung tên làm thành khối
    if (inside) for (const b of d.blocks) if (!b.xref && !b.tol) { 
      if (!b.ents.some(e => fieldsOf(e).length)) continue;
      const own = new Map(b.ents.map(e => [local(e.id), e])); ({ run, env } = calculator({ ...base, get: i => (isLocal(i) ? own.get(i) : base.get(i)) }, auto));
      const ents = b.ents.map(e => renew(e, local(e.id))); // id trong khối không phải id của bản vẽ
      if (ents.some((e, i) => e !== b.ents[i])) d.redefine(b.name, ents); }
  });
  return { found, changed };
}
/** Ô chứa điểm q của bản vẽ. */
export function cellAt(e: InsertS & { def: { tab: Tab } }, q: Pt): [number, number] | null {
  const m = invert(insertMat(e)); if (!m) return null;
  return cellIn(e.def, apply(m, q));
}
/** Chiều cao các hàng như hình đang vẽ: hình lấy nguyên từ file thì theo số ghi trong file. */
const drawn = (d: BlockDef & { tab: Tab }) => (d.asis ? d.tab.rows : heights(d.tab));
/** Ô chứa điểm p trong tọa độ của khối bảng. */
function cellIn(d: BlockDef & { tab: Tab }, p: Pt): [number, number] | null {
  const t = d.tab, R = drawn(d), up = t.up ?? t.style.up, X = p.x - d.base.x, Y = up ? p.y - d.base.y : d.base.y - p.y; let x = 0, y = 0, i = -1, j = -1;
  t.cols.forEach((w, k) => { if (X >= x && X < x + w) j = k; x += w; }); R.forEach((h, k) => { if (Y >= y && Y < y + h) i = k; y += h; });
  return i < 0 || j < 0 ? null : covers(t).get(`${i},${j}`) ?? [i, j];
}
/** Bốn góc của vùng ô a tới b (đã kể ô gộp ở hai góc) trong tọa độ của khối bảng. */
export function cellBox(d: BlockDef & { tab: Tab }, a: [number, number], b = a): Pt[] {
  const t = d.tab, R = drawn(d), s = (t.up ?? t.style.up) ? 1 : -1, end = ([i, j]: [number, number]) => { const [r, c] = spanOf(t.cells[i][j]); return [i + r, j + c]; }, A = end(a), B = end(b), { x, y } = d.base;
  const x0 = x + sum(t.cols, 0, Math.min(a[1], b[1])), x1 = x + sum(t.cols, 0, Math.max(A[1], B[1])), y0 = y + s * sum(R, 0, Math.min(a[0], b[0])), y1 = y + s * sum(R, 0, Math.max(A[0], B[0]));
  return [pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1)];
}
/** Tìm ô của một khối chữ trong hình bảng theo chỗ đặt và nội dung (s: chữ đã bỏ khoảng trắng). Hình lấy từ file có thể lệch hàng chút ít nên chữ giống nhau được ưu tiên. */
export function cellNear(d: BlockDef & { tab: Tab }): (p: Pt, s: string) => Cell | null {
  const t = d.tab, flat = (c: Cell) => c.s.replace(/\s+/g, ''), by = new Map<string, { c: Cell; p: Pt }[]>(), cov = covers(t);
  t.cells.forEach((r, i) => r.forEach((c, j) => { if (cov.has(`${i},${j}`) || !c.s) return; const k = flat(c), v = by.get(k), [a, , b] = cellBox(d, [i, j]), o = { c, p: pt((a.x + b.x) / 2, (a.y + b.y) / 2) }; if (v) v.push(o); else by.set(k, [o]); }));
  return (p, s) => { const q = cellIn(d, p), c = q && t.cells[q[0]][q[1]]; if (c && flat(c) === s) return c; const far = (o: { p: Pt }) => Math.hypot(o.p.x - p.x, o.p.y - p.y), l = by.get(s); return l ? l.reduce((m, o) => (far(o) < far(m) ? o : m)).c : c; };
}
/** Điểm nắm: góc đặt bảng, mép phải từng cột, mép dưới bảng. */
export function tabGrips(e: InsertS): Pt[] {
  const t = e.def.tab!, m = insertMat(e), up = t.up ?? t.style.up, R = heights(t); let x = 0;
  return [e.p, ...t.cols.map(w => apply(m, pt((x += w), 0))), apply(m, pt(0, (up ? 1 : -1) * sum(R, 0, R.length)))];
}
export function moveTabGrip(e: InsertS, i: number, p: Pt): InsertS {
  const t = e.def.tab!, inv = invert(insertMat(e)); if (!inv) return e;
  const q = apply(inv, p), min = marg(t).x * 2 + 1e-6;
  if (i <= t.cols.length) { const x0 = sum(t.cols, 0, i - 1), w = Math.max(min, q.x - x0); return withTab(e, { ...t, cols: t.cols.map((v, k) => (k === i - 1 ? w : v)) }); }
  const R = heights(t), H = sum(R, 0, R.length), k = Math.abs(q.y) / H; // kéo mép dưới: các hàng giãn đều
  return withTab(e, { ...t, rows: R.map(h => h * k) });
}

// ---------- Bảng nhập nhanh ----------
const PAD = 0.6;
const cellW = (s: string, h: number, st: ReturnType<typeof styled>) => Math.max(0, ...s.split('\n').map(l => wOf(l, h, st)));
export function autoWidth(t: TableData, j: number, st: ReturnType<typeof styled> = {}): number { return Math.ceil((Math.max(t.h * 2, ...t.rows.map(r => cellW(r[j] ?? '', t.h, st))) + 2 * PAD * t.h) * 10) / 10; }
export function fromData(d: TableData, st?: TextStyle, base?: TabStyle): Tab {
  const s = styled(st), h = d.h, style: TabStyle = base ?? { name: 'HeronCAD', mh: PAD * h, mv: h / 3, data: { h, al: 4, ...(st && { st }) }, title: { h: 1.4 * h, al: 5, ...(st && { st }) }, head: { h, al: 5, ...(st && { st }) } }, titled = !!d.title.trim();
  const cols = d.cols.map((c, j) => c.w ?? autoWidth(d, j, s)), row = (r: string[], i: number): Cell[] => d.cols.map((c, j) => ({ s: r[j] ?? '', ...(i && c.al ? { al: (4 + c.al) as Al9 } : {}) }));
  return { style, ...(titled ? {} : { noTitle: true }), cols, rows: [...(titled ? [2.8 * h] : []), ...d.rows.map(() => 2 * h)], cells: [...(titled ? [d.cols.map((_, j): Cell => (j ? emptyCell() : { s: d.title, ...(d.cols.length > 1 && { span: [1, d.cols.length] as [number, number] }) }))] : []), ...d.rows.map(row)] };
}
export function toData(t: Tab): TableData {
  const titled = kindOf(t, 0) === 'title', body = titled ? t.cells.slice(1) : t.cells, h = t.style.data.h, st = styled(t.style.data.st), al = (j: number) => ((((body[1] ?? body[0])?.[j]?.al ?? t.style.data.al) - 1) % 3) as Al;
  const d: TableData = { title: titled ? t.cells[0][0].s : '', h, rows: body.map(r => r.map(c => c.s)), cols: t.cols.map((w, j) => ({ w, al: body.length > 1 ? al(j) : 0 })) };
  d.cols.forEach((c, j) => { if (Math.abs(c.w! - autoWidth(d, j, st)) < 1e-6) c.w = null; });
  return d;
}
export function tableDef(name: string, t: TableData, style?: TextStyle): BlockDef { return { ...tabDef(fromData(t, style)), name }; }
export const tableOf = (e: Shape | undefined): TableData | null => (isTab(e) ? toData(e.def.tab) : oldTable(e));
/** Nội dung bảng để sửa, kể cả bảng đời trước. */
export const tabOf = (e: Shape | undefined): Tab | null => { if (isTab(e)) return e.def.tab; const o = oldTable(e); return o && fromData(o); };

/** Bảng của VICAD đời trước, lưu thành khối BANG_n: đọc lại từ hình; null nếu không phải bảng hoặc hình đã bị sửa khác lưới. */
function oldTable(e: Shape | undefined): TableData | null {
  if (e?.type !== 'insert' || !/^BANG_\d+$/i.test(e.def.name)) return null;
  const xs: { x: number; top: number }[] = [], ys: number[] = [], ts: TextS[] = [], b = e.def.base, eq = (p: number, q: number) => Math.abs(p - q) < 1e-6;
  for (const c of e.def.ents) {
    if (c.type === 'text') ts.push(c);
    else if (c.type === 'line' && eq(c.a.y, c.b.y)) ys.push(c.a.y - b.y);
    else if (c.type === 'line' && eq(c.a.x, c.b.x)) xs.push({ x: c.a.x - b.x, top: Math.max(c.a.y, c.b.y) - b.y });
    else return null;
  }
  xs.sort((p, q) => p.x - q.x); ys.sort((p, q) => q - p);
  if (xs.length < 2 || ys.length < 2) return null;
  const titled = xs.length > 2 ? xs[1].top < ys[0] - 1e-6 : ts.some(t => t.p.y - b.y > ys[1] && ts.some(o => o.h < t.h - 1e-9)), y = titled ? ys.slice(1) : ys;
  if (y.length < 2) return null;
  const rows = y.slice(1).map(() => xs.slice(1).map(() => '')), als: (Al | undefined)[] = [];
  let title = '', h = 0, st: ReturnType<typeof styled> = {};
  for (const t of ts) {
    const p = pt(t.p.x - b.x, t.p.y - b.y), i = y.findIndex((v, k) => k > 0 && p.y > v && p.y < y[k - 1]) - 1, j = xs.findIndex((v, k) => k > 0 && p.x > xs[k - 1].x && p.x < v.x) - 1;
    if (titled && p.y > y[0]) { title = t.s; continue; }
    if (i < 0 || j < 0) return null;
    rows[i][j] = t.s; h = t.h; if (t.st) st = styled(t.st);
    if (i) als[j] ??= t.ha;
  }
  h ||= Math.abs(y[0] - y[1]) / 2;
  const data: TableData = { title, h, rows, cols: xs.slice(1).map((v, j) => ({ w: v.x - xs[j].x, al: als[j] ?? 0 })) };
  data.cols.forEach((c, j) => { if (eq(c.w!, autoWidth(data, j, st))) c.w = null; });
  return data;
}

/** Đặt bảng mới, hoặc thay nội dung bảng edit. */
/** ops: những lần thêm, xóa hàng cột đã làm trong lúc sửa, để dời địa chỉ ở nơi khác trỏ tới bảng này. */
export function* tableCmd(h: Runner, data: TableData | Tab, edit?: number, ops: readonly Resized[] = []): G<void> {
  const d = h.doc, old = edit === undefined ? undefined : d.get(edit), t = calcTab('cells' in data ? data : fromData(data, d.textStyle), shiftedEnv(d.env(), edit, ops), false, edit), n = t.rows.length - (kindOf(t, 0) === 'title' ? 1 : 0);
  if (old?.type === 'insert') {
    d.run(() => { d.replace(old.id, withTab(old, t)); const k = shiftOthers(d, old.id, ops); if (k) h.log(tr`Đã dời địa chỉ ô trong ${k} đối tượng khác trỏ tới bảng này.`); }); if (!old.def.tab && !d.blockCount(old.def.name)) d.removeBlock(old.def.name);
    h.log(tr`Đã cập nhật bảng ${n} hàng, ${t.cols.length} cột.`);
    return;
  }
  const one = tabIns(t, pt(0, 0)), p = yield* askPt(t.up ?? t.style.up ? tr('Góc dưới bên trái của bảng') : tr('Góc trên bên trái của bảng'), { preview: q => [{ ...one, p: q }] });
  if (isPt(p)) d.add({ ...one, p });
}
/** Tên các bảng theo thứ tự trong bản vẽ: Table1, Table2... own: bảng đang sửa. */
export function tabNames(d: Doc, own?: number): Names { const l = d.every().filter(e => isTab(e)).map(e => e.id), at = new Map(l.map((id, i) => [id, `Table${i + 1}`])); return { name: id => at.get(id), id: n => l[n - 1], own }; }
/** Trường của ô viết cho người đọc, cùng bộ đọc ngược lại. */
export function easyOf(c: Cell, names?: Names): { s: string; z: Easy } {
  const f = fldOf(c), z = new Easy(names), s = f ? z.show(f.t) : c.s; if (s !== null) return { s, z };
  const o = new Easy(names); o.fmt = fmtOf(f!.t); return { s: toFormula(f!.t) ?? c.s, z: o };
}
/** Chữ mới cho ô, giữ định dạng viết ở đầu ô; bắt đầu bằng = là công thức, {=...} là công thức xen giữa chữ (ô chưa có trường thì chỉ nhận khi biết names, tức là do người dùng gõ). */
export function typed(c: Cell, s: string, names?: Names): Cell {
  const was = easyOf(c, names); if (s === was.s) return c;
  const { fld, num: _, mt, blk, ...o } = c, keep = blk && !s.trim() ? { blk } : {};
  const t = was.z.read(s, !!names); if (t !== null) { const r = renew(fldOf(c), t), v = r.fld.v; return { ...o, s: v, fld: r.fld, ...(mt && mt.v === c.s && r.raw !== undefined && { mt: { t: r.raw, v } }) }; }
  const p = mt && mt.v === c.s ? /^\{?((?:\\[fFHCWQTAcp][^;\\]*;|\\[LOKlok])+)/.exec(mt.t)?.[1] : undefined;
  return { ...o, ...keep, s, ...(p && s && { mt: { t: `{${p}${s.replace(/[\\{}]/g, '\\$&').replace(/\n/g, '\\P')}}`, v: s } }) };
}
/** Các kiểu bảng dùng được: của bản vẽ và của những bảng đang có. */
export function stylesIn(d: Doc): TabStyle[] {
  const out = [...d.tabStyles], has = (n: string) => out.some(s => s.name.toLowerCase() === n.toLowerCase());
  for (const e of d.every()) if (isTab(e) && !has(e.def.tab.style.name)) out.push(e.def.tab.style);
  return out;
}
/** Bảng trống theo kiểu đã cho, như lệnh TABLE của AutoCAD. */
export function blank(style: TabStyle, cols: number, rows: number, w: number): Tab {
  const t: Tab = { style, cols: Array(cols).fill(w), rows: [], cells: [] }, n = rows + (style.noTitle ? 0 : 1) + (style.noHead ? 0 : 1);
  for (let i = 0; i < n; i++) { t.rows.push((style[kindOf(t, i)].h * 4) / 3 + 2 * style.mv); t.cells.push(Array.from({ length: cols }, emptyCell)); }
  if (!style.noTitle && cols > 1) t.cells[0][0].span = [1, cols];
  return t;
}
/** Đặt chữ có trường: chọn điểm, chiều cao như lệnh FIELD của AutoCAD; edit: thay chữ đang có. */
export function* fieldCmd(h: Runner, t: string, s: string, edit?: number): G<void> {
  const d = h.doc, fld = hasCode(t) ? { t, v: s } : undefined, old = edit === undefined ? undefined : d.get(edit);
  if (old?.type === 'text') { const { fld: _, ...o } = old, r = fld && renewed(fldOf(old), t, s); d.replace(old.id, { ...o, s, ...(r && { fld: r.fld }), ...(old.rich && old.rich.s === old.s && r?.raw !== undefined && { rich: { ...old.rich, raw: r.raw, s } }) }); return; }
  if (old?.type === 'dim') { const { fld: _, code, text, ...o } = old, r = fld && renewed(fldOf(dimTxt(old)), t, s); d.replace(old.id, { ...o, ...(s.trim() && s.trim() !== '<>' && { text: s, ...(r && { fld: r.fld }), ...(code && code.s === text && r?.raw !== undefined && { code: { raw: r.raw, s } }) }) }); return; }
  for (;;) {
    const one = (p: Pt): Shape => ({ type: 'text', p, h: h.mem.textH, rot: 0, s, ha: 0, va: 0, ...(fld && { fld }) });
    const p = yield* askPt(tr`Điểm đặt chữ (cao ${h.mem.textH})`, { opts: { H: tr('Chiều cao') }, preview: q => [one(q)] });
    if (!p) return;
    if (isPt(p)) { d.add(one(p)); return; }
    if ('opt' in p) h.mem.textH = (yield* askDist(h, tr('Chiều cao chữ'), h.mem.textH, v => v > 0))!;
  }
}
/** Đổi kiểu bảng: mọi bảng dùng kiểu trùng tên được dựng lại, như AutoCAD. */
export function restyleTabs(d: Doc, s: TabStyle, was = s.name) {
  let n = 0;
  for (const e of d.every()) if (isTab(e) && e.def.tab.style.name === was && d.isEditable(e)) { d.replace(e.id, withTab(e, { ...e.def.tab, style: s })); n++; }
  return n;
}
/** Tách văn bản chép từ Excel; ô có xuống dòng được Excel bọc trong dấu nháy. */
export function tsv(s: string): string[][] {
  const rows: string[][] = [['']];
  let q = false;
  s = s.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; i < s.length; i++) {
    const r = rows[rows.length - 1], ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { r[r.length - 1] += '"'; i++; } else q = false; } else r[r.length - 1] += ch; }
    else if (ch === '"' && !r[r.length - 1]) q = true;
    else if (ch === '\t') r.push(''); else if (ch === '\n') rows.push(['']); else r[r.length - 1] += ch;
  }
  return rows;
}
