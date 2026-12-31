import { describe, expect, it } from 'vitest';
import { Pt, pt } from '../src/core/geom';
import { Entity, InsertS, Shape, bbox, line, poly, prims } from '../src/core/entities';
import { expand, BlockDef } from '../src/core/blocks';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { mkHatch } from '../src/core/hatch';
import { readDxf, writeDxf } from '../src/core/dxf';

const setup = (ents: Shape[], at: Partial<InsertS> = {}) => {
  const doc = new Doc(), h = new Runner(doc), log: string[] = []; h.register(COMMANDS); h.log = s => { log.push(s); };
  const def: BlockDef = { name: 'K', base: pt(0, 0), ents: ents.map((e, i) => ({ ...e, layer: '0', id: i + 1 }) as Entity) }; doc.defineBlock(def);
  const id = doc.add({ type: 'insert', def: doc.block('K')!, p: pt(0, 0), sx: 1, sy: 1, rot: 0, ...at }); doc.commit();
  return { doc, h, id, log, ins: () => doc.get(id) as Entity & InsertS };
};
const clip = (s: ReturnType<typeof setup>, a: Pt, b: Pt) => { s.h.sel = new Set([s.id]); s.h.start('XCLIP'); s.h.submit('N'); s.h.submit('R'); s.h.point(a); s.h.point(b); expect(s.h.active).toBeNull(); };
const box = (e: InsertS) => { const b = bbox(e); return [b.x0, b.y0, b.x1, b.y1].map(v => +v.toFixed(6)); };
const L = [line(pt(0, 0), pt(100, 0)), line(pt(0, 50), pt(100, 50)), { type: 'circle', c: pt(50, 25), r: 20 } as Shape];

describe('XCLIP', () => {
  it('chỉ còn phần trong khung, định nghĩa khối giữ nguyên', () => {
    const s = setup(L); clip(s, pt(20, -5), pt(50, 30)); const k = expand(s.ins());
    expect(box(s.ins())).toEqual([20, 0, 50, 30]); expect(k.map(e => e.type)).toEqual(['line', 'arc']); expect(s.doc.block('K')!.ents.length).toBe(3);
  });
  it('vùng cắt đi theo khối đã xoay, co giãn; dời khối thì phần thấy dời theo', () => {
    const s = setup(L, { p: pt(200, 100), sx: 2, sy: -2, rot: Math.PI / 2 }), full = box(s.ins()), c = [(full[0] + full[2]) / 2, (full[1] + full[3]) / 2]; clip(s, pt(full[0] - 1, full[1] - 1), pt(c[0], c[1])); const b = box(s.ins());
    expect(b).toEqual([full[0], full[1], c[0], c[1]]); s.h.sel = new Set([s.id]); s.h.start('MOVE'); s.h.point(pt(0, 0)); s.h.point(pt(10, 7)); expect(box(s.ins())).toEqual([b[0] + 10, b[1] + 7, b[2] + 10, b[3] + 7]);
  });
  it('tắt, bật, đảo, bỏ', () => {
    const s = setup(L), run = (o: string) => { s.h.sel = new Set([s.id]); s.h.start('XCLIP'); s.h.submit(o); }; clip(s, pt(20, -5), pt(50, 30));
    run('OFF'); expect(expand(s.ins()).length).toBe(3); run('ON'); expect(box(s.ins())).toEqual([20, 0, 50, 30]);
    run('I'); const k = expand(s.ins()); expect(k.filter(e => e.type === 'line').length).toBe(3); expect(k.filter(e => e.type === 'arc').length).toBe(1); run('P'); expect(s.doc.list().at(-1)!.type).toBe('poly'); run('D'); expect(s.ins().cut).toBeUndefined();
  });
  it('vùng gạch, chữ, khối lồng', () => {
    const s = setup([mkHatch([poly([pt(0, 0), pt(40, 0), pt(40, 40), pt(0, 40)], true).v], 'SOLID', 1, 0), { type: 'text', p: pt(2, 2), h: 3, rot: 0, s: 'A', ha: 0, va: 0 }, { type: 'text', p: pt(30, 2), h: 3, rot: 0, s: 'B', ha: 0, va: 0 }]); clip(s, pt(-5, -5), pt(20, 20));
    const k = expand(s.ins()), g = bbox(k[0]); expect([g.x0, g.y0, g.x1, g.y1]).toEqual([0, 0, 20, 20]); expect(k.filter(e => e.type === 'text').map(e => (e as { s: string }).s)).toEqual(['A']);
    s.doc.defineBlock({ name: 'NGOAI', base: pt(0, 0), ents: [{ ...s.ins(), id: 1 }] }); const o: InsertS = { type: 'insert', def: s.doc.block('NGOAI')!, p: pt(100, 0), sx: 1, sy: 1, rot: 0 }; expect(box(o)).toEqual([100, 0, 120, 20]);
  });
  it('ghi rồi đọc lại DXF: thường, tắt, đảo', () => {
    for (const how of ['', 'OFF', 'I']) {
      const s = setup(L, { p: pt(30, 10), sx: 2, sy: 2, rot: 0.3 }); clip(s, pt(60, 20), pt(150, 90)); if (how) { s.h.sel = new Set([s.id]); s.h.start('XCLIP'); s.h.submit(how); }
      const { doc, converted } = readDxf(writeDxf(s.doc)) as { doc: Doc; converted?: unknown }, e = doc.list()[0] as InsertS; void converted;
      const a = expand(s.ins()), b = expand(e); expect(b.length).toBe(a.length); expect(!!e.cut!.off).toBe(how === 'OFF'); const A = box(s.ins()); box(e).forEach((v, i) => expect(v).toBeCloseTo(A[i], 5));
      expect(b.flatMap(x => prims(x)).length).toBe(a.flatMap(x => prims(x)).length);
    }
  });
});
