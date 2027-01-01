import { describe, expect, it } from 'vitest';
import { readDxf, writeDxf } from '../src/core/dxf';
import { expand, explodeInsert, makeAtts } from '../src/core/blocks';
import { type DimS, type Entity, type InsertS, type TextS, dimGeo, textBack } from '../src/core/entities';
import { ACAD, type DimStyle, dimText, length } from '../src/core/dimstyle';
import { retyped } from '../src/core/mtext';
import { plot } from '../src/core/plot';
import { pt } from '../src/core/geom';

const dxf = (ents: (string | number)[], blocks: (string | number)[] = [], objs: (string | number)[] = []) => [0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1032', 0, 'ENDSEC', 0, 'SECTION', 2, 'BLOCKS', ...blocks, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', ...ents, 0, 'ENDSEC', 0, 'SECTION', 2, 'OBJECTS', ...objs, 0, 'ENDSEC', 0, 'EOF'].join('\n');
const again = (s: string) => readDxf(writeDxf(readDxf(s).doc)).doc;
const mt = (s: string, y: number, ...bg: (string | number)[]) => [0, 'MTEXT', 8, '0', 10, 0, 20, y, 40, 3, 41, 30, 71, 1, 1, s, ...bg];

describe('MTEXT background', () => {
  const src = dxf([...mt('ACI', 0, 90, 1, 63, 2, 45, 1.3, 441, 0), ...mt('RGB', 10, 90, 1, 63, 2, 421, 16448010, 45, 1.5, 441, 33554559), ...mt('WIN', 20, 90, 3, 63, 256, 45, 1.25), ...mt('FRAME', 30, 90, 16, 63, 256, 45, 1.5), ...mt('NONE', 40)]);
  it('is kept when the drawing is saved', () => {
    for (const d of [readDxf(src).doc, again(src)]) expect(d.list().map(e => (e as TextS).bg)).toEqual([{ on: 1, k: 1.3, c: 2 }, { on: 1, k: 1.5, c: '#fafa0a', tra: 33554559 }, { on: 3, k: 1.25 }, { on: 16, k: 1.5 }, undefined]);
  });
  it('is written as AutoCAD 2018 only when there is a frame, which older versions reject', () => {
    expect(writeDxf(readDxf(src).doc)).toContain('AC1032'); expect(writeDxf(readDxf(dxf(mt('ACI', 0, 90, 1, 63, 2, 45, 1.3))).doc)).toContain('AC1018');
  });
  it('covers the defined width plus (factor - 1) x height, like AutoCAD', () => {
    const t = readDxf(src).doc.list()[1] as TextS, q = textBack(t)!;
    expect(q[1].x - q[0].x).toBeCloseTo(33); expect(q[0].x).toBeCloseTo(-1.5); expect(q[2].y).toBeCloseTo(11.5);
  });
  it('is plotted under the words', () => {
    const n = (i: number) => { const d = readDxf(src).doc, l = d.list(); l.forEach((e, k) => { if (k !== i) d.remove(e.id); }); const v = plot(d, { paper: 'A4', landscape: true, margin: 5, window: { x0: -20, y0: -20, x1: 60, y1: 60 }, scale: 1, mono: false })!.svg; return [/<path d="M[^"]*Z" fill="([^"]*)"\/>/.exec(v)?.[1], /<path d="M[^"]*Z" stroke=/.test(v)]; };
    expect([0, 1, 2, 3, 4].map(n)).toEqual([['#ffff00', false], ['#fafa0a', false], ['#ffffff', false], [undefined, true], [undefined, false]]);
  });
  it('survives editing the words', () => { const t = readDxf(src).doc.list()[0] as TextS; expect(retyped(t, 'khac').bg).toEqual(t.bg); });
});

describe('attribute modes', () => {
  const def = (tag: string, y: number, v: string, fl: number) => [0, 'ATTDEF', 8, '0', 10, 0, 20, y, 40, 2, 1, v, 3, 'hoi', 2, tag, 70, fl];
  const src = dxf([0, 'INSERT', 8, '0', 66, 1, 2, 'KB', 10, 50, 20, 0, 0, 'ATTRIB', 8, '0', 10, 50, 20, 5, 40, 2, 1, 'gia tri', 2, 'KIEM', 70, 4, 0, 'SEQEND'],
    [0, 'BLOCK', 8, '0', 2, 'KB', 70, 2, 10, 0, 20, 0, ...def('HANG', 0, 'CHU HANG', 2), ...def('KIEM', 5, 'mac', 4), ...def('SAN', 10, 'san', 9), ...def('ANHANG', 15, 'an', 3), 0, 'ENDBLK']);
  it('keeps constant, verify and preset', () => {
    for (const d of [readDxf(src).doc, again(src)]) {
      expect(d.block('KB')!.ents.map(e => [(e as TextS).md, !!(e as TextS).hid])).toEqual([[2, false], [4, false], [8, true], [2, true]]);
      expect((d.list()[0] as InsertS).att!.map(a => a.md)).toEqual([4]);
    }
  });
  it('draws a constant attribute from the definition', () => {
    const e = readDxf(src).doc.list()[0] as Entity & InsertS, words = (l: Entity[]) => l.map(x => [(x as TextS).s, (x as TextS).p.x, (x as TextS).tag]);
    const want = [['CHU HANG', 50, undefined], ['gia tri', 50, undefined]];
    expect(words(expand(e))).toEqual(want); expect(words(explodeInsert(e))).toEqual(want);
    expect(makeAtts(e, (_, v) => v)!.map(a => a.tag)).toEqual(['KIEM', 'SAN']);
    const old = { ...e, att: [...e.att!, { ...e.att![0], tag: 'HANG', s: 'cu' }] }; expect(expand(old).map(x => (x as TextS).s)).toEqual(['gia tri', 'cu']); // file do bản trước ghi
  });
});

describe('MLINE', () => it('takes the linetype of each element', () => {
  const v = (x: number) => [11, x, 21, 0, 12, 1, 22, 0, 13, 0, 23, 1, 74, 2, 41, 0.5, 41, 0, 75, 0, 74, 2, 41, -0.5, 41, 0, 75, 0];
  const d = again(dxf([0, 'MLINE', 8, '0', 2, 'BA', 40, 1, 70, 0, 71, 1, 72, 2, 73, 2, 10, 0, 20, 0, ...v(0), ...v(30)], [], [0, 'MLINESTYLE', 5, 'AA', 2, 'BA', 70, 0, 71, 2, 49, 0.5, 62, 3, 6, 'CENTER', 49, -0.5, 62, 256, 6, 'BYLAYER']));
  expect(d.list().map(e => [e.color, e.ltype])).toEqual([[3, 'CENTER'], [undefined, undefined]]);
}));

describe('dimension text checked against AutoCAD 2027', () => {
  it('writes 0 inches before a fraction', () => {
    const row = (z: number) => [0.25, 6, 12, 12.25, 48.25, 18].map(v => length(v, 4, 2, z));
    expect(row(0)).toEqual(['1/4"', '6"', "1'", `1'-0 1/4"`, `4'-0 1/4"`, `1'-6"`]);
    expect(row(1)).toEqual([`0'-0 1/4"`, `0'-6"`, `1'-0"`, `1'-0 1/4"`, `4'-0 1/4"`, `1'-6"`]);
    expect(row(2)).toEqual([`0'-0 1/4"`, `0'-6"`, "1'", `1'-0 1/4"`, `4'-0 1/4"`, `1'-6"`]);
    expect(row(3)).toEqual(['1/4"', '6"', `1'-0"`, `1'-0 1/4"`, `4'-0 1/4"`, `1'-6"`]);
  });
  const s: DimStyle = { ...ACAD, alt: 1, altf: 0.03937008, altd: 4, alttd: 3, tol: 1, tp: 0.1, tm: 0.1, dec: 2, tdec: 2, zin: 8, tzin: 8 }, T = (o: Partial<DimStyle>, own?: string) => dimText({ ...s, ...o }, 'linear', 10, 2, own);
  it('adds the tolerance of the alternate unit', () => {
    expect(T({}).s).toBe('10±0.1 [0.3937±0.004]'); expect(T({ post: '<>mm', apost: '[]in' }).s).toBe('10±0.1mm [0.3937±0.004in]'); expect(T({ altu: 4, tp: 1, tm: 1, altd: 4, alttd: 4 }).s).toBe('10±1 [3/8"±1/16"]');
  });
  it('stacks both tolerances when they differ', () => {
    expect(T({ tm: 0.2 })).toEqual({ s: '10', stacks: [{ up: '+0.1', low: '-0.2', next: ' [0.3937' }, { up: '+0.004', low: '-0.008', next: ']' }] });
    expect(T({ tm: 0.2, post: '<>mm', apost: '[]in' }).stacks!.map(x => x.next)).toEqual(['mm [0.3937', 'in]']);
    expect(T({ tm: 0.2, alt: 0 })).toEqual({ s: '10', stacks: [{ up: '+0.1', low: '-0.2', next: '' }] });
  });
  it('lays the pieces out from left to right without overlap', () => {
    const d: DimS = { type: 'dim', kind: 'linear', p1: pt(0, 0), p2: pt(10, 0), p3: pt(0, 5), rot: 0, h: 2.5, dec: 2, ds: { ...s, tm: 0.2 } }, g = dimGeo(d);
    expect(g.more.map(t => t.s)).toEqual(['+0.1', '-0.2', '+0.004', '-0.008', ' [0.3937', ']']); const x = (i: number) => g.more[i].p.x;
    expect(x(0)).toBe(x(1)); expect(x(2)).toBe(x(3)); expect(x(0)).toBeLessThan(x(4)); expect(x(4)).toBeLessThan(x(2)); expect(x(2)).toBeLessThan(x(5));
  });
});
