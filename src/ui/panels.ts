/** Bảng layer, bảng thuộc tính và các ô chọn màu/kiểu nét. */
import { trueArea, trueLen } from '../core/true3';
import { netArea } from '../core/bool';
import { into, isWorld, outOf } from '../core/ucs';
import { lockVp, scaleVp } from '../core/commands7';
import { parseScale, scaleText } from '../core/scale';
import { reframe } from '../core/vport';
import { editOf, retyped, symbols } from '../core/mtext';
import { retext, sizeLead } from '../core/leader';
import { tr } from '../core/lang';
import { isDep, refPath } from '../core/refs';
import { STATE } from '../core/xref';
import { IMG_STATE } from '../core/commands10';
import { evenWidth, setWidth } from '../core/width';
import { TAU, ang, norm, pt, sub, polar, len, unit, mul } from '../core/geom';
import { isClosed, InsertS, Color, Entity, Shape, TYPE_NAMES, area, curveLen, dimValue } from '../core/entities';
import { LWEIGHTS, isOn, mkLayer } from '../core/doc';
import { STANDARD, faceOf } from '../core/style';
import { DimS, TextS, styled } from '../core/entities';
import type { Doc } from '../core/doc';
import { PATTERNS, restyle } from '../core/hatch';
import { type BlockDef, expand, nameOf } from '../core/blocks';
import { dynOf, homeOf, place, setDyn } from '../core/dyneval';
import { CHILD, childOf, parentName } from '../core/dimstyle';
import { redress } from '../core/dimgeo';
import { generated } from '../core/clip';
import { boundsOf, rotation, scaling, transform, translate } from '../core/ops';
import { THEMES, View } from './view';
import type { Runner } from '../core/runner';
import { cssColor } from '../core/color';
import { $, el } from './dom';
import { icon } from './icons';
import { applyPrefs, prefs, setSide, syncRail } from './prefs';

/** Tiêu đề bảng, bấm để thu gọn. */
const head = (title: string, key: 'minLayers' | 'minInspector' | 'minBlocks', ...kids: HTMLElement[]) => el('header', {}, el('button', { className: 'fold', title: tr('Thu gọn hoặc mở rộng'), onclick: () => { prefs[key] = !prefs[key]; applyPrefs(); } }, el('span', { html: icon('chevron') }), title), ...kids);

export const LT_NAMES: Record<string, string> = { CONTINUOUS: tr('Liền'), DASHED: tr('Đứt'), HIDDEN: tr('Khuất'), CENTER: tr('Đường tâm'), PHANTOM: tr('Ảnh'), DOT: tr('Chấm') };
export const LWS = [-3, 9, 13, 18, 25, 35, 50, 70, 100, 140, 200];
const deg = Math.PI / 180;
const show = (v: number) => String(Number(v.toFixed(4)));

export function ltypeSelect(h: Runner, value: string | undefined, byLayer: boolean, set: (v: string | undefined) => void, mixed = false) {
  const names = [...new Set([...(byLayer ? ['BYBLOCK'] : []), ...Object.keys(h.doc.ltypes), ...(value ? [value] : [])])];
  const s = el('select', { onchange: () => set(s.value || undefined) }, mixed && el('option', { value: '?', disabled: true }, tr('Nhiều giá trị')),
    byLayer && el('option', { value: '' }, tr('Theo layer')), ...names.map(n => el('option', { value: n }, n === 'BYBLOCK' ? tr('Theo khối') : LT_NAMES[n] ?? n)));
  s.value = mixed ? '?' : value ?? '';
  return s;
}

/** Chọn bề dày nét của đối tượng; NaN là mỗi đối tượng một khác. */
function lwSelect(value: number | undefined, set: (v: number | undefined) => void) {
  const mixed = Number.isNaN(value), s = el('select', { onchange: () => set(s.value ? +s.value : undefined) }, mixed && el('option', { value: '?', disabled: true }, tr('Nhiều giá trị')), ...[undefined, -2, -3, ...LWEIGHTS].map(v => el('option', { value: String(v ?? '') }, lwName(v))));
  s.value = mixed ? '?' : String(value ?? '');
  return s;
}

let openPal: HTMLElement | null = null;
document.addEventListener('pointerdown', e => { if (openPal && !openPal.contains(e.target as Node)) { openPal.remove(); openPal = null; } }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && openPal) { openPal.remove(); openPal = null; e.preventDefault(); e.stopPropagation(); } }, true); // Esc chỉ đóng bảng, không bỏ phần đang chọn
/** Bảng màu ACI bật lên cạnh nút. */
export function pickColor(anchor: HTMLElement, byLayer: boolean, set: (c: Color | undefined) => void) {
  openPal?.remove();
  const done = (c: Color | undefined) => { openPal?.remove(); openPal = null; set(c); };
  const cell = (c: number) => el('button', { title: tr`Màu ${c}`, style: `background:${cssColor(c)}`, onclick: () => done(c) });
  const custom = el('input', { type: 'color', className: 'wide', title: tr('Màu khác'), onchange: () => done(custom.value) });
  const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9, 250, ...[0, 2, 4, 6].flatMap(k => Array.from({ length: 24 }, (_, i) => 10 + i * 10 + k))];
  const p = el('div', { className: 'pop palette' }, byLayer && el('button', { className: 'wide', onclick: () => done(undefined) }, tr('Theo layer')), byLayer && el('button', { className: 'wide', onclick: () => done(0) }, tr('Theo khối')), ...nums.map(cell), custom);
  (anchor.closest('dialog') ?? document.body).append(p); openPal = p; // hộp thoại nằm trên mọi thứ khác của trang
  const a = anchor.getBoundingClientRect(), b = p.getBoundingClientRect();
  p.style.left = Math.max(4, Math.min(a.left, innerWidth - b.width - 4)) + 'px';
  p.style.top = Math.min(a.bottom + 2, innerHeight - b.height - 4) + 'px';
}
/** Bảng tự do bật lên cạnh nút; trả về hàm đóng. */
export function popBox(anchor: HTMLElement, cls: string, ...kids: (HTMLElement | null)[]) {
  openPal?.remove();
  const p = el('div', { className: `pop ${cls}` }, ...kids), a = anchor.getBoundingClientRect(); document.body.append(p); openPal = p;
  const b = p.getBoundingClientRect(); p.style.left = `${Math.max(4, Math.min(a.left, innerWidth - b.width - 4))}px`; p.style.top = `${a.bottom + 2}px`;
  return () => { p.remove(); if (openPal === p) openPal = null; };
}
export const lwName = (v: number | undefined) => (v === undefined ? tr('Theo layer') : v === -2 ? tr('Theo khối') : v < 0 ? tr('Mặc định') : `${(v / 100).toFixed(2)} mm`);
/** Danh sách chọn bật lên cạnh nút. */
export function popList(anchor: HTMLElement, items: [string, string | HTMLElement][], value: string, set: (v: string) => void) {
  openPal?.remove(); const back = () => { openPal?.remove(); openPal = null; anchor.focus(); };
  const p = el('div', { className: 'pop list', onkeydown: e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); back(); } const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (d) { e.preventDefault(); const all = [...p.children] as HTMLElement[]; all[(all.indexOf(document.activeElement as HTMLElement) + d + all.length) % all.length].focus(); } } },
    ...items.map(([k, l]) => el('button', { type: 'button', ariaCurrent: k === value ? 'true' : null, onclick: () => { back(); if (k !== value) set(k); } }, l)));
  (anchor.closest('dialog') ?? document.body).append(p); openPal = p;
  const a = anchor.getBoundingClientRect(), b = p.getBoundingClientRect(); p.style.left = Math.max(4, Math.min(a.left, innerWidth - b.width - 4)) + 'px'; p.style.top = Math.max(4, Math.min(a.bottom + 2, innerHeight - b.height - 4)) + 'px';
  (p.querySelector<HTMLElement>('[aria-current]') ?? (p.firstElementChild as HTMLElement | null))?.focus();
}
export const colorButton = (c: Color | undefined, label: string, byLayer: boolean, set: (c: Color | undefined) => void) => {
  const b = el('button', { type: 'button', title: label, ariaLabel: label, onclick: e => { e.stopPropagation(); pickColor(b, byLayer, set); } },
    el('span', { className: 'sw', style: c === undefined ? 'background:linear-gradient(135deg,#777 50%,#ddd 50%)' : `background:${cssColor(c)}` }));
  return b;
};

export function renderLayers(h: Runner, changed: () => void) {
  const { doc } = h, box = $('layers'), cur = doc.layer(doc.current);
  const top = box.querySelector('.scroll')?.scrollTop ?? 0;
  const upd = (n: string, p: Parameters<typeof doc.updateLayer>[1]) => { doc.updateLayer(n, p); h.prune(); changed(); };
  const add = () => { let i = 1; while (!doc.addLayer(mkLayer(`Layer ${i}`))) i++; doc.setCurrent(`Layer ${i}`); changed(); const n = $<HTMLInputElement>('layer-name'); n.focus(); n.select(); };
  const list = el('div', { className: 'scroll' }, ...doc.layers.map(l => el('div', { className: `layer${l.name === doc.current ? ' cur' : ''}${isOn(l) ? '' : ' off'}` },
    el('button', { html: icon(l.visible ? 'eye' : 'eyeOff'), title: l.visible ? tr('Ẩn layer') : tr('Hiện layer'), onclick: () => upd(l.name, { visible: !l.visible }) }),
    el('button', { html: icon(l.frozen ? 'snow' : 'sun'), title: l.frozen ? tr('Rã băng') : tr('Đóng băng'), onclick: () => { if (!l.frozen && l.name === doc.current) { h.log(tr('Không đóng băng được layer hiện hành.'), true); return; } upd(l.name, { frozen: l.frozen ? undefined : true }); } }),
    el('button', { html: icon(l.locked ? 'lock' : 'unlock'), title: l.locked ? tr('Mở khóa layer') : tr('Khóa layer'), onclick: () => upd(l.name, { locked: !l.locked }) }),
    colorButton(l.color, tr('Màu layer'), false, c => upd(l.name, { color: c ?? 7 })),
    el('button', { className: 'name', title: tr('Đặt làm layer hiện hành'), onclick: () => { if (l.frozen) { h.log(tr('Layer đang đóng băng không đặt làm hiện hành được.'), true); return; } doc.setCurrent(l.name); changed(); } }, l.name))));
  const name = el('input', { id: 'layer-name', value: cur.name, disabled: cur.name === '0', onchange: () => { if (!doc.updateLayer(cur.name, { name: name.value.trim() })) h.log(tr('Tên layer trống hoặc đã tồn tại.'), true); changed(); } });
  const lw = el('select', { id: 'layer-lw', onchange: () => upd(cur.name, { lw: +lw.value }) }, ...[...new Set([...LWS, cur.lw])].map(v => el('option', { value: String(v) }, v < 0 ? tr('Mặc định') : `${(v / 100).toFixed(2)} mm`)));
  lw.value = String(cur.lw);
  const lt = ltypeSelect(h, cur.ltype, false, v => upd(cur.name, { ltype: v! })); lt.id = 'layer-lt';
  box.replaceChildren(
    head(tr('Layer', 'tab'), 'minLayers', el('span', { style: 'display:flex' },
      el('button', { html: icon('LAYER'), title: tr('Mở bảng quản lý layer (LA)'), onclick: () => h.start('LAYER') }),
      el('button', { html: icon('plus'), title: tr('Thêm layer'), onclick: add }),
      el('button', { html: icon('trash'), title: tr('Xóa layer hiện hành'), onclick: () => {
        const n = doc.current, bad = n === '0' ? tr('Không xóa được layer 0.') : doc.every().some(e => e.layer === n) ? tr`Layer "${n}" còn đối tượng.` : null;
        if (bad) h.log(bad, true); else { doc.begin(); doc.setCurrent('0'); doc.removeLayer(n); doc.commit(); changed(); }
      } }),
      el('button', { className: 'hide', ariaLabel: tr('Ẩn cả cột, mở lại bằng dải thẻ ở mép phải'), title: tr('Ẩn cả cột, mở lại bằng dải thẻ ở mép phải'), onclick: () => { setSide(false); applyPrefs(); } }, '×'))),
    list,
    el('div', { className: 'layer-edit' }, el('label', { htmlFor: 'layer-name' }, tr('Tên')), name, el('label', { htmlFor: 'layer-lt' }, tr('Kiểu nét')), lt, el('label', { htmlFor: 'layer-lw' }, tr('Bề dày')), lw));
  list.scrollTop = top;
}

type Field = [label: string, value: string | number, set?: (v: string) => Shape | null, options?: [string, string][]];
/** Các tham số của khối động. */
function dynFields(e: InsertS): Field[] {
  const d = dynOf(e); if (!d) return homeOf(e) ? [[tr('Khối động'), tr('Giữ nguyên hình, chưa chỉnh được')]] : [];
  return d.props.map((p): Field => { const nr = (s: string) => parseFloat(s.replace(',', '.')) * (p.angle ? deg : 1); return p.ro ? [p.label, p.v] : p.opts ? [p.label, String(p.v), s => setDyn(e, p.id, p.key, typeof p.v === 'number' ? nr(s) : s), (p.opts.includes(typeof p.v === 'number' ? show(p.v) : p.v) ? p.opts : [typeof p.v === 'number' ? show(p.v) : p.v, ...p.opts]).map(o => [o, o])] : [p.label, +(p.v as number) / (p.angle ? deg : 1), s => setDyn(e, p.id, p.key, nr(s))]; });
}
/** Các trường hình học sửa được của một đối tượng. */
function fields(e: Entity, doc: Doc): Field[] {
  const styleField = (s: TextS | DimS): Field => [tr('Kiểu chữ'), (s.st ?? doc.styles.find(x => x.name === 'Standard') ?? STANDARD).name, v => { const { st, wf, ob, ff, ...g } = s as TextS, n = doc.styles.find(x => x.name === v)!; return { ...g, ...(s.type === 'text' ? styled(n) : { st: n }) } as Shape; }, doc.styles.map(x => [x.name, `${x.name} (${x.family ?? x.font})`])];
  const n = (label: string, v: number, set?: (v: number) => Shape | null): Field => [label, v, set && (s => { const x = parseFloat(s.replace(',', '.')); return Number.isFinite(x) ? set(x) : null; })];
  const pos = (f: (v: number) => Shape) => (v: number) => (v > 0 ? f(v) : null);
  switch (e.type) {
    case 'line': { const v = sub(e.b, e.a); return [
      n(tr('Đầu X'), e.a.x, x => ({ ...e, a: pt(x, e.a.y) })), n(tr('Đầu Y'), e.a.y, y => ({ ...e, a: pt(e.a.x, y) })), n(tr('Cuối X'), e.b.x, x => ({ ...e, b: pt(x, e.b.y) })), n(tr('Cuối Y'), e.b.y, y => ({ ...e, b: pt(e.b.x, y) })),
      n(tr('Chiều dài'), trueLen(e), pos(l => { const z = e.lift, k = trueLen(e) ? l / trueLen(e) : 0; return k ? { ...e, b: polar(e.a, len(v) * k, ang(v)), ...(z && { lift: { ...z, z1: (z.z ?? 0) + ((z.z1 ?? 0) - (z.z ?? 0)) * k } }) } : { ...e, b: polar(e.a, l, ang(v)) }; })), n(tr('Góc (độ)'), norm(ang(v)) / deg, a => ({ ...e, b: polar(e.a, len(v), a * deg) }))]; }
    case 'circle': return [n(tr('Tâm X'), e.c.x, x => ({ ...e, c: pt(x, e.c.y) })), n(tr('Tâm Y'), e.c.y, y => ({ ...e, c: pt(e.c.x, y) })), n(tr('Bán kính'), e.r, pos(r => ({ ...e, r }))), n(tr('Đường kính'), e.r * 2, pos(d => ({ ...e, r: d / 2 }))), n(tr('Chu vi'), TAU * e.r), n(tr('Diện tích'), trueArea(e) ?? 0)];
    case 'arc': return [n(tr('Tâm X'), e.c.x, x => ({ ...e, c: pt(x, e.c.y) })), n(tr('Tâm Y'), e.c.y, y => ({ ...e, c: pt(e.c.x, y) })), n(tr('Bán kính'), e.r, pos(r => ({ ...e, r }))), n(tr('Góc đầu (độ)'), e.a0 / deg, a => ({ ...e, a0: norm(a * deg) })), n(tr('Góc cuối (độ)'), e.a1 / deg, a => ({ ...e, a1: norm(a * deg) })), n(tr('Chiều dài'), trueLen(e))];
    case 'ellipse': return [n(tr('Tâm X'), e.c.x, x => ({ ...e, c: pt(x, e.c.y) })), n(tr('Tâm Y'), e.c.y, y => ({ ...e, c: pt(e.c.x, y) })), n(tr('Bán trục lớn'), len(e.mj), pos(l => ({ ...e, mj: mul(unit(e.mj), l), ratio: Math.min(1, (len(e.mj) * e.ratio) / l) }))), n(tr('Bán trục nhỏ'), len(e.mj) * e.ratio, v => (v > 0 && v <= len(e.mj) ? { ...e, ratio: v / len(e.mj) } : null)), n(tr('Góc (độ)'), norm(ang(e.mj)) / deg, a => ({ ...e, mj: polar(pt(0, 0), len(e.mj), a * deg) })), n(tr('Chiều dài'), trueLen(e)), ...(isClosed(e) ? [n(tr('Diện tích'), trueArea(e)!)] : [])];
    case 'poly': return [n(tr('Số đỉnh'), e.v.length), [tr('Khép kín'), e.closed ? tr('Có') : tr('Không')], [tr('Bề rộng nét'), evenWidth(e) ?? tr('Thay đổi'), s => { const w = parseFloat(s.replace(',', '.')); return w >= 0 ? setWidth(e, w) : null; }], n(tr('Chiều dài'), trueLen(e)), trueArea(e) === null ? [tr('Diện tích'), tr('Không phẳng')] : n(tr('Diện tích'), trueArea(e)!)];
    case 'image': { const pct = (k: 'bri' | 'con' | 'fade', d: number) => n({ bri: tr('Độ sáng'), con: tr('Tương phản'), fade: tr('Độ mờ') }[k], e[k] ?? d, v => (v >= 0 && v <= 100 ? { ...e, [k]: Math.round(v) } : null)), W = len(e.u), ole = !!e.def.ole, grow = (k: number) => ({ ...e, u: mul(e.u, k), v: mul(e.v, k) }); return [
      ...(ole ? [[tr('Nguồn'), tr('Dán từ chương trình khác (OLE)')]] as Field[] : [[tr('Tên'), e.def.name], [tr('Đường dẫn', 'file'), refPath(e.def, doc.path)], [tr('Trạng thái', 'xref'), IMG_STATE[e.def.state]]] as Field[]), [tr('Điểm ảnh'), `${e.def.w} × ${e.def.h}`],
      n('X', e.o.x, x => ({ ...e, o: pt(x, e.o.y) })), n('Y', e.o.y, y => ({ ...e, o: pt(e.o.x, y) })), n(tr('Bề ngang'), W, pos(w => grow(w / W))), n(tr('Bề đứng'), len(e.v), pos(w => grow(w / len(e.v)))), ...(ole ? [] : [n(tr('Góc (độ)'), norm(ang(e.u)) / deg, a => transform(e, rotation(e.o, a * deg - ang(e.u)))),
      [tr('Hiện phần cắt'), e.clip ? (e.uncut ? tr('Tắt') : tr('Bật')) : tr('Không'), ...(e.clip ? [(v: string) => ({ ...e, uncut: v === '0' ? true : undefined }), [['1', tr('Bật')], ['0', tr('Tắt')]]] : [])] as unknown as Field, pct('bri', 50), pct('con', 50), pct('fade', 0)])]; }
    case 'wipe': return [n(tr('Số đỉnh'), e.v.length), n(tr('Diện tích'), netArea(e) ?? 0)];
    case 'spline': return [[tr('Cách dựng'), e.fit ? tr('Đi qua điểm') : tr('Điểm điều khiển')], n(tr('Số điểm'), (e.fit ?? e.c).length), n(tr('Bậc'), e.deg), [tr('Khép kín'), e.closed ? tr('Có') : tr('Không')], n(tr('Chiều dài'), trueLen(e)), ...(e.closed ? [n(tr('Diện tích'), trueArea(e) ?? 0)] : [])];
    case 'xline': return [[tr('Loại'), e.ray ? tr('Tia (RAY)') : tr('Vô hạn (XLINE)')], n(tr('Gốc X'), e.p.x, x => ({ ...e, p: pt(x, e.p.y) })), n(tr('Gốc Y'), e.p.y, y => ({ ...e, p: pt(e.p.x, y) })), n(tr('Góc (độ)'), norm(ang(e.u)) / deg, a => ({ ...e, u: polar(pt(0, 0), 1, a * deg) }))];
    case 'point': return [n('X', e.p.x, x => ({ ...e, p: pt(x, e.p.y) })), n('Y', e.p.y, y => ({ ...e, p: pt(e.p.x, y) }))];
    case 'text': return [[tr('Nội dung'), editOf(e).replace(/\n/g, '\\P'), s => (s.trim() ? retyped(e, s.replace(/\\P/g, '\n')) : null)], styleField(e), ...(e.ff ? [[tr('Font riêng'), faceOf(e).family] as Field] : []), n(tr('Hệ số rộng'), e.wf ?? 1, pos(wf => ({ ...e, wf }))), n(tr('Chiều cao'), e.h, pos(h => ({ ...e, h }))), n(tr('Góc (độ)'), e.rot / deg, a => ({ ...e, rot: norm(a * deg) })), n('X', e.p.x, x => ({ ...e, p: pt(x, e.p.y) })), n('Y', e.p.y, y => ({ ...e, p: pt(e.p.x, y) }))];
    case 'hatch': return [[tr('Mẫu'), e.grad ? 'GRAD' : e.pattern, s => { if (s === 'GRAD') return e; const { grad, ...r } = e; return restyle(r, s, e.scale, e.angle); }, [...(e.grad ? [['GRAD', tr`Chuyển màu (${e.grad.name})`] as [string, string]] : []), ...Object.entries(PATTERNS).map(([k, p]): [string, string] => [k, p.label]), ...(PATTERNS[e.pattern] ? [] : [[e.pattern, e.pattern] as [string, string]])]],
      n(tr('Tỷ lệ'), e.scale, pos(v => restyle(e, e.pattern, v, e.angle))), n(tr('Góc (độ)'), (e.grad?.ang ?? e.angle) / deg, a => restyle(e, e.pattern, e.scale, norm(a * deg))), ...(e.loops.length > 1 ? [[tr('Vòng lồng nhau'), String(e.isl ?? 0), s => { const { isl, ...g } = e; return s === '0' ? g : { ...g, isl: +s as 1 | 2 }; }, [['0', tr('Tô xen kẽ')], ['1', tr('Chỉ vành ngoài')], ['2', tr('Tô kín')]]] as Field] : []), n(tr('Diện tích'), trueArea(e)!)];
    case 'insert': return [e.def.tol ? [tr('Loại'), tr('Dung sai hình học')] : [tr('Tên khối', 'prop'), nameOf(e.def)], ...dynFields(e), ...(e.def.xref ? [[tr('Đường dẫn', 'file'), refPath(e.def.xref, doc.path)], [tr('Trạng thái', 'xref'), STATE[e.def.xref.state]]] as Field[] : []), ...(e.att ?? []).map((a, i): Field => [a.tag, editOf(a), s => ({ ...e, att: e.att!.map((b, k) => (k === i ? retyped(b, s) : b)) })]),
      n('X', e.p.x, x => transform(e as Shape, translate(pt(x - e.p.x, 0)))), n('Y', e.p.y, y => transform(e as Shape, translate(pt(0, y - e.p.y)))),
      n(tr('Tỷ lệ'), e.sx, pos(k => transform(e as Shape, scaling(e.p, k / e.sx)))), n(tr('Góc (độ)'), e.rot / deg, a => transform(e as Shape, rotation(e.p, a * deg - e.rot)))];
    case 'leader': return [[tr('Nội dung'), (e.text?.s ?? '').replace(/\n/g, '\\P'), ...(e.text ? [(s: string) => (s.trim() ? retext(e, { ...e.text!, s: symbols(s.replace(/\\P/g, '\n')) }) : null)] : [])] as unknown as Field, ...(e.text ? [((f): Field => [f[0], f[1], v => { const r = f[2]!(v); return r && retext(e, r as TextS); }, f[3]])(styleField(e.text))] : []), n(tr('Cỡ chữ'), e.text?.h ?? e.z, pos(h => sizeLead(e, h))), n(tr('Cỡ mũi tên'), e.z, pos(z => ({ ...e, z }))),
      [tr('Đầu mũi tên'), !e.tip ? '' : e.tip === '_NONE' ? '_NONE' : e.tip, s => { const { tip, ...g } = e; return s ? { ...g, tip: s } : g; }, [['', tr('Mũi tên đặc')], ['_DOT', tr('Chấm tròn')], ['_DOTSMALL', tr('Chấm nhỏ')], ['_NONE', tr('Không có')], ...(e.tip && !['_DOT', '_DOTSMALL', '_NONE'].includes(e.tip) ? [[e.tip, e.tip] as [string, string]] : [])]],
      [tr('Kiểu đường'), e.curved ? '1' : '0', s => { const { curved, ...g } = e; return s === '1' ? { ...g, curved: true } : g; }, [['0', tr('Thẳng')], ['1', tr('Cong')]]], n(tr('Số mũi tên'), e.arms.reduce((k, a) => k + a.lines.length, 0))];
    case 'viewport': { const u = doc.layouts.find(l => l.id === e.sp)?.u ?? 1, yes: [string, string][] = [['0', tr('Không')], ['1', tr('Có')]]; return [
      [tr('Tỷ lệ'), scaleText(e.k * u), s => { const k = parseScale(s); return k && !e.lock ? scaleVp(e, k / u) : null; }], [tr('Khóa tỷ lệ'), e.lock ? '1' : '0', s => lockVp(e, s === '1'), yes], [tr('Đang bật'), e.off ? '0' : '1', s => { const { off, ...g } = e; return s === '1' ? g : { ...g, off: true }; }, yes],
      n(tr('Bề rộng'), e.w, pos(w => reframe(e, { x0: e.c.x - w / 2, y0: e.c.y - e.h / 2, x1: e.c.x + w / 2, y1: e.c.y + e.h / 2 }))), n(tr('Chiều cao'), e.h, pos(h => reframe(e, { x0: e.c.x - e.w / 2, y0: e.c.y - h / 2, x1: e.c.x + e.w / 2, y1: e.c.y + h / 2 }))), ...(e.frz?.length ? [[tr('Layer đang ẩn'), e.frz.join(', ')] as Field] : [])]; }
    case 'dim': return [n(e.kind === 'angular' ? tr('Góc đo (độ)') : tr('Giá trị đo'), dimValue(e)), ...(e.ds ? [[tr('Kiểu kích thước'), parentName(e.ds.name), (v: string) => { const p = doc.findDim(v); return p ? redress(e, doc.findDim(`${v}$${CHILD[e.kind]}`) ?? p, false) : null; }, doc.dimStyles.filter(s => childOf(s.name) === null).map(s => [s.name, s.name])] as Field] : []), [tr('Chữ thay thế'), e.text ?? '', s => ({ ...e, text: s.trim() || undefined })], styleField(e), n(tr('Cỡ chữ'), e.h, pos(h => ({ ...e, h }))), n(tr('Số thập phân'), e.dec, d => (Number.isInteger(d) && d >= 0 && d <= 8 ? { ...e, dec: d } : null))];
  }
}

export function renderInspector(h: Runner, changed: () => void) {
  const es = [...h.sel].map(i => h.doc.get(i)!).filter(Boolean), box = $('inspector');
  if (!es.length) { box.replaceChildren(head(tr('Thuộc tính'), 'minInspector'), el('p', { className: 'hint' }, tr('Chọn đối tượng để xem và sửa thuộc tính.'))); return; }
  const ids = es.map(e => e.id), one = es.length === 1 ? es[0] : null;
  const all = <T,>(f: (e: Entity) => T) => es.every(e => f(e) === f(es[0]));
  let k = 0;
  const row = (label: string, c: HTMLElement) => { c.id = `f${k++}`; return el('div', { className: 'row' }, el('label', { htmlFor: c.id }, label), c); };
  const set = (p: Parameters<typeof h.doc.setProps>[1]) => { h.doc.setProps(ids, p); h.prune(); changed(); };
  const lay = el('select', { onchange: () => set({ layer: lay.value }) }, !all(e => e.layer) && el('option', { value: '?', disabled: true }, tr('Nhiều giá trị')), ...h.doc.layers.map(l => el('option', { value: l.name, disabled: isDep(l.name) }, l.name)));
  lay.value = all(e => e.layer) ? es[0].layer : '?';
  const col = colorButton(all(e => e.color) ? es[0].color : undefined, tr('Màu đối tượng'), true, c => set({ color: c })); col.style.cssText = 'justify-self:start;padding:4px 6px';
  const rows = [row('Layer', lay), row(tr('Màu'), col), row(tr('Kiểu nét'), ltypeSelect(h, es[0].ltype, true, v => set({ ltype: v }), !all(e => e.ltype))), row(tr('Bề dày nét'), lwSelect(all(e => e.lw) ? es[0].lw : NaN, v => set({ lw: v })))];
  const lts = el('input', { value: all(e => e.lts) ? show(es[0].lts ?? 1) : '', placeholder: tr('Nhiều giá trị'), onchange: () => { const v = Number(lts.value.replace(',', '.')); if (v > 0 && Number.isFinite(v)) set({ lts: v }); else { h.log(tr`Giá trị "${lts.value}" không hợp lệ cho ${tr('Tỷ lệ kiểu nét')}.`, true); changed(); } } });
  rows.push(row(tr('Tỷ lệ kiểu nét'), lts));
  const u = h.ucs, world = isWorld(u); // tọa độ và góc hiện theo hệ trục đang dùng
  if (one) for (const [label, v, set1, options] of fields(world ? one : (transform(one as Shape, into(u)) as Entity), h.doc)) {
    const put = set1 && ((x: string) => { const r = set1(x); return r && !world ? transform(r, outOf(u)) : r; });
    const s = typeof v === 'number' ? show(v) : v;
    if (!put) { rows.push(row(label, el('output', {}, s))); continue; }
    if (options) { const c = el('select', { onchange: () => { const r = put(c.value); if (r) place(h.doc, one.id, r); changed(); } }, ...options.map(([k, l]) => el('option', { value: k }, l))); c.value = s; rows.push(row(label, c)); continue; }
    const i = el('input', { value: s, onchange: () => { const r = put(i.value); if (r) place(h.doc, one.id, r); else h.log(tr`Giá trị "${i.value}" không hợp lệ cho ${label}.`, true); changed(); } });
    rows.push(row(label, i));
  }
  box.replaceChildren(head(one ? TYPE_NAMES[one.type] : tr`${es.length} đối tượng`, 'minInspector'), el('div', { className: 'scroll' }, ...rows));
}

/** Hình thu nhỏ của khối. */
export function thumb(b: BlockDef, w: number, ht: number, ink: string, max = 2000): HTMLCanvasElement {
  const c = el('canvas', { width: w, height: ht }), kids = expand({ type: 'insert', def: b, p: pt(0, 0), sx: 1, sy: 1, rot: 0 }).slice(0, max), bb = boundsOf(kids), x = c.getContext('2d')!;
  if (bb) { const v = new View(); v.w = w; v.h = ht; v.fit(bb, 0.88); x.strokeStyle = x.fillStyle = ink; x.lineWidth = 1.3; for (const e of kids) if (e.type === 'hatch') v.hatch(x, e); else v.shape(x, e); }
  return c;
}
/** Bảng khối: bấm để chèn. */
export function renderBlocks(h: Runner, insert: (name: string) => void, changed: () => void) {
  const box = $('blocks'), bs = h.doc.blocks.filter(b => !/^[*_]/.test(b.name) && !generated(b) && !b.xref);
  box.hidden = !bs.length; syncRail();
  if (!bs.length) return;
  box.replaceChildren(head(tr('Khối', 'tab'), 'minBlocks'), el('div', { className: 'scroll' }, ...bs.map(b => {
    const c = thumb(b, 80, 60, THEMES[prefs.theme].ink), n = h.doc.blockCount(b.name);
    return el('div', { className: 'block-row' }, el('button', { className: 'block', title: tr`Chèn khối ${b.name}`, onclick: () => insert(b.name) }, c, el('span', { className: 'name' }, b.name), el('span', { className: 'num' }, String(n))),
      el('button', { html: icon('trash'), title: tr`Xóa định nghĩa khối ${b.name}`, onclick: () => { const why = h.doc.removeBlock(b.name); if (why) h.log(why, true); changed(); } }));
  })));
}
