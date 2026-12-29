/** Hộp thoại đóng gói bản vẽ (ETRANSMIT). */
import { tr } from '../core/lang';
import type { PackList } from '../core/transmit';
import { baseOf } from '../core/refs';
import { el } from './dom';

export interface PackChoice { dwg: boolean; fonts: boolean }
/** has: font nào có trên máy. null là hủy. */
export function transmitDialog(main: string, l: PackList, has: boolean[], dwg: boolean): Promise<PackChoice | null> {
  return new Promise(res => {
    const kind = el('select', {}, ...['dwg', 'dxf'].map(k => el('option', { value: k, selected: (k === 'dwg') === dwg }, k.toUpperCase()))), fonts = el('input', { type: 'checkbox', checked: true, onchange: () => draw() }), body = el('tbody'); let out: PackChoice | null = null;
    const row = (n: string, k: string, s = '', bad = false) => el('tr', { className: bad ? 'bad' : '' }, el('td', {}, n), el('td', {}, s), el('td', {}, k));
    function draw() {
      const got = l.fonts.filter((_, i) => has[i]), lost = l.fonts.filter((_, i) => !has[i]);
      body.replaceChildren(row(main, tr('Bản vẽ chính')), ...l.items.map(i => row(i.name, i.kind === 'img' ? tr('Ảnh', 'img') : tr('Bản vẽ tham chiếu', 'một'))), ...(fonts.checked ? got.map(n => row(n, tr('Font'))) : []),
        ...l.missing.map(m => row(baseOf(m.path), tr`Cần cho ${m.by}`, tr('Không tìm thấy', 'xref'), true)), ...lost.map(n => row(n, tr('Font'), tr('Không tìm thấy', 'xref'), true)));
    }
    const d: HTMLDialogElement = el('dialog', { className: 'xrefs etransmit' }, el('h2', {}, tr('Đóng gói bản vẽ')), el('div', { className: 'xr-list' }, el('table', {}, el('thead', {}, el('tr', {}, ...[tr('Tên'), tr('Trạng thái', 'xref'), tr('Loại')].map(t => el('th', {}, t)))), body)), ...l.warn.slice(0, 6).map(w => el('p', { className: 'hint warn' }, w)),
      el('form', { method: 'dialog', onsubmit: () => { out = { dwg: kind.value === 'dwg', fonts: fonts.checked }; } }, el('div', { className: 'xa-form' }, el('label', {}, el('span', {}, tr('Bản vẽ chính lưu dạng')), kind), el('label', { className: 'check' }, fonts, tr('Kèm font (chỉ gửi font bạn có quyền chia sẻ)'))),
        el('div', { className: 'acts' }, el('button', { type: 'button', onclick: () => d.close() }, tr('Hủy')), el('button', { type: 'submit', className: 'main' }, tr('Tạo gói ZIP...')))));
    d.onclose = () => { d.remove(); res(out); }; document.body.append(d); draw(); d.showModal();
  });
}
