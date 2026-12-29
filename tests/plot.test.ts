import { expect, it } from 'vitest';
import { Doc, mkLayer } from '../src/core/doc';
import { poly } from '../src/core/entities';
import { pt } from '../src/core/geom';
import { PlotOpts, plot, scaleText } from '../src/core/plot';

const o: PlotOpts = { paper: 'A4', landscape: true, margin: 10, window: null, scale: null, mono: true };
const doc = () => { const d = new Doc(); d.add(poly([pt(100, 100), pt(200, 100), pt(200, 150), pt(100, 150)], true)); return d; };
it('đúng tỷ lệ và canh giữa giấy', () => {
  const p = plot(doc(), { ...o, scale: 1 })!;
  expect([p.w, p.h, p.clipped]).toEqual([297, 210, false]);
  expect(p.svg).toContain('d="M98.5 130L198.5 130L198.5 80L98.5 80L98.5 130Z"');
});
it('vừa khổ giấy, báo khi bị cắt', () => {
  expect(plot(doc(), o)!.scale).toBeCloseTo(2.77); expect(plot(doc(), { ...o, scale: 5 })!.clipped).toBe(true);
  expect(plot(doc(), { ...o, landscape: false })!.scale).toBeCloseTo(1.9); expect(plot(new Doc(), o)).toBeNull();
});
it('khung chọn bỏ đối tượng bên ngoài, layer ẩn không in', () => {
  const d = doc(); d.addLayer({ ...mkLayer('An'), visible: false }); d.add({ type: 'circle', c: pt(150, 125), r: 5 }, { layer: 'An' });
  d.add({ type: 'text', p: pt(0, 0), h: 5, rot: 0, s: 'xa', ha: 0, va: 0 });
  const p = plot(d, { ...o, window: { x0: 90, y0: 90, x1: 210, y1: 160 } })!;
  expect(p.svg).not.toContain('xa'); expect(p.svg).not.toContain('A'+'5 5');
});
it('màu, bề dày nét và ký tự đặc biệt', () => {
  const d = new Doc(); d.updateLayer('0', { lw: 50, color: 1, ltype: 'DASHED' });
  d.add(poly([pt(0, 0), pt(100, 0)])); d.add({ type: 'text', p: pt(0, 9), h: 5, rot: 0, s: '<Bản & vẽ>', ha: 0, va: 0 });
  const p = plot(d, { ...o, mono: false, scale: 0.5 })!;
  expect(p.svg).toContain('stroke="#ff0000" stroke-width="0.5" stroke-dasharray="6 3"'); expect(p.svg).toContain('&#60;Bản &#38; vẽ&#62;');
});
it('ghi tỷ lệ', () => expect([0.1, 2, 1 / 15, 2.77].map(scaleText)).toEqual(['1:10', '2:1', '1:15', '2.77:1']));
