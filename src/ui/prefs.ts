/** Tùy chọn giao diện, nhớ giữa các lần mở. */
const KEY = 'vicad.ui';
export const prefs = { theme: 'dark' as 'dark' | 'light', side: true, tools: false, ribbon: true, sideW: 272, chat: false, chatW: 340, layerH: 270, minLayers: false, minInspector: false, minBlocks: false };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* dùng mặc định */ }
/** Các bảng trong cột bên phải và khóa thu gọn của chúng. */
const PANES = { layers: 'minLayers', inspector: 'minInspector', blocks: 'minBlocks' } as const;
export type Pane = keyof typeof PANES;
const has = (p: Pane) => !document.getElementById(p)!.hidden;
export const paneOn = (p: Pane) => prefs.side && !prefs[PANES[p]] && has(p);
/** Cột bên phải có đang chiếm chỗ không: thu gọn hết các bảng thì cột cũng ẩn. */
export const sideOn = () => (Object.keys(PANES) as Pane[]).some(paneOn);
export function setPane(p: Pane, on: boolean) {
  if (on && !prefs.side) { prefs.side = true; for (const k of Object.values(PANES)) prefs[k] = true; } // cột đang ẩn: chỉ mở đúng bảng được bấm
  prefs[PANES[p]] = !on;
}
export function setSide(on: boolean) { prefs.side = on; if (on && !sideOn()) prefs.minLayers = prefs.minInspector = false; }
/** Nút nào đang sáng trên dải thẻ và trên Ribbon. */
export function syncRail() {
  document.querySelectorAll<HTMLElement>('#rail button').forEach(x => { const p = x.dataset.pane!; x.ariaPressed = String(p === 'chat' ? prefs.chat : paneOn(p as Pane)); });
  document.querySelectorAll<HTMLElement>('#ribbon [data-cmd=PANELS]').forEach(x => { x.ariaPressed = String(sideOn()); });
}
export function applyPrefs() {
  const b = document.body, r = document.documentElement;
  r.dataset.theme = prefs.theme;
  b.classList.toggle('no-side', !prefs.side); b.classList.toggle('no-tools', !prefs.tools); b.classList.toggle('no-ribbon', !prefs.ribbon); b.classList.toggle('no-chat', !prefs.chat);
  document.getElementById('layers')!.classList.toggle('min', prefs.minLayers); document.getElementById('inspector')!.classList.toggle('min', prefs.minInspector); document.getElementById('blocks')!.classList.toggle('min', prefs.minBlocks);
  r.style.setProperty('--side', prefs.sideW + 'px'); r.style.setProperty('--chat', prefs.chatW + 'px'); r.style.setProperty('--layers', prefs.layerH + 'px');
  syncRail();
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* không lưu được thì bỏ qua */ }
}
/** Thanh kéo đổi kích thước bằng chuột hoặc phím mũi tên. */
export function splitter(id: string, key: 'sideW' | 'layerH' | 'chatW', min: number, max: () => number) {
  const s = document.getElementById(id)!, horiz = key !== 'layerH';
  const set = (v: number) => { prefs[key] = Math.round(Math.max(min, Math.min(max(), v))); applyPrefs(); };
  s.onpointerdown = e => {
    e.preventDefault(); s.setPointerCapture(e.pointerId);
    const p0 = horiz ? e.clientX : e.clientY, v0 = document.getElementById(key === 'chatW' ? 'chat' : horiz ? 'side' : 'layers')!.getBoundingClientRect()[horiz ? 'width' : 'height'];
    s.onpointermove = m => set(horiz ? v0 + p0 - m.clientX : v0 + m.clientY - p0);
    s.onpointerup = s.onpointercancel = () => { s.onpointermove = null; };
  };
  s.onkeydown = e => {
    const d = horiz ? { ArrowLeft: 16, ArrowRight: -16 }[e.key] : { ArrowDown: 16, ArrowUp: -16 }[e.key];
    if (d) { set(prefs[key] + d); e.preventDefault(); e.stopPropagation(); }
  };
}
