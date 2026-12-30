/** Xuống dòng phải còn sau khi lưu; mũi tên và chữ kích thước xếp như AutoCAD. */
import { expect, it } from 'vitest';
import { MORE3 } from '../src/core/commands3';
import { COMMANDS } from '../src/core/commands';
import { CMDLINE } from '../src/core/cmdline';
import { dimGeo } from '../src/core/dimgeo';
import { METRIC } from '../src/core/dimstyle';
import { Doc } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import type { DimS, InsertS, TextS } from '../src/core/entities';
import { pt } from '../src/core/geom';
import { Runner } from '../src/core/runner';
import { decodeTol, encodeTol, tolBlock, tolDef } from '../src/core/tol';

const TWO = '{\\Fgdt;f}%%v0.02%%v%%vA%%v%%v^J{\\Fgdt;b}%%v0.03%%v%%vB%%v%%v';
const frame = (d: Doc) => (d.list()[0] as InsertS).def, raw = (s: string) => s.replace(/\r/g, '').split('AcDbFcf')[1].match(/\n\s*1\n(.*)\n/)![1];
it('keeps both rows of a tolerance frame, drawn here or read from a file', () => {
  const d = new Doc(), def = tolBlock(d, encodeTol(decodeTol(TWO)), 3.5); d.add({ type: 'insert', def, p: pt(1, 2), sx: 1, sy: 1, rot: 0 });
  const a = writeDxf(d); expect(raw(a)).toBe(TWO); const r = readDxf(a).doc, rows = decodeTol(frame(r).tol!.s); expect(rows.map(x => [x.sym, x.cells[0].v, x.cells[2].v])).toEqual([['f', '0.02', 'A'], ['b', '0.03', 'B']]);
  expect(raw(writeDxf(r))).toBe(TWO); const old = readDxf(a.replace('^J', '^ J')).doc; expect(raw(writeDxf(old))).toBe(TWO); // file lưu bằng bản cũ
});
it('sizes tolerance symbols like AutoCAD', () => {
  const w = (s: string) => Math.max(...tolDef('T', s, 4).ents.flatMap(e => (e.type === 'poly' && e.closed ? e.v.map(v => v.x) : [])));
  expect(w('{\\Fgdt;j}')).toBeCloseTo(10); expect(w('{\\Fgdt;f}')).toBeCloseTo(9.8, 1); expect(w('{\\Fgdt;b}')).toBeCloseTo(12, 1);
  const c = tolDef('T', '%%v0.1{\\Fgdt;m}', 4).ents.find(e => e.type === 'circle')!; expect(c.type === 'circle' && c.r).toBeCloseTo(2.985, 2);
});
it('judges text above the line and arrows separately', () => {
  const at = (x: number, o: object = {}) => dimGeo({ type: 'dim', kind: 'linear', p1: pt(0, 0), p2: pt(x, 0), p3: pt(0, 30), rot: 0, h: 4, text: 'AB', ds: { ...METRIC, txt: 4 }, ov: { tad: 1, tih: 0, toh: 0, gap: 1, asz: 3, atfit: 3, ...o } } as never as DimS);
  const W = (() => { const g = at(100, { gap: -1 }); const xs = g.deco.flatMap(([a, b]) => [a.x, b.x]); return Math.max(...xs) - Math.min(...xs); })(), tail = (g: ReturnType<typeof at>) => g.tris[0][1].x, xs = (g: ReturnType<typeof at>) => g.segs.slice(g.ne).flatMap(([a, b]) => [a.x, b.x]);
  const l = Math.max(W, 8) + 0.5, g = at(l); expect(l).toBeLessThan(W + 6); expect(g.at.x).toBeCloseTo(l / 2); expect(tail(g)).toBeCloseTo(3); // cả hai nằm trong
  const cutBy = at(l, { tad: 0 }); expect(cutBy.at.x < l).toBe(tail(cutBy) < 0); // chữ cắt đường kích thước thì chỉ một thứ ở trong
  for (const [o, a] of [[{ text: '' }, 3], [{ blk: '_ARCHTICK' }, 3], [{ tsz: 2 }, 4]] as [object, number][]) { const s = at(W - 1, { asz: 3, ...o }), end = Math.max(...xs(s)); if (W - 1 < 8 && a === 3 && 'text' in o) continue; expect(end).toBeCloseTo(W - 1 + a + W); expect(s.at.x).toBeCloseTo(W - 1 + a + W / 2); }
  const t = at(100, { tsz: 2 }).deco[0]; expect(Math.abs(t[1].x - t[0].x)).toBeCloseTo(4); expect(xs(at(Math.max(W, 1) + 0.2, { blk: '_DOTSMALL', gap: 1 })).every(x => x > -1e-9 && x < W + 0.3)).toBe(true);
});
it('turns a block and a text frame from their own point', () => {
  const h = new Runner(new Doc()); h.register([...COMMANDS, ...MORE3, ...CMDLINE]); h.doc.defineBlock({ name: 'B', base: pt(0, 0), ents: [] }); h.log = () => {};
  h.start('-INSERT'); ['B', '10,10', '1', '1', '10,60'].forEach(s => h.submit(s)); expect((h.doc.list()[0] as InsertS).rot).toBeCloseTo(Math.PI / 2);
  h.start('-MTEXT'); ['5,5', 'R', '25,25', '50,-10', 'abc', '', ''].forEach(s => h.submit(s)); expect((h.doc.list()[1] as TextS).rot).toBeCloseTo(Math.PI / 4);
});
it('keeps the wider of text and arrows inside when the text breaks the dimension line', () => {
  const at = (x: number, s: string) => { const g = dimGeo({ type: 'dim', kind: 'linear', p1: pt(0, 0), p2: pt(x, 0), p3: pt(0, 30), rot: 0, h: 4, text: s, ds: { ...METRIC, txt: 4 }, ov: { tad: 0, tih: 0, toh: 0, asz: 3, gap: 1, atfit: 3 } } as unknown as DimS), c = g.tris[0].reduce((a, p) => a + p.x, 0) / 3; return [g.at.x > 0 && g.at.x < x, c > 0 && c < x, g.at.x]; };
  const size = (s: string) => 2 * ((at(0.5, s)[2] as number) - 6.5), w = size('I'), wide = size('WWWWWW'); // bề rộng chữ kèm hai khe hở, đo khi chữ nằm ngoài
  expect(w).toBeLessThan(8); expect(at(8, 'I').slice(0, 2)).toEqual([true, false]); expect(at(8.01, 'I').slice(0, 2)).toEqual([false, true]); expect(at(w + 7.9, 'I').slice(0, 2)).toEqual([false, true]); expect(at(w + 8.1, 'I').slice(0, 2)).toEqual([true, true]);
  expect(wide).toBeGreaterThan(8); expect(at(wide - 0.1, 'WWWWWW').slice(0, 2)).toEqual([false, true]); expect(at(wide + 0.1, 'WWWWWW').slice(0, 2)).toEqual([true, false]); expect(at(wide + 8.1, 'WWWWWW').slice(0, 2)).toEqual([true, true]);
});
