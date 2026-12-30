import { expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { Doc, mkLayer } from '../src/core/doc';
import { Entity, InsertS, line } from '../src/core/entities';
import { BlockDef, expand, makeAtts } from '../src/core/blocks';
import { pt } from '../src/core/geom';
import { STANDARD } from '../src/core/style';
import { boundsOf } from '../src/core/ops';
import { Runner } from '../src/core/runner';
import { COMMANDS, insertCmd } from '../src/core/commands';
import { readDxf, writeDxf } from '../src/core/dxf';
import { LibItem, Clash, bringBlock, clashes, fileName, libBlocks, libScale, oneBlock, wholeFile } from '../src/core/library';

const ent = (e: object, id = 1): Entity => ({ layer: '0', id, ...e }) as Entity;
const nut = (n: number): BlockDef => ({ name: 'NUT', base: pt(0, 0), ents: [ent(line(pt(0, 0), pt(n, 0)))] });
function lib(n = 10) {
  const d = new Doc(), st = { ...STANDARD, name: 'GHICHU', font: 'arial.ttf' }; d.units = 6; d.addLayer({ ...mkLayer('Ong', 3, 'TAM'), frozen: true }); d.ltypes.TAM = [5, -2]; d.styles = [...d.styles, st];
  const a = nut(n), van: BlockDef = { name: 'VAN', base: pt(0, 0), ents: [ent({ type: 'insert', def: a, p: pt(1, 0), sx: 1, sy: 1, rot: 0 }), ent({ ...line(pt(0, 0), pt(0, 2)), layer: 'Ong' }, 2), ent({ type: 'text', p: pt(0, 3), h: 1, rot: 0, s: 'DN50', tag: 'DN', prompt: 'DN', ha: 0, va: 0, st }, 3)] };
  const e: InsertS = { type: 'insert', def: van, p: pt(0, 0), sx: 1, sy: 1, rot: 0 }; d.add({ ...e, att: makeAtts(e, (_, v) => v) }); d.add(line(pt(0, 0), pt(5, 5))); return d;
}
function put(d: Doc, it: LibItem, how: Clash = 'use', text = 'DN80') {
  const h = new Runner(d); h.register(COMMANDS); h.exec(h.find('INSERT')!, insertCmd(h, undefined, { def: it.def, use: () => bringBlock(d, it, how), k: libScale(d, it), rot: 0 })); h.submit('100,0'); h.submit(text); h.submit(''); return h;
}
it('brings a block with its layers, linetypes, text styles, attributes and units, in one undo step', () => {
  const d = new Doc(), from = readDxf(writeDxf(lib())).doc; d.units = 4; d.addLayer(mkLayer('ONG', 1)); const n = d.depth, it0 = oneBlock(from, 'VAN')!; expect(libBlocks(from).map(b => b.name)).toEqual(['NUT', 'VAN']); expect(clashes(d, it0)).toEqual([]);
  put(d, it0); const e = d.list()[0] as Entity & InsertS; expect([e.sx, e.sy, e.att![0].s, e.p]).toEqual([1000, 1000, 'DN80', pt(100, 0)]);
  expect(d.blocks.map(b => b.name).sort()).toEqual(['NUT', 'VAN']); expect(d.layers.filter(l => /^ong$/i.test(l.name)).length).toBe(1); expect(e.def.ents[1].layer).toBe('ONG'); expect(d.styles.some(s => s.name === 'GHICHU')).toBe(true); expect(d.ltypes.TAM).toEqual([5, -2]);
  expect(boundsOf(expand(e))!.x1).toBeCloseTo(100 + 11000, 6); const r = readDxf(writeDxf(d)).doc; expect(r.blocks.length).toBe(2); expect(writeDxf(readDxf(writeDxf(r)).doc)).toBe(writeDxf(r));
  d.undo(); expect([d.list().length, d.blocks.length, d.depth]).toEqual([0, 0, n]);
});
it('leaves nothing behind when the insertion is cancelled', () => {
  const d = new Doc(), it0 = oneBlock(lib(), 'VAN')!, h = new Runner(d); h.register(COMMANDS); h.exec(h.find('INSERT')!, insertCmd(h, undefined, { def: it0.def, use: () => bringBlock(d, it0), k: 1, rot: 0 })); h.cancel(true); expect([d.blocks.length, d.layers.length, d.dirty]).toEqual([0, 1, false]);
});
it('never replaces a block silently: same shape is reused, a different one is reported', () => {
  const mk = () => { const d = new Doc(); d.units = 6; const e: InsertS = { type: 'insert', def: nut(99), p: pt(0, 0), sx: 1, sy: 1, rot: 0 }; d.add(e); return d; }, it0 = oneBlock(lib(), 'VAN')!, len = (d: Doc, n: string) => { const e = d.block(n)!.ents[0]; return e.type === 'line' ? e.b.x : 0; };
  let d = mk(); expect(clashes(d, it0)).toEqual(['NUT']);
  put(d, it0, 'use'); expect(len(d, 'NUT')).toBe(99); expect((d.block('VAN')!.ents[0] as Entity & InsertS).def).toBe(d.block('NUT'));
  d = mk(); put(d, it0, 'rename'); expect([len(d, 'NUT'), len(d, 'NUT_1')]).toEqual([99, 10]); expect((d.block('VAN')!.ents[0] as Entity & InsertS).def.name).toBe('NUT_1');
  d = mk(); put(d, it0, 'redefine'); expect(len(d, 'NUT')).toBe(10); expect((d.list()[0] as Entity & InsertS).def).toBe(d.block('NUT')); expect(d.blocks.map(b => b.name).sort()).toEqual(['NUT', 'VAN']); d.undo(); expect(len(d, 'NUT')).toBe(99);
  // Chèn lại đúng khối đó, kể cả sau khi lưu và mở lại: không coi là khác
  d = new Doc(); d.units = 6; put(d, it0); expect(clashes(d, it0)).toEqual([]); expect(clashes(readDxf(writeDxf(d)).doc, oneBlock(readDxf(writeDxf(lib())).doc, 'VAN')!)).toEqual([]);
});
it('takes a whole file as one block and leaves xrefs behind', () => {
  const s = lib(); s.setBase(pt(1, 1)); s.add({ type: 'insert', def: { name: 'X', base: pt(0, 0), ents: [], xref: { path: 'x.dwg', state: 'missing' } }, p: pt(0, 0), sx: 1, sy: 1, rot: 0 });
  const w = wholeFile(s, 'C:\\a\\Van;cổng.dwg'); expect([w.def.name, w.lost, w.def.ents.length, w.def.base]).toEqual(['Van_cổng', 1, 2, pt(1, 1)]); expect(wholeFile(s, 'VAN.dxf').def.name).toBe('VAN_1'); expect(fileName('a/.dxf')).toBe('KHOI');
});
it('reads the library folder without following links or leaving it', async () => {
  const req = createRequire(import.meta.url), M = Module as unknown as { _load: (r: string, ...a: unknown[]) => unknown }, load = M._load; M._load = function (r, ...a) { return r === 'electron' ? { app: { getPath: () => tmpdir(), getLocale: () => 'en' }, ipcMain: { handle() {} }, dialog: {} } : load.call(this, r, ...a); };
  let L: { index(d: string, s?: () => boolean, max?: number): Promise<{ files: string[]; more: boolean }>; under(a: string, b: string): boolean }; try { L = req('../electron/library.cjs'); } finally { M._load = load; }
  const dir = mkdtempSync(join(tmpdir(), 'lib-'));
  try {
    mkdirSync(join(dir, 'van', 'cong'), { recursive: true }); mkdirSync(join(dir, '.git')); for (const f of ['a.dwg', 'b.txt', 'van/c.DXF', 'van/cong/d.dxf', '.git/e.dxf']) writeFileSync(join(dir, f), ''); try { symlinkSync(dir, join(dir, 'loop'), 'junction'); } catch { /* máy không cho tạo liên kết */ }
    expect((await L.index(dir)).files.map(f => f.replace(/\\/g, '/')).sort()).toEqual(['a.dwg', 'van/c.DXF', 'van/cong/d.dxf']); expect(await L.index(dir, undefined, 2)).toMatchObject({ more: true }); await expect(L.index(join(dir, 'none'))).rejects.toThrow();
    expect([L.under(dir, join(dir, 'a')), L.under(dir, join(dir, '..', 'x')), L.under(dir, dir + 'x'), L.under(dir, join(dir, '..a'))]).toEqual([true, false, false, true]);
  } finally { rmSync(dir, { recursive: true }); }
});
