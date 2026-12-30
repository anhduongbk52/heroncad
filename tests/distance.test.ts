/** Đo chiều dài, góc bằng hai điểm ở các chỗ hỏi số; ghi kích thước cho nét nằm trong khối. */
import { expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { MORE } from '../src/core/commands2';
import { MORE8 } from '../src/core/commands8';
import { DimS, Entity, InsertS, PolyS, Shape, dimValue, line } from '../src/core/entities';
import { pt } from '../src/core/geom';

const run = () => { const h = new Runner(new Doc()), errs: string[] = []; h.register([...COMMANDS, ...MORE, ...MORE8]); h.log = (s, e) => { if (e) errs.push(s); }; const go = (...a: string[]) => { h.start(a[0]); a.slice(1).forEach(s => h.submit(s)); }; return { h, errs, go }; };
const pts = (h: Runner) => (h.doc.list().at(-1) as unknown as PolyS).v.map(v => [v.x, v.y]);

it('measures the sides of a rectangle with two points each', () => {
  const { h, go, errs } = run(); go('RECTANG', '0,0', 'D', '200,200', '230,240', '300,0', '300,12', '5,5'); expect(pts(h)).toEqual([[0, 0], [50, 0], [50, 12], [0, 12]]); expect(errs).toEqual([]);
  go('RECTANG', 'F', '0,0', '3,4'); h.submit('100,0'); h.submit('@40,20'); expect(h.doc.list().at(-1)).toMatchObject({ type: 'poly' }); expect(pts(h)).toContainEqual([105, 0]);
});
it('keeps relative coordinates counted from the last real point', () => {
  const { h, go } = run(); go('LINE', '10,10', '20,10', ''); go('OFFSET', '0,0', '3,4'); expect(h.mem.offset).toBe(5); h.cancel(); expect(h.last).toEqual(pt(20, 10));
});
it('asks again when the measured length is not allowed, and still takes numbers and Enter', () => {
  const { h, go, errs } = run(); go('RECTANG', '0,0', 'D', '7,7', '7,7'); expect(errs).toHaveLength(1); ['30', '20', '5,5'].forEach(s => h.submit(s)); expect(pts(h)[2]).toEqual([30, 20]);
  go('RECTANG', '100,0', 'D', '', '', '105,5'); expect(pts(h)[2]).toEqual([130, 20]);
});

const def = { name: 'LO', base: pt(0, 0), ents: [{ type: 'arc', c: pt(0, 0), r: 10, a0: 0, a1: Math.PI, layer: '0', id: 1 }, { ...line(pt(-10, -5), pt(10, -5)), layer: '0', id: 2 }] as Entity[] };
const ins = (o: Partial<InsertS> = {}): InsertS => ({ type: 'insert', def, p: pt(100, 100), sx: 1, sy: 1, rot: 0, ...o });
const measure = (cmd: string, s: Shape, at: [number, number], ...then: string[]) => { const r = run(), id = r.h.doc.add(s); r.h.start(cmd); if (cmd === 'DIMLINEAR' || cmd === 'DIMALIGNED') r.h.submit(''); r.h.pick(id, pt(...at)); then.forEach(t => r.h.submit(t)); const d = r.h.doc.list().find(e => e.type === 'dim'); return { v: d ? dimValue(d as unknown as DimS) : null, ...r, id }; };
it('dimensions arcs and lines inside a block', () => {
  expect(measure('DIMDIAMETER', ins(), [100, 110], '100,130').v).toBeCloseTo(20); expect(measure('DIMRADIUS', ins(), [100, 110], '100,130').v).toBeCloseTo(10);
  expect(measure('DIMLINEAR', ins(), [100, 95], '100,80').v).toBeCloseTo(20); expect(measure('DIMANGULAR', ins(), [100, 110], '100,130').v).toBeCloseTo(180); expect(measure('DIMARC', ins(), [100, 110], '100,130').v).toBeCloseTo(31.4159, 3);
  const c = measure('DIMCENTER', ins(), [100, 110], ''); expect(c.h.doc.list().length).toBeGreaterThan(1);
});
it('follows rotation, scale, mirroring, nesting and external references', () => {
  expect(measure('DIMRADIUS', ins({ rot: Math.PI / 2, sx: 2, sy: 2 }), [80, 100], '50,100').v).toBeCloseTo(20); expect(measure('DIMRADIUS', ins({ sx: -1 }), [100, 110], '100,130').v).toBeCloseTo(10);
  const outer = { name: 'NGOAI', base: pt(0, 0), ents: [{ ...ins({ p: pt(5, 0), rot: Math.PI / 2 }), layer: '0', id: 1 }] as Entity[] }; expect(measure('DIMDIAMETER', ins({ def: outer, sx: 3, sy: 3 }), [85, 100], '50,100').v).toBeCloseTo(60);
  const x = { ...def, name: 'REF', xref: { path: 'a.dxf', state: 'ok' as const } }; expect(measure('DIMDIAMETER', ins({ def: x }), [100, 110], '100,130').v).toBeCloseTo(20);
});
it('asks for another object instead of stopping', () => {
  const r = measure('DIMRADIUS', ins({ sx: 2 }), [100, 110]); expect(r.v).toBeNull(); expect(r.errs).toHaveLength(1); expect(r.h.req?.kind).toBe('pick');
  r.h.pick(r.h.doc.add(line(pt(0, 0), pt(9, 0))), pt(4, 0)); expect(r.errs).toHaveLength(2); r.h.pick(r.h.doc.add({ type: 'circle', c: pt(0, 50), r: 7 }), pt(7, 50)); r.h.submit('20,50'); expect(dimValue(r.h.doc.list().at(-1) as unknown as DimS)).toBeCloseTo(7);
});
it('takes the rotation of new text from its insertion point with a single click', () => {
  const { h, go } = run(); go('TEXT', '10,10', '5', '20,20'); expect(h.req?.kind).toBe('text'); h.submit('AB'); expect(h.doc.list().at(-1)).toMatchObject({ type: 'text', s: 'AB', rot: expect.closeTo(Math.PI / 4, 9) });
});
