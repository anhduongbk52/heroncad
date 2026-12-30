/** Bấm chọn ô bảng ngay trên bản vẽ để lấy địa chỉ viết vào công thức. */
import { tr } from './lang';
import type { Pt } from './geom';
import { Entity, InsertS, Shape, poly } from './entities';
import { insertMat } from './blocks';
import { apply } from './ops';
import { refText } from './field';
import { Tab, cellAt, cellBox, isTab } from './table';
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
