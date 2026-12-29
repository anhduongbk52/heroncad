import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { pt } from '../src/core/geom';
import { DimS, Entity, HatchS, InsertS, LineS, Shape, bbox, dimGeo, dimValue, line } from '../src/core/entities';
import { circle, rect } from '../src/core/ask';
import { Doc, mkLayer } from '../src/core/doc';
import { Cmd, Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { PasteMode, makeClip, openBlock, pack, pasteCmd, saveBlock, unpack } from '../src/core/clip';
import { TableData, tableCmd, tableDef, tableOf } from '../src/core/table';
import { decodeTol, encodeTol, tolCmd } from '../src/core/tol';
import { filterSel } from '../src/core/filter';
import { quickDims } from '../src/core/commands3';
import { mkHatch } from '../src/core/hatch';
import { boundsOf, transform, translate } from '../src/core/ops';
import { readDxf, writeDxf } from '../src/core/dxf';
import { tsv } from '../src/core/table';

const run = (d = new Doc()) => { const h = new Runner(d), errs: string[] = []; h.register(COMMANDS); h.log = (s, e) => { if (e) errs.push(s); };
  const go = (...s: string[]) => s.forEach(x => { const m = /^p:(-?\d+):(.+),(.+)$/.exec(x); if (m) h.pick(+m[1], pt(+m[2], +m[3])); else if (x.startsWith('sel:')) { x.slice(4).split(',').forEach(i => h.sel.add(+i)); h.submit(''); } else h.submit(x); });
  const cmd = { name: 'X', aliases: [], label: '', group: '' };
  return Object.assign(h, { errs, go, x: (g: Cmd) => h.exec(cmd, g), of: <T,>(t: Shape['type']) => h.doc.list().filter(e => e.type === t) as unknown as (T & Entity)[] }); };
const T: TableData = { title: 'BẢNG KÊ', h: 2.5, cols: [{ w: null, al: 1 }, { w: 40, al: 0 }, { w: null, al: 2 }], rows: [['STT', 'Tên', 'KL'], ['1', 'Tấm đáy\ndày 10', '12.5'], ['2', '', '3']] };
const TOL = '{\\Fgdt;j}%%v{\\Fgdt;n}0.05{\\Fgdt;m}%%v%%vA%%vB{\\Fgdt;m}%%v';

describe('sao chép', () => {
  it('CO kèm A: theo khoảng cách và dàn đều', () => {
    const h = run(); h.go('L', '0,0', '0,5', '', 'CO', 'sel:1', '0,0', 'A', '4', '10,0', ''); expect(h.of<LineS>('line').map(e => e.a.x)).toEqual([0, 10, 20, 30]);
    h.sel.clear(); h.go('CO', 'sel:1', '0,0', 'A', '3', 'F', '0,100', ''); expect(h.of<LineS>('line').slice(4).map(e => e.a.y)).toEqual([50, 100]); expect(h.errs).toEqual([]); h.undo(); expect(h.doc.list()).toHaveLength(4);
  });
  const paste = (h: ReturnType<typeof run>, s: string, m: PasteMode, at?: string) => { h.x(pasteCmd(h, unpack(s)!.clip, m)); if (at) h.go(at); };
  it('dán sang bản vẽ khác giữ layer, khối, tọa độ', () => {
    const a = new Doc(); a.addLayer({ ...mkLayer('Trục', 1, 'CENTER'), locked: true }); a.defineBlock({ name: 'LỖ', base: pt(0, 0), ents: [{ ...circle(pt(0, 0), 2), layer: 'Trục', id: 1 } as Entity] });
    a.add(line(pt(5, 5), pt(9, 5)), { layer: 'Trục' }); a.add({ type: 'insert', def: a.block('LỖ')!, p: pt(5, 5), sx: 1, sy: 1, rot: 0 }, { layer: '0' });
    const s = pack(a, a.list(), pt(5, 5), 'k'), h = run(); expect(unpack(s)!.key).toBe('k'); expect(unpack('hỏng')).toBeNull();
    paste(h, s, 'orig'); expect(h.of<LineS>('line')[0]).toMatchObject({ a: pt(5, 5), layer: 'Trục' }); expect(h.doc.layer('Trục')).toMatchObject({ color: 1, ltype: 'CENTER', locked: false }); expect(h.doc.block('LỖ')).toBeTruthy();
    paste(h, s, 'at', '100,0'); expect(h.of<LineS>('line')[1].a).toMatchObject(pt(100, 0));
    paste(h, s, 'block', '0,50'); const b = h.of<InsertS>('insert').at(-1)!; expect(b.def.name).toMatch(/^A\$C/); expect(b.def.ents).toHaveLength(2); expect(bbox(b as Shape)).toMatchObject({ x0: -2, x1: 4, y0: 48, y1: 52 }); expect(h.errs).toEqual([]);
  });
  it('hai bảng khác nội dung trùng tên khối vẫn riêng', () => {
    const a = run(), b = run(); a.x(tableCmd(a, T)); a.go('0,0'); b.x(tableCmd(b, { ...T, title: 'KHÁC' })); b.go('0,0');
    paste(b, pack(a.doc, a.doc.list(), pt(0, 0), ''), 'at', '0,500'); expect(b.of<InsertS>('insert').map(e => tableOf(e as Shape)!.title)).toEqual(['KHÁC', 'BẢNG KÊ']);
  });
  it('NCOPY lấy nét trong khối', () => {
    const h = run(); h.doc.addLayer(mkLayer('A')); h.doc.defineBlock({ name: 'K', base: pt(0, 0), ents: [{ ...line(pt(0, 0), pt(10, 0)), layer: 'A', id: 1 } as Entity, { ...circle(pt(0, 20), 5), layer: '0', id: 2 } as Entity] }); h.doc.add({ type: 'insert', def: h.doc.block('K')!, p: pt(100, 0), sx: 2, sy: 2, rot: 0 }, { layer: '0', color: 3 });
    h.go('NCOPY', 'p:1:110,0', '', '0,0', '0,7'); expect(h.of<LineS>('line')[0]).toMatchObject({ a: pt(100, 7), b: pt(120, 7), layer: 'A' }); h.go('NCOPY', 'p:1:110,40', '', ''); expect(h.doc.list().at(-1)).toMatchObject({ type: 'circle', r: 10 }); expect(h.errs).toEqual([]);
  });
});
describe('bảng', () => {
  it('đọc ngược ra đúng nội dung, cả khi không có tiêu đề hoặc một cột', () => {
    const at = (t: TableData) => tableOf({ type: 'insert', def: tableDef('BANG_1', t), p: pt(0, 0), sx: 1, sy: 1, rot: 0 }); expect(at(T)).toEqual(T); expect(at({ ...T, title: '' })).toEqual({ ...T, title: '' });
    const one = { title: '', h: 3, cols: [{ w: null, al: 0 as const }], rows: [['A'], ['B']] }; expect(at(one)).toEqual(one); expect(at({ ...one, title: 'TT' })).toEqual({ ...one, title: 'TT' });
  });
  it('sửa một bản sao không đổi bản kia; đi qua DXF', () => {
    const h = run(); h.x(tableCmd(h, T)); h.go('0,0', 'CO', 'sel:1', '0,0', '0,100', ''); h.x(tableCmd(h, { ...T, title: 'MỚI' }, 2));
    const t = () => h.of<InsertS>('insert').map(e => tableOf(e as Shape)!.title); expect(t()).toEqual(['BẢNG KÊ', 'MỚI']); expect(readDxf(writeDxf(h.doc)).doc.list().map(e => tableOf(e as Shape))).toEqual([T, { ...T, title: 'MỚI' }]); h.undo(); expect(t()).toEqual(['BẢNG KÊ', 'BẢNG KÊ']);
  });
  it('dán từ Excel', () => { expect(tsv('a\tb\r\n"x\ny"\t"6"" ống"\r\n')).toEqual([['a', 'b'], ['x\ny', '6" ống']]); });
});
it('sửa khối: mọi chỗ chèn đổi theo, thêm layer mới, hoàn tác một bước', () => {
  const h = run(), d = h.doc; d.defineBlock({ name: 'K', base: pt(5, 5), ents: [{ ...line(pt(5, 5), pt(15, 5)), layer: '0', id: 1 } as Entity] }); for (const x of [0, 50]) d.add({ type: 'insert', def: d.block('K')!, p: pt(x, 0), sx: 1, sy: 1, rot: 0 });
  const t = openBlock(d, d.block('K')!); expect(t.dirty).toBe(false); expect((t.list()[0] as LineS & Entity).a).toMatchObject(pt(0, 0)); expect(t.block('K')).toBeUndefined();
  t.addLayer(mkLayer('MỚI')); t.defineBlock({ name: 'CON', base: pt(0, 0), ents: [{ ...circle(pt(0, 0), 1), layer: '0', id: 1 } as Entity] }); t.add({ type: 'insert', def: t.block('CON')!, p: pt(0, 20), sx: 1, sy: 1, rot: 0 }, { layer: 'MỚI' });
  expect(saveBlock(d, t, 'K')).toBeNull(); expect(d.layers.map(l => l.name)).toContain('MỚI'); expect(d.block('CON')).toBeTruthy(); expect(d.list().map(e => bbox(e as Shape).y1)).toEqual([21, 21]); expect(bbox(d.list()[1] as Shape).x0).toBe(49);
  d.undo(); expect(d.block('CON')).toBeUndefined(); expect(bbox(d.list()[0] as Shape).y1).toBe(0);
});
it('HE và DR', () => {
  const h = run(); h.doc.add(mkHatch([rect(pt(0, 0), pt(50, 50)).v], 'ANSI31', 1, 0)); h.go('HE', 'p:1:5,5', 'P', '1', 'P', '7', 'C', '2', 'G', '30', ''); const e = h.of<HatchS>('hatch')[0]; expect(e).toMatchObject({ pattern: 'NET', scale: 2 }); expect(e.angle).toBeCloseTo(Math.PI / 6); expect(h.errs).toEqual([]);
  const d = run(); for (let i = 0; i < 4; i++) d.doc.add(circle(pt(i, 0), 1)); const o = () => d.of<{ c: { x: number } }>('circle').map(e => e.c.x);
  d.go('DR', 'sel:3', 'B'); expect(o()).toEqual([2, 0, 1, 3]); d.sel.clear(); d.go('DR', 'sel:1', 'F'); expect(o()).toEqual([2, 1, 3, 0]); const [a, b, c, z] = d.doc.list().map(e => e.id); d.sel.clear();
  d.go('DR', `sel:${z}`, 'U', `p:${b}:1,0`); expect(o()).toEqual([2, 0, 1, 3]); expect(d.sel.size).toBe(1); d.sel.clear(); d.go('DR', `sel:${a}`, 'A', `p:${c}:0,0`); expect(o()).toEqual([0, 1, 2, 3]); [1, 2, 3, 4].forEach(() => d.undo()); expect(o()).toEqual([0, 1, 2, 3]);
  h.go('H'); // gạch mới nằm dưới biên
  const g = run(); g.go('REC', '0,0', '10,10', 'H', '5,5', ''); expect(g.doc.list().map(e => e.type)).toEqual(['hatch', 'poly']);
});
it('lọc chọn', () => {
  const d = new Doc(); d.addLayer(mkLayer('A')); d.addLayer({ ...mkLayer('KHÓA'), locked: true }); d.add(circle(pt(0, 0), 5), { layer: 'A' }); d.add(circle(pt(0, 0), 8), { layer: '0', color: 1 }); d.add(line(pt(0, 0), pt(8, 0)), { layer: 'A' }); d.add(circle(pt(0, 0), 5), { layer: 'KHÓA' }); d.add({ type: 'text', p: pt(0, 0), h: 3, rot: 0, s: 'Bu lông M16', ha: 0, va: 0 }, { layer: '0' });
  const f = (c: Parameters<typeof filterSel>[2], m: Parameters<typeof filterSel>[3] = 'new', s = [1, 3]) => [...filterSel(d, new Set(s), c, m)]; expect(f({ type: 'circle' })).toEqual([1, 2]); expect(f({ layer: 'A' })).toEqual([1, 3]); expect(f({ color: 1 })).toEqual([2]); expect(f({ color: 'BYLAYER', type: 'circle' })).toEqual([1]); expect(f({ text: 'bu lông' })).toEqual([5]);
  expect(f({ prop: 'r', op: '>', num: 5 })).toEqual([2]); expect(f({ prop: 'len', op: '=', num: 8 })).toEqual([3]); expect(f({ type: 'circle' }, 'within')).toEqual([1]); expect(f({ type: 'circle' }, 'sub')).toEqual([3]); expect(f({ type: 'circle' }, 'add')).toEqual([1, 3, 2]);
});
it('chuyển, gộp và xóa layer, kể cả nét trong khối', () => {
  const mk = () => { const h = run(), d = h.doc; for (const n of ['A', 'B']) d.addLayer(mkLayer(n)); d.add(line(pt(0, 0), pt(9, 0)), { layer: 'A' }); d.add(line(pt(0, 5), pt(9, 5)), { layer: 'B' }); d.defineBlock({ name: 'K', base: pt(0, 0), ents: [{ ...circle(pt(0, 0), 1), layer: 'A', id: 1 } as Entity, { ...circle(pt(0, 0), 2), layer: '0', id: 2 } as Entity] }); d.add({ type: 'insert', def: d.block('K')!, p: pt(0, 0), sx: 1, sy: 1, rot: 0 }, { layer: '0' }); return h; };
  const names = (h: ReturnType<typeof run>) => h.doc.layers.map(l => l.name); let h = mk(); h.go('LAYMCH', 'sel:1', 'p:2:5,5'); expect(h.doc.get(1)!.layer).toBe('B');
  h = mk(); h.go('LAYMRG', 'p:1:5,0', '', 'p:2:5,5', 'Y'); expect(names(h)).toEqual(['0', 'B']); expect(h.doc.get(1)!.layer).toBe('B'); expect((h.doc.get(3) as InsertS & Entity).def.ents[0].layer).toBe('B'); h.undo(); expect(names(h)).toEqual(['0', 'A', 'B']);
  h = mk(); h.go('LAYDEL', 'N', 'a', ''); expect(names(h)).toHaveLength(3); h.go('LAYDEL', 'N', 'a', 'Y'); expect(names(h)).toEqual(['0', 'B']); expect(h.doc.get(1)).toBeUndefined(); expect(h.doc.block('K')!.ents).toHaveLength(1); h.go('LAYDEL', 'N', '0'); expect(h.errs.at(-1)).toMatch(/layer 0/); h.undo(); expect(h.doc.get(1)).toBeTruthy(); expect((h.doc.get(3) as InsertS & Entity).def.ents).toHaveLength(2);
});
it('kích thước nhanh và tọa độ', () => {
  const h = run(), P = [rect(pt(0, 0), pt(100, 40)), circle(pt(30, 20), 5)].map((s, i) => ({ ...s, id: i, layer: '0' }) as Entity), v = (q: ReturnType<typeof pt>, m: string) => quickDims(h, P, q, m).map(d => Number(dimValue(d).toFixed(9)));
  expect(v(pt(50, -20), 'C')).toEqual([30, 70]); expect(v(pt(130, 20), 'C')).toEqual([20, 20]); expect(v(pt(50, -20), 'B')).toEqual([30, 100]); expect(v(pt(50, -20), 'O')).toEqual([0, 30, 100]); expect(v(pt(90, 90), 'R')).toEqual([5]); expect(v(pt(90, 90), 'D')).toEqual([10]);
  h.go('DOR', '20,5', '30,40', ''); const d = h.of<DimS>('dim')[0]; expect(dimValue(d)).toBe(20); const g = dimGeo(d); expect(g.segs[0][1].x).toBeCloseTo(20); expect(g.segs[0][1].y).toBeCloseTo(30); expect(g.segs[1][1].y).toBeCloseTo(35); expect(dimValue(transform(d as DimS, translate(pt(7, 7))))).toBeCloseTo(20);
  h.go('DOR', 'O', '10,10', '20,-5', '50,-15', ''); expect(dimValue(h.of<DimS>('dim')[1])).toBe(15); h.go('REC', '0,0', '50,30', 'QDIM', 'sel:3', '20,60'); expect(h.of('dim')).toHaveLength(3); expect(h.errs).toEqual([]);
});
it('dung sai hình học', () => {
  expect(encodeTol(decodeTol(TOL))).toBe(TOL); expect(decodeTol(TOL)[0]).toMatchObject({ sym: 'j', cells: [{ dia: true, v: '0.05', m: 'm' }, { v: '' }, { v: 'A' }, { v: 'B', m: 'm' }, { v: '' }] });
  const h = run(); h.x(tolCmd(h, TOL)); h.go('10,0', 'CO', 'sel:1', '10,0', '10,50', ''); h.x(tolCmd(h, '{\\Fgdt;f}%%v0.1%%v%%vC%%v%%v', 2)); expect(h.of<InsertS>('insert').map(e => e.def.tol!.s)).toEqual([TOL, '{\\Fgdt;f}%%v0.1%%v%%vC%%v%%v']); expect(boundsOf([h.doc.get(1) as Shape])).toMatchObject({ x0: 10, y0: -2.5, y1: 2.5 });
});
it('tất cả đi qua DXF', () => {
  const h = run(), d = h.doc; h.x(tableCmd(h, T)); h.go('0,200'); h.x(tolCmd(h, TOL)); h.go('60,-40'); h.go('REC', '0,0', '100,40', 'C', '30,20', '5', 'QDIM', 'sel:3,4', 'O', '50,-20', 'QDIM', 'sel:3,4', 'C', '130,20', 'DOR', '100,40', '125,55', '');
  d.add(transform(d.list().at(-1)! as Shape, { a: Math.cos(0.5), b: Math.sin(0.5), c: -Math.sin(0.5), d: Math.cos(0.5), e: 200, f: 0 })); d.defineBlock({ name: 'TRONG', base: pt(0, 0), ents: [{ ...(d.get(2) as Shape), id: 1, layer: '0' } as Entity] }); d.add({ type: 'insert', def: d.block('TRONG')!, p: pt(0, -100), sx: 2, sy: 2, rot: 1 }); d.add(mkHatch([rect(pt(200, 100), pt(250, 150)).v], 'SOLID', 1, 0)); h.go('DR', `sel:${d.list().at(-1)!.id}`, 'B');
  const s = writeDxf(d); if (process.env.CAD3) writeFileSync(process.env.CAD3, s); const r = readDxf(s); expect(r.skipped).toEqual({}); expect(r.converted).toEqual({}); expect(r.doc.list().map(e => e.type)).toEqual(d.list().map(e => e.type));
  const D = (x: Doc) => (x.list().filter(e => e.type === 'dim') as (DimS & Entity)[]).map(dimValue); D(r.doc).forEach((v, i) => expect(v).toBeCloseTo(D(d)[i], 6)); r.doc.list().forEach((e, i) => { const a = bbox(e as Shape), b = bbox(d.list()[i] as Shape); for (const k of ['x0', 'x1', 'y0', 'y1'] as const) expect(a[k]).toBeCloseTo(b[k], 4); });
  expect(makeClip(d, [], pt(0, 0)).layers).toBe(d.layers);
});
