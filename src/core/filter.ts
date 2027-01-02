/** Lọc chọn đối tượng theo thuộc tính (QSELECT, FILTER). */
import { trueArea, trueLen } from './true3';
import { netArea } from './bool';
import { nameOf } from './blocks';
import { tr } from './lang';
import { Color, Entity, area, curveLen, dimValue } from './entities';
import type { Doc } from './doc';

export type Prop = 'r' | 'len' | 'area' | 'h' | 'val' | 'lts';
export const PROPS: [Prop, string][] = [['r', tr('Bán kính')], ['len', tr('Chiều dài')], ['area', tr('Diện tích')], ['h', tr('Chiều cao chữ')], ['val', tr('Giá trị kích thước')], ['lts', tr('Tỷ lệ kiểu nét')]];
/** Ô để trống nghĩa là không xét. color/ltype 'BYLAYER' = theo layer. */
export interface Criteria { type?: Entity['type']; layer?: string; color?: Color | 'BYLAYER'; ltype?: string; block?: string; text?: string; prop?: Prop; op?: '=' | '>' | '<'; num?: number }
const measure = (e: Entity, p: Prop): number | null => {
  switch (p) {
    case 'r': return e.type === 'circle' || e.type === 'arc' ? e.r : null;
    case 'len': return trueLen(e) || null;
    case 'area': return trueArea(e);
    case 'h': return e.type === 'text' || e.type === 'dim' ? e.h : e.type === 'leader' ? e.text?.h ?? null : null;
    case 'val': return e.type === 'dim' ? dimValue(e) : null;
    case 'lts': return e.lts ?? 1;
  }
};
const texts = (e: Entity) => (e.type === 'text' ? [e.s] : e.type === 'dim' ? [e.text ?? ''] : e.type === 'leader' ? [e.text?.s ?? ''] : e.type === 'insert' ? (e.att ?? []).map(a => a.s) : []);
export function matches(e: Entity, c: Criteria): boolean {
  if (c.type && e.type !== c.type) return false;
  if (c.layer && e.layer !== c.layer) return false;
  if (c.color !== undefined && (c.color === 'BYLAYER' ? e.color !== undefined : e.color !== c.color)) return false;
  if (c.ltype && (c.ltype === 'BYLAYER' ? e.ltype !== undefined : e.ltype !== c.ltype)) return false;
  if (c.block && !(e.type === 'insert' && nameOf(e.def) === c.block)) return false;
  if (c.text && !texts(e).some(s => s.toLowerCase().includes(c.text!.toLowerCase()))) return false;
  if (c.prop && c.num !== undefined) {
    const v = measure(e, c.prop), tol = 1e-4 * Math.max(1, Math.abs(c.num));
    if (v === null || !(c.op === '>' ? v > c.num + 1e-9 : c.op === '<' ? v < c.num - 1e-9 : Math.abs(v - c.num) <= tol)) return false;
  }
  return true;
}
export type FilterMode = 'new' | 'add' | 'sub' | 'within';
/** within: lọc trong phần đang chọn; sub: bỏ khỏi phần đang chọn. */
export function filterSel(d: Doc, sel: ReadonlySet<number>, c: Criteria, mode: FilterMode): Set<number> {
  const hit = d.list().filter(e => d.isEditable(e) && matches(e, c)).map(e => e.id);
  if (mode === 'new') return new Set(hit);
  if (mode === 'add') return new Set([...sel, ...hit]);
  const s = new Set(hit);
  return new Set([...sel].filter(i => s.has(i) === (mode === 'within')));
}
