/** Ô sửa chữ đặt ngay trên bản vẽ, đúng chỗ, đúng góc, cỡ và phông của chữ. */
import { tr } from '../core/lang';
import { LINE_GAP, TextS, metrics, textBox } from '../core/entities';
import { editOf } from '../core/mtext';
import type { View } from './view';
import { fontOf } from './view';
import { el } from './dom';

export interface TextEditor { /** Đối tượng đang sửa, để khung vẽ tạm không vẽ nó. */ id?: number; place(): void; close(): void; commit(): void; owns(t: EventTarget | null): boolean }
/** Chữ nhỏ hơn chừng này điểm ảnh thì ô sửa được phóng lên cho đọc được. */
const LEAST = 11;
/** once: Enter là xong (sửa chữ một dòng), Shift+Enter mới xuống dòng; còn lại Enter xuống dòng, Enter ở dòng trống cuối là xong, như AutoCAD. */
export function editText(host: HTMLElement, view: View, t: TextS & { id?: number }, once: boolean, done: (s: string) => void, cancel: () => void): TextEditor {
  const box = el('textarea', { className: 'text-ed', spellcheck: false, wrap: 'off', value: editOf(t), ariaLabel: tr('Nội dung chữ'), title: once ? tr('Enter là xong, Shift+Enter xuống dòng, Esc hủy') : tr('Enter xuống dòng, Ctrl+Enter hoặc bấm ra ngoài là xong, Esc hủy') });
  let over = false;
  const end = (f: () => void) => { if (over) return; over = true; box.remove(); f(); };
  const place = () => {
    const now = { ...t, s: box.value || ' ' }, s = view.toS(t.p), px = Math.max(LEAST, t.h * view.scale), k = px / t.h, b = textBox(now), f = fontOf(t, px / metrics.cap(t)), line = px * LINE_GAP;
    const base = (line - f.up - f.down) / 2 + f.up, w = Math.max((b.x1 - b.x0) * k, px * 0.6) / f.sx + px, left = [0, -w / 2, -w][t.ha];
    Object.assign(box.style, { font: f.css, lineHeight: `${line}px`, width: `${w}px`, height: `${line * now.s.split('\n').length}px`, textAlign: ['left', 'center', 'right'][t.ha], color: view.theme.ink, background: view.theme.bg, outlineColor: view.theme.acc,
      transform: `translate(${s.x}px, ${s.y}px) rotate(${-t.rot}rad) scale(${f.sx}, 1) translate(${left}px, ${-b.y1 * k + px - base}px)` });
  };
  box.oninput = place;
  box.onkeydown = e => {
    if (e.isComposing) return; e.stopPropagation(); // phím tắt của bản vẽ không áp dụng trong lúc gõ chữ
    if (e.key === 'Escape') { e.preventDefault(); end(cancel); return; }
    if (e.key !== 'Enter') return;
    const v = box.value, last = !once && box.selectionStart === v.length && /\n$/.test(v);
    if (e.ctrlKey || e.metaKey || last || (once && !e.shiftKey)) { e.preventDefault(); commit(); }
  };
  const commit = () => end(() => done(box.value.replace(/\s+$/, '')));
  host.append(box); place(); box.focus({ preventScroll: true }); box.select();
  return { id: t.id, place, commit, close: () => end(() => {}), owns: x => x === box };
}
