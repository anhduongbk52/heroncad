import { expect, it } from 'vitest';
import { readDxf, writeDxf } from '../src/core/dxf';
import { type DimS, type TextS, dimGeo, textBox } from '../src/core/entities';
import { layout, live, most, runsOf } from '../src/core/mtext';
import * as O from '../src/core/ops';
import { plot } from '../src/core/plot';
import { updateFields } from '../src/core/table';
import type { Doc } from '../src/core/doc';

const file = (raw: string, more = '') => `0\nSECTION\n2\nENTITIES\n0\nMTEXT\n8\n0\n10\n0\n20\n0\n40\n2\n41\n100\n71\n5\n${more}1\n${raw}\n0\nENDSEC\n0\nEOF\n`;
const read = (raw: string, more?: string) => { const r = readDxf(file(raw, more)); return { doc: r.doc, t: r.doc.list()[0] as TextS & { id: number } }; };
const codes = (dxf: string) => { const l = dxf.split(/\r?\n/), i = l.lastIndexOf('AcDbMText'), o: Record<string, string> = {}; for (let k = i + 1; l[k].trim() !== '0'; k += 2) { const c = l[k].trim(); o[c] = (c === '1' && o[3] !== undefined ? o[3] : '') + l[k + 1]; } return o; };
const plotSvg = (d: Doc) => plot(d, { paper: 'A4', landscape: true, margin: 10, window: null, scale: null, mono: false } as never)!.svg;
const NAME = '{\\W9.8823;\\C7; \\W1;DONG MOT\\P{\\W5.76327; }DONG HAI}';

it('keeps a stretched space from widening the whole text', () => {
  const { t } = read(NAME); expect(t.s).toBe(' DONG MOT\n DONG HAI'); expect(t.wf ?? 1).toBe(1); // hệ số của phần chữ, không phải của dấu cách
  const l = layout(t)!, ch = 2 * 0.7; expect(l.map(x => x.runs.map(r => r.wf))).toEqual([[9.8823, 1], [5.76327, 1]]); expect(l[0].w).toBeCloseTo(ch * (9.8823 + 8)); expect(textBox(t).x1 - textBox(t).x0).toBeCloseTo(l[0].w);
});
it('scopes codes to braces and reads relative and absolute heights', () => {
  const l = runsOf('A{\\H2x;\\C1;B{\\H5;\\LC\\l}D}E\\fArial|b1;F\\c255;G\\C256;H', 2)[0];
  expect(l.map(r => [r.s, r.h, r.color, !!r.u])).toEqual([['A', 2, undefined, false], ['B', 4, 1, false], ['C', 5, 1, true], ['D', 4, 1, false], ['E', 2, undefined, false], ['F', 2, undefined, false], ['G', 2, '#ff0000', false], ['H', 2, undefined, false]]);
  expect([l[4].ff, l[5].ff]).toEqual([undefined, '\\fArial|b1;']); expect(most(runsOf('{\\H9; }\\H3;abc\\H1;d', 2)).h).toBe(3); expect(runsOf('}}{{{\\W', 2)[0][0].s).toBe(''); expect(runsOf('a\\P\\H4;\\Pb', 2).map(x => x[0].h)).toEqual([2, 4, 4]);
});
it('writes the original codes back when the text was not edited', () => {
  for (const raw of [NAME, '\\pxqc;A\\Fsimplex|c163;b^ c\\U+00D8\\P{\\H1.5x;\\S1/2;}', 'x'.repeat(248) + '\\{y\\}{\\C1;z}']) {
    const c = codes(writeDxf(read(raw, '73\n2\n44\n1.2\n').doc)); expect(c['1']).toBe(raw); expect([c['40'], c['41'], c['73'], c['44']].map(Number)).toEqual([2, 100, 2, 1.2]);
  }
  expect(Number(codes(writeDxf(read('{\\H3;abc}').doc))['40'])).toBe(2);
});
it('drops the codes once the text is edited and scales them with the text', () => {
  const { doc, t } = read(NAME); expect(live({ ...t, s: 'KHAC' })).toBeUndefined(); expect(live({ ...t, ff: '\\fArial;' })).toBeUndefined();
  doc.replace(t.id, { ...t, s: 'KHAC' } as never); const c = codes(writeDxf(doc)); expect([c['1'], Number(c['41'])]).toEqual(['KHAC', 100]);
  const r = read('{\\H3;ab\\H2x;c\\W2;d}'), big = O.transform(r.t, O.scaling({ x: 0, y: 0 }, 3, 3)) as TextS; r.doc.replace(r.t.id, big as never);
  const k = codes(writeDxf(r.doc)); expect([k['1'], Number(k['40']), Number(k['41'])]).toEqual(['{\\H9;ab\\H2x;c\\W2;d}', 6, 300]); expect(textBox(big).x1).toBeCloseTo(3 * textBox(r.t).x1);
  const w = read('ab{\\W2;c}'); w.doc.replace(w.t.id, { ...w.t, wf: 0.5 } as never); expect(codes(writeDxf(w.doc))['1']).toBe('\\W0.5;ab{\\W1;c}');
});
it('plots every part with its own width, height and color', () => {
  const s = plotSvg(read('A{\\C1;\\H4;\\W2;B}').doc); const m = [...s.matchAll(/<text transform="matrix\(([\d.]+)[^>]*font-size="([\d.]+)"([^>]*)>(\w)</g)].map(x => [x[4], Number(x[1]), Number(x[2]), x[3]]);
  expect(m.map(x => x[0])).toEqual(['A', 'B']); expect((m[1][1] as number) / (m[0][1] as number)).toBeCloseTo(2); expect((m[1][2] as number) / (m[0][2] as number)).toBeCloseTo(2); expect(m[1][3]).toContain('fill'); expect(m[0][3]).toBe('');
});
it('aligns paragraphs inside the text frame', () => {
  const X = (raw: string, at: number, w = 100) => layout(readDxf(file(raw).replace('\n41\n100\n71\n5\n', `\n41\n${w}\n71\n${at}\n`)).doc.list()[0] as TextS)!.map(l => l.x);
  const n = (v: number[]) => v.map(x => Number(x.toFixed(3)));
  expect(n(X('\\pxqr;abc', 4))).toEqual([100 - 4.2]); expect(n(X('\\pxqr;abc', 5))).toEqual([50 - 4.2]); expect(n(X('\\pxsm1.2,qc;abc', 1))).toEqual([50 - 2.1]);
  expect(n(X('{\\C1;ab}\\Pabcd\\P\\pxql;ab\\P{\\pqr;ab}\\Pab\\P\\pq*;ab', 5, 0))).toEqual([-1.4, -2.8, -2.8, 0, 0, -1.4]);
  const t = readDxf(file('\\pxqr;abc')).doc.list()[0] as TextS; expect([textBox(t).x0, textBox(t).x1].map(x => Number(x.toFixed(3)))).toEqual([45.8, 50]);
});
it('formats typed dimension text and keeps its codes', () => {
  const dim = (raw: string) => readDxf(`0\nSECTION\n2\nENTITIES\n0\nDIMENSION\n8\n0\n10\n100\n20\n20\n11\n50\n21\n20\n70\n1\n1\n${raw}\n13\n0\n23\n0\n14\n100\n24\n0\n0\nENDSEC\n0\nEOF\n`).doc;
  const D = (d: Doc) => d.list()[0] as unknown as DimS & { id: number }, plain = dimGeo(D(dim('299'))).text;
  const d = dim('{\\H0.5x;\\C1;299}'), g = dimGeo(D(d)); expect([D(d).text, g.text.s]).toEqual(['299', '299']); expect(g.text.h).toBeCloseTo(plain.h / 2); expect(layout(g.text)![0].runs[0].color).toBe(1);
  const m = dim('L=<>{\\H0.5x; mm}'), r = layout(dimGeo(D(m)).text)![0].runs; expect(r.map(x => x.s)).toEqual(['L=100', ' mm']); expect(r[1].h).toBeCloseTo(r[0].h / 2);
  for (const [doc, raw] of [[d, '{\\H0.5x;\\C1;299}'], [m, 'L=<>{\\H0.5x; mm}']] as const) { const out = writeDxf(doc); expect(out.split(/\r?\n/)).toContain(raw); expect(D(readDxf(out).doc).code!.raw).toBe(raw); }
  const two = dim('A\\PB <>'); expect(D(two).text).toBe('A\nB <>'); expect(D(readDxf(writeDxf(two)).doc).text).toBe('A\nB <>');
  d.replace(D(d).id, { ...D(d), text: '300' } as never); expect(dimGeo(D(d)).text.h).toBeCloseTo(plain.h); expect(writeDxf(d)).not.toContain('\\H0.5x');
});
it('keeps the formatting around fields when saving and when the value changes', () => {
  const { doc, t } = read('{\\H0.5x;\\C1;10}\\P\\pxqr;x\\{'), tpl = '%<\\AcExpr (5+5) \\f "%lu2%pr0">%\nx{', m = ['{\\H0.5x;\\C1;', '}\\P\\pxqr;x\\{'];
  doc.replace(t.id, { ...t, fld: { t: tpl, v: t.s, m } } as never);
  const out = writeDxf(doc); expect(out).toContain('{\\H0.5x;\\C1;%<\\_FldIdx 0>%}\\P\\pxqr;x\\{'); expect(codes(out)['1']).toBe('{\\H0.5x;\\C1;10}\\P\\pxqr;x\\{');
  const back = readDxf(out).doc, b = back.list()[0] as TextS & { id: number }; expect(b.fld).toMatchObject({ t: tpl, v: '10\nx{', m }); expect(layout(b)!.map(l => l.runs[0].h)).toEqual([1, 2]);
  back.replace(b.id, { ...b, fld: { ...b.fld!, t: tpl.replace('5+5', '7+5') } } as never); updateFields(back); const n = back.list()[0] as TextS;
  expect(n.s).toBe('12\nx{'); expect(live(n)!.raw).toBe('{\\H0.5x;\\C1;12}\\P\\pxqr;x\\{'); expect(layout(n)!.map(l => l.runs[0].h)).toEqual([1, 2]);
  const bare = { ...n, ob: 10 } as TextS; back.replace(b.id, bare as never); expect(writeDxf(back)).not.toContain('H0.5x');
});
