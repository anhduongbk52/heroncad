import { expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { Doc, mkLayer } from '../src/core/doc';
import { AttS, Entity, InsertS, Shape, line, poly } from '../src/core/entities';
import { BlockDef, makeAtts } from '../src/core/blocks';
import { pt } from '../src/core/geom';
import { mkHatch } from '../src/core/hatch';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { tabIns } from '../src/core/table';
import { readDxf, writeDxf } from '../src/core/dxf';
import { Spec, collect, extractTab, extracts, firstSpec, formulaLike, packSpec, parseSpec, tabulate, toCsv, toXlsx, toRefresh, typed } from '../src/core/dataex';

const tag = (t: string, s: string, y = 0): Entity => ({ type: 'text', p: pt(0, y), h: 2, rot: 0, s, tag: t, ha: 0, va: 0, layer: '0', id: 50 + y }) as Entity;
const bolt: BlockDef = { name: 'BULONG', base: pt(0, 0), ents: [{ ...line(pt(0, 0), pt(10, 0)), layer: '0', id: 1 }, tag('SIZE', 'M10'), tag('QTY', '2', 1)] };
const set: BlockDef = { name: 'CUM', base: pt(0, 0), ents: [{ type: 'insert', def: bolt, p: pt(0, 0), sx: 1, sy: 1, rot: 0, layer: '0', id: 1 } as Entity, { type: 'insert', def: bolt, p: pt(20, 0), sx: 1, sy: 1, rot: 0, layer: '0', id: 2 } as Entity] };
const ins = (def: BlockDef, x: number, val: Record<string, string> = {}, sx = 1): InsertS => { const e: InsertS = { type: 'insert', def, p: pt(x, 0), sx, sy: 1, rot: 0 }; return { ...e, att: makeAtts(e, (t, v) => val[t] ?? v) as AttS[] }; };
function make() {
  const d = new Doc(); d.addLayer(mkLayer('ONG', 1)); d.addLayer({ ...mkLayer('TAT', 2), visible: false });
  d.add(ins(bolt, 0)); d.add(ins(bolt, 10, { SIZE: 'M12' })); d.add(ins(bolt, 20, {}, -1)); d.add(ins(bolt, 30), { layer: 'TAT' }); d.add(ins(set, 100, {}, 2));
  d.add(line(pt(0, 0), pt(30, 40)), { layer: 'ONG' }); d.add(line(pt(0, 0), pt(0, 25.5)), { layer: 'ONG' }); d.add(poly([pt(0, 0), pt(10, 0), pt(10, 10), pt(0, 10)], true));
  return d;
}
const S = (o: Partial<Spec> = {}): Spec => ({ ...firstSpec(true), ...o }), run = (d: Doc, s: Spec) => tabulate(collect(d, s, 'a.dxf'), s);

it('counts blocks like BLOCKLIST: top level, mirrored included, hidden layers left out', () => {
  const d = make(), g = run(d, S()); expect(g.rows).toEqual([[1, 'BULONG', 3], [2, 'CUM', 1]]); expect(g.head.length).toBe(3);
  const h = new Runner(d); h.register(COMMANDS); h.submit('BLOCKLIST'); h.submit('0,0'); const t = d.list().at(-1)!; expect(t.type === 'insert' && t.def.tab!.cells.slice(-2).map(r => r.map(c => c.s))).toEqual([['1', 'BULONG', '3'], ['2', 'CUM', '1']]);
  // Bảng vừa đặt không bị đếm là khối
  expect(run(d, S()).rows).toEqual(g.rows);
  expect(run(d, S({ hidden: true })).rows[0]).toEqual([1, 'BULONG', 4]);
  expect(run(d, S({ nested: true })).rows).toEqual([[1, 'BULONG', 5], [2, 'CUM', 1]]);
  expect(run(d, S({ cols: [{ k: 'name' }, { k: 'mirror' }, { k: 'count' }], sort: undefined })).rows.map(r => r[2])).toEqual([2, 1, 1]);
});
it('counts blocks inside xrefs only when asked, never the xref itself', () => {
  const d = new Doc(), x: BlockDef = { name: 'NEN', base: pt(0, 0), ents: set.ents, xref: { path: 'nen.dwg', state: 'ok' } }; d.add(ins(x, 0));
  expect(run(d, S()).rows).toEqual([]); expect(run(d, S({ xref: true })).rows).toEqual([[1, 'BULONG', 2]]);
});
it('measures length and area in world size, sums and totals', () => {
  const d = make(), s = S({ only: 'all', nested: true, cols: [{ k: 'layer' }, { k: 'type' }, { k: 'count' }, { k: 'len', sum: true }, { k: 'area', sum: true }], where: [{ k: 'len', op: '>', v: '0' }], sort: { k: 'len', desc: true }, total: true }), g = run(d, s);
  // Đoạn 10 trong khối: 3 khối ngoài cùng, 2 trong CUM đã phóng 2 lần
  expect(g.rows.map(r => [r[0], r[2], r[3], r[4]])).toEqual([['ONG', 2, 75.5, null], ['0', 5, 70, null], ['0', 1, 40, 100]]); expect(g.total!.slice(2)).toEqual([8, 185.5, 100]);
  const o = new Doc(); o.add(mkHatch([poly([pt(0, 0), pt(10, 0), pt(10, 10), pt(0, 10)], true).v, poly([pt(2, 2), pt(4, 2), pt(4, 4), pt(2, 4)], true).v], 'SOLID', 1, 0)); expect(collect(o, s, '')[0].v.area).toBeCloseTo(96, 9);
  o.units = 6; expect(collect(o, s, '', undefined, 4)[0].v.area).toBeCloseTo(96e6, 0);
});
it('filters, merges on attributes and keeps codes as text', () => {
  const d = make(), c = [{ k: 'att:SIZE' }, { k: 'count' }, { k: 'att:QTY', sum: true }], g = run(d, S({ cols: c, where: [{ k: 'name', op: '=', v: 'bulong' }], sort: { k: 'att:SIZE' } }));
  expect(g.rows).toEqual([['M10', 2, 4], ['M12', 1, 2]]); expect(run(d, S({ cols: c, where: [{ k: 'att:SIZE', op: 'no', v: '12' }, { k: 'name', op: 'has', v: 'LON' }] })).rows).toEqual([['M10', 2, 4]]);
  expect(run(d, S({ merge: false })).rows.length).toBe(4); expect(['12', '-3.5', '007', '1.10', '1e5', ' ', '=1'].map(typed)).toEqual([12, -3.5, '007', '1.10', '1e5', ' ', '=1']);
});
it('writes CSV with a BOM, safe text and the separator Excel expects', () => {
  const d = new Doc(); for (const s of ['=HYPERLINK("http://a")', '+1', '-5', '@SUM(A1)', 'Ống, "lớn"', ' =1']) d.add(ins(bolt, 0, { SIZE: s })); d.add(line(pt(0, 0), pt(1.25, 0)));
  const g = tabulate(collect(d, S(), 'a'), S({ only: 'all', cols: [{ k: 'att:SIZE' }, { k: 'len' }], sort: undefined, merge: false }));
  const a = toCsv(g, 2), l = a.split('\r\n'); expect(a.charCodeAt(0)).toBe(0xfeff); expect(l.slice(1, 8)).toEqual(['"\'=HYPERLINK(""http://a"")",', "'+1,", '-5,', "'@SUM(A1),", '"Ống, ""lớn""",', "' =1,", ',1.25']);
  expect(toCsv(g, 2, true).split('\r\n')[7]).toBe(';1,25'); expect(['-', '＝1', '\t1', 'a=1'].map(formulaLike)).toEqual([true, true, true, false]);
});
it('writes a real XLSX: numbers in number cells, text never a formula', async () => {
  const d = new Doc(); d.add(ins(bolt, 0, { SIZE: '=1+1<&>\u0001', QTY: '7' })); d.add(ins(bolt, 0, { SIZE: '_x0041_', QTY: '1.5' }));
  const g = tabulate(collect(d, S(), 'a'), S({ cols: [{ k: 'att:SIZE', t: 'Cỡ' }, { k: 'att:QTY', sum: true }], sort: undefined, total: true })), parts = toXlsx(g, { title: 'A/B', dec: 2 }), sh = parts.at(-1)!.text;
  expect(sh).toContain('<c r="A2" t="inlineStr" s="3"><is><t xml:space="preserve">=1+1&lt;&amp;&gt;</t></is></c><c r="B2" s="0"><v>7</v></c>'); expect(sh).toContain('_x005F_x0041_'); expect(sh).toContain('<c r="B3" s="0"><v>1.5</v></c>'); expect(sh).toContain('<v>8.5</v>'); expect(sh).not.toContain('<f>');
  const dir = mkdtempSync(join(tmpdir(), 'dx-')); try { const f = join(dir, 'a.xlsx'); await createRequire(import.meta.url)('../electron/zip.cjs')(f, parts.map(p => ({ name: p.name, data: async () => Buffer.from(p.text) }))); const b = readFileSync(f), n = b.readUInt16LE(26), z = b.readUInt32LE(18); expect(b.subarray(30, 30 + n).toString()).toBe('[Content_Types].xml'); expect(inflateRawSync(b.subarray(30 + n, 30 + n + z)).toString()).toContain('spreadsheetml'); } finally { rmSync(dir, { recursive: true }); }
});
it('keeps the recipe in the table through DXF, twice, and updates in place', () => {
  const d = make(), s = S({ title: 'Bảng ^ khối', where: [{ k: 'att:Cỡ', op: '!=', v: 'x y' }], files: undefined }), t = extractTab(run(d, s), s, 2.5), id = d.add(tabIns(t, pt(200, 0)));
  const a = writeDxf(d), r = readDxf(a).doc, x = extracts(r.every()); expect(x.length).toBe(1); expect([[], [x[0].e.id], [r.every().find(e => e.id !== x[0].e.id)!.id]].map(l => toRefresh(r.every(), new Set(l)).length)).toEqual([1, 1, 1]); expect(x[0].s).toEqual(parseSpec(packSpec(s))); expect(x[0].s.title).toBe('Bảng ^ khối'); expect(extracts(readDxf(writeDxf(r)).doc.every())[0].s).toEqual(x[0].s);
  d.add(ins(bolt, 50)); const old = d.get(id) as Shape & InsertS, n = extractTab(run(d, s), s, 0, undefined, old.def.tab); expect(n.cells[2].map(c => c.s)).toEqual(['1', 'BULONG', '4']); expect(n.style).toBe(old.def.tab!.style); expect(n.cols.length).toBe(3);
});
it('never rounds a number stored in an attribute', () => {
  const d = new Doc(); for (const s of ['0.121', '0.124', '0.124']) d.add(ins(bolt, 1.23456, { SIZE: s })); const c = S({ cols: [{ k: 'att:SIZE' }, { k: 'x' }, { k: 'count' }], sort: undefined }), g = run(d, c);
  expect(toCsv(g, 2).split('\r\n').slice(1, 3)).toEqual(['0.121,1.23,1', '0.124,1.23,2']);
});
it('rejects a damaged recipe', () => {
  for (const x of ['', '{}', 'null', '{"src":"doc","space":"model","cols":[{"k":"__proto__"}],"where":[],"title":""}', '{"src":"files","space":"model","cols":[{"k":"no"}],"where":[],"title":""}']) expect(parseSpec(x)).toBeNull();
  expect(parseSpec(packSpec({ ...S(), dec: 99, where: [{ k: 'name', op: 'zz' as never, v: '' }] }))).toMatchObject({ dec: 8, where: [] });
});
