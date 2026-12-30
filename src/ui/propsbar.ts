/** Ô layer, màu, bề dày và kiểu nét trên Ribbon và trong menu chuột phải. Đang chọn đối tượng thì cho thấy và đổi thuộc tính của chúng; không chọn gì thì là giá trị cho nét vẽ sắp tới. */
import { ltHint } from '../core/ltfit';
import { cssColor } from '../core/color';
import { LWEIGHTS, Layer, isOn } from '../core/doc';
import type { Color, Entity, Props } from '../core/entities';
import { tr } from '../core/lang';
import { isDep } from '../core/refs';
import type { Runner } from '../core/runner';
import { cfg } from './config';
import { $, el } from './dom';
import { icon } from './icons';
import { LT_NAMES, lwName, pickColor, popBox, popList } from './panels';

const swatch = (c: Color | undefined) => el('span', { className: 'sw', style: c ? `background:${cssColor(c)}` : 'background:linear-gradient(135deg,#777 50%,#ddd 50%)' });
const NAMES = ['', tr('Đỏ'), tr('Vàng'), tr('Lục'), tr('Lơ'), tr('Lam'), tr('Tím'), tr('Trắng')];
const colorName = (c: Color | undefined) => (c === undefined ? tr('Theo layer') : c === 0 ? tr('Theo khối') : typeof c === 'string' ? c.toUpperCase() : NAMES[c] ?? tr`Màu ${c}`);
const NS = 'http://www.w3.org/2000/svg';
/** Mẫu nét trong danh sách. */
function sample(w: number, pat: number[] = []) {
  const s = document.createElementNS(NS, 'svg'), l = document.createElementNS(NS, 'path'), sum = pat.reduce((a, v) => a + Math.abs(v), 0), k = sum ? 22 / sum : 0;
  s.setAttribute('viewBox', '0 0 60 14'); s.setAttribute('class', 'smp'); l.setAttribute('d', 'M1 7H59'); l.style.strokeWidth = String(w); l.style.strokeLinecap = 'butt';
  if (sum) l.setAttribute('stroke-dasharray', pat.map(v => Math.max(1.2, Math.abs(v) * k).toFixed(1)).join(' '));
  s.append(l); return s;
}
const thick = (v: number | undefined) => (v === undefined || v < 0 ? 1 : Math.max(0.6, Math.min(8, v * 0.05)));

/** Bốn ô chọn theo phần đang chọn lúc này. */
function combos(h: Runner, changed: () => void) {
  const doc = h.doc, es = h.active ? [] : ([...h.sel].map(i => doc.get(i)).filter(Boolean) as Entity[]), ids = es.map(e => e.id), many = es.length > 0;
  /** Giá trị chung của phần chọn; mixed là mỗi đối tượng một khác. */
  const common = <K extends 'layer' | 'color' | 'ltype' | 'lw'>(k: K, now: Props[K]) => (many ? { v: es[0][k] as Props[K], mixed: es.some(e => e[k] !== es[0][k]) } : { v: now, mixed: false });
  const put = (p: Partial<Props>) => {
    if (many) { doc.setProps(ids, p); h.prune(); const tip = p.ltype && ltHint(doc, ids.map(i => doc.get(i)!).filter(Boolean)); if (tip) h.log(tip); } else for (const [k, v] of Object.entries(p)) (doc as unknown as Record<string, unknown>)[k] = v;
    changed();
  };
  const VARY = tr('Nhiều giá trị'), who = many ? tr`của ${es.length} đối tượng đang chọn` : tr('cho nét vẽ sắp tới');
  const combo = (label: string, kids: (Node | string)[], text: string, act: (b: HTMLButtonElement) => void) => {
    const b: HTMLButtonElement = el('button', { type: 'button', className: `combo${many ? ' sel' : ''}`, title: `${label} ${who}: ${text}`, ariaLabel: `${label} ${who}: ${text}`, ariaHasPopup: 'listbox', onclick: () => act(b) }, ...kids, el('span', { className: 'tx' }, text), el('span', { className: 'car', html: icon('chevron') }));
    return b;
  };

  const L = common('layer', doc.current), cur = L.mixed ? null : doc.layer(L.v!);
  const states = (l: Layer) => [icon(l.visible ? 'bulb' : 'bulbOff'), icon(l.frozen ? 'snow' : 'sun'), icon(l.locked ? 'lock' : 'unlock')].map(html => el('span', { className: 'st', html }));
  const toLayer = (l: Layer) => {
    if (many) { put({ layer: l.name }); h.log(tr`Đã chuyển ${es.length} đối tượng sang layer ${l.name}.`); }
    else if (l.frozen) h.log(tr('Layer đang đóng băng không đặt làm hiện hành được.'), true);
    else { doc.setCurrent(l.name); changed(); }
  };
  const layers = (b: HTMLButtonElement) => {
    const list = el('div', { className: 'rows', role: 'listbox' }), find = el('input', { type: 'search', placeholder: tr('Tìm layer'), ariaLabel: tr('Tìm layer'), oninput: () => fill() });
    const fill = () => {
      const q = find.value.trim().toLowerCase(), upd = (l: Layer, p: Partial<Layer>) => { h.doc.updateLayer(l.name, p); h.prune(); changed(); fill(); }, top = list.scrollTop;
      list.replaceChildren(...h.doc.layers.filter(l => l.name.toLowerCase().includes(q)).map(l => el('div', { className: `lay${isOn(l) ? '' : ' off'}`, ariaCurrent: l.name === cur?.name ? 'true' : null },
        el('button', { type: 'button', html: icon(l.visible ? 'bulb' : 'bulbOff'), title: l.visible ? tr('Ẩn layer') : tr('Hiện layer'), onclick: () => upd(l, { visible: !l.visible }) }),
        el('button', { type: 'button', html: icon(l.frozen ? 'snow' : 'sun'), title: l.frozen ? tr('Rã băng') : tr('Đóng băng'), onclick: () => { if (!l.frozen && l.name === h.doc.current) { h.log(tr('Không đóng băng được layer hiện hành.'), true); return; } upd(l, { frozen: l.frozen ? undefined : true }); } }),
        el('button', { type: 'button', html: icon(l.locked ? 'lock' : 'unlock'), title: l.locked ? tr('Mở khóa layer') : tr('Khóa layer'), onclick: () => upd(l, { locked: !l.locked }) }),
        swatch(l.color), el('button', { type: 'button', className: 'nm', role: 'option', disabled: isDep(l.name), title: isDep(l.name) ? tr('Layer của bản vẽ tham chiếu: chỉ đổi được cách hiện') : '', onclick: () => { close(); toLayer(l); } }, l.name))));
      list.scrollTop = top;
    };
    fill();
    const close = popBox(b, 'layer-pop', h.doc.layers.length > 12 ? find : null, list);
    find.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') close(); else if (e.key === 'Enter') list.querySelector<HTMLElement>('.nm')?.click(); };
    list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); if (find.isConnected) find.focus();
  };
  const layer = combo('Layer', cur ? [...states(cur), swatch(cur.color)] : [], L.mixed ? VARY : L.v!, layers);

  const C = common('color', doc.color), W = common('lw', doc.lw), T = common('ltype', doc.ltype);
  const lws = [undefined, -2, -3, ...LWEIGHTS], none = 'BYLAYER', types = [...new Set(['BYBLOCK', ...Object.keys(doc.ltypes), ...(T.v ? [T.v] : [])])], ltName = (n: string | undefined) => (!n ? tr('Theo layer') : n === 'BYBLOCK' ? tr('Theo khối') : LT_NAMES[n] ?? n);
  const row = (s: Element, t: string) => el('span', { className: 'smp-row' }, s, t);
  return { layer,
    color: combo(tr('Màu'), [swatch(C.mixed ? undefined : C.v ?? cur?.color)], C.mixed ? VARY : colorName(C.v), b => pickColor(b, true, color => put({ color }))),
    lw: combo(tr('Bề dày nét'), [sample(W.mixed ? 1 : thick(W.v ?? cur?.lw))], W.mixed ? VARY : lwName(W.v), b => popList(b, lws.map(v => [String(v ?? none), row(sample(thick(v)), lwName(v))]), W.mixed ? '?' : String(W.v ?? none), v => { put({ lw: v === none ? undefined : +v }); if (+v > 0 && !cfg.lw) h.log(tr('Bật nút Bề dày nét ở thanh trạng thái để thấy nét dày trên màn hình.')); })),
    ltype: combo(tr('Kiểu nét'), [sample(1, T.mixed ? [] : doc.ltypes[T.v ?? cur?.ltype ?? ''])], T.mixed ? VARY : ltName(T.v), b => popList(b, [undefined, ...types].map(n => [n ?? none, row(sample(1, doc.ltypes[n ?? '']), ltName(n))]), T.mixed ? '?' : T.v ?? none, v => put({ ltype: v === none ? undefined : v }))) };
}
export function propsBar(h: Runner, changed: () => void) {
  const c = combos(h, changed);
  $('layer-bar').replaceChildren(c.layer); $('props-bar').replaceChildren(c.color, c.lw, c.ltype);
}
/** Các hàng thuộc tính cho menu chuột phải khi đang chọn đối tượng. */
export function propRows(h: Runner, changed: () => void) {
  const c = combos(h, changed);
  return el('div', { className: 'ctx-props' }, ...([['Layer', c.layer], [tr('Màu'), c.color], [tr('Bề dày nét'), c.lw], [tr('Kiểu nét'), c.ltype]] as const).flatMap(([l, b]) => [el('span', {}, l), b]));
}
