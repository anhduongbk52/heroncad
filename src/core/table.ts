/** Bảng: một khối gồm lưới đường kẻ và chữ, sửa lại được bằng cách đọc ngược từ hình. */
import { tr } from './lang';
import { Pt, pt } from './geom';
import { Entity, InsertS, LINE_GAP, Shape, TextS, metrics, line, styled } from './entities';
import { STANDARD, TextStyle } from './style';
import type { BlockDef } from './blocks';
import { G, askPt, isPt } from './ask';
import { freeName } from './clip';
import type { Runner } from './runner';

export type Al = 0 | 1 | 2;
export interface Col { /** null: rộng theo nội dung. */ w: number | null; al: Al }
/** rows[0] là hàng tiêu đề cột. */
export interface TableData { title: string; cols: Col[]; rows: string[][]; h: number }

const PAD = 0.6;
const cellW = (s: string, h: number, st: ReturnType<typeof styled>) => Math.max(0, ...s.split('\n').map(l => metrics.width(l, h, st) * (st.wf ?? 1)));
export function autoWidth(t: TableData, j: number, st: ReturnType<typeof styled> = {}): number { return Math.ceil((Math.max(t.h * 2, ...t.rows.map(r => cellW(r[j] ?? '', t.h, st))) + 2 * PAD * t.h) * 10) / 10; }

/** Gốc bảng là góc trên bên trái. */
export function tableDef(name: string, t: TableData, style: TextStyle = STANDARD): BlockDef {
  const st = style === STANDARD ? {} : styled(style), h = t.h, ents: Entity[] = [], put = (s: Shape) => ents.push({ ...s, layer: '0', id: ents.length + 1 } as Entity);
  const xs = [0]; t.cols.forEach((c, j) => xs.push(xs[j] + (c.w ?? autoWidth(t, j, st))));
  const W = xs[xs.length - 1], ys: number[] = [0];
  const text = (s: string, x0: number, x1: number, y0: number, y1: number, hh: number, al: Al) => {
    if (!s.trim()) return;
    const room = x1 - x0 - PAD * h, w = cellW(s, hh, st), wf = w > room ? Math.max(0.3, Math.floor((room / w) * 100) / 100) : 1;
    put({ type: 'text', p: pt(al === 0 ? x0 + PAD * h : al === 1 ? (x0 + x1) / 2 : x1 - PAD * h, (y0 + y1) / 2), h: hh, rot: 0, s, ha: al, va: 2, ...st, ...(wf < 1 && { wf: (st.wf ?? 1) * wf }) } as TextS);
  };
  if (t.title.trim()) { ys.push(-h * 2.8); text(t.title, 0, W, ys[1], 0, h * 1.4, 1); }
  const top = ys[ys.length - 1];
  t.rows.forEach((r, i) => {
    const y1 = ys[ys.length - 1], n = Math.max(1, ...r.map(s => (s ?? '').split('\n').length)), y0 = y1 - h * (2 + (n - 1) * LINE_GAP);
    ys.push(y0);
    t.cols.forEach((c, j) => text(r[j] ?? '', xs[j], xs[j + 1], y0, y1, h, i ? c.al : 1));
  });
  const bot = ys[ys.length - 1];
  for (const y of ys) put(line(pt(0, y), pt(W, y)));
  xs.forEach((x, j) => put(line(pt(x, j && j < xs.length - 1 ? top : 0), pt(x, bot))));
  return { name, base: pt(0, 0), ents };
}

/** Đọc lại nội dung bảng từ khối BANG_n; null nếu không phải bảng hoặc hình đã bị sửa khác lưới. */
export function tableOf(e: Shape | undefined): TableData | null {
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

export function* tableCmd(h: Runner, t: TableData, edit?: number): G<void> {
  const d = h.doc, old = edit === undefined ? undefined : (d.get(edit) as (Entity & InsertS) | undefined);
  if (old?.type === 'insert') {
    // Bản sao của bảng dùng chung khối: chỉ đổi đúng bảng đang sửa
    const alone = d.blockCount(old.def.name) === 1, def = tableDef(alone ? old.def.name : freeName(d, 'BANG'), t, d.textStyle);
    d.defineBlock(def);
    if (!alone) d.replace(old.id, { ...old, def: d.block(def.name)! });
    h.log(tr`Đã cập nhật bảng ${t.rows.length} hàng, ${t.cols.length} cột.`);
    return;
  }
  const def = tableDef(freeName(d, 'BANG'), t, d.textStyle), mk = (p: Pt): InsertS => ({ type: 'insert', def, p, sx: 1, sy: 1, rot: 0 });
  const p = yield* askPt(tr('Góc trên bên trái của bảng'), { preview: q => [mk(q)] });
  if (isPt(p)) d.add(mk(p));
}
