import { describe, expect, it } from 'vitest';
import { Pt, dist, dot, pt, sub, unit } from '../src/core/geom';
import { DimS, Entity, bbox, dimGeo, dimValue, line } from '../src/core/entities';
import { jogPts } from '../src/core/dimx';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { readDxf, writeDxf } from '../src/core/dxf';

const setup = () => { const doc = new Doc(), h = new Runner(doc), log: string[] = []; h.register(COMMANDS); h.log = s => { log.push(s); }; const dim = (g: Partial<DimS>) => { const id = doc.add({ type: 'dim', kind: 'linear', p1: pt(0, 0), p2: pt(100, 0), p3: pt(50, 20), rot: 0, ...doc.dimProps('linear'), ...g } as DimS); doc.commit(); return id; }; return { doc, h, log, dim, get: (id: number) => doc.get(id) as Entity & DimS }; };
const back = (d: Doc) => readDxf(writeDxf(d)).doc.list().filter(e => e.type === 'dim') as (Entity & DimS)[];
const near = (g: ReturnType<typeof dimGeo>, p: Pt) => Math.min(...g.segs.map(([a, b]) => { const u = unit(sub(b, a)), t = Math.max(0, Math.min(dist(a, b), dot(sub(p, a), u))); return dist({ x: a.x + u.x * t, y: a.y + u.y * t }, p); }));

describe('phần thêm của kích thước', () => {
  it('DIMBREAK tự tìm chỗ cắt, dời theo kích thước, bỏ được, giữ qua DXF', () => {
    const { doc, h, dim, get } = setup(), id = dim({}); doc.add(line(pt(20, 10), pt(20, 40))); doc.add(line(pt(-10, 10), pt(10, 10))); const old = dimGeo(get(id));
    h.sel = new Set([id]); h.start('DIMBREAK'); h.submit(''); const e = get(id), g = dimGeo(e); expect(e.x!.brk!.length).toBe(2); expect(g.segs.length).toBe(old.segs.length + 2); expect(near(g, pt(20, 20))).toBeCloseTo(e.h * 0.75, 6); expect(near(g, pt(0, 10))).toBeCloseTo(e.h * 0.75, 6);
    h.sel = new Set([id]); h.start('MOVE'); h.point(pt(0, 0)); h.point(pt(5, 100)); expect(near(dimGeo(get(id)), pt(25, 120))).toBeCloseTo(e.h * 0.75, 6);
    const [r] = back(doc); expect(r.x).toEqual(get(id).x); expect(dimGeo(r).segs.length).toBe(g.segs.length);
    h.sel = new Set([id]); h.start('DIMBREAK'); h.submit('R'); expect(get(id).x).toBeUndefined();
  });
  it('DIMBREAK trên kích thước góc cắt cung', () => {
    const { h, dim, get, doc } = setup(), id = dim({ kind: 'angular', p1: pt(50, 0), p2: pt(0, 50), p4: pt(0, 0), p3: pt(40, 40), ...doc.dimProps('angular') }); const a = dimGeo(get(id)).arcs.reduce((s, x) => s + Math.abs(x.sw) * x.r, 0); doc.add(line(pt(0, 0), pt(80, 20)));
    h.sel = new Set([id]); h.start('DIMBREAK'); h.submit(''); const e = get(id); expect(e.x!.brk!.length).toBe(1); expect(a - dimGeo(e).arcs.reduce((s, x) => s + Math.abs(x.sw) * x.r, 0)).toBeCloseTo(e.h * 1.5, 1);
  });
  it('DIMJOGGED: số đo là bán kính thật, hai đoạn song song, đọc ghi DXF', () => {
    const { doc, h } = setup(), id = doc.add({ type: 'arc', c: pt(0, -500), r: 500, a0: 1.4, a1: 1.75 }); doc.commit();
    h.start('DIMJOGGED'); h.pick(id, pt(0, 0)); h.point(pt(30, -100)); h.point(pt(10, -20)); h.point(pt(20, -60)); expect(h.active).toBeNull();
    const e = doc.list().at(-1) as Entity & DimS, g = dimGeo(e); expect(dimValue(e)).toBeCloseTo(500, 9); expect(g.text.s).toBe('R500'); const { q, z } = jogPts(e, Math.PI / 4)!, u = unit(sub(e.p2, e.p1)); expect(Math.abs(dot(unit(sub(z, pt(30, -100))), u))).toBeCloseTo(1, 9); expect(Math.abs(dot(unit(sub(z, q)), u))).toBeCloseTo(Math.SQRT1_2, 9);
    const b = bbox(e); expect(b.y0).toBeGreaterThan(-101); const s = writeDxf(doc); expect(s).toContain('LARGE_RADIAL_DIMENSION');
    // Mã điểm như AutoCAD: 10 tâm thật, 13 tâm giả, 14 điểm gãy, 15 điểm trên cung
    const L = s.split(/\r?\n/).map(x => x.trim()), i = L.indexOf('LARGE_RADIAL_DIMENSION', L.indexOf('ENTITIES')), at = (c: number) => { for (let k = i + 1; k < L.length && L[k] !== '0'; k += 2) if (L[k] === String(c)) return pt(+L[k + 1], +L[k + 3]); return pt(NaN, NaN); };
    for (const [c, p] of [[10, pt(0, -500)], [13, pt(30, -100)], [14, e.x!.jog!.j], [15, e.p2]] as const) expect(dist(at(c), p)).toBeLessThan(1e-6);
    const [r] = back(doc); expect(dimGeo(r).segs.flat().every((p, i) => dist(p, g.segs.flat()[i]) < 1e-6)).toBe(true);
  });
  it('DIMJOGLINE và DIMINSPECT', () => {
    const { doc, h, dim, get } = setup(), id = dim({}); const n = dimGeo(get(id)).segs.length; h.start('DIMJOGLINE'); h.pick(id, pt(20, 20)); h.point(pt(20, 20)); const g = dimGeo(get(id)); expect(g.segs.length).toBe(n + 4); expect(near(g, pt(20, 20))).toBeLessThan(1e-9);
    h.sel = new Set([id]); h.start('DIMINSPECT'); h.submit('A'); h.submit('R'); h.submit('A1'); h.submit('50%'); expect(h.active).toBeNull(); const e = get(id), k = dimGeo(e); expect(k.more.map(t => t.s)).toEqual(['A1', '50%']); expect(k.deco.length).toBeGreaterThan(20);
    const [r] = back(doc); expect(r.x).toEqual(e.x); h.sel = new Set([id]); h.start('DIMINSPECT'); h.submit('R'); expect(get(id).x).toEqual({ line: pt(20, 20) });
  });
  it('DIMBREAK không ngắt ngay đầu mũi tên', () => {
    const doc = new Doc(), h = new Runner(doc); h.register(COMMANDS); const run = (...a: (string | Pt)[]) => { h.start('DIMLINEAR'); for (const x of a) if (typeof x === 'string') h.submit(x); else h.point(x); return doc.list().at(-1)!.id; };
    const a = run(pt(0, 130), pt(100, 130), pt(50, 150)); run(pt(0, 130), pt(100, 130), pt(50, 165)); doc.add({ type: 'line', a: pt(30, 120), b: pt(30, 180) }); doc.commit(); h.sel = new Set([a]); h.start('DIMBREAK'); h.submit(''); const e = doc.get(a)!; expect(e.type === 'dim' && e.x!.brk!.map(b => b.c)).toEqual([pt(30, 150)]);
  });
});
