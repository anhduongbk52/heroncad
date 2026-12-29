/** Hộp thoại dung sai hình học. */
import type { Entity } from '../core/entities';
import { boundsOf } from '../core/ops';
import { MATS, SYMS, decodeTol, emptyRow, encodeTol, tolDef } from '../core/tol';
import type { Runner } from '../core/runner';
import { THEMES, View } from './view';
import { prefs } from './prefs';
import { el } from './dom';

export function tolDialog(h: Runner, run: (s: string, edit?: number) => void) {
  if (document.querySelector('dialog.tol')) return;
  const sel = h.sel.size === 1 ? h.doc.get([...h.sel][0]) : undefined, was = sel?.type === 'insert' ? sel.def.tol : undefined;
  const rows = was ? decodeTol(was.s) : [{ ...emptyRow(), sym: 'j' }];
  while (rows.length < 2) rows.push(emptyRow());
  const demo = el('canvas', { width: 900, height: 200 });
  const pick = (opts: [string, string][], v: string, label: string, set: (v: string) => void) => { const s = el('select', { ariaLabel: label, title: label, onchange: () => { set(s.value); draw(); } }, ...opts.map(([k, l]) => el('option', { value: k }, l))); s.value = v; return s; };
  const heads = ['Dung sai 1', 'Dung sai 2', 'Chuẩn 1', 'Chuẩn 2', 'Chuẩn 3'];
  const line = (r: (typeof rows)[number], i: number) => el('div', { className: 'tol-row' }, el('label', {}, i ? 'Hàng 2' : 'Ký hiệu', pick([['', 'Không'], ...SYMS.map(s => [s.id, s.name] as [string, string])], r.sym, `Ký hiệu hàng ${i + 1}`, v => (r.sym = v))),
    ...r.cells.map((c, j) => {
      const t = el('input', { value: c.v, ariaLabel: `${heads[j]}, hàng ${i + 1}`, placeholder: j < 2 ? '0.05' : 'ABC'[j - 2], oninput: () => { c.v = t.value; draw(); } });
      const dia = j < 2 ? el('input', { type: 'checkbox', checked: !!c.dia, onchange: () => { c.dia = dia!.checked; draw(); } }) : null;
      return el('div', { className: 'tol-cell' }, el('span', {}, heads[j]), t, pick(MATS.map(([k, l]) => [k, k ? l : 'Vật liệu: không']), c.m, `Điều kiện vật liệu, ${heads[j].toLowerCase()}`, v => (c.m = v)), dia && el('label', { className: 'check' }, dia, 'Ø'));
    }));
  const ok = el('button', { type: 'button', className: 'main', onclick: () => { const s = encodeTol(rows); d.close(); run(s, was ? sel!.id : undefined); } }, was ? 'Cập nhật' : 'Chọn vị trí...');
  function draw() {
    const s = encodeTol(rows), c = demo.getContext('2d')!; c.clearRect(0, 0, 900, 200); ok.disabled = !s;
    if (!s) return;
    const es = tolDef('', s, 10).ents as Entity[], v = new View(), b = boundsOf(es)!; v.w = 900; v.h = 200; v.fit(b, 0.85); if (v.scale > 4) { v.scale = 4; v.ox = 450 - ((b.x0 + b.x1) / 2) * 4; v.oy = 100 + ((b.y0 + b.y1) / 2) * 4; }
    c.strokeStyle = c.fillStyle = THEMES[prefs.theme].ink; c.lineWidth = 2; for (const e of es) if (e.type === 'hatch') v.hatch(c, e); else v.shape(c, e);
  }
  const d = el('dialog', { className: 'tol' }, el('h2', {}, was ? 'Sửa dung sai hình học' : 'Dung sai hình học'), ...rows.map(line), demo, el('form', { method: 'dialog' }, el('button', { value: '' }, 'Hủy'), ok));
  d.onclose = () => d.remove();
  document.body.append(d); draw(); d.showModal(); d.querySelector<HTMLInputElement>('.tol-cell input')!.focus();
}
