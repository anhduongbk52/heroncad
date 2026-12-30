/** Tùy chọn giao diện, nhớ giữa các lần mở. */
const KEY = 'vicad.ui';
export const prefs = { theme: 'dark' as 'dark' | 'light', side: true, tools: false, ribbon: true, /** Mức thu gọn khi Ribbon không mở đầy đủ: còn nút của từng nhóm, hoặc chỉ còn tên tab. */ ribMin: 'tabs' as 'buttons' | 'tabs', sideW: 272, chat: false, chatW: 340, layerH: 270, minLayers: false, minInspector: false, minBlocks: false, minLibrary: true, /** Dòng lệnh luôn hiện; tắt thì chỉ hiện khi đang dùng. */ cmd: true, /** Lịch sử lệnh đang mở, và chiều cao của nó. */ hist: false, histH: 168 };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* dùng mặc định */ }
if (!prefs.cmd) prefs.hist = false; // dòng lệnh đang ẩn thì không mở sẵn lịch sử
/** Các bảng trong cột bên phải và khóa thu gọn của chúng. */
const PANES = { layers: 'minLayers', inspector: 'minInspector', blocks: 'minBlocks', library: 'minLibrary' } as const;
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
  b.classList.toggle('no-side', !prefs.side); b.classList.toggle('no-tools', !prefs.tools); b.classList.toggle('no-ribbon', !prefs.ribbon && prefs.ribMin === 'tabs'); b.classList.toggle('rib-buttons', !prefs.ribbon && prefs.ribMin === 'buttons'); if (prefs.ribbon || prefs.ribMin !== 'tabs') b.classList.remove('rib-peek'); b.classList.toggle('no-chat', !prefs.chat); b.classList.toggle('no-cmd', !prefs.cmd);
  const log = document.getElementById('log')!; if (log.classList.contains('open') !== prefs.hist) { log.classList.toggle('open', prefs.hist); log.scrollTop = log.scrollHeight; }
  document.querySelectorAll<HTMLElement>('[data-cmd=COMMANDLINE]').forEach(x => { x.ariaPressed = String(prefs.cmd); }); document.querySelectorAll<HTMLElement>('[data-cmd=TEXTSCR]').forEach(x => { x.ariaPressed = String(prefs.hist); });
  document.getElementById('layers')!.classList.toggle('min', prefs.minLayers); document.getElementById('inspector')!.classList.toggle('min', prefs.minInspector); document.getElementById('blocks')!.classList.toggle('min', prefs.minBlocks); document.getElementById('library')!.classList.toggle('min', prefs.minLibrary);
  r.style.setProperty('--side', prefs.sideW + 'px'); r.style.setProperty('--chat', prefs.chatW + 'px'); r.style.setProperty('--layers', prefs.layerH + 'px'); r.style.setProperty('--hist', prefs.histH + 'px');
  syncRail();
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* không lưu được thì bỏ qua */ }
}
/** Thanh kéo đổi kích thước bằng chuột hoặc phím mũi tên. */
export function splitter(id: string, key: 'sideW' | 'layerH' | 'chatW' | 'histH', min: number, max: () => number) {
  const s = document.getElementById(id)!, horiz = key === 'sideW' || key === 'chatW', up = key === 'histH' ? -1 : 1;
  const set = (v: number) => { prefs[key] = Math.round(Math.max(min, Math.min(max(), v))); applyPrefs(); };
  s.onpointerdown = e => {
    e.preventDefault(); s.setPointerCapture(e.pointerId);
    const p0 = horiz ? e.clientX : e.clientY, v0 = document.getElementById(key === 'chatW' ? 'chat' : horiz ? 'side' : up < 0 ? 'log' : 'layers')!.getBoundingClientRect()[horiz ? 'width' : 'height'];
    s.onpointermove = m => set(horiz ? v0 + p0 - m.clientX : v0 + up * (m.clientY - p0));
    s.onpointerup = s.onpointercancel = () => { s.onpointermove = null; };
  };
  s.onkeydown = e => {
    const d = horiz ? { ArrowLeft: 16, ArrowRight: -16 }[e.key] : { ArrowDown: 16 * up, ArrowUp: -16 * up }[e.key];
    if (d) { set(prefs[key] + d); e.preventDefault(); e.stopPropagation(); }
  };
}
