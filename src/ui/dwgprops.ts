/** Hộp thoại thuộc tính bản vẽ (DWGPROPS): mục có sẵn và thuộc tính riêng cho trường CustomDP. */
import { tr } from '../core/lang';
import type { Runner } from '../core/runner';
import { type DwgProps, STD, lackProps, propUse, sameKey } from '../core/dwgprops';
import { updateFields } from '../core/table';
import { el } from './dom';

export const PROP_NAMES: Record<string, string> = { title: tr('Tiêu đề'), subject: tr('Chủ đề'), author: tr('Tác giả'), keywords: tr('Từ khóa'), comments: tr('Ghi chú', 'bản vẽ'), revisionnumber: tr('Số lần sửa đổi'), hyperlinkbase: tr('Gốc liên kết') };
export function propsDialog(h: Runner, done: () => void) {
  if (document.querySelector('dialog.dwgprops')) return;
  const doc = h.doc, was = doc.info, use = new Map(propUse(doc).map(u => [u.name.trim().toLowerCase(), u.n])), rows: [string, string][] = was.custom.map(([k, v]) => [k, v]);
  const std = STD.filter(([k]) => k !== 'revisionnumber' || was[k]).map(([k]) => { const i = k === 'comments' ? el('textarea', { rows: 3, value: was[k] ?? '' }) : el('input', { value: was[k] ?? '' }); return { k, i, l: el('label', {}, PROP_NAMES[k], i) }; });
  const body = el('tbody'), lack = el('div', { className: 'dp-lack' }), msg = el('p', { className: 'hint', role: 'status' });
  const add = (k: string) => { rows.push([k, '']); draw(); (body.lastElementChild!.querySelectorAll('input')[k ? 1 : 0] as HTMLElement).focus(); };
  function draw() {
    body.replaceChildren(...(rows.length ? rows.map((r, i) => { const n = el('td', { className: 'num' }, String(use.get(r[0].trim().toLowerCase()) ?? 0));
      return el('tr', {}, el('td', {}, el('input', { value: r[0], ariaLabel: tr('Tên'), oninput: e => { r[0] = (e.target as HTMLInputElement).value; n.textContent = String(use.get(r[0].trim().toLowerCase()) ?? 0); missing(); } })), el('td', {}, el('input', { value: r[1], ariaLabel: tr`Giá trị của ${r[0]}`, oninput: e => { r[1] = (e.target as HTMLInputElement).value; } })), n,
        el('td', {}, el('button', { type: 'button', title: tr`Xóa thuộc tính ${r[0]}`, ariaLabel: tr`Xóa thuộc tính ${r[0]}`, onclick: () => { rows.splice(i, 1); draw(); } }, '×'))); }) : [el('tr', {}, el('td', { colSpan: 4 }, el('p', { className: 'hint' }, tr('Chưa có thuộc tính riêng.'))))]));
    missing();
  }
  function missing() {
    const l = propUse(doc).filter(u => !rows.some(r => sameKey(r[0], u.name)));
    lack.hidden = !l.length; lack.replaceChildren(el('p', {}, tr('Trường trong bản vẽ đang dùng các thuộc tính chưa có. AutoCAD sẽ hiện #### ở những chỗ này. Bấm để thêm:')), el('div', {}, ...l.map(u => el('button', { type: 'button', onclick: () => add(u.name) }, tr`${u.name} (${u.n} trường)`))));
  }
  const save = () => {
    const custom = rows.map(([k, v]): [string, string] => [k.trim(), v]).filter(([k, v]) => k || v);
    const bad = custom.find(([k], i) => !k || custom.findIndex(c => sameKey(c[0], k)) !== i); if (bad) { msg.textContent = bad[0] ? tr`Tên "${bad[0]}" bị trùng.` : tr`Giá trị "${bad[1]}" chưa có tên.`; msg.className = 'hint bad'; return; }
    const info: DwgProps = { custom }; for (const { k, i } of std) if (i.value) info[k] = i.value;
    d.close(); if (JSON.stringify([...STD.map(s => info[s[0]] ?? ''), custom]) === JSON.stringify([...STD.map(s => was[s[0]] ?? ''), was.custom])) return;
    let n = 0; doc.run(() => { doc.setInfo(info); n = updateFields(doc, true).changed; }); h.log(tr`Đã lưu thuộc tính bản vẽ, ${n} đối tượng có trường được cập nhật.`);
    const l = lackProps(doc); if (l.length) h.log(tr`Trường dùng thuộc tính chưa có: ${l.map(u => `${u.name} (${u.n})`).join(', ')}. Chữ đang hiện được giữ nguyên.`, true); done();
  };
  const d: HTMLDialogElement = el('dialog', { className: 'dwgprops' }, el('h2', {}, tr('Thuộc tính bản vẽ')),
    el('div', { className: 'dp-std' }, ...std.map(s => s.l)), el('h3', {}, tr('Thuộc tính riêng')), lack,
    el('div', { className: 'xr-list' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, tr('Tên')), el('th', {}, tr('Giá trị')), el('th', { className: 'num' }, tr('Số trường dùng')), el('th', {}))), body)),
    el('button', { type: 'button', onclick: () => add('') }, tr('Thêm thuộc tính')), msg,
    el('form', { method: 'dialog' }, el('button', { value: '' }, tr('Hủy')), el('button', { type: 'button', className: 'main', onclick: save }, tr('Lưu'))));
  d.onclose = () => { d.remove(); done(); }; document.body.append(d); draw(); d.showModal();
}
