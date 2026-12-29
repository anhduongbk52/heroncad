import { expect, it } from 'vitest';
import { readDxf, writeDxf } from '../src/core/dxf';
import { Doc } from '../src/core/doc';
import { faceOf } from '../src/core/style';
import { DimS, Shape, TextS, dimGeo } from '../src/core/entities';
import { plot } from '../src/core/plot';
import { pt } from '../src/core/geom';

const L = (...x: (string | number)[]) => x.join('\n');
const src = L(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1032', 9, '$TEXTSTYLE', 7, 'Ghi chú', 0, 'ENDSEC', 0, 'SECTION', 2, 'TABLES',
  0, 'STYLE', 5, 'A1', 2, 'Standard', 70, 0, 40, 0, 41, 1, 50, 0, 3, 'txt', 4, '',
  0, 'STYLE', 5, 'A2', 2, 'Ghi chú', 70, 0, 40, 0, 41, 0.8, 50, 15, 3, 'tcvn.ttf', 4, '', 1001, 'AcadAnnotative', 1000, 'AnnotativeData', 1001, 'ACAD', 1000, 'TCVN 7284', 1071, 33554466,
  0, 'STYLE', 5, 'A3', 2, 'Chưa dùng', 70, 0, 40, 2.5, 41, 1, 50, 0, 3, 'romans.shx', 4, 'gbcbig.shx',
  0, 'DIMSTYLE', 105, 'B1', 2, 'KT', 140, 3, 271, 1, 340, 'A2', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES',
  0, 'TEXT', 8, 0, 10, 0, 20, 0, 40, 5, 1, 'Mặt đứng', 7, 'GHI CHÚ', 41, 0.7, 51, 10,
  0, 'TEXT', 8, 0, 10, 0, 20, 9, 40, 5, 1, 'txt',
  0, 'MTEXT', 8, 0, 10, 0, 20, 30, 40, 5, 71, 1, 7, 'Ghi chú', 1, '{\\fTimes New Roman|b1|i0|c163|p18;\\W0.9;Một\\PHai}',
  0, 'MTEXT', 8, 0, 10, 0, 20, 60, 40, 5, 71, 1, 1, 'a {\\fArial|b0|i0;b}',
  0, 'DIMENSION', 8, 0, 3, 'KT', 70, 0, 10, 0, 20, -10, 13, 0, 23, 0, 14, 50, 24, 0, 0, 'ENDSEC', 0, 'EOF', '');
it('giữ kiểu chữ, font riêng của MTEXT và kiểu chưa dùng', () => {
  const a = readDxf(src), b = readDxf(writeDxf(a.doc));
  expect(a.converted).toEqual({ 'MTEXT nhiều font → một font': 1 }); expect(b.converted).toEqual({}); expect(b.skipped).toEqual({});
  expect(b.doc.styles).toEqual(a.doc.styles); expect(b.doc.textStyle.name).toBe('Ghi chú'); expect(b.doc.styles.map(s => s.font)).toEqual(['txt', 'tcvn.ttf', 'romans.shx']);
  const t = (d: Doc) => d.list().filter(e => e.type === 'text') as unknown as TextS[], [x, y, z] = t(b.doc);
  expect(t(b.doc).map(e => [e.st?.name, e.wf, e.ob, e.ff])).toEqual(t(a.doc).map(e => [e.st?.name, e.wf, e.ob, e.ff]));
  expect([x.st!.name, x.wf, x.ob]).toEqual(['Ghi chú', 0.7, 10]); expect(faceOf(x)).toMatchObject({ family: 'TCVN 7284', bold: true }); expect(y.st!.font).toBe('txt');
  expect(z).toMatchObject({ ff: '\\fTimes New Roman|b1|i0|c163|p18;', wf: 0.9, ob: 15, s: 'Một\nHai' }); expect(faceOf(z)).toMatchObject({ family: 'Times New Roman', bold: true });
  const d = b.doc.list().find(e => e.type === 'dim') as unknown as DimS; expect(d.st!.name).toBe('Ghi chú'); expect(dimGeo(d).text.wf).toBe(0.8);
  const svg = plot(b.doc, { paper: 'A4', landscape: true, margin: 10, window: null, scale: null, mono: true } as never)!.svg; expect(svg).toContain("'TCVN 7284'"); expect(svg).toContain('matrix(0.7');
});
it('chữ mới dùng kiểu hiện hành; dán sang bản vẽ khác mang theo kiểu', () => {
  const a = readDxf(src).doc, id = a.add({ type: 'text', p: pt(0, 0), h: 1, rot: 0, s: 'x', ha: 0, va: 0 }); void id;
  expect(a.list().at(-1)).toMatchObject({ wf: 0.8, ob: 15, st: { name: 'Ghi chú' } });
  const n = new Doc(); for (const e of a.list()) n.add(e as Shape);
  expect(n.styles.map(s => s.name)).toEqual(['Standard', 'Ghi chú']); expect(readDxf(writeDxf(n)).doc.list()).toHaveLength(6);
});
it('ghi đủ các mục AutoCAD bắt buộc', () => {
  const o = writeDxf(readDxf(src).doc), ls = o.split('\r\n'), pairs = ls.reduce<string[]>((a, x, i) => (i % 2 ? a : [...a, `${x}=${ls[i + 1]}`]), []);
  const at = pairs.indexOf('0=LAYER'), lay = pairs.slice(at, pairs.indexOf('0=ENDTAB', at)), ph = pairs[pairs.indexOf('0=ACDBPLACEHOLDER') + 1].slice(2);
  expect(lay).toContain(`390=${ph}`); expect(o).toMatch(/^[\x00-\x7f]*$/);
  const d = new Doc(); d.addLayer({ ...d.layers[0], name: 'Defpoints' }); expect(writeDxf(d)).toMatch(/Defpoints\r\n70\r\n0\r\n62\r\n7\r\n6\r\nCONTINUOUS\r\n290\r\n0/);
});
