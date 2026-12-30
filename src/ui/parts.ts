/** Hộp thoại chi tiết theo tham số: chọn loại, cỡ hoặc tự nhập kích thước, xem hình rồi đặt. */
import { tr } from '../core/lang';
import { DIM, KINDS, KindId, PartSpec, VIEWS, View, badPart, boxR, partDef, partSize, sizeSpec } from '../core/parts';
import { el } from './dom';
import { thumb } from './panels';

let last: PartSpec | null = null;
/** old: đang sửa chi tiết đã đặt. */
export function partDialog(old: PartSpec | null, count: number, run: (p: PartSpec) => void, done: () => void) {
  let p: PartSpec = structuredClone(old ?? last ?? sizeSpec('bolt', 'M12')), freeR = false;
  const opts = (l: [string, string][], v: string) => { const o = l.map(([k, t]) => el('option', { value: k }, t)); for (const x of o) x.selected = x.value === v; return o; };
  const row = (t: string, c: HTMLElement) => el('label', {}, el('span', {}, t), c), groups = [...new Set(Object.values(KINDS).map(k => k.group))];
  const kind = el('select', { onchange: () => { const k = kind.value as KindId, sizes = Object.keys(KINDS[k].sizes); p = sizeSpec(k, sizes.includes(p.size) ? p.size : sizes[Math.min(4, sizes.length - 1)] ?? '', p); form(); } }, ...groups.map(g => { const o = el('optgroup', {}, ...Object.entries(KINDS).filter(([, k]) => k.group === g).map(([id, k]) => el('option', { value: id }, k.name))); o.label = g; return o; }));
  const size = el('select', { onchange: () => { p = sizeSpec(p.kind, size.value, p); form(); } }), view = el('select', { onchange: () => { p.view = view.value as View; draw(); } }), fields = el('div', { className: 'pt-dims' }), pic = el('div', { className: 'pt-pic' }), info = el('p', { className: 'plot-info', role: 'status' });
  const go = el('button', { type: 'button', className: 'main', onclick: () => { if (badPart(p)) return; last = structuredClone(p); d.close(); run(p); } }, old ? (count > 1 ? tr`Cập nhật ${count} chi tiết` : tr('Cập nhật')) : tr('Đặt vào bản vẽ'));
  function form() {
    const K = KINDS[p.kind]; kind.value = p.kind; size.replaceChildren(...opts([...Object.keys(K.sizes).map((s): [string, string] => [s, s]), ['', tr('Tự nhập kích thước')]], p.size)); view.replaceChildren(...opts(K.views.map(v => [v, VIEWS[v]]), p.view));
    const cell = (k: string) => { const free = !!K.free?.includes(k), i = el('input', { type: 'number', min: '0', step: 'any', value: String(p.v[k]), disabled: !free && !!p.size, oninput: () => { p.v[k] = i.valueAsNumber; if (p.kind === 'box') { if (k === 'R') freeR = true; else if (k === 't' && !freeR && p.v.t > 0) { p.v.R = boxR(p.v.t); const r = fields.querySelector<HTMLInputElement>('[data-k=R]'); if (r) r.value = String(p.v.R); } } draw(); } }); i.dataset.k = k; return el('label', {}, el('span', {}, `${DIM[k]} (${k})`), i); };
    fields.replaceChildren(...[...(K.free ?? []), ...K.keys].map(cell)); draw();
  }
  function draw() {
    const why = badPart(p), K = KINDS[p.kind]; go.disabled = !!why; info.classList.toggle('warn', !!why); if (why) { info.textContent = why; pic.replaceChildren(); return; }
    // Thanh dài vẽ ngắn lại cho dễ nhìn, chỉ trong hình xem trước
    const show = p.view === 'side' && p.kind !== 'bolt' && p.kind !== 'screw' && 'L' in p.v ? { ...p, v: { ...p.v, L: Math.min(p.v.L, 3 * (p.v.h ?? p.v.a)) } } : p; pic.replaceChildren(thumb(partDef(show), 340, 260, getComputedStyle(d.isConnected ? d : document.body).color));
    info.textContent = [partSize(p), p.size ? `${K.std}, ${tr('đơn vị mm')}` : tr('kích thước tự nhập, mm'), ...(p.kind === 'box' ? [tr('bán kính góc gợi ý theo khoảng cho phép của EN 10219-2, hãy sửa theo thép thật')] : [])].join(' · ');
  }
  const d: HTMLDialogElement = el('dialog', { className: 'parts' }, el('h2', {}, old ? tr('Sửa chi tiết') : tr('Chi tiết tiêu chuẩn')), el('div', { className: 'pt-body' }, el('div', { className: 'xa-form' }, row(tr('Loại chi tiết'), kind), row(tr('Cỡ'), size), row(tr('Hình chiếu'), view), fields), el('div', { className: 'pt-right' }, pic, info)), el('div', { className: 'acts' }, el('button', { type: 'button', onclick: () => d.close() }, tr('Đóng')), go));
  d.onclose = () => { d.remove(); done(); }; document.body.append(d); d.showModal(); form();
}
