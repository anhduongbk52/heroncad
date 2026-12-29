/** Hộp thoại gắn bản vẽ tham chiếu và bảng quản lý (XREF), như External References của AutoCAD. */
import { tr } from '../core/lang';
import type { Runner } from '../core/runner';
import { AttachOpts, bind, detach, detachImages, dxfNote, setOverlay, typeName, unload, unloadImages } from '../core/commands10';
import { STATE, refsOf } from '../core/xref';
import { baseOf, isAbs, isDxf, refPath } from '../core/refs';
import { BlockDef, Xref, inner } from '../core/blocks';
import { ImgDef, imgKey } from '../core/image';
import { ask, el } from './dom';

export type PathKind = 'rel' | 'full' | 'none';
export interface Attach extends AttachOpts { overlay: boolean; path: PathKind }
const last: { overlay: boolean; path: PathKind } = { overlay: false, path: 'rel' };
const pathKinds = (): [PathKind, string][] => [['rel', tr('Tương đối')], ['full', tr('Đầy đủ', 'đường dẫn')], ['none', tr('Chỉ tên file')]];
const opt = (l: [string, string][], v: string) => l.map(([k, t]) => el('option', { value: k, selected: k === v }, t));
/** Hỏi kiểu gắn, đường dẫn, tỷ lệ, góc; null nếu hủy. img: ảnh không có kiểu Overlay. */
export function attachDialog(file: string, k: number, img = false): Promise<Attach | null> {
  return new Promise(res => {
    const over = el('select', {}, ...opt([['', tr('Attach: đi theo khi bản vẽ này được tham chiếu')], ['1', tr('Overlay: không đi theo')]], last.overlay ? '1' : '')), path = el('select', {}, ...opt(pathKinds(), last.path));
    const n = (v: string, label: string) => el('input', { value: v, inputMode: 'decimal', ariaLabel: label }), scale = n(String(Number(k.toPrecision(8))), img ? tr('Bề ngang') : tr('Tỷ lệ')), rot = n('0', tr('Góc xoay (độ)')), at = el('input', { type: 'checkbox', checked: true }), msg = el('p', { className: 'hint warn', role: 'status' });
    const row = (t: string, c: HTMLElement) => el('label', {}, el('span', {}, t), c); let out: Attach | null = null;
    const d = el('dialog', { className: 'xattach' }, el('h2', {}, img ? tr('Gắn ảnh') : tr('Gắn bản vẽ tham chiếu')), el('p', { className: 'file', title: file }, el('b', {}, baseOf(file)), el('small', {}, file)), !img && isDxf(file) && el('p', { className: 'hint warn' }, dxfNote()));
    const f = el('form', { method: 'dialog', onsubmit: (e: SubmitEvent) => {
      const s = parseFloat(scale.value.replace(',', '.')), a = parseFloat(rot.value.replace(',', '.')); if (!(s > 0) || !Number.isFinite(a)) { e.preventDefault(); msg.textContent = img ? tr('Bề ngang phải lớn hơn 0, góc phải là số.') : tr('Tỷ lệ phải lớn hơn 0, góc phải là số.'); return; }
      Object.assign(last, { overlay: !!over.value, path: path.value }); out = { overlay: !img && !!over.value, path: path.value as PathKind, k: s, rot: (a * Math.PI) / 180, ...(!at.checked && { at: { x: 0, y: 0 } }) };
    } }, el('div', { className: 'xa-form' }, !img && row(tr('Kiểu gắn'), over), row(tr('Đường dẫn', 'file'), path), row(img ? tr('Bề ngang') : tr('Tỷ lệ'), scale), row(tr('Góc xoay (độ)'), rot), el('label', { className: 'check' }, at, tr('Chỉ điểm chèn trên bản vẽ (tắt: đặt tại 0,0)'))), msg,
      el('div', { className: 'acts' }, el('button', { type: 'button', onclick: () => d.close() }, tr('Hủy')), el('button', { type: 'submit', className: 'main' }, tr('Gắn'))));
    d.append(f); d.onclose = () => { d.remove(); res(out); }; document.body.append(d); d.showModal(); scale.focus(); scale.select();
  });
}

export interface RefApi { attach(img: boolean): void; reload(names: string[], imgs: ImgDef[]): Promise<void>; relink(it: Item): Promise<void>; open(file: string): void }
/** Một dòng trong bảng: bản vẽ tham chiếu hoặc ảnh. */
export interface Item { key: string; block?: BlockDef & { xref: Xref }; img?: ImgDef }
export function refManager(h: Runner, api: RefApi, changed: () => void, focus: () => void) {
  if (document.querySelector('dialog.xrefs')) return;
  const sel = new Set<string>(), body = el('tbody'), side = el('div', { className: 'ls-side' }), msg = el('p', { className: 'hint', role: 'status' });
  const btn = (t: string, f: () => void, off = false, main = false) => el('button', { type: 'button', disabled: off, className: main ? 'main' : '', onclick: f }, t);
  const act = (f: () => void) => { h.cancel(true); h.doc.run(f); changed(); draw(); };
  const items = (): Item[] => [...refsOf(h.doc).sort((a, b) => a.name.localeCompare(b.name)).map(b => ({ key: `x${b.name}`, block: b })), ...h.doc.images().sort((a, b) => a.name.localeCompare(b.name)).map(d => ({ key: `i${imgKey(d)}`, img: d }))];
  function draw() {
    const l = items(); for (const n of sel) if (!l.some(b => b.key === n)) sel.delete(n);
    body.replaceChildren(...(l.length ? l.flatMap(it => {
      const b = it.block, x = b?.xref ?? it.img!, on = sel.has(it.key);
      return [el('tr', { className: `${on ? 'on' : ''}${x.state === 'ok' || x.state === 'unloaded' ? '' : ' bad'}`, tabIndex: 0, ariaSelected: String(on), onclick: (e: MouseEvent) => { if (!e.ctrlKey) sel.clear(); if (e.ctrlKey && sel.has(it.key)) sel.delete(it.key); else sel.add(it.key); draw(); }, onkeydown: (e: KeyboardEvent) => { if (e.key === ' ') { e.preventDefault(); sel.clear(); sel.add(it.key); draw(); } } },
        el('td', {}, b?.name ?? it.img!.name), el('td', { title: x.why ?? '' }, STATE[x.state]), el('td', {}, b ? typeName(b) : tr`Ảnh ${it.img!.w} × ${it.img!.h}`), el('td', { className: 'num' }, String(b ? h.doc.blockCount(b.name) : h.doc.imageCount(it.img!))), el('td', { title: x.file ?? '' }, refPath(x, h.doc.path))),
      ...(b ? [...inner(b).values()] : []).map(k => el('tr', { className: 'kid' }, el('td', {}, `└ ${k.name}`), el('td', {}, STATE[k.xref!.state]), el('td', {}, typeName(k)), el('td'), el('td', { title: k.xref!.file ?? '' }, k.xref!.path)))];
    }) : [el('tr', {}, el('td', { colSpan: 5 }, el('p', { className: 'hint' }, tr('Chưa có bản vẽ tham chiếu hay ảnh nào. File gốc đổi thì hình ở đây đổi theo.'))))]));
    const on = l.filter(i => sel.has(i.key)), ns = on.flatMap(i => (i.block ? [i.block.name] : [])), ims = on.flatMap(i => (i.img ? [i.img] : [])), one = on.length === 1 ? on[0] : undefined, none = !on.length, names = (a: Item[]) => a.flatMap(i => (i.block ? [i.block.name] : [])), pics = (a: Item[]) => a.flatMap(i => (i.img ? [i.img] : [])), file = one && (one.block?.xref ?? one.img!).file;
    side.replaceChildren(btn(tr('Gắn bản vẽ...'), () => { d.close(); api.attach(false); }), btn(tr('Gắn ảnh...'), () => { d.close(); api.attach(true); }), btn(tr('Nạp lại'), async () => { await api.reload(ns, ims); draw(); }, none), btn(tr('Nạp lại tất cả'), async () => { await api.reload(names(l), pics(l)); draw(); }, !l.length), btn(tr('Tắt nạp'), () => act(() => { if (ns.length) unload(h, ns); if (ims.length) unloadImages(h, ims); }), none),
      btn(tr('Gỡ', 'xref'), () => act(() => { detach(h, ns); if (ims.length) detachImages(h, ims); }), none), btn(tr('Nhập hẳn...'), async () => { const a = await ask(tr('Nhập hẳn vào bản vẽ?'), tr('Hình thành khối thường của bản vẽ này và không còn đổi theo file gốc.\nBind: layer, kiểu chữ có tiền tố TEN$0$.\nInsert: bỏ tiền tố, trùng tên thì dùng cái đang có.'), [['', tr('Hủy')], ['insert', 'Insert'], ['bind', 'Bind']]); if (a) act(() => bind(h, ns, a as 'bind' | 'insert')); }, !ns.length || !!ims.length),
      btn(one?.block?.xref.overlay ? tr('Đổi sang Attach') : tr('Đổi sang Overlay'), () => act(() => setOverlay(h, ns, !one?.block?.xref.overlay)), !ns.length || !!ims.length), btn(tr('Chọn file khác...'), async () => { await api.relink(one!); draw(); }, !one), btn(tr('Mở file'), () => { d.close(); api.open(file!); }, !one?.block || !file));
    msg.textContent = isAbs(h.doc.path) || !l.length ? '' : tr('Bản vẽ chưa lưu nên đường dẫn đang ghi đầy đủ. Lưu rồi mới tính được đường dẫn tương đối.');
  }
  const d = el('dialog', { className: 'xrefs' }, el('h2', {}, tr('Bản vẽ tham chiếu và ảnh')), el('div', { className: 'xr-body' }, el('div', { className: 'xr-list' }, el('table', {}, el('thead', {}, el('tr', {}, ...[tr('Tên'), tr('Trạng thái', 'xref'), tr('Kiểu', 'xref'), tr('Số lần chèn'), tr('Đường dẫn đã ghi')].map(t => el('th', {}, t)))), body)), side), msg, el('div', { className: 'acts' }, btn(tr('Đóng'), () => d.close())));
  d.onclose = () => { d.remove(); focus(); }; document.body.append(d); d.showModal(); draw();
}
