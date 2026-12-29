/** Hộp thoại khung bản vẽ và khung tên. */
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
  const who = (tag: string, label: string) => { inputs.get(`NGAY_${tag}`)!.placeholder = 'Ngày'; inputs.get(`NGAY_${tag}`)!.ariaLabel = `Ngày (${label.toLowerCase()})`; return el('div', { className: 'who' }, field(tag), inputs.get(`NGAY_${tag}`)!); };
  const go = (at: boolean) => {
    const out: Record<string, string> = { ...vals };
    for (const [t, i] of inputs) out[t] = i.value.trim();
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(KEEP.map(t => [t, out[t]])))); } catch { /* không lưu được thì bỏ qua */ }
    if (!was) Object.assign(mem, { paper: o.paper, landscape: o.landscape });
    d.close(); run({ ...o, vals: out, pick: at, ...(was && { edit: sel!.id }) });
  };
  const d = el('dialog', { className: 'plot frame' }, el('h2', {}, was ? 'Sửa khung tên' : 'Khung bản vẽ và khung tên'), el('div', { className: 'plot-body' },
    el('div', { className: 'plot-form' },
      pick('Khổ giấy', Object.entries(PAPERS).map(([k, [w, x]]) => [k, `${k} (${w} × ${x})`]), o.paper, v => (o.paper = v)), pick('Hướng giấy', [['1', 'Ngang'], ['', 'Đứng']], o.landscape ? '1' : '', v => (o.landscape = !!v)),
      pick('Tỷ lệ', [['fit', 'Vừa bản vẽ'], ...scales], cur, v => (o.scale = v === 'fit' ? null : +v)), info),
    el('div', { className: 'plot-form' }, field('TEN_BAN_VE'), field('TEN_BAN_VE_2'), field('SO_BAN_VE'), field('CONG_TY'),
      el('div', { className: 'pair' }, field('VAT_LIEU'), field('KHOI_LUONG'), field('LAN_SUA'), field('TO_SO')), who('THIET_KE', 'Thiết kế'), who('VE', 'Vẽ'), who('KIEM_TRA', 'Kiểm tra'), who('DUYET', 'Duyệt'))),
    el('form', { method: 'dialog' }, el('button', {}, 'Đóng'), el('button', { type: 'button', onclick: () => go(true) }, 'Chọn vị trí...'), el('button', { type: 'button', className: 'main', onclick: () => go(false) }, was ? 'Cập nhật' : 'Đặt quanh bản vẽ')));
  function update() {
    const f = fitFrame(h.doc, o.paper, o.landscape, o.scale);
    info.classList.toggle('warn', !f.fits);
    info.textContent = f.fits ? `Tỷ lệ ${scaleText(f.scale)}, tính 1 đơn vị bản vẽ = 1 mm.` : `Tỷ lệ ${scaleText(f.scale)}: bản vẽ không nằm gọn trong khung.`;
  }
  d.onclose = () => d.remove();
  document.body.append(d); update(); d.showModal(); inputs.get('TEN_BAN_VE')!.focus();
}
