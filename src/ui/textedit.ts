/** Ô sửa chữ đặt ngay trên bản vẽ, đúng chỗ, đúng góc, cỡ và phông của chữ. */
import { tr } from '../core/lang';
import { LINE_GAP, TextS, metrics, textBox } from '../core/entities';
import { editOf } from '../core/mtext';
import type { Easy } from '../core/easy';
import type { View } from './view';
import { fontOf } from './view';
import { el } from './dom';

export interface TextEditor { /** Đối tượng đang sửa, để khung vẽ tạm không vẽ nó. */ id?: number; place(): void; close(): void; commit(): void; owns(t: EventTarget | null): boolean; /** Đổi chữ đang gõ, bôi đen từ a tới b. */ set(s: string, a: number, b: number): void }
/** Chữ nhận trường: chữ mở sẵn, và việc mở hộp thoại trường. dim: chữ của kích thước, có <>. */
export interface FieldPart { z: Easy; s: string; a: number; b: number; dim: boolean; open(s: string, a: number, b: number): void }
/** Chữ nhỏ hơn chừng này điểm ảnh thì ô sửa được phóng lên cho đọc được. */
const LEAST = 11;
/** once: Enter là xong (sửa chữ một dòng), Shift+Enter mới xuống dòng; còn lại Enter xuống dòng, Enter ở dòng trống cuối là xong, như AutoCAD. */
export function editText(host: HTMLElement, view: View, t: TextS & { id?: number }, once: boolean, done: (s: string) => void, cancel: () => void, fp?: FieldPart): TextEditor {
  const box = el('textarea', { className: 'text-ed', spellcheck: false, wrap: 'off', value: fp?.s ?? editOf(t), ariaLabel: tr('Nội dung chữ'), title: once ? tr('Enter là xong, Shift+Enter xuống dòng, Esc hủy') : tr('Enter xuống dòng, Ctrl+Enter hoặc bấm ra ngoài là xong, Esc hủy') });
  let over = false;
  const end = (f: () => void) => { if (over) return; over = true; box.remove(); bar?.remove(); menu?.remove(); f(); };
  // ----- Chèn trường: nút cạnh ô gõ, chuột phải và Ctrl+F, như AutoCAD
  const fieldL = () => (fp!.z.spot(box.value, box.selectionStart, box.selectionEnd).t ? tr('Sửa trường...') : tr('Chèn trường...')), open = () => { shut(); fp!.open(box.value, box.selectionStart, box.selectionEnd); };
  const keep = (e: Event) => e.preventDefault(); // bấm nút không làm mất con trỏ trong ô gõ
  const btn = fp && el('button', { type: 'button', title: 'Ctrl+F', onclick: open }), bar = fp && el('div', { className: 'pop text-bar', onpointerdown: keep, onmousedown: keep }, btn!);
  let menu: HTMLElement | null = null; const shut = () => { menu?.remove(); menu = null; };
  const put = (s: string) => { shut(); box.setRangeText(s, box.selectionStart, box.selectionEnd, 'end'); place(); };
  const label = () => { if (btn) btn.textContent = fieldL(); };
  if (fp) box.oncontextmenu = e => {
    e.preventDefault(); shut(); label();
    const it = (l: string, key: string, f: () => void) => el('button', { type: 'button', onclick: f }, l, el('kbd', {}, key)), r = host.getBoundingClientRect();
    menu = el('div', { className: 'pop text-menu', onpointerdown: keep, onmousedown: keep, oncontextmenu: keep }, it(fieldL(), 'Ctrl+F', open), ...(fp.dim ? [it(tr('Giá trị đo'), '<>', () => put('<>'))] : []), el('hr'), it(tr('Chọn tất cả'), 'Ctrl+A', () => { shut(); box.select(); }));
    host.append(menu); menu.style.left = `${Math.max(4, Math.min(e.clientX - r.x, r.width - menu.offsetWidth - 4))}px`; menu.style.top = `${Math.max(4, Math.min(e.clientY - r.y, r.height - menu.offsetHeight - 4))}px`;
  };
  const place = () => {
    const now = { ...t, s: box.value || ' ' }, s = view.toS(t.p), px = Math.max(LEAST, t.h * view.scale), k = px / t.h, b = textBox(now), f = fontOf(t, px / metrics.cap(t)), line = px * LINE_GAP;
    const base = (line - f.up - f.down) / 2 + f.up, w = Math.max((b.x1 - b.x0) * k, px * 0.6) / f.sx + px, left = [0, -w / 2, -w][t.ha];
    Object.assign(box.style, { font: f.css, lineHeight: `${line}px`, width: `${w}px`, height: `${line * now.s.split('\n').length}px`, textAlign: ['left', 'center', 'right'][t.ha], color: view.theme.ink, background: view.theme.bg, outlineColor: view.theme.acc,
      transform: `translate(${s.x}px, ${s.y}px) rotate(${-t.rot - view.tw}rad) scale(${f.sx}, 1) translate(${left}px, ${-b.y1 * k + px - base}px)` });
    if (bar) { const r = host.getBoundingClientRect(), q = box.getBoundingClientRect(), up = q.y - r.y - bar.offsetHeight - 8, x = Math.max(4, Math.min(q.x - r.x, r.width - bar.offsetWidth - 4)); bar.style.left = `${x}px`; bar.style.top = `${Math.max(4, up > 4 ? up : Math.min(q.bottom - r.y + 8, r.height - bar.offsetHeight - 4))}px`; }
  };
  box.oninput = () => { shut(); place(); label(); }; box.onselect = box.onkeyup = box.onclick = label; box.onpointerdown = shut;
  box.onkeydown = e => {
    if (e.isComposing) return; e.stopPropagation(); // phím tắt của bản vẽ không áp dụng trong lúc gõ chữ
    if (fp && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); open(); return; }
    if (e.key === 'Escape' && menu) { e.preventDefault(); shut(); return; }
    if (e.key === 'Escape') { e.preventDefault(); end(cancel); return; }
    if (e.key !== 'Enter') return;
    const v = box.value, last = !once && box.selectionStart === v.length && /\n$/.test(v);
    if (e.ctrlKey || e.metaKey || last || (once && !e.shiftKey)) { e.preventDefault(); commit(); }
  };
  const commit = () => end(() => done(box.value.replace(/\s+$/, '')));
  host.append(box); if (bar) { host.append(bar); label(); } place(); box.focus({ preventScroll: true }); if (fp) box.setSelectionRange(fp.a, fp.b); else box.select(); label();
  return { id: t.id, place, commit, close: () => end(() => {}), owns: x => x === box || !!(x instanceof Node && (bar?.contains(x) || menu?.contains(x))), set: (s, a, b) => { box.value = s; place(); box.focus({ preventScroll: true }); box.setSelectionRange(a, b); label(); } };
}
