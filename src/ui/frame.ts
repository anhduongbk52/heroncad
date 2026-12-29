/** Hộp thoại khung bản vẽ và khung tên. */
import { tr } from '../core/lang';
import type { Entity, InsertS, Shape } from '../core/entities';
import { FIELDS, FRAME_SCALES, FrameOpts, fitFrame, frameOf, valuesOf } from '../core/frame';
import { PAPERS, scaleText } from '../core/plot';
import type { Runner } from '../core/runner';
import { el } from './dom';

const KEY = 'vicad.frame';
/** Nhớ những ô thường lặp lại giữa các bản vẽ. */
const KEEP = ['CONG_TY', 'THIET_KE', 'VE', 'KIEM_TRA', 'DUYET'];
const mem = { paper: 'A3', landscape: true };

export function frameDialog(h: Runner, run: (o: FrameOpts) => void) {
  const sel = h.sel.size === 1 ? (h.doc.get([...h.sel][0]) as (Entity & InsertS) | undefined) : undefined, was = frameOf(sel as Shape | undefined);
  let kept: Record<string, string> = {};
  try { kept = JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { /* dùng mặc định */ }
  const vals: Record<string, string> = was ? valuesOf(sel!) : { LAN_SUA: '0', TO_SO: '1/1', ...kept };
  const o = was ? { paper: was.paper, landscape: was.landscape, scale: 1 / was.k as number | null } : { ...mem, scale: null as number | null };
  const info = el('p', { className: 'plot-info' });
  const pick = (label: string, opts: [string, string][], value: string, set: (v: string) => void) => { const s = el('select', { onchange: () => { set(s.value); update(); } }, ...opts.map(([v, l]) => el('option', { value: v }, l))); s.value = value; return el('label', {}, el('span', {}, label), s); };
  const scales = FRAME_SCALES.map(([l, v]): [string, string] => [String(v), l]), cur = o.scale === null ? 'fit' : scales.find(([v]) => Math.abs(+v / o.scale! - 1) < 1e-9)?.[0] ?? String(o.scale);
  if (o.scale !== null && !scales.some(([v]) => v === cur)) scales.unshift([cur, scaleText(o.scale)]);
  const inputs = new Map(FIELDS.filter(f => !f.auto).map(f => [f.tag, el('input', { value: vals[f.tag] ?? '' })]));
  const field = (tag: string) => el('label', {}, el('span', {}, FIELDS.find(f => f.tag === tag)!.label), inputs.get(tag)!);
  const who = (tag: string, label: string) => { inputs.get(`NGAY_${tag}`)!.placeholder = tr('Ngày'); inputs.get(`NGAY_${tag}`)!.ariaLabel = tr`Ngày (${label.toLowerCase()})`; return el('div', { className: 'who' }, field(tag), inputs.get(`NGAY_${tag}`)!); };
  const go = (at: boolean) => {
    const out: Record<string, string> = { ...vals };
    for (const [t, i] of inputs) out[t] = i.value.trim();
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(KEEP.map(t => [t, out[t]])))); } catch { /* không lưu được thì bỏ qua */ }
    if (!was) Object.assign(mem, { paper: o.paper, landscape: o.landscape });
    d.close(); run({ ...o, vals: out, pick: at, ...(was && { edit: sel!.id }) });
  };
  const d = el('dialog', { className: 'plot frame' }, el('h2', {}, was ? tr('Sửa khung tên') : tr('Khung bản vẽ và khung tên')), el('div', { className: 'plot-body' },
    el('div', { className: 'plot-form' },
      pick(tr('Khổ giấy'), Object.entries(PAPERS).map(([k, [w, x]]) => [k, `${k} (${w} × ${x})`]), o.paper, v => (o.paper = v)), pick(tr('Hướng giấy'), [['1', tr('Ngang', 'giấy')], ['', tr('Đứng', 'giấy')]], o.landscape ? '1' : '', v => (o.landscape = !!v)),
      pick(tr('Tỷ lệ'), [['fit', tr('Vừa bản vẽ')], ...scales], cur, v => (o.scale = v === 'fit' ? null : +v)), info),
    el('div', { className: 'plot-form' }, field('TEN_BAN_VE'), field('TEN_BAN_VE_2'), field('SO_BAN_VE'), field('CONG_TY'),
      el('div', { className: 'pair' }, field('VAT_LIEU'), field('KHOI_LUONG'), field('LAN_SUA'), field('TO_SO')), who('THIET_KE', tr('Thiết kế')), who('VE', tr('Vẽ', 'khung tên')), who('KIEM_TRA', tr('Kiểm tra')), who('DUYET', tr('Duyệt')))),
    el('form', { method: 'dialog' }, el('button', {}, tr('Đóng')), el('button', { type: 'button', onclick: () => go(true) }, tr('Chọn vị trí...')), el('button', { type: 'button', className: 'main', onclick: () => go(false) }, was ? tr('Cập nhật') : tr('Đặt quanh bản vẽ'))));
  function update() {
    const f = fitFrame(h.doc, o.paper, o.landscape, o.scale);
    info.classList.toggle('warn', !f.fits);
    info.textContent = f.fits ? tr`Tỷ lệ ${scaleText(f.scale)}, tính 1 đơn vị bản vẽ = 1 mm.` : tr`Tỷ lệ ${scaleText(f.scale)}: bản vẽ không nằm gọn trong khung.`;
  }
  d.onclose = () => d.remove();
  document.body.append(d); update(); d.showModal(); inputs.get('TEN_BAN_VE')!.focus();
}
