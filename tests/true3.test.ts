/** Chiều dài, diện tích thật của hình nghiêng và hình 3D; điểm giữ cung của số đo góc. Số liệu đo bằng AutoCAD 2027 (LIST, STRETCH). */
import { describe, expect, it } from 'vitest';
import { COMMANDS } from '../src/core/commands';
import { Doc } from '../src/core/doc';
import { describe as list } from '../src/core/commands2';
import { type DimS, type Entity, type PolyS, type Shape, line } from '../src/core/entities';
import { propOf } from '../src/core/field';
import { matches } from '../src/core/filter';
import { type Pt, pt } from '../src/core/geom';
import { mkHatch } from '../src/core/hatch';
import { dimGeo } from '../src/core/dimgeo';
import { type V3, axes, withLift, xf3 } from '../src/core/lift';
import { Runner } from '../src/core/runner';
import { mkSpline } from '../src/core/spline';
import { trueArea, trueLen } from '../src/core/true3';

const n: V3 = [0, -0.5, Math.sqrt(0.75)], up = (s: Shape, v = n) => xf3(s, axes(v)), T = 2 * Math.PI, P = (v: number[][], closed = true): PolyS => ({ type: 'poly', closed, v: v.map(([x, y, b = 0]) => ({ x, y, b })) });
const p3 = (v: number[][], closed = true) => withLift({ type: 'poly', closed, v: v.map(([x, y, z]) => ({ x, y, z, b: 0 })) } as PolyS, { d3: true }), sp = (c: number[][]) => withLift(mkSpline(3, [0, 0, 0, 0, 1, 1, 1, 1], c.map(([x, y]) => pt(x, y)))!, { zs: c.map(q => q[2]) });
// LIST của AutoCAD tính gần đúng chiều dài spline (33.4183, 48.8033, 44.3691); ở đây so với tích phân chính xác
const box = [[0, 0, 0.5], [10, 0], [10, 5], [0, 5]], flat = [[0, 0, 0], [10, 0, 0], [10, 10, 10], [0, 10, 10]], skew = [[0, 0, 0], [10, 0, 5], [10, 10, 0], [0, 10, 7]];
describe('chiều dài và diện tích thật', () => {
  const C: [string, Shape, number | null, number][] = [
    ['tròn', up({ type: 'circle', c: pt(0, 0), r: 20 }), 1256.6371, 125.6637], ['elip', up({ type: 'ellipse', c: pt(0, 0), mj: pt(20, 0), ratio: 0.5, a0: 0, a1: T }), 628.3185, 96.8845],
    ['đa tuyến có cung', up(P(box)), 67.4725, 31.5912], ['đa tuyến hở', up(P(box, false)), 67.4725, 26.5912], ['tự cắt', up(P([[0, 0], [10, 10], [10, 0], [0, 6]])), 42.5, 41.804], ['dựng đứng', up(P([[0, 0], [10, 0], [10, 5], [0, 5]]), [0, -1, 0]), 50, 30],
    ['3D phẳng', p3(flat), 141.4214, 48.2843], ['3D hở', p3(flat, false), 141.4214, 34.1421], ['3D không phẳng', p3(skew), null, 46.7738], ['3D tự cắt', p3([[0, 0, 0], [10, 10, 10], [10, 0, 0], [0, 6, 6]]), 60.1041, 53.0628],
    ['spline không phẳng', sp([[0, 0, 0], [10, 10, 5], [20, -5, 10], [30, 0, 5]]), null, 33.41759], ['spline kín phẳng', sp([[0, 0, 0], [10, 20, 20], [20, 20, 20], [0, 0, 0]]), 42.4264, 48.80172], ['spline ngang', sp([[0, 0, 4], [10, 20, 4], [20, 20, 4], [30, 0, 4]]), 400, 44.36829],
    ['đoạn dốc', withLift(line(pt(0, 0), pt(3, 4)), { z1: 12 }), null, 13],
  ];
  it.each(C)('%s', (k, e, S, L) => { expect(trueLen(e)).toBeCloseTo(L, 3); if (k === 'spline ngang') return; const a = trueArea(e); if (S === null) expect(a).toBeNull(); else expect(a!).toBeCloseTo(S, 3); });
  it('cung nghiêng dài đúng như cung phẳng', () => { expect(trueLen(up({ type: 'arc', c: pt(0, 0), r: 20, a0: 0.3, a1: 2.5 }))).toBeCloseTo(44, 6); });
  it('LIST, AREA, FIELD và bộ lọc dùng số thật', () => {
    const h = new Runner(new Doc()), log: string[] = []; h.log = s => { log.push(s); }; h.register(COMMANDS); const id = h.doc.add(C[0][1]), e = h.doc.get(id) as Entity & Shape;
    expect(list(e, h.doc)).toMatch(/1256[.,]637/); expect(list(e, h.doc)).toMatch(/125[.,]66/); expect(propOf(e, 'Area')).toMatchObject({ n: expect.closeTo(1256.637, 2) }); expect(matches(e, { prop: 'area', op: '=', num: 1256.637 })).toBe(true);
    h.start('AREA'); h.submit('O'); h.pick(id, pt(20, 0)); expect(log.join(' ')).toMatch(/1256[.,]637/);
  });
});
describe('điểm giữ cung của số đo góc', () => {
  const go = (d: string, a: string, b: string, at = '45,45', three = false) => {
    const h = new Runner(new Doc()); h.register(COMMANDS); const u = h.doc.add(line(pt(20, 20), pt(60, 20))), v = h.doc.add(line(pt(20, 20), pt(20, 60)));
    h.start('DIMANGULAR'); if (three) ['', '20,20', '60,20', '20,60'].forEach(s => h.submit(s)); else { h.pick(u, pt(40, 20)); h.pick(v, pt(20, 40)); } h.submit(at);
    const id = h.doc.list(0).find(e => e.type === 'dim')!.id, was = h.doc.get(id) as unknown as DimS; h.start('STRETCH'); ['C', a, b, '', '0,0', d].forEach(s => h.submit(s)); return { was, now: h.doc.get(id) as unknown as DimS };
  }, near = (p: Pt, x: number, y: number) => { expect(p.x).toBeCloseTo(x, 3); expect(p.y).toBeCloseTo(y, 3); };
  it.each([['3,-4', 51.6143, 36.3453], ['-5,-5', 50.7646, 37.4467], ['6,2', 51.0842, 36.9215], ['0,-10', 51.9133, 36.1743]] as const)('dời đỉnh %s', (d, x, y) => { const r = go(d, '23,23', '17,17'); near(r.was.p3, 50.6186, 37.6777); near(r.now.p3, x, y); near(go(d, '23,23', '17,17', '45,45', true).now.p3, x, y); });
  it('dời đầu cạnh và chọn phía khác', () => { near(go('0,10', '57,17', '63,23').now.p3, 47.3369, 42.4208); near(go('3,-4', '23,23', '17,17', '-10,45').was.p3, 0.4744, 53.8194); near(go('3,-4', '23,23', '17,17', '-10,45').now.p3, -2.0322, 52.2091); const g = dimGeo(go('3,-4', '23,23', '17,17').now); expect(Math.hypot(g.at.x - 46.773, g.at.y - 44.367)).toBeLessThan(0.3); });
});
it('LIST và FIELD cho diện tích của hatch, trừ lỗ; hatch nghiêng tính số thật', () => {
  const sq = (a: number, b: number) => [[a, a], [b, a], [b, b], [a, b]].map(([x, y]) => ({ x, y, b: 0 })), h = mkHatch([sq(0, 10), sq(3, 7)], 'SOLID', 1, 0) as Shape, d = new Doc(), e = d.get(d.add(h)) as Entity & Shape;
  expect(list(e, d)).toContain('84'); expect(propOf(e, 'Area')).toMatchObject({ n: 84 }); expect(trueArea(up(h))).toBeCloseTo(84, 6);
});
