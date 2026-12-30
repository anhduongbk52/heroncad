import { expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { Entity, InsertS, Shape, area } from '../src/core/entities';
import { expand } from '../src/core/blocks';
import { boundsOf } from '../src/core/ops';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { readDxf, writeDxf } from '../src/core/dxf';
import { clashes } from '../src/core/library';
import { collect, firstSpec, tabulate } from '../src/core/dataex';
import { KINDS, KindId, PartSpec, badPart, boxR, changeParts, parsePart, partCmd, partCode, partDef, partOf, partSize, profile, sizeSpec, threadLen } from '../src/core/parts';

/** Diện tích công bố, cm2 (ArcelorMittal Orange Book). */
const AREA: Record<string, string> = {
  ipe: 'IPE 80:7.6 IPE 100:10.3 IPE 120:13.2 IPE 140:16.4 IPE 160:20.1 IPE 180:23.9 IPE 200:28.5 IPE 220:33.4 IPE 240:39.1 IPE 270:45.9 IPE 300:53.8',
  upn: 'UPN 80:11 UPN 100:13.5 UPN 120:17 UPN 140:20.4 UPN 160:24 UPN 180:28 UPN 200:32.2 UPN 220:37.4 UPN 240:42.3 UPN 260:48.3 UPN 300:58.8',
  angle: 'L 40x4:3.08 L 50x5:4.8 L 60x6:6.91 L 63x6:7.29 L 70x7:9.4 L 75x8:11.4 L 80x8:12.3 L 90x9:15.5 L 100x10:19.2 L 120x12:27.5 L 150x15:43',
};
it('draws every steel section with the published area', () => {
  for (const [k, s] of Object.entries(AREA)) { const m = [...s.matchAll(/([A-Z]+ [\dx]+):([\d.]+)/g)]; expect(m.map(x => x[1])).toEqual(Object.keys(KINDS[k as KindId].sizes)); for (const [, n, a] of m) { const got = area(profile(sizeSpec(k as KindId, n))[0])! / 100; expect(Math.abs(got - +a), `${n} ${got}`).toBeLessThan(0.08); } }
  const b = profile(sizeSpec('box', '')); expect((area(b[0])! - area(b[1])!) / 100).toBeCloseTo((100 * 50 - 92 * 42 - (4 - Math.PI) * (64 - 16)) / 100, 6); expect([4, 6, 8, 12].map(boxR)).toEqual([8, 12, 20, 36]);
});
it('follows ISO 4014 thread lengths', () => { expect([[5, 50], [8, 40], [12, 100], [12, 150], [16, 250], [30, 200]].map(([d, l]) => threadLen(d, l))).toEqual([16, 22, 30, 36, 57, 72]); });
it('builds all sizes and views, and reads its own code back', () => {
  for (const k of Object.keys(KINDS) as KindId[]) for (const n of [...Object.keys(KINDS[k].sizes), '']) for (const view of KINDS[k].views) {
    const p: PartSpec = { ...sizeSpec(k, n), view }; expect(badPart(p)).toBeNull(); expect(parsePart(partCode(p))).toEqual(p); const d = partDef(p), b = boundsOf(expand({ type: 'insert', def: d, p: { x: 0, y: 0 }, sx: 1, sy: 1, rot: 0 }))!; expect(b.x1 - b.x0).toBeGreaterThan(0); expect(d.name).not.toMatch(/[<>/\\":;?*|=,`]/); expect(JSON.stringify(d.ents)).not.toContain('null');
  }
  for (const s of ['', 'bolt', 'bolt;view=side;size=M13;L=5', 'bolt;view=side;size=M12;L=-5', 'constructor;view=side', 'box;view=section;h=100;b=50;t=30;R=8;L=1', 'ipe;view=section;size=toString;L=1']) expect(parsePart(s)).toBeNull();
});
function place(d: Doc, p: PartSpec, ...at: string[]) { const h = new Runner(d); h.register(COMMANDS); h.exec(h.find('INSERT')!, partCmd(h, p)); for (const a of at) h.submit(a); h.submit(''); return h; }
it('places, counts, resizes and survives DXF', () => {
  const d = new Doc(), bolt = sizeSpec('bolt', 'M12'); d.units = 4; bolt.v.L = 60; place(d, bolt, '0,0', 'R', '90', '50,0'); const beam = sizeSpec('ipe', 'IPE 200'); beam.v.L = 1500; place(d, beam, '0,300'); beam.v.L = 2500.5; place(d, beam, '0,600');
  expect(d.blocks.map(b => b.name).sort()).toEqual(['IPE200_SECTION', 'ISO4014_M12x60_SIDE']);
  const s = { ...firstSpec(true), cols: ['PART', 'SIZE', 'STANDARD', 'LENGTH'].map(t => ({ k: `att:${t}` })).concat({ k: 'count' }), sort: undefined }, rows = (d: Doc) => tabulate(collect(d, s, ''), s).rows.map(r => r.slice(1));
  const want = [['M12x60', 'ISO 4014', 60, 2], ['IPE 200', 'EN 10365', 1500, 1], ['IPE 200', 'EN 10365', 2500.5, 1]]; expect(rows(d)).toEqual(want);
  const r = readDxf(writeDxf(d)).doc; expect(rows(r)).toEqual(want); expect(partOf(r.list()[0] as Shape)).toEqual(bolt); expect(writeDxf(readDxf(writeDxf(r)).doc)).toBe(writeDxf(r)); expect(clashes(r, { def: partDef(bolt), from: new Doc(), k: 1, lost: 0 })).toEqual([]);
  place(r, bolt, '99,0'); expect(r.blocks.length).toBe(2); // mở lại rồi đặt tiếp vẫn dùng chung khối
  const big = sizeSpec('bolt', 'M16', bolt), n = r.depth, id = r.list()[1].id; expect(changeParts(r, [id, 1e9], big)).toBe(1); const e = r.get(id) as Entity & InsertS; expect([e.p.x, e.rot, e.def.name, partSize(partOf(e as Shape)!)]).toEqual([50, Math.PI / 2, 'ISO4014_M16x60_SIDE', 'M16x60']); expect(r.depth).toBe(n + 1); r.undo(); expect(partOf(r.get(id) as Shape)!.size).toBe('M12');
});
it('converts millimetres to the drawing units and never overwrites a block of the same name', () => {
  const d = new Doc(); d.units = 1; const p = sizeSpec('washer', 'M10'); d.defineBlock({ ...partDef(p), ents: [] }); place(d, p, '0,0'); const e = d.list()[0] as Entity & InsertS; expect(e.sx).toBeCloseTo(1 / 25.4, 12); expect(e.def.name).toBe('ISO7089_M10_SIDE_1'); expect(d.block('ISO7089_M10_SIDE')!.ents).toEqual([]);
});
