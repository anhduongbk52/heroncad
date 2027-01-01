import { describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { pt } from '../src/core/geom';
import { Entity, InsertS, Shape, TextS, bbox } from '../src/core/entities';
import { readDxf, writeDxf } from '../src/core/dxf';
import { Tab, blank, calcTab, circleIn, fieldsOf, resize, stdStyle, tabIns, tableCmd, typed, updateFields } from '../src/core/table';
import { refsIn } from '../src/core/field';
import { extract, makeClip, openBlock, pasteCmd, saveBlock } from '../src/core/clip';
import { bringBlock, clashes, wholeFile } from '../src/core/library';
import { RefEdit } from '../src/core/refedit';
import { tolDef } from '../src/core/tol';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';

type T = Entity & InsertS & { def: InsertS['def'] & { tab: Tab } };
const mk = (rows: string[][]): Tab => {
  const t: Tab = { ...blank(stdStyle(), rows[0].length, 1, 30), noTitle: true, noHead: true };
  return { ...t, rows: rows.map(() => 10), cells: rows.map(r => r.map(s => typed({ s: '' }, s))) };
};
const far = (id: number, a: string) => `Table(%<\\_ObjId ${id}>%).${a}`, words = (e: Shape | undefined) => (e as T).def.tab.cells.map(r => r.map(c => c.s)), set = (t: Tab, i: number, j: number, s: string): Tab => ({ ...t, cells: t.cells.map((r, a) => r.map((c, b) => (a === i && b === j ? typed(c, s) : c))) });
const run = (d: Doc) => { const h = new Runner(d); h.register(COMMANDS); return h; }, cmd = { name: 'X', label: '', aliases: [], group: '' }, tab = (d: Doc, id: number) => (d.get(id) as T).def.tab;
/** B takes C1 and the sum of A1:C1 from A. */
const two = () => { const d = new Doc(), a = d.add(tabIns(mk([['1', '2', '=A1+B1'], ['4', '5', '6']]), pt(0, 0))); updateFields(d); const b = d.add(tabIns(calcTab(mk([[`=${far(a, 'C1')}`, '10', '=A1*B1'], [`=Sum(${far(a, 'A1:C1')})`, '', '']]), d.env()), pt(300, 0))); return { d, a, b }; };
/** Changes A1 of the first table in the list and returns the second one after an update. */
const live = (d: Doc, es = () => d.list()) => { const a = es()[0] as T; d.replace(a.id, tabIns(set(a.def.tab, 0, 0, '11'), a.p)); updateFields(d); return words(es()[1]); };
const LOST = [['####', '10', '####'], ['####', '', '']];
const NEW = [['13', '10', '130'], ['26', '', '']], OLD = [['3', '10', '30'], ['6', '', '']];
const insert = (d: Doc, name: string) => d.get(d.add({ type: 'insert', def: d.block(name)!, p: pt(0, 0), sx: 1, sy: 1, rot: 0 })) as Entity & InsertS;
/** Opens the block, changes the source table inside and returns the dependent one. */
const edited = (d: Doc, name: string) => { const t = openBlock(d, d.block(name)!); expect(live(t)).toEqual(NEW); expect(saveBlock(d, t, name)).toBeNull(); updateFields(d); return words(d.block(name)!.ents[1]); };
const blocked = () => { const q = two(), h = run(q.d); h.sel = new Set([q.a, q.b]); h.start('BLOCK'); h.submit('K'); h.point(pt(0, 0)); expect(q.d.block('K')!.ents).toHaveLength(2); return q.d; };

describe('formulas that read another table', () => {
  it('a copied table is calculated on its own, not from the cells it shares with the original', () => {
    const { d, a } = two(), h = run(d); h.sel = new Set([a]); h.start('COPY'); h.point(pt(0, 0)); h.point(pt(0, 200)); h.cancel(true); const c = Math.max(...d.list().map(e => e.id));
    h.exec(cmd, tableCmd(h, set(set(tab(d, c), 0, 0, '7'), 1, 0, `=${far(a, 'C1')}-C1`), c)); expect(words(d.get(c))).toEqual([['7', '2', '9'], ['-6', '5', '6']]); expect(words(d.get(a))[0]).toEqual(['1', '2', '3']);
  });
  it('a loop through a copy is still found', () => {
    const d = new Doc(), t = mk([['=A1', '1']]), a = d.add(tabIns(t, pt(0, 0))), b = d.add(tabIns(t, pt(0, 50))), n = set(t, 0, 0, `=${far(b, 'A1')}`); d.replace(b, tabIns(set(t, 0, 0, `=${far(a, 'A1')}`), pt(0, 50))); expect(circleIn(n, d.env(), a)).toEqual(['A1', 'A1*', 'A1']);
  });
  it('inserting a row recalculates through the other table with the moved addresses', () => {
    const { d, a, b } = two(), h = run(d); h.exec(cmd, tableCmd(h, set(tab(d, a), 1, 2, `=${far(b, 'A1')}*100`), a)); expect(words(d.get(a))[1][2]).toBe('300');
    h.exec(cmd, tableCmd(h, resize(tab(d, a), true, 0, 1, a), a, [{ row: true, at: 0, n: 1 }])); expect(words(d.get(a))[2][2]).toBe('300'); updateFields(d); expect(words(d.get(b))).toEqual(OLD);
  });
  it.each(['orig', 'at'] as const)('cut and paste (%s) in the same drawing keeps the tables linked', mode => {
    const { d, a, b } = two(), h = run(d), k = makeClip(d, d.list(), pt(0, 0)); d.remove([a, b]); h.exec(cmd, pasteCmd(h, k, mode)); if (mode === 'at') h.point(pt(0, 500)); updateFields(d); expect(words(d.list()[1])).toEqual(OLD); expect(live(d)).toEqual(NEW);
  });
  it('a pasted copy reads its own source, a dependent pasted alone still reads the original', () => {
    const { d, a, b } = two(), h = run(d); h.exec(cmd, pasteCmd(h, makeClip(d, d.list(), pt(0, 0)), 'orig')); expect(live(d, () => d.list().slice(2))).toEqual(NEW); expect(words(d.get(b))).toEqual(OLD);
    h.exec(cmd, pasteCmd(h, makeClip(d, [d.get(b)!], pt(0, 0)), 'orig')); const c = d.list().at(-1)!.id; d.replace(a, tabIns(set(tab(d, a), 0, 0, '11'), pt(0, 0))); updateFields(d); expect(words(d.get(c))).toEqual(NEW);
  });
  it('a deleted source table gives #### on UPDATEFIELD', () => {
    const { d, a, b } = two(); d.remove(a); updateFields(d); expect(words(d.get(b))).toEqual(LOST);
  });
  it('DRAWORDER keeps the link', () => {
    for (const how of ['front', 'back', 'above'] as const) { const { d, a, b } = two(), c = d.add({ type: 'circle', c: pt(0, 0), r: 5 }); d.order([a], how, c); expect(d.get(a) && how !== 'above' ? (d.get(a) as Shape).type : '').not.toBe('insert'); const src = d.list().find(e => words2(e) === '1')!; d.replace(src.id, tabIns(set((src as T).def.tab, 0, 0, '11'), pt(0, 0))); updateFields(d); expect(words(d.list().find(e => e.type === 'insert' && e.id !== src.id))).toEqual(NEW); expect(b).toBeGreaterThan(0); }
  });
});
const words2 = (e: Shape) => (e.type === 'insert' && e.def.tab ? e.def.tab.cells[0][0].s : '');

/** Id mà các trường của e trỏ tới, theo từng trường. */
const codes = (e: Shape) => fieldsOf(e).map(f => refsIn(f.t));
const RAD = (id: number, v = '10.00') => ({ type: 'text', p: pt(0, 0), h: 5, rot: 0, s: v, ha: 0, va: 0, fld: { t: `%<\\AcObjProp Object(%<\\_ObjId ${id}>%).Radius \\f "%lu2%pr2">%`, v } }) as TextS;
describe('the source was deleted and the drawing saved', () => {
  const lost = () => { const { d, a, b } = two(), c = d.add({ type: 'circle', c: pt(0, 0), r: 10 }), t = d.add(RAD(c)); d.remove([a, c]); return { d, b, t }; }, text = (d: Doc) => d.list().find(e => e.type === 'text') as Entity & TextS, table = (d: Doc) => d.list().find(e => e.type === 'insert')!;
  it('saving shows #### in the cells, the cells that depend on them and the text, and undo brings the numbers back', () => {
    const { d, b, t } = lost(); updateFields(d, true); expect(words(d.get(b))).toEqual(LOST); expect((d.get(t) as TextS).s).toBe('####'); d.undo(); d.undo(); updateFields(d, true); expect(words(d.get(b))).toEqual(OLD); expect(text(d).s).toBe('10.00');
  });
  it('the formulas are written with an empty reference and still give #### after opening', () => {
    for (const first of [true, false]) { const { d } = lost(); if (first) updateFields(d, true); let r = readDxf(writeDxf(d)); for (let i = 0; i < 2; i++) { expect(r.converted).toEqual({}); expect(codes(table(r.doc))).toEqual([[0], [], [0]]); expect(codes(text(r.doc))).toEqual([[0]]); updateFields(r.doc, true); expect(words(table(r.doc))).toEqual(LOST); expect(text(r.doc).s).toBe('####'); r = readDxf(writeDxf(r.doc)); } }
  });
  it('a handle that is not in the file counts as deleted, one that cannot be read keeps its number and is reported', () => {
    const d = new Doc(), c = d.add({ type: 'circle', c: pt(0, 0), r: 10 }); d.add(RAD(c)); const s = writeDxf(d).replace(/\r/g, ''), at = s.split('\n').findIndex((x, i, l) => x === 'CIRCLE' && l[i - 1].trim() === '0'), own = (l => l.slice(at).findIndex((x, i) => x.trim() === '5' && i % 2 === 1) + at + 1)(s.split('\n')), cut = s.split('\n').map((x, i) => (i === own ? 'FFF1' : x)).join('\n'), odd = s.replace('\nCIRCLE\n', '\nHELIXX\n');
    const g = readDxf(cut); updateFields(g.doc, true); expect(text(g.doc).s).toBe('####'); expect(Object.keys(g.converted)).toEqual([]);
    const k = readDxf(odd); expect(codes(text(k.doc))).toEqual([[-1]]); updateFields(k.doc, true); updateFields(k.doc); expect(text(k.doc).s).toBe('10.00'); expect(Object.keys(k.converted).some(x => x.includes('FIELD'))).toBe(true);
  });
  it('a text in a block that reads a deleted object of the block or of the drawing', () => {
    const d = new Doc(), c = d.add({ type: 'circle', c: pt(0, 0), r: 10 }); d.defineBlock({ name: 'KT', base: pt(0, 0), ents: [{ ...RAD(c), layer: '0', id: 1 }, { ...RAD(-4), layer: '0', id: 2 }, { type: 'circle', c: pt(0, 0), r: 10, layer: '0', id: 3 }] as Entity[] }); insert(d, 'KT');
    const see = (d: Doc) => d.block('KT')!.ents.flatMap(e => (e.type === 'text' ? [e.s] : [])); d.remove(c); updateFields(d, true); expect(see(d)).toEqual(['####', '10.00']);
    const s = new RefEdit(d, [d.list()[0] as Entity & InsertS]); s.doc.remove(s.doc.list().filter(e => e.type === 'circle').map(e => e.id)); expect(s.save()).toBeNull(); updateFields(d, true); expect(see(d)).toEqual(['####', '####']); const r = readDxf(writeDxf(d)); expect(r.doc.block('KT')!.ents.map(codes)).toEqual([[[0]], [[0]]]);
  });
});

describe('linked tables inside a block', () => {
  it('stay linked after BLOCK, DXF and block editing', () => {
    const d = blocked(); expect(edited(d, 'K')).toEqual(NEW);
    const r = readDxf(writeDxf(blocked())); expect(r.converted).toEqual({}); expect(words(r.doc.block('K')!.ents[1])).toEqual(OLD); expect(edited(r.doc, 'K')).toEqual(NEW);
  });
  it('are written as references between the tables of the block', () => {
    const s = writeDxf(blocked()).replace(/\r/g, '').split('\n'), p = s.flatMap((x, i) => (i % 2 ? [] : [[+x, s[i + 1]] as const])), refs = p.flatMap(([c, v]) => (c === 331 ? [v] : [])), tables = p.flatMap(([c, v], i) => (c === 0 && v === 'ACAD_TABLE' ? [p.slice(i).find(x => x[0] === 5)![1]] : []));
    expect(new Set(refs).size).toBe(1); expect(tables).toContain(refs[0]);
  });
  it('link again when the block is exploded', () => { const d = blocked(), h = run(d); h.sel = new Set(d.list().map(e => e.id)); h.start('EXPLODE'); expect(d.list()).toHaveLength(2); expect(live(d)).toEqual(NEW); });
  it('can be edited in place, taken in and given back', () => {
    const d = blocked(), s = new RefEdit(d, [d.list()[0] as Entity & InsertS]); expect(live(s.doc)).toEqual(NEW); expect(s.save()).toBeNull(); expect(words(d.block('K')!.ents[1])).toEqual(NEW); expect(edited(d, 'K')).toEqual(NEW);
    const g = new RefEdit(d, [d.list()[0] as Entity & InsertS]); g.give([g.doc.list()[0].id]); g.save(); const out = d.list().find(e => e.type === 'insert' && e.def.tab) as T; expect(d.block('K')!.ents).toHaveLength(1); d.replace(out.id, tabIns(set(out.def.tab, 0, 0, '21'), pt(0, 0))); updateFields(d); expect(words(d.block('K')!.ents[0])[0][0]).toBe('23');
    const k = new RefEdit(d, [d.list().find(e => e.type === 'insert' && !e.def.tab) as Entity & InsertS]); k.take([out.id]); k.save(); expect(d.block('K')!.ents).toHaveLength(2); const ids = d.block('K')!.ents.flatMap(fieldsOf).flatMap(f => refsIn(f.t)); expect(ids.length).toBeGreaterThan(0); expect(ids.every(i => i < -1)).toBe(true);
  });
  it('deleting the source inside the block never makes the formula read another table', () => {
    const d = blocked(); d.add(tabIns(mk([['100', '200', '300']]), pt(0, 900))); const t = openBlock(d, d.block('K')!); t.remove(t.list()[0].id); saveBlock(d, t, 'K'); updateFields(d, true); expect(words(d.block('K')!.ents[0])).toEqual(LOST); const r = readDxf(writeDxf(d)); expect(r.converted).toEqual({}); updateFields(r.doc); expect(words(r.doc.block('K')!.ents[0])).toEqual(LOST); expect(codes(r.doc.block('K')!.ents[0])).toHaveLength(3);
  });
  it('each copy of an exploded array reads its own table', () => {
    const d = blocked(), h = run(d); h.sel = new Set(d.list().map(e => e.id)); h.start('EXPLODE'); const es = d.list(), def = { name: '*U9', base: pt(0, 0), ents: [] as Entity[] }; d.remove(es.map(e => e.id));
    const k = d.block('K')!, one = (x: number, id: number) => ({ type: 'insert', def: k, p: pt(x, 0), sx: 1, sy: 1, rot: 0, layer: '0', id }) as Entity; def.ents = [one(0, 1), one(1000, 2)]; d.defineBlock(def);
    const a = d.add({ type: 'insert', def: d.block('*U9')!, p: pt(0, 0), sx: 1, sy: 1, rot: 0, arr: { k: 'R', rows: 1, cols: 2, dx: 1000, dy: 0 } } as never); h.sel = new Set([a]); h.start('EXPLODE'); const l = d.list() as T[]; expect(l).toHaveLength(4); expect(l.map(e => [...new Set(fieldsOf(e).flatMap(f => refsIn(f.t)))])).toEqual([[], [l[0].id], [], [l[2].id]]);
  });
});

describe('a drawing brought into another one', () => {
  const target = () => { const d = new Doc(); d.add(tabIns(mk([['100', '200', '300']]), pt(0, 900))); d.add({ type: 'circle', c: pt(0, 0), r: 777 }); return d; };
  it('inserted as a block its tables read each other, not the tables of the drawing', () => {
    const d = target(), def = bringBlock(d, wholeFile(two().d, 'two.dxf')); insert(d, def.name); updateFields(d); expect(words(d.block('two')!.ents[1])).toEqual(OLD); expect(edited(d, 'two')).toEqual(NEW);
    const e = target(); bringBlock(e, wholeFile(two().d, 'two.dxf')); expect(clashes(e, wholeFile(readDxf(writeDxf(two().d)).doc, 'two.dxf')).length).toBeLessThan(2);
  });
  it('pasted as a block they stay linked', () => {
    const q = two(), d = target(), h = run(d); h.exec(cmd, pasteCmd(h, makeClip(q.d, q.d.list(), pt(0, 0)), 'block')); h.point(pt(0, 0)); const b = d.blocks.find(b => b.name.startsWith('A$C'))!; updateFields(d); expect(words(d.block(b.name)!.ents[1])).toEqual(OLD); expect(edited(d, b.name)).toEqual(NEW);
  });
  it('a field in a block that reads an object outside it follows the object or becomes plain text', () => {
    const d = new Doc(), c = d.add({ type: 'circle', c: pt(0, 0), r: 10 }), f = { t: `%<\\AcObjProp Object(%<\\_ObjId ${c}>%).Radius \\f "%lu2%pr2">%`, v: '10.00' }, t = { type: 'text', p: pt(0, 0), h: 5, rot: 0, s: '10.00', ha: 0, va: 0, fld: f, layer: '0', id: 1 } as Entity; d.defineBlock({ name: 'KT', base: pt(0, 0), ents: [t] }); const i = insert(d, 'KT');
    const e = target(), h = run(e); h.exec(cmd, pasteCmd(h, makeClip(d, [i], pt(0, 0)), 'orig')); updateFields(e); expect((e.block('KT')!.ents[0] as TextS).s).toBe('10.00'); expect((e.block('KT')!.ents[0] as TextS).fld).toBeUndefined();
    for (const r of [extract(d, d.list()), readDxf(writeDxf(d)).doc]) { const o = r.list().find(e => e.type === 'circle')!; r.replace(o.id, { type: 'circle', c: pt(0, 0), r: 25 }); updateFields(r); expect((r.block('KT')!.ents[0] as TextS).s).toBe('25.00'); }
  });
});

describe('MIRROR as AutoCAD 2027 does it', () => {
  const flip = (s: Shape, a: ReturnType<typeof pt>, b: ReturnType<typeof pt>) => { const d = new Doc(), id = d.add(s), h = run(d); h.sel = new Set([id]); h.start('MIRROR'); h.point(a); h.point(b); h.submit('Y'); return { d, e: d.list()[0] as T }; }, R = Math.PI / 180;
  it('a table stays a readable table: rows grow the other way or the corner moves', () => {
    const t = calcTab(mk([['a', 'b', 'c'], ['d', 'e', '=1+1']]), new Doc().env()), C = Math.cos(30 * R) * 90, H = 45;
    for (const [deg, axis, x, y, rot, up] of [[0, 'h', 0, 0, 0, true], [0, 'v', -90, 0, 0, false], [30, 'h', 0, 0, 330, true], [30, 'v', -C, H, 330, false], [60, 'h', H, -C, 120, false], [60, 'v', 0, 0, 120, true], [180, 'v', 90, 0, 180, false], [240, 'h', -H, C, 300, false]] as const) {
      const s = tabIns(t, pt(0, 0), deg * R), { d, e } = flip(s, pt(0, 0), axis === 'h' ? pt(100, 0) : pt(0, 100)), m = axis === 'h' ? [1, -1] : [-1, 1], b = bbox(s), g = bbox(e), key = `${deg}${axis}`;
      expect(e.p.x, key).toBeCloseTo(x, 4); expect(e.p.y, key).toBeCloseTo(y, 4); expect(Math.cos(e.rot - rot * R), key).toBeCloseTo(1); expect(!!e.def.tab.up, key).toBe(up); expect(e.sx * e.sy).toBe(1);
      expect(g.x0, key).toBeCloseTo(Math.min(m[0] * b.x0, m[0] * b.x1), 4); expect(g.y1, key).toBeCloseTo(Math.max(m[1] * b.y0, m[1] * b.y1), 4); const r = readDxf(writeDxf(d)).doc.list()[0]; expect(words(r)[1]).toEqual(['d', 'e', '2']); expect(fieldsOf(r)).toHaveLength(1);
    }
  });
  it('a tolerance frame turns but keeps the order of its rows, on screen as in the file', () => {
    const def = tolDef('DUNG_SAI_1', '{\\Fgdt;j}%%v0.5%%vA\n{\\Fgdt;f}%%v0.1', 2.5);
    for (const [deg, axis, rot] of [[0, 'h', 0], [0, 'v', 180], [30, 'h', 330], [30, 'v', 150], [60, 'h', 300]] as const) { const { d, e } = flip({ type: 'insert', def, p: pt(5, 7), sx: 1, sy: 1, rot: deg * R }, pt(0, 0), axis === 'h' ? pt(100, 0) : pt(0, 100)); expect([e.sx, e.sy]).toEqual([1, 1]); expect(Math.cos(e.rot - rot * R)).toBeCloseTo(1); const r = bbox(readDxf(writeDxf(d)).doc.list()[0]), b = bbox(e); expect(r.y0).toBeCloseTo(b.y0, 4); expect(r.x1).toBeCloseTo(b.x1, 4); }
  });
});
