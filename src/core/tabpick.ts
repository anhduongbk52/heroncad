/** Bấm chọn ô bảng ngay trên bản vẽ để lấy địa chỉ viết vào công thức. */
import { tr } from './lang';
import type { Pt } from './geom';
import { Entity, InsertS, Shape, poly } from './entities';
import { insertMat } from './blocks';
import { apply } from './ops';
import { refText, colOf, colName } from './field';
import { Tab, cellAt, cellBox, covers, isTab, kindOf } from './table';
import type { Doc } from './doc';
import type { Names } from './easy';
import type { Ans, Cmd, Req, Runner } from './runner';

type TabE = Entity & InsertS & { def: InsertS['def'] & { tab: Tab } };
export interface CellHit { e: TabE; at: [number, number] }
/** Ô bảng nằm tại điểm q của bản vẽ, bảng vẽ sau được lấy trước. */
export function cellUnder(h: Runner, q: Pt): CellHit | null {
  const es = h.doc.near({ x0: q.x, y0: q.y, x1: q.x, y1: q.y }, 0);
  for (let k = es.length - 1; k >= 0; k--) { const e = es[k]; if (!isTab(e)) continue; const at = cellAt(e, q); if (at) return { e: e as TabE, at }; }
  return null;
}
/** area: hỏi hai góc của vùng; own: bảng chứa công thức, ô của nó viết gọn; bad: vì sao không lấy được ô này. done nhận địa chỉ, null khi thôi. */
export function* pickCells(h: Runner, area: boolean, own: number | undefined, done: (ref: string | null) => void, bad?: (e: Entity) => string | undefined): Cmd {
  let got: string | null = null;
  const text = (a: CellHit, b = a) => refText(a.at, b.at, a.e.id === own ? undefined : a.e.id), brief = (a: CellHit, b = a) => refText(a.at, b.at) + (a.e.id === own || own === undefined ? '' : tr(' (bảng khác)'));
  const frame = (a: CellHit, b = a): Shape[] => { return [poly(cellBox(a.e.def, a.at, b.at).map(p => apply(insertMat(a.e), p)), true)]; };
  const ask = function* (msg: string, first?: CellHit): Generator<Req, CellHit | null, Ans> {
    const hit = (q: Pt) => { const c = cellUnder(h, q); return c && (!first || c.e.id === first.e.id) ? c : null; };
    for (;;) {
      const a = yield { kind: 'point', msg, noSnap: true, preview: q => { const c = hit(q); return c ? frame(first ?? c, c) : first ? frame(first) : []; }, tag: q => { const c = hit(q); return c ? brief(first ?? c, c) : undefined; } };
      if (!a || !('pt' in a)) return null;
      const c = cellUnder(h, a.pt), no = c && bad?.(c.e);
      if (!c) h.log(tr('Chỗ này không có ô bảng nào.'), true); else if (no) h.log(no, true); else if (first && c.e.id !== first.e.id) h.log(tr('Hai góc phải nằm trong cùng một bảng.'), true); else return c;
    }
  };
  try {
    const a = yield* ask(area ? tr('Bấm ô ở góc thứ nhất của vùng') : tr('Bấm ô cần lấy'));
    const b = a && (area ? yield* ask(tr('Bấm ô ở góc đối diện'), a) : a);
    if (a && b) got = text(a, b);
  } finally { done(got); }
}

/** Một bảng khác được mẫu trường trỏ tới: tên gọi, chữ đầu bảng để nhận ra, các ô được lấy và chữ đang hiện. e: undefined khi bảng không còn. */
export interface TabNote { label: string; e?: TabE; title: string; cells: { a: [number, number]; b?: [number, number]; ref: string; s?: string }[] }
export function notesOf(d: Doc, t: string, names: Names): TabNote[] {
  const out = new Map<number, TabNote>();
  for (const m of t.matchAll(/Table\s*\(\s*%<\\_ObjId (-?\d+)>%\s*\)\s*\.\s*(?:\$?([A-Z]{1,3})\$?(\d+)(?::\$?([A-Z]{1,3})\$?(\d+))?)?/gi)) {
    const id = +m[1]; if (id === names.own) continue;
    let n = out.get(id);
    if (!n) { const e = d.get(id), T = isTab(e) ? e.def.tab : undefined, words = T ? T.cells.flat().map(c => c.s.replace(/\s+/g, ' ').trim()).filter(Boolean) : []; out.set(id, (n = { label: names.name(id) ?? `Table#${id}`, ...(T && { e: e as TabE }), title: (T && kindOf(T, 0) === 'title' && T.cells[0][0].s.trim() ? words.slice(0, 1) : words.slice(0, 3)).join(' | '), cells: [] })); }
    if (!m[2]) continue;
    const a: [number, number] = [+m[3] - 1, colOf(m[2])], b: [number, number] | undefined = m[4] ? [+m[5] - 1, colOf(m[4])] : undefined, ref = colName(a[1]) + (a[0] + 1) + (b ? `:${colName(b[1])}${b[0] + 1}` : '');
    if (!n.cells.some(c => c.ref === ref)) n.cells.push({ a, ...(b && { b }), ref, ...(!b && { s: n.e?.def.tab.cells[a[0]]?.[a[1]]?.s }) });
  }
  return [...out.values()];
}
/** Khung quanh cả bảng và quanh từng ô được lấy. */
export function noteFrames(n: TabNote): Shape[] {
  if (!n.e) return [];
  const d = n.e.def, m = insertMat(n.e), t = d.tab, cov = covers(t), put = (a: [number, number], b: [number, number]) => poly(cellBox(d, a, b).map(p => apply(m, p)), true), has = ([i, j]: [number, number]) => !!t.cells[i]?.[j], top = (p: [number, number]) => cov.get(p.join()) ?? p;
  return [put([0, 0], [t.rows.length - 1, t.cols.length - 1]), ...n.cells.filter(c => has(c.a) && (!c.b || has(c.b))).map(c => put(top(c.a), top(c.b ?? c.a)))];
}
