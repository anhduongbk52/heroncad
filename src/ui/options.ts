/** Hộp thoại cấu hình (OPTIONS), chia trang theo AutoCAD. */
import { Cfg, DEFAULTS, DWG_VERS, RANGE, okNum } from './config';
import { canvasTheme } from './view';
import { drawCursor } from './cursor';
import { glyph } from './osnap';
import { el } from './dom';

export interface Draft extends Cfg { theme: 'dark' | 'light'; side: boolean; tools: boolean; ribbon: boolean; osnap: boolean; tip: boolean; aper: number; mark: number; ltscale: number }
const BASE: Partial<Draft> = { ...DEFAULTS, theme: 'dark', side: true, tools: false, ribbon: true, osnap: true, tip: true, aper: 13, mark: 6 };
type Of<T> = { [K in keyof Draft]-?: Draft[K] extends T ? K : never }[keyof Draft];
let lastTab = 0;

export function optionsDialog(o: { get(): Draft; put(d: Draft): void; snapModes(done: () => void): void; desktop: boolean }) {
  if (document.querySelector('dialog.options')) return;
  let d = o.get();
  const demo = el('canvas', { width: 440, height: 220 }), apply = el('button', { type: 'button', disabled: true, onclick: () => { o.put(d); d = o.get(); apply.disabled = true; show(lastTab); } }, 'Áp dụng');
  const put = <K extends keyof Draft>(k: K, v: Draft[K]) => { d[k] = v; apply.disabled = false; preview(); };
  const check = (k: Of<boolean>, label: string, also?: () => void) => { const i = el('input', { type: 'checkbox', checked: d[k], onchange: () => { put(k, i.checked); also?.(); } }); return el('label', { className: 'check' }, i, label); };
  const range = (k: Of<number>, label: string, min: number, max: number, unit = '') => { const out = el('output', {}, d[k] + unit), i = el('input', { type: 'range', min: String(min), max: String(max), value: String(d[k]), oninput: () => { put(k, +i.value); out.textContent = i.value + unit; } }); return el('label', { className: 'row slide' }, el('span', {}, label), i, out); };
  const num = (k: keyof typeof RANGE | 'ltscale', label: string, note = '') => {
    const i = el('input', { className: 'num', value: String(d[k]), oninput: () => { const v = parse(); i.classList.toggle('bad', v === null); if (v !== null) put(k, v); }, onchange: () => { i.value = String(d[k]); i.classList.remove('bad'); } });
    const parse = () => { const v = i.value.trim() ? Number(i.value.replace(',', '.')) : NaN; return (k === 'ltscale' ? v > 0 && Number.isFinite(v) : okNum(k, v)) ? v : null; };
    return el('label', { className: 'row' }, el('span', {}, label), i, el('small', {}, note));
  };
  const pick = <K extends 'theme' | 'rclick' | 'polar' | 'saveAs' | 'dwgVer'>(k: K, label: string, opts: [Draft[K], string][]) => { const s = el('select', { onchange: () => put(k, opts[+s.value][0]) }, ...opts.map(([, l], i) => el('option', { value: String(i) }, l))); s.value = String(opts.findIndex(([v]) => v === d[k])); return el('label', { className: 'row' }, el('span', {}, label), s); };
  const color = (k: 'bg' | 'cross', label: string, black = false) => {
    const auto = canvasTheme(d.theme, k === 'cross' ? d.bg : ''), i = el('input', { type: 'color', value: d[k] || (k === 'bg' ? auto.bg : auto.ink), ariaLabel: label, oninput: () => put(k, i.value) });
    const b = (t: string, v: string) => el('button', { type: 'button', onclick: () => { put(k, v); show(lastTab); } }, t);
    return el('div', { className: 'row' }, el('span', {}, label), i, black && b('Đen', '#000000'), b('Theo giao diện', ''));
  };
  const box = (title: string, ...kids: (Node | false)[]) => el('fieldset', {}, el('legend', {}, title), ...kids);
  const anglePicks = [90, 45, 30, 22.5, 18, 15, 10, 5]; if (!anglePicks.includes(d.polar)) anglePicks.push(d.polar);
  const tabs: [string, () => Node[]][] = [
    ['Hiển thị', () => [
      box('Màu và giao diện', pick('theme', 'Giao diện', [['dark', 'Tối'], ['light', 'Sáng']]), color('bg', 'Nền bản vẽ', true), color('cross', 'Dấu thập')),
      box('Dấu thập', range('cursor', 'Kích thước', 1, 100, '%'), demo),
      box('Thành phần cửa sổ', check('ribbon', 'Ribbon'), check('side', 'Bảng layer và thuộc tính bên phải'), check('tools', 'Thanh công cụ bên trái'), check('grid', 'Lưới nền (F7)'), check('lw', 'Hiện bề dày nét'))]],
    ['Mở và lưu', () => [
      box('Định dạng khi lưu', pick('saveAs', 'Bản vẽ mới', [['dxf', 'DXF (lưu tức thì)'], ['dwg', 'DWG (mất vài giây)']]), pick('dwgVer', 'Đời DWG', DWG_VERS.map(v => [v, `AutoCAD ${v}${v === '2018' ? ' trở lên' : ''}`])), el('p', { className: 'hint' }, 'Ghi DWG cần AutoCAD hoặc ODA File Converter trên máy. Chọn đời thấp hơn nếu người nhận dùng AutoCAD cũ.')),
      box('An toàn dữ liệu', num('saveMin', 'Tự lưu sau mỗi', 'phút, 0 là tắt'), check('backup', 'Giữ bản trước đó thành file .bak khi lưu'), el('p', { className: 'hint' }, o.desktop ? 'Bản tự lưu nằm riêng, không ghi đè file của bạn. Nếu VICAD bị tắt đột ngột, lần mở sau sẽ hỏi khôi phục.' : 'Tự lưu và file .bak chỉ hoạt động trên bản desktop.'))]],
    ['Thao tác', () => [
      box('Chuột phải khi không có lệnh', pick('rclick', 'Tác dụng', [['enter', 'Lặp lại lệnh trước (như Enter)'], ['menu', 'Mở menu nhanh']]), el('p', { className: 'hint' }, 'Trong lệnh, chuột phải luôn là Enter; Shift + chuột phải chọn kiểu bắt.')),
      box('Con lăn chuột', range('wheel', 'Tốc độ phóng to', 3, 100), check('wheelFlip', 'Đảo chiều lăn')), box('Bấm đúp', check('dblEdit', 'Bấm đúp vào đối tượng để sửa'))]],
    ['Vẽ chính xác', () => [
      box('Bắt điểm', check('osnap', 'Bật bắt điểm (F3)'), check('tip', 'Hiện tên kiểu bắt'), range('mark', 'Cỡ ký hiệu', 3, 14, ' px'), range('aper', 'Vùng bắt', 5, 30, ' px'), demo,
        el('div', {}, el('button', { type: 'button', onclick: () => o.snapModes(() => { const n = o.get(); Object.assign(d, { osnap: n.osnap, tip: n.tip, aper: n.aper, mark: n.mark }); show(lastTab); }) }, 'Chọn kiểu bắt điểm...'))),
      box('Dò góc và lưới', check('polarOn', 'Dò góc (F10)', () => { if (d.polarOn) { d.ortho = false; show(lastTab); } }), pick('polar', 'Bước góc', anglePicks.map(a => [a, `${a}°`])), check('ortho', 'Vuông góc (F8)', () => { if (d.ortho) { d.polarOn = false; show(lastTab); } }), check('gsnap', 'Bắt vào lưới (F9)'), num('snapStep', 'Bước bắt lưới', '0 là theo lưới đang hiện'), check('dyn', 'Ô nhập số cạnh con trỏ (F12)'))]],
    ['Chọn đối tượng', () => [
      box('Ô chọn', range('pickbox', 'Kích thước', 2, 20, ' px'), demo, check('badge', 'Hiện ký hiệu lệnh cạnh con trỏ (cọ của MA, dấu xóa của E...)'), check('hover', 'Làm sáng đối tượng dưới con trỏ')),
      box('Cách chọn', check('pickAdd', 'Bấm thêm vào phần đang chọn, Shift để bỏ ra'), el('p', { className: 'hint' }, 'Tắt đi thì bấm là chọn mới, Shift để thêm.')),
      box('Điểm nắm', check('grips', 'Hiện điểm nắm'), range('grip', 'Kích thước', 2, 12, ' px'), num('gripMax', 'Không hiện khi chọn quá', 'đối tượng'))]],
    ['Chữ và kích thước', () => [
      box('Giá trị mặc định khi vẽ', num('textH', 'Chiều cao chữ', 'TEXTSIZE'), num('dimH', 'Chiều cao chữ kích thước', 'DIMTXT'), num('dimDec', 'Số chữ số thập phân', 'DIMDEC'), num('dimCen', 'Cỡ dấu tâm', 'DIMCEN, số âm để kéo dài đường tâm')),
      box('Bản vẽ này', num('ltscale', 'Tỷ lệ kiểu nét', 'LTSCALE'))]],
    ['AI', () => [
      box('Trợ lý AI (MCP)', check('mcp', 'Cho trợ lý AI trên máy này đọc và sửa bản vẽ'), el('p', { className: 'hint' }, 'Claude và các trợ lý hỗ trợ MCP có thể đọc, vẽ, sửa và lưu bản vẽ đang mở. Kết nối chỉ trong máy này, mỗi thay đổi lùi được bằng Ctrl+Z. Cách nối: xem mục MCP trong README.'))]],
  ];
  const body = el('div', { className: 'opt-body', role: 'tabpanel' });
  const heads = tabs.map(([n], i) => el('button', { type: 'button', role: 'tab', onclick: () => show(i) }, n));
  function show(i: number) { lastTab = i; heads.forEach((b, k) => { b.ariaSelected = String(k === i); b.tabIndex = k === i ? 0 : -1; }); body.replaceChildren(...tabs[i][1]()); preview(); }
  function preview() {
    const c = demo.getContext('2d')!, t = canvasTheme(d.theme, d.bg), n = tabs[lastTab][0]; c.setTransform(2, 0, 0, 2, 0, 0); c.fillStyle = t.bg; c.fillRect(0, 0, 220, 110);
    const cur = { x: 110, y: 55, arm: d.cursor * 2.2, half: d.pickbox, ink: d.cross || t.ink, bg: t.bg };
    if (n === 'Vẽ chính xác') { c.strokeStyle = t.ink; c.beginPath(); c.moveTo(20, 95); c.lineTo(110, 55); c.lineTo(200, 95); c.stroke(); c.setLineDash([3, 3]); c.beginPath(); c.arc(110, 55, d.aper, 0, 7); c.stroke(); c.setLineDash([]); c.strokeStyle = t.acc; c.lineWidth = 2; glyph(c, 'end', 110, 55, d.mark); c.lineWidth = 1; }
    else if (n === 'Chọn đối tượng') drawCursor(c, { ...cur, cross: false, box: true, badge: d.badge ? 'brush' : undefined });
    else drawCursor(c, { ...cur, cross: true, box: true });
  }
  const dlg = el('dialog', { className: 'options' }, el('h2', {}, 'Cấu hình'), el('div', { className: 'opt-tabs', role: 'tablist', onkeydown: e => { const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (k) { show((lastTab + k + tabs.length) % tabs.length); heads[lastTab].focus(); e.preventDefault(); } } }, ...heads), body,
    el('form', { method: 'dialog' }, el('button', { type: 'button', className: 'left', onclick: () => { d = { ...d, ...BASE } as Draft; apply.disabled = false; show(lastTab); } }, 'Khôi phục mặc định'), el('button', { value: '' }, 'Hủy'), apply, el('button', { value: 'ok', className: 'main' }, 'Đồng ý')));
  dlg.onclose = () => { dlg.remove(); if (dlg.returnValue === 'ok' && !apply.disabled) o.put(d); };
  document.body.append(dlg); show(lastTab); dlg.showModal(); heads[lastTab].focus();
}
