/** Hộp thoại in và xuất PDF. */
import { tr } from '../core/lang';
import type { Box } from '../core/geom';
import type { Doc } from '../core/doc';
import { PAPERS, Plot, PlotOpts, SCALES, plot, plotHtml, plotLayout, scaleText } from '../core/plot';
import { framesIn, valuesOf } from '../core/frame';
import { paperName } from '../core/vport';
import { el } from './dom';
import { hasDesktop, plotOut } from './files';
import { donePlot, preparePlot } from './images';

type Area = 'layouts' | `layout:${number}` | 'all' | 'view' | 'window' | `frame:${number}`;
const mem: PlotOpts & { area: Area; picked: Box | null } = { paper: 'A4', landscape: true, margin: 10, window: null, scale: null, mono: true, area: 'all', picked: null };

export function plotDialog(doc: Doc, viewBox: Box, name: string, pickWindow: () => void, log: (s: string, err?: boolean) => void) {
  if (mem.area === 'window' && !mem.picked) mem.area = 'all';
  // Có khung bản vẽ thì in theo khung: khổ giấy, hướng và tỷ lệ lấy từ khung
  // Đang ở layout thì in cả tờ giấy đó; ở tab Model vẫn chọn được layout đã dùng
  const home = doc.tab, sheets = doc.layouts.filter(l => !l.fresh), lay = (id: number): Area => `layout:${id}`, page = () => (mem.area === 'layouts' ? sheets[0] : sheets.find(l => lay(l.id) === mem.area));
  const frames = home ? [] : framesIn(doc), key = (id: number): Area => `frame:${id}`, inUse = () => frames.find(x => key(x.e.id) === mem.area);
  if (home) mem.area = lay(home); else if (mem.area.startsWith('layout')) mem.area = 'all';
  if (!home && !inUse()) { if (frames.length && mem.area !== 'window') mem.area = key(frames[0].e.id); else if (mem.area.startsWith('frame')) mem.area = 'all'; }
  let cur: Plot | null = null, busy = false;
  const pick = (label: string, opts: [string, string][], value: string, set: (v: string) => void) => {
    const s = el('select', { onchange: () => { set(s.value); update(); } }, ...opts.map(([v, l]) => el('option', { value: v }, l)));
    s.value = value;
    return el('label', {}, el('span', {}, label), s);
  };
  const preview = el('div', { className: 'plot-page' }), info = el('p', { className: 'plot-info' });
  const custom = el('input', { placeholder: tr('ví dụ 1:15'), ariaLabel: tr('Tỷ lệ tự nhập'), value: mem.scale ? scaleText(mem.scale) : '', oninput: () => {
    const m = /^\s*(\d+(?:[.,]\d+)?)\s*[:/]\s*(\d+(?:[.,]\d+)?)\s*$/.exec(custom.value), v = m ? +m[1].replace(',', '.') / +m[2].replace(',', '.') : NaN;
    if (v > 0 && Number.isFinite(v)) { mem.scale = v; custom.setCustomValidity(''); } else custom.setCustomValidity(tr('Nhập dạng 1:15 hoặc 2:1'));
    update();
  } });
  const std = mem.scale === null ? 'fit' : String(SCALES.find(([, v]) => v === mem.scale)?.[1] ?? 'custom');
  custom.hidden = std !== 'custom';
  const margin = el('input', { type: 'number', min: '0', max: '50', step: '1', value: String(mem.margin), oninput: () => { const v = margin.valueAsNumber; if (v >= 0 && v <= 50) mem.margin = v; update(); } });
  const bPrint = el('button', { type: 'button', onclick: () => run('print') }, tr('In...'));
  const bPdf = el('button', { type: 'button', className: 'main', onclick: () => run('pdf') }, tr('Xuất PDF'));
  const paper = pick(tr('Khổ giấy'), Object.entries(PAPERS).map(([k, [w, h]]) => [k, `${k} (${w} × ${h})`]), mem.paper, v => (mem.paper = v));
  const turn = pick(tr('Hướng giấy'), [['1', tr('Ngang', 'giấy')], ['', tr('Đứng', 'giấy')]], mem.landscape ? '1' : '', v => (mem.landscape = !!v));
  const ratio = pick(tr('Tỷ lệ'), [['fit', tr('Vừa khổ giấy')], ...SCALES.map(([l, v]): [string, string] => [String(v), l]), ['custom', tr('Tự nhập...')]], std, v => {
    custom.hidden = v !== 'custom'; custom.setCustomValidity('');
    if (v === 'fit') mem.scale = null; else if (v === 'custom') { mem.scale ??= cur?.scale ?? 1; custom.value = scaleText(mem.scale); } else mem.scale = +v;
  });
  const edge = el('label', {}, el('span', {}, tr('Lề (mm)')), margin), own = [paper, turn, ratio, edge];
  const d = el('dialog', { className: 'plot' }, el('h2', {}, tr('In bản vẽ')), el('div', { className: 'plot-body' },
    el('div', { className: 'plot-form' },
      paper, turn,
      pick(tr('Vùng in'), [...sheets.map((l): [string, string] => [lay(l.id), `${l.name} (${paperName(l)})`]), ...(sheets.length > 1 ? [['layouts', tr`Mọi layout (${sheets.length} trang)`] as [string, string]] : []), ...(home ? [] : [...frames.map(({ e, f }): [string, string] => { const v = valuesOf(e); return [key(e.id), tr`Khung ${f.paper} ${f.scale}${v.SO_BAN_VE || v.TEN_BAN_VE ? ` - ${v.SO_BAN_VE || v.TEN_BAN_VE}` : ''}`]; }), ['all', tr('Toàn bộ bản vẽ')], ['view', tr('Khung nhìn hiện tại')], ...(mem.picked ? [['window', tr('Khung đã chọn')] as [string, string]] : [])] as [string, string][])], mem.area, v => (mem.area = v as Area)),
      home ? null : el('button', { type: 'button', className: 'pick', onclick: () => { d.close(); pickWindow(); } }, tr('Chọn khung trên bản vẽ...')),
      ratio, custom, edge,
      pick(tr('Màu'), [['1', tr('Đen trắng')], ['', tr('Giữ màu')]], mem.mono ? '1' : '', v => (mem.mono = !!v))),
    el('div', { className: 'plot-preview' }, preview, info)),
    el('form', { method: 'dialog' }, el('button', {}, tr('Đóng')), bPrint, ...(hasDesktop ? [bPdf] : [])));
  if (!hasDesktop) { bPrint.textContent = tr('In / lưu PDF...'); bPrint.className = 'main'; }

  const render = () => { const fr = inUse()?.f, l = page(); return l ? plotLayout(doc, l, mem.mono) : plot(doc, fr ? { ...mem, paper: fr.paper, landscape: fr.landscape, margin: 0, scale: 1 / fr.k, window: fr.box } : mem); };
  function update() {
    const fr = inUse()?.f, l = page();
    for (const c of own) c.hidden = !!fr || !!l;
    custom.hidden = !!fr || !!l || ratio.querySelector('select')!.value !== 'custom';
    mem.window = mem.area === 'all' ? null : mem.area === 'view' ? viewBox : mem.picked;
    cur = render();
    const bad = !cur || busy || !custom.validity.valid || !margin.validity.valid;
    bPrint.disabled = bPdf.disabled = bad;
    if (!cur) { preview.replaceChildren(); info.textContent = tr('Bản vẽ chưa có đối tượng nào để in.'); return; }
    // Ảnh SVG cách ly khỏi trang, và không đụng id với phần khác
    const img = el('img', { alt: tr('Xem trước trang in'), src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cur.svg) });
    const f = Math.min(500 / cur.w, 420 / cur.h);
    img.width = Math.round(cur.w * f); img.height = Math.round(cur.h * f);
    preview.replaceChildren(img);
    info.classList.toggle('warn', cur.clipped);
    info.textContent = !custom.validity.valid ? custom.validationMessage : cur.clipped ? tr`Tỷ lệ ${scaleText(cur.scale)}: bản vẽ lớn hơn vùng in, phần thừa sẽ bị cắt.` : l ? tr`${paperName(l)}, trang giấy in đúng cỡ 1:1; hình theo tỷ lệ của từng khung nhìn.` : tr`Tỷ lệ ${scaleText(cur.scale)}, tính 1 đơn vị bản vẽ = 1 mm.`;
  }
  async function run(mode: 'pdf' | 'print') {
    if (!cur || busy) return;
    busy = true; bPrint.disabled = bPdf.disabled = true; const imgs = doc.images(true);
    const title = name.replace(/\.dxf$/i, '');
    try {
      if (imgs.length) await preparePlot(imgs, true);
      const r = await plotOut({ html: plotHtml(mem.area === 'layouts' ? sheets.map(l => plotLayout(doc, l, mem.mono)) : imgs.length ? render()! : cur, title), w: cur.w, h: cur.h, name: title + '.pdf', mode });
      if (r) { log(mode === 'pdf' ? tr`Đã xuất ${r.name}, tỷ lệ ${scaleText(cur.scale)}.` : tr('Đã gửi bản vẽ tới hộp thoại in.')); d.close(); return; }
    } catch (e) { info.textContent = tr`Không in được: ${(e as Error).message}`; info.classList.add('warn'); log(info.textContent, true); } finally { if (imgs.length) donePlot(); }
    busy = false; bPrint.disabled = bPdf.disabled = false;
  }
  d.onclose = () => d.remove();
  document.body.append(d); update(); d.showModal();
  { const imgs = doc.images(true); if (imgs.length) void preparePlot(imgs, false).then(() => { if (d.open && !busy) update(); }); }
}
export function setPlotWindow(b: Box) { mem.picked = b; mem.area = 'window'; }
