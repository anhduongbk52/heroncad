/** Cấu hình bắt điểm: ký hiệu, hộp thoại và menu nhanh. */
import { tr } from '../core/lang';
import { DEFAULT_MODES, SNAP_MODES, SnapMode } from '../core/snap';
import { el } from './dom';

const KEY = 'vicad.osnap';
export interface OsnapCfg { on: boolean; modes: SnapMode[]; /** Bán kính vùng bắt và cỡ ký hiệu, pixel. */ aper: number; mark: number; tip: boolean }
export const osnap: OsnapCfg = { on: true, modes: ['end', 'mid', 'cen', 'node', 'quad', 'int', 'ins', 'per', 'tan'], aper: 13, mark: 6, tip: true };
export const active = new Set<SnapMode>();
const known = (v: unknown): v is SnapMode => SNAP_MODES.some(m => m.id === v), clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : d);
try {
  const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<OsnapCfg> | null;
  if (s) Object.assign(osnap, { on: s.on !== false, tip: s.tip !== false, aper: clamp(s.aper, 5, 30, 13), mark: clamp(s.mark, 3, 14, 6), ...(Array.isArray(s.modes) && { modes: s.modes.filter(known) }) });
} catch { /* dùng mặc định */ }
osnap.modes.forEach(m => active.add(m));
export function saveOsnap(p: Partial<OsnapCfg>) {
  Object.assign(osnap, p);
  if (p.modes) { active.clear(); p.modes.forEach(m => active.add(m)); }
  try { localStorage.setItem(KEY, JSON.stringify(osnap)); } catch { /* không lưu được thì bỏ qua */ }
}

/** Vẽ ký hiệu bắt điểm như AutoCAD, tâm (x, y), nửa cạnh r. */
export function glyph(c: CanvasRenderingContext2D, mode: SnapMode, x: number, y: number, r: number) {
  const L = (...p: number[]) => { for (let i = 0; i < p.length; i += 2) c[i ? 'lineTo' : 'moveTo'](x + p[i] * r, y + p[i + 1] * r); }, O = (k: number, dy = 0) => { c.moveTo(x + r * k, y + dy * r); c.arc(x, y + dy * r, r * k, 0, 7); }, X = (k = 1) => { L(-k, -k, k, k); L(k, -k, -k, k); };
  c.beginPath();
  switch (mode) {
    case 'end': c.rect(x - r, y - r, 2 * r, 2 * r); break;
    case 'mid': L(0, -1, 1, 0.8, -1, 0.8); c.closePath(); break;
    case 'cen': O(1); break;
    case 'gce': O(1); X(0.65); L(0, -0.9, 0, 0.9); L(-0.9, 0, 0.9, 0); break;
    case 'node': O(1); X(0.7); break;
    case 'quad': L(0, -1.1, 1.1, 0, 0, 1.1, -1.1, 0); c.closePath(); break;
    case 'int': X(); break;
    case 'app': X(); c.rect(x - r, y - r, 2 * r, 2 * r); break;
    case 'ext': for (const k of [-1, 0, 1]) { c.moveTo(x + k * r + 1, y); c.arc(x + k * r, y, 1, 0, 7); } break;
    case 'ins': L(-1, -1, 0.3, -1, 0.3, -0.3, 1, -0.3, 1, 1, -0.3, 1, -0.3, 0.3, -1, 0.3); c.closePath(); break;
    case 'per': L(-1, -1, -1, 1, 1, 1); L(-1, 0, 0, 0, 0, 1); break;
    case 'tan': O(0.8, 0.2); L(-1, -0.7, 1, -0.7); break;
    case 'near': L(-1, -1, 1, 1, -1, 1, 1, -1); c.closePath(); break;
    case 'par': L(-1, 0.6, 0.3, -1); L(-0.3, 1, 1, -0.6); break;
  }
  c.stroke();
}
function sign(mode: SnapMode) {
  const k = devicePixelRatio || 1, n = el('canvas', { width: 20 * k, height: 20 * k, style: 'width:20px;height:20px' }), c = n.getContext('2d')!;
  c.scale(k, k); c.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#f2b84b'; c.lineWidth = 1.6; glyph(c, mode, 10, 10, 6);
  return n;
}

/** Hộp thoại như tab Object Snap trong Drafting Settings. */
export function osnapDialog(done: () => void) {
  if (document.querySelector('dialog.osnap')) return;
  const on = el('input', { type: 'checkbox', checked: osnap.on }), tip = el('input', { type: 'checkbox', checked: osnap.tip });
  const boxes = SNAP_MODES.map(m => ({ m, c: el('input', { type: 'checkbox', checked: active.has(m.id) }) }));
  const put = (f: (id: SnapMode) => boolean) => boxes.forEach(({ m, c }) => { c.checked = f(m.id); });
  const demo = el('canvas', { width: 64, height: 64, title: tr('Xem trước ký hiệu và vùng bắt') });
  const range = (label: string, v: number, min: number, max: number) => { const i = el('input', { type: 'range', min: String(min), max: String(max), value: String(v), oninput: () => { o.textContent = i.value; show(); } }), o = el('output', {}, String(v)); return { i, row: el('label', { className: 'range' }, el('span', {}, label), i, o) }; };
  const aper = range(tr('Vùng bắt (px)'), osnap.aper, 5, 30), mark = range(tr('Cỡ ký hiệu (px)'), osnap.mark, 3, 14);
  function show() {
    const c = demo.getContext('2d')!, s = getComputedStyle(document.documentElement), a = +aper.i.value; c.clearRect(0, 0, 64, 64);
    c.lineWidth = 1; c.strokeStyle = s.getPropertyValue('--mute'); c.beginPath(); c.arc(32, 32, a, 0, 7); c.stroke();
    c.lineWidth = 2; c.strokeStyle = s.getPropertyValue('--accent').trim() || '#f2b84b'; glyph(c, 'end', 32, 32, +mark.i.value);
  }
  const btn = (t: string, f: () => void) => el('button', { type: 'button', onclick: f }, t);
  const d = el('dialog', { className: 'osnap' }, el('h2', {}, tr('Cấu hình bắt điểm')),
    el('label', { className: 'check' }, on, tr('Bật bắt điểm (F3)')),
    el('div', { className: 'modes' }, ...boxes.map(({ m, c }) => el('label', { title: m.hint }, c, sign(m.id), el('span', {}, m.name), el('kbd', {}, m.word)))),
    el('div', { className: 'quick' }, btn(tr('Chọn hết'), () => put(() => true)), btn(tr('Bỏ hết'), () => put(() => false)), btn(tr('Mặc định của AutoCAD'), () => put(id => DEFAULT_MODES.includes(id)))),
    el('div', { className: 'look' }, el('div', {}, aper.row, mark.row, el('label', { className: 'check' }, tip, tr('Hiện tên kiểu bắt cạnh con trỏ'))), demo),
    el('form', { method: 'dialog' }, el('button', { value: '' }, tr('Hủy')), el('button', { value: 'ok', className: 'main' }, tr('Đồng ý'))));
  d.onclose = () => {
    d.remove();
    if (d.returnValue === 'ok') { saveOsnap({ on: on.checked, tip: tip.checked, aper: +aper.i.value, mark: +mark.i.value, modes: boxes.filter(b => b.c.checked).map(b => b.m.id) }); done(); }
  };
  document.body.append(d); show(); d.showModal();
}

/** Nội dung menu nhanh: bật tắt từng kiểu (toggle) hoặc chọn một kiểu cho điểm kế tiếp. */
export function osnapMenu(box: HTMLElement, o: { once?: (m: SnapMode | 'none') => void; changed: () => void; open: () => void; close: () => void }) {
  const item = (m: (typeof SNAP_MODES)[number]) => {
    if (o.once) return el('button', { type: 'button', title: m.hint, onclick: () => { o.close(); o.once!(m.id); } }, el('span', { className: 'it' }, sign(m.id), m.name), el('kbd', {}, m.word));
    const c = el('input', { type: 'checkbox', checked: active.has(m.id), onchange: () => { saveOsnap({ modes: SNAP_MODES.map(x => x.id).filter(id => (id === m.id ? c.checked : active.has(id))) }); c.blur(); o.changed(); } });
    return el('label', { title: m.hint }, c, sign(m.id), m.name);
  };
  box.replaceChildren(...SNAP_MODES.map(item), el('hr'), ...(o.once ? [el('button', { type: 'button', onclick: () => { o.close(); o.once!('none'); } }, tr('Không bắt điểm'), el('kbd', {}, 'NON'))] : []),
    el('button', { type: 'button', onclick: () => { o.close(); o.open(); } }, tr('Cấu hình...'), el('kbd', {}, 'OS')));
}
