/** Hộp thoại cấu hình (OPTIONS), chia trang theo AutoCAD. */
import { LANGS, Lang, tr } from '../core/lang';
import { Cfg, DEFAULTS, DWG_VERS, RANGE, okNum } from './config';
import { canvasTheme } from './view';
import { drawCursor } from './cursor';
import { glyph } from './osnap';
import { el } from './dom';

interface McpApi { mcpSetup(): Promise<{ file: string; codex: string; claude: string }>; mcpConfig(): Promise<void>; errCopy(s: string): Promise<void> }
const api = (globalThis as { desktop?: McpApi }).desktop, WIN = /Windows/.test(globalThis.navigator?.userAgent ?? '');
/** selCycle trong hộp thoại chỉ có 0, 1, 2. */
export interface Draft extends Cfg { lang: Lang; theme: 'dark' | 'light'; side: boolean; tools: boolean; ribbon: boolean; osnap: boolean; tip: boolean; aper: number; mark: number; ltscale: number }
const BASE: Partial<Draft> = { ...DEFAULTS, theme: 'dark', side: true, tools: false, ribbon: true, osnap: true, tip: true, aper: 13, mark: 6 };
type Of<T> = { [K in keyof Draft]-?: Draft[K] extends T ? K : never }[keyof Draft];
let lastTab = 0;

export function optionsDialog(o: { tab?: number; get(): Draft; put(d: Draft): void; snapModes(done: () => void): void; desktop: boolean; defaultApps?(): unknown }) {
  if (document.querySelector('dialog.options')) return;
  if (o.tab !== undefined) lastTab = o.tab;
  let d = o.get();
  const demo = el('canvas', { width: 440, height: 220 }), apply = el('button', { type: 'button', disabled: true, onclick: () => { o.put(d); d = o.get(); apply.disabled = true; show(lastTab); } }, tr('Áp dụng'));
  const put = <K extends keyof Draft>(k: K, v: Draft[K]) => { d[k] = v; apply.disabled = false; preview(); };
  const check = (k: Of<boolean>, label: string, also?: () => void, hint = '') => { const i = el('input', { type: 'checkbox', checked: d[k], onchange: () => { put(k, i.checked); also?.(); } }); return el('label', { className: 'check', title: hint }, i, label); };
  const range = (k: Of<number>, label: string, min: number, max: number, unit = '') => { const out = el('output', {}, d[k] + unit), i = el('input', { type: 'range', min: String(min), max: String(max), value: String(d[k]), oninput: () => { put(k, +i.value); out.textContent = i.value + unit; } }); return el('label', { className: 'row slide' }, el('span', {}, label), i, out); };
  const num = (k: keyof typeof RANGE | 'ltscale', label: string, note = '') => {
    const i = el('input', { className: 'num', value: String(d[k]), oninput: () => { const v = parse(); i.classList.toggle('bad', v === null); if (v !== null) put(k, v); }, onchange: () => { i.value = String(d[k]); i.classList.remove('bad'); } });
    const parse = () => { const v = i.value.trim() ? Number(i.value.replace(',', '.')) : NaN; return (k === 'ltscale' ? v > 0 && Number.isFinite(v) : okNum(k, v)) ? v : null; };
    return el('label', { className: 'row' }, el('span', {}, label), i, el('small', {}, note));
  };
  const pick = <K extends 'lang' | 'theme' | 'rclick' | 'polar' | 'saveAs' | 'dwgVer' | 'selCycle' | 'ai'>(k: K, label: string, opts: [Draft[K], string][]) => { const s = el('select', { onchange: () => put(k, opts[+s.value][0]) }, ...opts.map(([, l], i) => el('option', { value: String(i) }, l))); s.value = String(opts.findIndex(([v]) => v === d[k])); return el('label', { className: 'row' }, el('span', {}, label), s); };
  const color = (k: 'bg' | 'cross', label: string, black = false) => {
    const auto = canvasTheme(d.theme, k === 'cross' ? d.bg : ''), i = el('input', { type: 'color', value: d[k] || (k === 'bg' ? auto.bg : auto.ink), ariaLabel: label, oninput: () => put(k, i.value) });
    const b = (t: string, v: string) => el('button', { type: 'button', onclick: () => { put(k, v); show(lastTab); } }, t);
    return el('div', { className: 'row' }, el('span', {}, label), i, black && b(tr('Đen'), '#000000'), b(tr('Theo giao diện'), ''));
  };
  const box = (title: string, ...kids: (Node | false)[]) => el('fieldset', {}, el('legend', {}, title), ...kids);
  /** Cách nối trợ lý ngoài HeronCAD, chép là dán được ngay trên máy này. */
  const connect = () => {
    const kids = el('div', { className: 'mcp-how' });
    const button = (label: string, done: string, f: () => Promise<void>) => { const b = el('button', { type: 'button', onclick: () => { f().then(() => { b.textContent = done; }, () => { b.textContent = tr('Không làm được'); }); } }, label); return b; };
    api!.mcpSetup().then(s => {
      const copy = (t: string) => button(tr('Chép'), tr('Đã chép'), () => api!.errCopy(t));
      kids.replaceChildren(
        el('b', {}, 'ChatGPT, Codex'), el('p', { className: 'hint' }, tr`Dán đoạn này vào cuối file ${s.file} rồi lưu; đã có mục heroncad thì thay mục đó. Sau đó khởi động lại ứng dụng ChatGPT hoặc Codex. ChatGPT trên web không nối được.`), el('pre', {}, s.codex.trim()), el('div', { className: 'row' }, copy(s.codex), WIN && button(tr('Mở file cấu hình'), tr('Đã mở'), () => api!.mcpConfig())),
        el('b', {}, 'Claude Code'), el('p', { className: 'hint' }, tr`Chạy lệnh này trong ${WIN ? 'PowerShell' : 'Terminal'}, rồi mở lại Claude Code.`), el('pre', {}, s.claude), el('div', { className: 'row' }, copy(s.claude)));
    }, () => { kids.textContent = tr('Không lấy được đường dẫn của HeronCAD.'); });
    return box(tr('Nối trợ lý bên ngoài'), el('p', { className: 'hint' }, tr('Chỉ cần khi ra lệnh từ ứng dụng khác; khung chat trong HeronCAD tự nối. HeronCAD phải đang mở thì trợ lý mới vẽ được.')), kids);
  };
  const anglePicks = [90, 45, 30, 22.5, 18, 15, 10, 5]; if (!anglePicks.includes(d.polar)) anglePicks.push(d.polar);
  const tabs: [string, () => (Node | false)[]][] = [
    [tr('Hiển thị'), () => [
      box(tr('Ngôn ngữ (Language)'), pick('lang', tr('Hiển thị bằng'), LANGS)),
      box(tr('Màu và giao diện'), pick('theme', tr('Giao diện'), [['dark', tr('Tối')], ['light', tr('Sáng')]]), color('bg', tr('Nền bản vẽ'), true), color('cross', tr('Dấu thập'))),
      box(tr('Dấu thập'), range('cursor', tr('Kích thước', 'cỡ'), 1, 100, '%'), demo),
      box(tr('Thành phần cửa sổ'), check('ribbon', 'Ribbon'), check('side', tr('Bảng layer và thuộc tính bên phải')), check('tools', tr('Thanh công cụ bên trái')), check('grid', tr('Lưới nền (F7)')), check('lw', tr('Hiện bề dày nét')), check('fieldBack', tr('Nền xám dưới chữ của trường (không in ra)')), num('lockFade', tr('Làm mờ layer khóa'), tr('% (tối đa 90), 0 hoặc âm là tắt')), check('gpu', tr('Tăng tốc bằng card đồ họa')))]],
    [tr('Mở và lưu'), () => [
      box(tr('Định dạng khi lưu'), pick('saveAs', tr('Bản vẽ mới'), [['dxf', tr('DXF (lưu tức thì)')], ['dwg', tr('DWG (mất vài giây)')]]), pick('dwgVer', tr('Đời DWG'), DWG_VERS.map(v => [v, `AutoCAD ${v}${v === '2018' ? tr(' trở lên') : ''}`])), el('p', { className: 'hint' }, tr('Ghi DWG cần ODA File Converter (miễn phí) trên máy. Chọn đời thấp hơn nếu người nhận dùng AutoCAD cũ.'))),
      o.desktop && box(tr('Nhấp đúp để mở'), el('div', {}, el('button', { type: 'button', onclick: () => void o.defaultApps?.() }, tr('Ứng dụng mặc định của Windows...'))), el('p', { className: 'hint' }, tr('Hoặc bấm chuột phải vào một file DWG, DXF ngoài Windows, chọn Open with, Choose another app, HeronCAD rồi tích Always.'))),
      box(tr('An toàn dữ liệu'), num('saveMin', tr('Tự lưu sau mỗi'), tr('phút, 0 là tắt')), check('backup', tr('Giữ bản trước đó thành file .bak khi lưu')), el('p', { className: 'hint' }, o.desktop ? tr('Bản tự lưu nằm riêng, không ghi đè file của bạn. Nếu HeronCAD bị tắt đột ngột, lần mở sau sẽ hỏi khôi phục.') : tr('Tự lưu và file .bak chỉ hoạt động trên bản desktop.')))]],
    [tr('Thao tác'), () => [
      box(tr('Chuột phải khi không có lệnh'), pick('rclick', tr('Tác dụng'), [['enter', tr('Lặp lại lệnh trước (như Enter)')], ['menu', tr('Mở menu nhanh')]]), el('p', { className: 'hint' }, tr('Đang chọn đối tượng thì luôn mở menu nhanh. Trong lệnh, chuột phải là Enter; Shift + chuột phải chọn kiểu bắt.'))),
      box(tr('Con lăn chuột'), range('wheel', tr('Tốc độ phóng to'), 3, 100), check('wheelFlip', tr('Đảo chiều lăn'))), box(tr('Bấm đúp'), check('dblEdit', tr('Bấm đúp vào đối tượng để sửa')))]],
    [tr('Vẽ chính xác'), () => [
      box(tr('Bắt điểm'), check('osnap', tr('Bật bắt điểm (F3)')), check('tip', tr('Hiện tên kiểu bắt')), range('mark', tr('Cỡ ký hiệu'), 3, 14, ' px'), range('aper', tr('Vùng bắt'), 5, 30, ' px'), demo,
        el('div', {}, el('button', { type: 'button', onclick: () => o.snapModes(() => { const n = o.get(); Object.assign(d, { osnap: n.osnap, tip: n.tip, aper: n.aper, mark: n.mark }); show(lastTab); }) }, tr('Chọn kiểu bắt điểm...')))),
      box(tr('Dò góc và lưới'), check('polarOn', tr('Dò góc (F10)'), () => { if (d.polarOn) { d.ortho = false; show(lastTab); } }), pick('polar', tr('Bước góc'), anglePicks.map(a => [a, `${a}°`])), check('otrack', tr('Dò từ điểm bắt (F11)'), undefined, tr('Dừng con trỏ trên một điểm bắt tới khi hiện dấu cộng, rồi đi ngang, đứng hoặc theo góc dò từ điểm đó')), check('ortho', tr('Vuông góc (F8)'), () => { if (d.ortho) { d.polarOn = false; show(lastTab); } }), check('gsnap', tr('Bắt vào lưới (F9)')), num('snapStep', tr('Bước bắt lưới'), tr('0 là theo lưới đang hiện')), check('dyn', tr('Ô nhập số cạnh con trỏ (F12)')))]],
    [tr('Chọn đối tượng'), () => [
      box(tr('Ô chọn'), range('pickbox', tr('Kích thước', 'cỡ'), 2, 20, ' px'), demo, check('badge', tr('Hiện ký hiệu lệnh cạnh con trỏ (cọ của MA, dấu xóa của E...)')), check('hover', tr('Làm sáng đối tượng dưới con trỏ'))),
      box(tr('Cách chọn'), pick('selCycle', tr('Đối tượng chồng nhau (Ctrl+W)'), [[0, tr('Tắt')], [1, tr('Báo hiệu cạnh con trỏ')], [2, tr('Hiện danh sách khi bấm')]]), check('pickAdd', tr('Bấm thêm vào phần đang chọn, Shift để bỏ ra')), el('p', { className: 'hint' }, tr('Tắt đi thì bấm là chọn mới, Shift để thêm.'))),
      box(tr('Điểm nắm'), check('grips', tr('Hiện điểm nắm')), range('grip', tr('Kích thước', 'cỡ'), 2, 12, ' px'), num('gripMax', tr('Không hiện khi chọn quá'), tr('đối tượng')))]],
    [tr('Chữ và kích thước'), () => [
      box(tr('Giá trị mặc định khi vẽ'), num('textH', tr('Chiều cao chữ'), 'TEXTSIZE'), num('dimH', tr('Chiều cao chữ kích thước'), 'DIMTXT'), num('dimDec', tr('Số chữ số thập phân'), 'DIMDEC'), num('dimCen', tr('Cỡ dấu tâm'), tr('DIMCEN, số âm để kéo dài đường tâm'))),
      box(tr('Bản vẽ này'), num('ltscale', tr('Tỷ lệ kiểu nét'), 'LTSCALE'))]],
    ['AI', () => [
      box(tr('Trợ lý AI (MCP)'), check('mcp', tr('Cho trợ lý AI trên máy này đọc và sửa bản vẽ')), pick('ai', tr('Khung chat dùng'), [['claude', 'Claude Code'], ['codex', 'Codex']]), el('p', { className: 'hint' }, tr('Claude, Codex và các trợ lý hỗ trợ MCP có thể đọc, vẽ, sửa và lưu bản vẽ đang mở. Kết nối chỉ trong máy này, mỗi thay đổi lùi được bằng Ctrl+Z. Ứng dụng khác: xem mục MCP trong README.'))),
      o.desktop && connect()]],
  ];
  const body = el('div', { className: 'opt-body', role: 'tabpanel' });
  const heads = tabs.map(([n], i) => el('button', { type: 'button', role: 'tab', onclick: () => show(i) }, n));
  function show(i: number) { lastTab = i; heads.forEach((b, k) => { b.ariaSelected = String(k === i); b.tabIndex = k === i ? 0 : -1; }); body.replaceChildren(...tabs[i][1]().filter(n => n !== false)); preview(); }
  function preview() {
    const c = demo.getContext('2d')!, t = canvasTheme(d.theme, d.bg), n = tabs[lastTab][0]; c.setTransform(2, 0, 0, 2, 0, 0); c.fillStyle = t.bg; c.fillRect(0, 0, 220, 110);
    const cur = { x: 110, y: 55, arm: d.cursor * 2.2, half: d.pickbox, ink: d.cross || t.ink, bg: t.bg };
    if (n === tr('Vẽ chính xác')) { c.strokeStyle = t.ink; c.beginPath(); c.moveTo(20, 95); c.lineTo(110, 55); c.lineTo(200, 95); c.stroke(); c.setLineDash([3, 3]); c.beginPath(); c.arc(110, 55, d.aper, 0, 7); c.stroke(); c.setLineDash([]); c.strokeStyle = t.acc; c.lineWidth = 2; glyph(c, 'end', 110, 55, d.mark); c.lineWidth = 1; }
    else if (n === tr('Chọn đối tượng')) drawCursor(c, { ...cur, cross: false, box: true, badge: d.badge ? 'brush' : undefined });
    else drawCursor(c, { ...cur, cross: true, box: true });
  }
  const dlg = el('dialog', { className: 'options' }, el('h2', {}, tr('Cấu hình')), el('div', { className: 'opt-tabs', role: 'tablist', onkeydown: e => { const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (k) { show((lastTab + k + tabs.length) % tabs.length); heads[lastTab].focus(); e.preventDefault(); } } }, ...heads), body,
    el('form', { method: 'dialog' }, el('button', { type: 'button', className: 'left', onclick: () => { d = { ...d, ...BASE } as Draft; apply.disabled = false; show(lastTab); } }, tr('Khôi phục mặc định')), el('button', { value: '' }, tr('Hủy')), apply, el('button', { value: 'ok', className: 'main' }, tr('Đồng ý'))));
  dlg.onclose = () => { dlg.remove(); if (dlg.returnValue === 'ok' && !apply.disabled) o.put(d); };
  document.body.append(dlg); show(lastTab); dlg.showModal(); heads[lastTab].focus();
}
