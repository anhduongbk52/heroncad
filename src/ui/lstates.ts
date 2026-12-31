/** Hộp thoại bộ thiết lập layer (LAYERSTATE), như Layer States Manager của AutoCAD. */
import { ownState } from '../core/views';
import { tr } from '../core/lang';
import { badState, restoreState } from '../core/commands9';
import { OpError } from '../core/ops';
import type { LayerState } from '../core/doc';
import type { Runner } from '../core/runner';
import { ask, el } from './dom';

export function layerStates(h: Runner, changed: () => void, focus: () => void) {
  if (document.querySelector('dialog.lstates[open]:not(.vports)')) return;
  const mine = () => h.doc.states.filter(s => !ownState(s.name)); let cur = mine()[0]?.name ?? '', form: 'new' | 'edit' | null = mine().length ? null : 'new';
  const list = el('div', { className: 'ls-list', role: 'listbox', ariaLabel: tr('Bộ thiết lập layer') }), side = el('div', { className: 'ls-side' }), edit = el('form', { className: 'ls-edit' }), msg = el('p', { className: 'hint', role: 'status' });
  const btn = (t: string, f: () => void, main = false, off = false) => el('button', { type: 'button', disabled: off, className: main ? 'main' : '', onclick: f }, t);
  const act = (f: () => void) => { h.cancel(true); try { h.doc.run(f); } catch (e) { if (!(e instanceof OpError)) throw e; msg.textContent = e.message; } changed(); draw(); };
  const restore = () => { if (cur) { act(() => restoreState(h, cur)); d.close(); } };
  const one = () => h.doc.states.find(s => s.name === cur);
  const count = (s: LayerState) => tr`${s.layers.length} layer, hiện hành: ${s.current ?? ''}`;
  function draw() {
    const l = mine(); if (!one()) cur = l[0]?.name ?? '';
    list.replaceChildren(...(l.length ? l.map(s => el('button', { type: 'button', role: 'option', ariaSelected: String(s.name === cur), className: s.name === cur ? 'on' : '', onclick: () => { cur = s.name; msg.textContent = ''; if (form === 'edit') form = null; draw(); }, ondblclick: restore }, el('b', {}, s.name), el('small', {}, s.desc || count(s)), s.desc ? el('small', {}, count(s)) : null)) : [el('p', { className: 'hint' }, tr('Chưa có bộ nào. Lưu trạng thái hiện tại của mọi layer (bật, băng, khóa, in, màu, nét) để gọi lại sau.'))]));
    side.replaceChildren(btn(tr('Khôi phục', 'layer'), restore, true, !cur), btn(tr('Lưu mới...'), () => { form = 'new'; draw(); }), btn(tr('Cập nhật'), () => { const s = one()!; act(() => h.doc.saveLayers(s.name, s.desc)); msg.textContent = tr`Đã ghi thiết lập layer hiện tại vào "${s.name}".`; }, false, !cur), btn(tr('Đổi tên...'), () => { form = 'edit'; draw(); }, false, !cur),
      btn(tr('Xóa', 'kiểu'), async () => { const n = cur; if ((await ask(tr('Xóa bộ thiết lập layer?'), tr`"${n}" sẽ bị xóa. Có thể lấy lại bằng Ctrl+Z.`, [['', tr('Hủy')], ['ok', tr('Xóa', 'kiểu')]])) === 'ok') act(() => h.doc.setStates(h.doc.states.filter(s => s.name !== n))); }, false, !cur));
    edit.hidden = !form; if (!form) return;
    const s = form === 'edit' ? one() : undefined, name = el('input', { value: s?.name ?? '', required: true, ariaLabel: tr('Tên') }), desc = el('input', { value: s?.desc ?? '', ariaLabel: tr('Mô tả') });
    edit.onsubmit = e => {
      e.preventDefault(); const n = name.value.trim(), bad = badState(h, n, s?.name); if (bad) { msg.textContent = bad; return; }
      act(() => { if (s) h.doc.setStates(h.doc.states.map(x => { if (x !== s) return x; const { desc: _, ...r } = x; return { ...r, name: n, ...(desc.value.trim() && { desc: desc.value.trim() }) }; })); else h.doc.saveLayers(n, desc.value.trim()); }); cur = n; form = null; msg.textContent = tr`Đã lưu "${n}".`; draw();
    };
    edit.replaceChildren(el('label', {}, el('span', {}, tr('Tên')), name), el('label', {}, el('span', {}, tr('Mô tả')), desc), el('div', { className: 'acts' }, btn(tr('Hủy'), () => { form = null; draw(); }), el('button', { type: 'submit', className: 'main' }, tr('Lưu'))));
    name.focus(); name.select();
  }
  const d = el('dialog', { className: 'lstates' }, el('h2', {}, tr('Bộ thiết lập layer')), el('div', { className: 'ls-body' }, list, side), edit, msg, el('div', { className: 'acts' }, btn(tr('Đóng'), () => d.close())));
  d.onclose = () => { d.remove(); focus(); };
  document.body.append(d); d.showModal(); draw();
}
