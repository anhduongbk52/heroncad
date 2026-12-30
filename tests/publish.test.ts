import { expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { line } from '../src/core/entities';
import { pt } from '../src/core/geom';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { imageLimit, pageOf, pagesOf, pdfNames, withDpi } from '../src/core/publish';

function two() { const d = new Doc(), h = new Runner(d); h.register(COMMANDS); d.add(line(pt(0, 0), pt(300, 100))); d.addLayout('To 2', { w: 594, h: 420 }); for (const l of d.layouts) h.go(l.id); return { d, h }; }
it('danh sách trang: layout đã dùng, Model; đúng khổ từng trang; không đổi tab đang mở', () => {
  const { d } = two(), tab = d.tab, l = pagesOf(d); expect(l.map(p => [p.label, p.size, p.on])).toEqual([['Layout1', 'A3', true], ['To 2', 'A2', true], ['Model', '', false]]); expect(d.tab).toBe(tab);
  expect(l.map(p => { const g = pageOf(d, p.ref, true, 'A4'); return [g.w, g.h]; })).toEqual([[420, 297], [594, 420], [297, 210]]); expect(d.tab).toBe(tab);
  expect(pagesOf(new Doc())).toEqual([]); expect(() => pageOf(new Doc(), { kind: 'model' }, true)).toThrow('không có gì'); expect(() => pageOf(d, { kind: 'layout', id: 99 }, true)).toThrow();
  const one = new Doc(); one.add(line(pt(0, 0), pt(1, 1))); expect(pagesOf(one).map(p => [p.label, p.on])).toEqual([['Model', true]]);
});
it('tên PDF không trùng, không có ký tự cấm', () => {
  expect(pdfNames([{ file: 'a.dwg', page: 'T/1' }, { file: 'A.dxf', page: 't:1' }, { file: '..', page: '' }], ['a - t_1 (2).pdf'])).toEqual(['a - T_1.pdf', 'A - t_1 (3).pdf', '_ - _.pdf']);
});
it('cỡ ảnh: chặn trước giới hạn, ghi dpi vào PNG và JPG', () => {
  expect(imageLimit(3000, 2000)).toBeNull(); expect(imageLimit(20000, 10)).toBeTruthy(); expect(imageLimit(16000, 16000)).toBeTruthy(); expect(imageLimit(NaN, 5)).toBeTruthy(); expect(imageLimit(0, 5)).toBeTruthy();
  const png = new Uint8Array(60); png.set([0x89, 0x50]); const o = withDpi(png, 254), v = new DataView(o.buffer); expect(o.length).toBe(81); expect(String.fromCharCode(...o.slice(37, 41))).toBe('pHYs'); expect(v.getUint32(41)).toBe(10000);
  const j = withDpi(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]), 300); expect([...j.slice(13, 18)]).toEqual([1, 1, 44, 1, 44]);
});
