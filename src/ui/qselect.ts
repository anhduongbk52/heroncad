/** Hộp thoại lọc chọn (QSELECT, FILTER). */
import { Color, Entity, TYPE_NAMES } from '../core/entities';
import { Criteria, FilterMode, PROPS, Prop, filterSel } from '../core/filter';
import type { Runner } from '../core/runner';
import { el } from './dom';

const mem: { c: Criteria; mode: FilterMode } = { c: {}, mode: 'new' };
const COLORS: Record<number, string> = { 1: 'Đỏ', 2: 'Vàng', 3: 'Lục', 4: 'Lục lam', 5: 'Lam', 6: 'Tím', 7: 'Trắng/đen' };

/** Trong lúc lệnh đang chọn đối tượng, kết quả được thêm vào phần đã chọn. */
export function filterDialog(h: Runner, done: (s: Set<number>) => void) {
  if (document.querySelector('dialog.qsel')) return;
  const d0 = h.doc, es = d0.list(), uniq = <T,>(f: (e: Entity) => T | undefined) => [...new Set(es.map(f))].filter((v): v is T & {} => v !== undefined);
  const c: Criteria = { ...mem.c };
  let mode: FilterMode = h.req ? 'add' : h.sel.size ? mem.mode : 'new';
  const count = el('p', { className: 'plot-info' });
  const pick = (label: string, opts: [string, string][], v: string, set: (v: string) => void) => { const s = el('select', { onchange: () => { set(s.value); update(); } }, ...opts.map(([k, l]) => el('option', { value: k }, l))); s.value = v; if (s.selectedIndex < 0) { s.selectedIndex = 0; set(s.value); } return el('label', {}, el('span', {}, label), s); };
  const any: [string, string] = ['', 'Bất kỳ'], cols = uniq(e => e.color), blocks = uniq(e => (e.type === 'insert' && !e.def.tol ? e.def.name : undefined));
  const text = el('input', { value: c.text ?? '', placeholder: 'Bất kỳ', oninput: () => { c.text = text.value.trim() || undefined; update(); } });
  const num = el('input', { value: c.num === undefined ? '' : String(c.num), className: 'num', ariaLabel: 'Giá trị so sánh', oninput: () => { const v = parseFloat(num.value.replace(',', '.')); c.num = Number.isFinite(v) ? v : undefined; update(); } });
  const result = () => filterSel(d0, h.sel, c, mode);
  function update() { const n = result().size; count.textContent = n ? `Sẽ chọn ${n} đối tượng.` : 'Không có đối tượng nào khớp.'; }
  const d = el('dialog', { className: 'plot qsel' }, el('h2', {}, 'Lọc chọn đối tượng'), el('div', { className: 'plot-form' },
    pick('Loại', [any, ...uniq(e => e.type).map((t): [string, string] => [t, TYPE_NAMES[t]])], c.type ?? '', v => (c.type = (v || undefined) as Entity['type'] | undefined)),
    pick('Layer', [any, ...uniq(e => e.layer).sort().map((l): [string, string] => [l, l])], c.layer ?? '', v => (c.layer = v || undefined)),
    pick('Màu', [any, ['BYLAYER', 'Theo layer'], ...cols.map((v): [string, string] => [JSON.stringify(v), typeof v === 'number' ? (COLORS[v] ?? (v ? `Màu ${v}` : 'Theo khối')) : v])], c.color === undefined ? '' : c.color === 'BYLAYER' ? 'BYLAYER' : JSON.stringify(c.color), v => (c.color = v === '' ? undefined : v === 'BYLAYER' ? 'BYLAYER' : (JSON.parse(v) as Color))),
    pick('Kiểu nét', [any, ['BYLAYER', 'Theo layer'], ...uniq(e => e.ltype).map((l): [string, string] => [l, l])], c.ltype ?? '', v => (c.ltype = v || undefined)),
    pick('Khối', [any, ...blocks.sort().map((b): [string, string] => [b, b])], c.block ?? '', v => (c.block = v || undefined)),
    el('label', {}, el('span', {}, 'Có chữ'), text),
    el('div', { className: 'cond' }, pick('Giá trị', [any, ...PROPS], c.prop ?? '', v => (c.prop = (v || undefined) as Prop | undefined)), pick('', [['=', '='], ['>', '>'], ['<', '<']], c.op ?? '=', v => (c.op = v as '=')), num),
    pick('Kết quả', h.req ? [['add', 'Thêm vào phần đang chọn']] : [['new', 'Chọn mới'], ['add', 'Thêm vào phần đang chọn'], ['within', 'Chỉ lọc trong phần đang chọn'], ['sub', 'Bỏ khỏi phần đang chọn']], mode, v => (mode = v as FilterMode))), count,
    el('form', { method: 'dialog' }, el('button', { value: '' }, 'Hủy'), el('button', { value: 'ok', className: 'main' }, 'Chọn')));
  d.onclose = () => { d.remove(); if (d.returnValue !== 'ok') return; mem.c = c; if (!h.req) mem.mode = mode; done(result()); };
  document.body.append(d); update(); d.showModal();
}
