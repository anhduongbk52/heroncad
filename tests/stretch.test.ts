/** Quét chọn nhiều khung, STRETCH, điểm nắm giữa cạnh và của hatch. */
import { describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { ArcS, DimS, dimFoot, dimValue, HatchS, inWindow, LineS, PolyS, Shape, area, line, poly } from '../src/core/entities';
import { mkHatch } from '../src/core/hatch';
import { grips, moveGrip } from '../src/core/ops';
import { pt } from '../src/core/geom';

const run = (...es: Shape[]) => { const h = new Runner(new Doc()), errs: string[] = []; h.register(COMMANDS); h.log = (s, e) => { if (e) errs.push(s); }; h.view.box = () => ({ x0: 0, y0: 0, x1: 200, y1: 200 }); const ids = es.map(e => h.doc.add(e)); return { h, errs, ids, go: (...a: string[]) => { h.start('STRETCH'); a.forEach(s => h.submit(s)); return ids.map(i => h.doc.get(i)!); } }; };
const two = () => run(line(pt(0, 0), pt(100, 0)), line(pt(0, 20), pt(100, 20)));
const xy = (e: Shape) => { const l = e as LineS; return [l.a.x, l.a.y, l.b.x, l.b.y]; };
const C1 = ['C', '110,-5', '90,5'], C2 = ['C', '110,15', '90,25'], MOVE = ['', '0,0', '10,5'];

it('counts every crossing window, and drops what was removed', () => {
  expect(two().go(...C1, ...C2, ...MOVE).map(xy)).toEqual([[0, 0, 110, 5], [0, 20, 110, 25]]);
  expect(two().go(...C1, ...C2, 'R', '50,20', ...MOVE).map(xy)).toEqual([[0, 0, 110, 5], [0, 20, 100, 20]]);
});
it('moves objects whole when picked one by one or by a window', () => {
  expect(two().go(...C1, '50,20', ...MOVE).map(xy)).toEqual([[0, 0, 110, 5], [10, 25, 110, 25]]);
  const r = run(poly([pt(50, 40), pt(60, 40), pt(60, 50), pt(50, 50)], true), line(pt(0, 0), pt(100, 0))).go('W', '45,35', '65,55', ...C1, ...MOVE);
  expect((r[0] as unknown as PolyS).v.map(v => [v.x, v.y])).toEqual([[60, 45], [70, 45], [70, 55], [60, 55]]); expect(xy(r[1])).toEqual([0, 0, 110, 5]);
});
it('keeps the height of an arc when one end moves', () => {
  const a = run({ type: 'arc', c: pt(50, 60), r: 20, a0: 0, a1: Math.PI }).go('C', '80,50', '60,65', ...MOVE)[0] as unknown as ArcS;
  expect(a.c.x).toBeCloseTo(55.575, 2); expect(a.c.y).toBeCloseTo(56.747, 2); expect(a.r).toBeCloseTo(25.781, 2); expect((a.a0 * 180) / Math.PI).toBeCloseTo(18.67, 1); expect((a.a1 * 180) / Math.PI).toBeCloseTo(172.75, 1);
});
it('forgets old windows when the selection starts again', () => {
  const r = two(); r.go(...C1, ...MOVE); const b = r.go('C', '110,15', '90,25', ...MOVE);
  expect(b.map(xy)).toEqual([[0, 0, 110, 5], [0, 20, 110, 25]]); expect(r.errs).toEqual([]);
});
it('stretches a rectangle by the middle of a side and bends an arc side', () => {
  const p: PolyS = poly([pt(0, 0), pt(10, 0), pt(10, 5), pt(0, 5)], true); expect(grips(p)).toHaveLength(8); expect(grips({ ...p, closed: false })).toHaveLength(7);
  const q = moveGrip(p, 5, pt(14, 2.5)) as PolyS; expect(q.v.map(v => [v.x, v.y])).toEqual([[0, 0], [14, 0], [14, 5], [0, 5]]);
  expect((moveGrip(p, 7, pt(-1, 2.5)) as PolyS).v.map(v => v.x)).toEqual([-1, 10, 10, -1]);
  for (const b of [0.5, -0.5]) { const c: PolyS = { type: 'poly', closed: false, v: [{ x: 0, y: 0, b }, { x: 10, y: 0, b: 0 }] }, m = grips(c)[2]; for (const y of [m.y * 1.6, -3]) { const g = grips(moveGrip(c, 2, pt(5, y)))[2]; expect(g.x).toBeCloseTo(5); expect(g.y).toBeCloseTo(y); } }
});
it('resizes a hatch by its corners, sides and centre', () => {
  const sq = (a: number, b: number) => [pt(a, a), pt(b, a), pt(b, b), pt(a, b)].map(p => ({ ...p, b: 0 })), h = mkHatch([sq(0, 100), sq(40, 60)], 'ANSI31', 1, 0), g = grips(h), A = (e: Shape) => area(e)!;
  expect(g).toHaveLength(17); expect(g[16]).toMatchObject({ x: 50, y: 50, hub: true });
  const c = moveGrip(h, 2, pt(120, 120)) as HatchS; expect(c.loops[0][2]).toMatchObject({ x: 120, y: 120 }); expect(c.loops[1]).toBe(h.loops[1]);
  const s = moveGrip(h, 9, pt(130, 50)) as HatchS; expect(s.loops[0].map(v => v.x)).toEqual([0, 130, 130, 0]); expect((moveGrip(h, 13, pt(70, 50)) as HatchS).loops[1].map(v => v.x)).toEqual([40, 70, 70, 40]);
  const m = moveGrip(h, 16, pt(60, 50)) as HatchS; expect(m.loops[1][0].x).toBeCloseTo(50); expect(A(m)).toBeCloseTo(A(h));
  const many = mkHatch([Array.from({ length: 300 }, (_, i) => ({ x: Math.cos(i / 48), y: Math.sin(i / 48), b: 0 }))], 'SOLID', 1, 0); expect(grips(many)).toHaveLength(1);
});
it('follows only the first crossing window that caught an object', () => {
  const r = run(line(pt(0, 0), pt(100, 0))); expect(xy(r.go(...C1, 'C', '10,-5', '-10,5', ...MOVE)[0])).toEqual([0, 0, 110, 5]);
});
it('keeps the height of a polyline arc when one end moves', () => {
  const v = [{ x: 0, y: 60, b: 0 }, { x: 100, y: 60, b: 0.5 }, { x: 100, y: 90, b: 0 }, { x: 0, y: 90, b: 0 }], go = (y0: string, y1: string) => (run({ type: 'poly', closed: false, v }).go('C', `120,${y0}`, `90,${y1}`, ...MOVE)[0] as unknown as PolyS).v[1].b;
  expect(go('50', '65')).toBeCloseTo(0.5571, 4); expect(go('85', '95')).toBeCloseTo(0.4121, 4); expect(go('50', '95')).toBe(0.5);
});
describe('dimensions, as measured in AutoCAD', () => {
  const D = (o: object) => ({ type: 'dim', h: 2.5, rot: 0, ...o }) as unknown as DimS, ends = { p1: pt(0, 0), p2: pt(30, 5) }, L = D({ kind: 'linear', ...ends, p3: pt(30, 20) }), ang = { p1: pt(30, 0), p2: pt(0, 30), p4: pt(0, 0), p3: pt(18.371, 10.607) };
  const one = (e: DimS, a: string, b: string, how = 'C') => run(e).go(how, a, b, '', '0,0', '2,3')[0] as unknown as DimS, near = (p: { x: number; y: number }, x: number, y: number) => { expect(p.x).toBeCloseTo(x, 1); expect(p.y).toBeCloseTo(y, 1); };
  it('selects a dimension by a measured point, and by a window only with all of them', () => {
    expect(dimValue(one(D({ kind: 'angular', ...ang }), '28,-2', '32,2'))).toBeCloseTo(84.644, 2); expect(dimValue(one(D({ kind: 'angular', ...ang, ln: [pt(30, 0), pt(0, 0), pt(0, 0), pt(0, 30)] }), '-2,28', '2,32'))).toBeCloseTo(86.532, 2);
    const X = D({ kind: 'ordinate', p1: pt(10, 5), p2: pt(20, 25), p3: pt(20, 25), p4: pt(0, 0) }); expect(dimValue(one(X, '-2,-2', '2,2'))).toBeCloseTo(8); expect(inWindow(X, { x0: 5, y0: 0, x1: 30, y1: 40 }, false)).toBe(false); expect(inWindow(X, { x0: -2, y0: -2, x1: 30, y1: 40 }, false)).toBe(true); near(one(X, '16,25.5', '20,30').p2, 22, 28);
  });
  it('moves the dimension line with its foot or its text, not with the measured points', () => {
    near(dimFoot(one(L, '-2,-2', '32,7'), pt(32, 8)), 32, 20); near(dimFoot(one(L, '28,18', '32,22'), pt(30, 5)), 30, 23); const t = one(L, '12,19', '18,24'); near(dimFoot(t, t.p2), 30, 24.875); expect(t.tp!.x).toBeCloseTo(17);
    const q = one(D({ kind: 'aligned', ...ends, p3: pt(26.243, 27.541), tp: pt(5, 27) }), '-2,-2', '2,2'), n = { x: -2 / Math.hypot(28, 2), y: 28 / Math.hypot(28, 2) }; expect((q.tp!.x - q.p3.x) * n.x + (q.tp!.y - q.p3.y) * n.y).toBeCloseTo((-5 * (5 - 26.243) + 30 * (27 - 27.541)) / Math.hypot(30, 5)); near(q.tp!, 5, 27);
  });
  it('keeps radius and diameter through the centre', () => {
    const R = D({ kind: 'radius', p1: pt(10, 10), p2: pt(15.692, 11.897), p3: pt(25, 15) }), d = D({ kind: 'diameter', p1: pt(4.308, 8.103), p2: pt(15.692, 11.897), p3: pt(25, 15) });
    expect(one(R, '21,13', '30,18')).toMatchObject(R); near(one(R, '3,3', '17,14').p3, 27, 18); near(one(R, '13,10', '30,18').p1, 12, 13); near(one(R, '8,8', '12,12').p2, 17.93, 13.91); near(one(R, '14,11', '17,13').p2, 15.06, 13.22);
    const q = one(d, '3,7', '6,9'); near(q.p1, 6.31, 11.1); near(q.p2, 13.69, 8.9); near(one(d, '14,11', '17,13').p1, 4.94, 6.78);
  });
});
it('clears the selection after a command that asked for something, but not after looking around', () => {
  const t = (cmd: string, ...keys: string[]) => { const h = new Runner(new Doc()); h.register(COMMANDS); h.view.box = () => ({ x0: 0, y0: 0, x1: 200, y1: 200 }); const i = h.doc.add(line(pt(0, 0), pt(100, 0))); h.sel.add(i); h.start(cmd); keys.forEach(k => h.submit(k)); return { h, i }; };
  for (const c of [['LINE', '0,50', '9,50', ''], ['CIRCLE', '50,50', '5'], ['OFFSET', '5', '50,0', '50,9', ''], ['TRIM', '']]) { const { h, i } = t(c[0], ...c.slice(1)); expect(h.active, c[0]).toBeNull(); expect(h.sel.size, c[0]).toBe(0); expect(h.doc.get(i)).toBeTruthy(); h.start('ERASE'); expect(h.active, c[0]).not.toBeNull(); h.submit('P'); expect(h.sel.has(i), c[0]).toBe(true); }
  const z = t('ZOOM', '0,0', '9,9'); expect(z.h.active).toBeNull(); expect(z.h.sel.size).toBe(1); const e = t('LINE', '0,50'); e.h.cancel(); expect(e.h.sel.size).toBe(0);
});
