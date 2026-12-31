/** Hộp thoại khung nhìn có tên (VIEW): mở, lưu chỗ đang nhìn, đổi tên, xóa. */
import { tr } from '../core/lang';
import type { Runner } from '../core/runner';
import { badView, openView, renameView, dropView, nowCam, storeView, viewCam, viewNamed, whereOf } from '../core/views';
import { tileDoc } from '../core/vports';
import { ask, el } from './dom';

export function viewsDialog(h: Runner, changed: () => void, focus: () => void) {
  if (document.querySelector('dialog.views')) return;
  const doc = tileDoc(h); let cur = doc.views[0]?.name ?? '';
  const list = el('div', { className: 'ls-list', role: 'listbox', ariaLabel: tr('Khung nhìn có tên') }), msg = el('p', { className: 'hint', role: 'status' }), name = el('input', { ariaLabel: tr('Tên khung nhìn'), placeholder: tr('Tên khung nhìn'), oninput: () => { msg.textContent = ''; } });
  const snap = el('input', { type: 'checkbox', checked: true }), btn = (t: string, f: () => void) => el('button', { type: 'button', onclick: f }, t), picked = () => viewNamed(doc, cur), act = (f: () => void) => { doc.run(f); changed(); draw(); };
  const add = btn(tr('Lưu chỗ đang nhìn'), () => void save()), ren = btn(tr('Đổi tên'), () => rename()), del = btn(tr('Xóa', 'khung nhìn'), () => void remove()), ok = el('button', { type: 'submit', className: 'main' }, tr('Mở', 'khung nhìn'));
  function draw() {
    if (!picked()) cur = doc.views[0]?.name ?? '';
    const at = list.scrollTop, on = picked();
    list.replaceChildren(...(doc.views.length ? doc.views.map(v => el('button', { type: 'button', role: 'option', ariaSelected: String(v === on), className: v === on ? 'on' : '', onclick: () => { cur = v.name; name.value = v.name; msg.textContent = ''; draw(); }, ondblclick: () => form.requestSubmit() }, el('b', {}, v.name), el('small', {}, viewCam(v) ? (v.snap ? tr`${whereOf(doc, v)}, kèm trạng thái layer` : whereOf(doc, v)) : tr`${whereOf(doc, v)}, nhìn nghiêng 3D`))) : [el('p', { className: 'hint' }, tr('Bản vẽ chưa có khung nhìn nào được lưu.'))]));
    list.scrollTop = at; ren.disabled = del.disabled = !on; ok.disabled = !on || !viewCam(on);
  }
  async function save() {
    const n = name.value.trim(), bad = n ? badView(doc, n, viewNamed(doc, n)) : tr('Gõ tên vào ô Tên khung nhìn trước.'); if (bad) { msg.textContent = bad; name.focus(); return; }
    if (viewNamed(doc, n) && (await ask(tr('Lưu khung nhìn'), tr`Đã có khung nhìn "${n}". Ghi đè?`, [['', tr('Hủy')], ['ok', tr('Ghi đè')]])) !== 'ok') return;
    cur = n; act(() => storeView(h, n, nowCam(h), snap.checked)); msg.textContent = tr`Đã lưu khung nhìn "${n}".`;
  }
  function rename() {
    const v = picked(), n = name.value.trim(); if (!v) return; const bad = !n || n === v.name ? tr('Gõ tên mới vào ô Tên khung nhìn rồi bấm Đổi tên.') : badView(doc, n, v); if (bad) { msg.textContent = bad; name.focus(); return; }
    cur = n; act(() => renameView(doc, v, n));
  }
  async function remove() {
    const v = picked(); if (!v || (await ask(tr('Xóa khung nhìn?'), tr`"${v.name}" sẽ bị xóa. Có thể lấy lại bằng Ctrl+Z.`, [['', tr('Hủy')], ['ok', tr('Xóa', 'khung nhìn')]])) !== 'ok') return;
    act(() => { dropView(doc, v); }); name.value = '';
  }
  const form = el('form', { onsubmit: (e: SubmitEvent) => { e.preventDefault(); const v = picked(); if (!v || !viewCam(v)) return; dlg.close(); openView(h, v); changed(); } },
    el('div', { className: 'ls-body' }, list, el('div', { className: 'vp-side' }, el('label', {}, el('span', {}, tr('Tên')), name), el('label', { className: 'check' }, snap, el('span', {}, tr('Lưu kèm trạng thái layer'))), add, ren, del)), msg, el('div', { className: 'acts' }, btn(tr('Đóng'), () => dlg.close()), ok));
  const dlg = el('dialog', { className: 'lstates vports views' }, el('h2', {}, tr('Khung nhìn có tên')), form);
  dlg.onclose = () => { dlg.remove(); focus(); };
  document.body.append(dlg); name.value = cur; draw(); dlg.showModal(); (doc.views.length ? (list.querySelector('.on') as HTMLElement | null) : name)?.focus();
}
