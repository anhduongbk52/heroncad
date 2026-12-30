/** Xuất bản vẽ thành ảnh JPG hoặc PNG. */
import { tr } from '../core/lang';
import type { Box } from '../core/geom';
import type { Doc } from '../core/doc';
import { Plot, plot, plotLayout } from '../core/plot';
import { imageLimit, withDpi } from '../core/publish';
import { boundsOf } from '../core/ops';
import { paperName } from '../core/vport';
import { InkKey, NONE, inkFor, inkOptions } from './ctb';
import { stem } from '../core/refs';
import { el } from './dom';
import { autosave } from './files';
import { donePlot, preparePlot } from './images';

export type ImgKind = 'png' | 'jpg';
/** Bề rộng trang quy ước cho hình lấy từ Model, mm: để nét dày vừa mắt dù ảnh to hay nhỏ. */
const PAGE_MM = 420;
const mem = { area: 'all', width: 3000, dpi: 200, bg: 'white', style: NONE as InkKey, picked: null as Box | null };
export const setImageWindow = (b: Box) => { mem.picked = b; mem.area = 'window'; };

/** Vẽ trang ra điểm ảnh. bg trống: nền trong suốt. */
async function raster(p: Plot, w: number, h: number, kind: ImgKind, bg: string | null): Promise<Uint8Array> {
  const img = new Image(), no = () => new Error(tr('máy không đủ bộ nhớ cho ảnh cỡ này, hãy giảm độ phân giải'));
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(no()); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(p.svg); });
  const c = el('canvas', { width: w, height: h }), g = c.getContext('2d'); if (!g) throw no();
  try {
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); } g.drawImage(img, 0, 0, w, h);
    // Canvas hỏng vì thiếu bộ nhớ không báo lỗi mà chỉ trống: thử một điểm ở góc xa
    const old = g.getImageData(w - 1, h - 1, 1, 1); g.fillStyle = '#123456'; g.fillRect(w - 1, h - 1, 1, 1); if (g.getImageData(w - 1, h - 1, 1, 1).data[1] !== 0x34) throw no(); g.putImageData(old, w - 1, h - 1);
    const b = await new Promise<Blob | null>(r => c.toBlob(r, kind === 'png' ? 'image/png' : 'image/jpeg', 0.92)); if (!b?.size) throw no(); return new Uint8Array(await b.arrayBuffer());
  } finally { c.width = c.height = 0; }
}

export function imageDialog(doc: Doc, kind: ImgKind, view: Box, screen: string, name: string, pickWindow: () => void, log: (s: string, err?: boolean) => void) {
  const sheets = doc.layouts.filter(l => !l.fresh || l.id === doc.tab), home = doc.tab, areas: [string, string][] = [...(home ? [] : [['all', tr('Toàn bộ bản vẽ')], ['view', tr('Khung nhìn hiện tại')], ...(mem.picked ? [['window', tr('Khung đã chọn')]] : [])] as [string, string][]), ...sheets.map((l): [string, string] => [`layout:${l.id}`, `${l.name} (${paperName(l)})`])];
  if (home) mem.area = `layout:${home}`; else if (!areas.some(([k]) => k === mem.area) || mem.area.startsWith('layout')) mem.area = 'all'; if (kind === 'jpg' && mem.bg === 'none') mem.bg = 'white';
  let busy = false; const sel = (l: [string, string][], v: string, set: (v: string) => void) => { const s = el('select', { onchange: () => { set(s.value); void show(); } }, ...l.map(([k, t]) => el('option', { value: k }, t))); s.value = v; return s; }, row = (t: string, c: HTMLElement) => el('label', {}, el('span', {}, t), c);
  const lay = () => sheets.find(l => `layout:${l.id}` === mem.area), box = (): Box | null => (mem.area === 'view' ? view : mem.area === 'window' ? mem.picked : boundsOf(doc.visible()));
  const size = (): { w: number; h: number; mm: [number, number]; dpi: number } | null => {
    const l = lay(); if (l) { const k = mem.dpi / 25.4; return { w: Math.round(l.w * k), h: Math.round(l.h * k), mm: [l.w, l.h], dpi: mem.dpi }; }
    const b = box(); if (!b) return null; const bw = b.x1 - b.x0, bh = b.y1 - b.y0, m = mem.area === 'all' ? Math.max(bw, bh) * 0.02 : 0, r = Math.min(200, Math.max(0.005, (bh + m || 1) / (bw + m || 1))), long = Math.max(1, r), mm: [number, number] = [PAGE_MM / long, (PAGE_MM / long) * r];
    return { w: Math.round(mem.width), h: Math.max(1, Math.round(mem.width * r)), mm, dpi: (mem.width / mm[0]) * 25.4 };
  };
  const dark = () => mem.bg === 'screen', page = (): Plot | null => { const s = size(), l = lay(), ink = dark() ? false : inkFor(mem.style).ink, bg = dark() ? screen : '#ffffff'; if (!s) return null; return l ? plotLayout(doc, l, ink, bg) : plot(doc, { paper: 'A4', landscape: true, margin: mem.area === 'all' ? s.mm[0] * 0.01 : 0, size: s.mm, window: mem.area === 'all' ? null : box(), scale: null, mono: false, ink, bg }); };
  const width = el('input', { type: 'number', min: '16', step: '1', value: String(mem.width), oninput: () => { mem.width = width.valueAsNumber; void show(); } }), dpi = sel([72, 96, 150, 200, 300, 400, 600].map(v => [String(v), String(v)]), String(mem.dpi), v => (mem.dpi = +v)), wRow = row(tr('Bề ngang (điểm ảnh)'), width), dRow = row(tr('Độ phân giải (dpi)'), dpi), ink = row(tr('Kiểu nét in'), sel(inkOptions(), mem.style, v => (mem.style = v)));
  const preview = el('div', { className: 'plot-page' }), info = el('p', { className: 'plot-info', role: 'status' }), go = el('button', { type: 'button', className: 'main', onclick: () => { void run(); } }, tr('Xuất ảnh...'));
  const d: HTMLDialogElement = el('dialog', { className: 'plot' }, el('h2', {}, kind === 'png' ? tr('Xuất PNG') : tr('Xuất JPG')), el('div', { className: 'plot-body' }, el('div', { className: 'plot-form' }, row(tr('Vùng xuất'), sel(areas, mem.area, v => (mem.area = v))), home ? null : el('button', { type: 'button', className: 'pick', onclick: () => { d.close(); pickWindow(); } }, tr('Chọn khung trên bản vẽ...')), wRow, dRow,
    row(tr('Nền'), sel([['white', tr('Trắng')], ['screen', tr('Như màn hình')], ...(kind === 'png' ? [['none', tr('Trong suốt')] as [string, string]] : [])], mem.bg, v => (mem.bg = v))), ink), el('div', { className: 'plot-preview' }, preview, info)), el('div', { className: 'acts' }, el('button', { type: 'button', onclick: () => d.close() }, tr('Đóng')), go));
  function show() {
    const s = size(), p = s && Number.isFinite(mem.width) ? page() : null, why = !s || !p ? tr('Bản vẽ chưa có đối tượng nào để xuất.') : imageLimit(s.w, s.h); wRow.hidden = !!lay(); dRow.hidden = !lay(); ink.hidden = dark(); go.disabled = busy || !!why; info.classList.toggle('warn', !!why); info.textContent = why ?? tr`${s!.w} × ${s!.h} điểm ảnh`;
    if (!p) { preview.replaceChildren(); return; } const f = Math.min(500 / p.w, 420 / p.h), img = el('img', { alt: tr('Xem trước ảnh'), src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(p.svg) }); img.width = Math.max(1, Math.round(p.w * f)); img.height = Math.max(1, Math.round(p.h * f)); img.style.background = dark() ? screen : mem.bg === 'none' ? 'repeating-conic-gradient(#c8c8c8 0 25%, #fff 0 50%) 0 0 / 16px 16px' : '#fff'; preview.replaceChildren(img);
  }
  async function run() {
    const s = size(); if (!s || busy || imageLimit(s.w, s.h)) return; busy = true; go.disabled = true; const im = doc.images(true), file = `${stem(name)}${lay() ? ` - ${lay()!.name}` : ''}.${kind}`.replace(/[<>:"/\\|?*]/g, '_');
    try {
      const to = autosave ? await autosave.imageTo(file) : file; if (to) {
        info.textContent = tr('Đang xuất ảnh...'); await new Promise(r => setTimeout(r, 40)); if (im.length) await preparePlot(im, true);
        const data = withDpi(await raster(page()!, s.w, s.h, kind, mem.bg === 'none' ? null : dark() ? screen : '#ffffff'), s.dpi); let n = file;
        if (autosave) n = await autosave.imageWrite({ to, data }); else { const a = el('a', { href: URL.createObjectURL(new Blob([data as BlobPart])), download: file }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }
        log(tr`Đã xuất ${n}, ${s.w} × ${s.h} điểm ảnh.`); d.close(); return;
      }
    } catch (e) { const m = tr`Không xuất được ảnh: ${String((e as Error).message).replace(/^Error invoking remote method '[^']*': (Error: )?/, '')}`; busy = false; show(); info.textContent = m; info.classList.add('warn'); log(m, true); return; } finally { if (im.length) donePlot(); }
    busy = false; show();
  }
  d.onclose = () => d.remove(); document.body.append(d); show(); d.showModal(); const im = doc.images(true); if (im.length) void preparePlot(im, false).then(() => { if (d.open && !busy) show(); });
}
