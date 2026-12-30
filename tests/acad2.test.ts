import { describe, expect, it } from 'vitest';
import { primAt, pt } from '../src/core/geom';
import { Entity, Grad, PolyS, Shape, Vtx, area, line, nearest, poly, prims } from '../src/core/entities';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { offsets } from '../src/core/offset';
import { gradExact, gradFill, mkHatch } from '../src/core/hatch';
import { plot } from '../src/core/plot';

const run = (d = new Doc()) => { const h = new Runner(d), errs: string[] = []; h.register(COMMANDS); h.log = (s, e) => { if (e) errs.push(s); }; return Object.assign(h, { errs, go: (...s: string[]) => s.forEach(x => h.submit(x)) }); };
const last = (h: Runner) => h.doc.list().at(-1) as Entity;
const P = (closed: boolean, ...v: number[][]): PolyS => ({ type: 'poly', closed, v: v.map(([x, y, b = 0]): Vtx => ({ x, y, b })) });
const vs = (s: Shape) => (s as PolyS).v.map(v => [v.x, v.y, v.b].map(x => +x.toFixed(3) + 0));
/** Số đo dưới đây lấy từ AutoCAD 2027. */
describe('hướng tiếp tuyến gõ bằng góc', () => {
  it.each(['80', '<80'])('ARC, E, D, %s: không phụ thuộc con trỏ', a => {
    const h = run(); h.cursor = pt(300, -70); h.go('ARC', '60,10', 'E', '20,30', 'D', a);
    const e = last(h); expect(e).toMatchObject({ type: 'arc' }); if (e.type !== 'arc') return;
    expect([e.c.x, e.c.y, e.r].map(x => +x.toFixed(3))).toEqual([37.026, 14.051, 23.329]); expect((e.a0 * 180) / Math.PI).toBeCloseTo(350, 3); expect((e.a1 * 180) / Math.PI).toBeCloseTo(136.87, 2);
  });
  it('PLINE, A, D, 45', () => { const h = run(); h.go('PLINE', '10,10', '40,10', 'A', 'D', '45', '60,40', ''); expect(vs(last(h))[1]).toEqual([40, 10, 0.099]); });
  it('SPLINE trong file lệnh nhận góc', () => { const h = run(); h.scripted = true; h.go('SPLINE', '0,0', '10,0', '20,0', '', '90', '90'); const e = last(h); expect(e.type).toBe('spline'); if (e.type === 'spline') { expect(e.c[1].x).toBeCloseTo(0, 6); expect(e.c[1].y).toBeGreaterThan(0.1); } });
});
it('PLINE đang vẽ cung: CL đóng bằng cung', () => { const h = run(); h.go('PLINE', '10,10', '40,10', '40,40', 'A', 'CL'); expect((last(h) as PolyS).closed).toBe(true); expect(vs(last(h))).toEqual([[10, 10, 0], [40, 10, 0], [40, 40, 2.414]]); });
describe('ELLIPSE', () => {
  const el = (...s: string[]) => { const h = run(); h.go('ELLIPSE', ...s); const e = last(h); return e.type === 'ellipse' ? [e.mj.x, e.mj.y, e.ratio, e.a0, e.a1].map(x => +x.toFixed(3) + 0) : null; };
  it('trục lớn hướng về điểm chỉ trước, góc của cung đo từ trục lớn', () => {
    expect(el('10,10', '60,30', '8')!.slice(0, 2)).toEqual([-25, -10]); expect(el('10,10', '60,30', '40')!.slice(0, 2)).toEqual([14.856, -37.139]);
    expect(el('A', '10,10', '60,10', '10', '20', '200')).toEqual([-25, 0, 0.4, 0.738, 3.88]); expect(el('A', '10,40', '50,40', '35', '20', '120')).toEqual([0, -35, 0.571, 0.567, 1.889]);
  });
});
describe('OFFSET', () => {
  it('cung lõm: chỗ hở nối bằng cung quanh đỉnh', () => {
    const e = P(false, [10, 10], [30, 10, -1], [40, 10], [70, 10]);
    expect(offsets(e, -4).map(vs)).toEqual([[[10, 6, 0], [30, 6, 0.414], [34, 10, -1], [36, 10, 0.414], [40, 6, 0], [70, 6, 0]]]);
    expect(offsets(e, -6).map(vs)).toEqual([[[10, 4, 0], [30, 4, 0.251], [35, 6.683, 0.251], [40, 4, 0], [70, 4, 0]]]);
  });
  const notch = P(true, [10, 10], [60, 10], [60, 30], [36, 30], [36, 50], [60, 50], [60, 70], [10, 70]);
  it('rãnh hẹp khép lại, chỗ thắt giữ phần còn lại', () => {
    expect(offsets(notch, 12).map(vs)).toEqual([[[22, 22, 0], [24, 22, 0], [24, 58, 0], [22, 58, 0]]]);
    expect(offsets(notch, -12).map(vs)).toEqual([[[-2, -2, 0], [72, -2, 0], [72, 42, 0], [72, 82, 0], [-2, 82, 0]]]);
    const bone = P(true, [0, 0], [30, 0], [30, 12], [50, 12], [50, 0], [80, 0], [80, 30], [50, 30], [50, 18], [30, 18], [30, 30], [0, 30]), r = offsets(bone, 4); // hai đầu to nối bằng cổ hẹp
    expect(r.length).toBe(2); expect(r.every(s => (s as PolyS).closed && vs(s).length === 5)).toBe(true); expect(r.map(s => Math.round(area(s)!))).toEqual([22 * 22, 22 * 22]);
  });
  it('quá lớn thì vẫn báo, lệnh vẽ đủ các hình và lùi được một lần', () => {
    expect(() => offsets(notch, 30)).toThrow(); expect(() => offsets(poly([pt(0, 0), pt(10, 0), pt(10, 10), pt(0, 10)], true), 5)).toThrow();
    const h = run(), id = h.doc.add(P(true, [0, 0], [30, 0], [30, 12], [50, 12], [50, 0], [80, 0], [80, 30], [50, 30], [50, 18], [30, 18], [30, 30], [0, 30])); h.go('OFFSET', '4'); h.pick(id, pt(0, 15)); h.point(pt(15, 15)); h.go(''); expect(h.doc.list().length).toBe(3); h.doc.undo(); expect(h.doc.list().length).toBe(1);
  });
  it('cung cắt đường thẳng ở hai chỗ: lấy chỗ đúng, không vọt ra ngoài', () => {
    const r = offsets(P(true, [62.498, 44.295], [62.817, 56.006], [54.254, 77.583, -0.497], [43.304, 56.98], [22.253, 50.824], [37.36, 41.226], [43.158, 12.253], [51.775, 22.808], [73.512, 31.182]), 4.93).map(vs); // đỉnh thứ ba: AutoCAD ra (56.245,59.202) bulge -0.182
    expect(r.length).toBe(1); expect(r[0].some(([x, y, b]) => Math.hypot(x - 56.245, y - 59.202) < 0.01 && Math.abs(b + 0.182) < 0.001)).toBe(true); expect(Math.max(...r[0].map(v => v[1]))).toBeLessThan(60);
  });
  it('đoạn cuối bị nuốt hết thì bỏ đoạn đó', () => {
    const r = offsets(P(false, [60.185, 46.627], [77.139, 73.438], [43.437, 85.578], [19.839, 68.125, 0.208], [26.869, 48.61, 0.073], [17.048, 20.563], [32.384, 18.469, -0.45], [63.332, 17.247, 0.094], [59.082, 33.542]), 7.409);
    expect(Math.min(...r.flatMap(vs).map(v => v[1]))).toBeGreaterThan(20);
  });
  it('cung kéo dài ở góc lồi không bị bỏ nhầm; góc có vòng thừa thì bỏ vòng', () => {
    const a = P(true, [67.9823, 55.9905, 0.34], [57.2745, 62.0819, -0.4081], [44.7646, 76.2647], [9.5913, 68.5605, -0.1533], [13.3803, 43.2806], [34.3713, 22.3648], [47.0661, 23.6963], [58.8318, 31.4873, -0.3128]), b = P(true, [64.86, 36.17, -0.466], [68.13, 63.29], [48.89, 81.2, -0.329], [32.27, 68.41], [12.15, 50.07], [23.44, 37.65], [36.92, 35.71], [53.18, 25.9, -0.308], [74.48, 30.66, -0.083]);
    for (const [e, d] of [[a, 6.6077], [b, 8.671]] as [PolyS, number][]) { const q = offsets(e, d).flatMap(o => prims(o)).flatMap(p => [0, 0.25, 0.5, 0.75].map(t => primAt(p, t))); expect(q.length).toBeGreaterThan(8); expect(Math.min(...q.map(x => nearest(e, x)!.d))).toBeGreaterThan(d - 1e-4); }
  });
  it('đa tuyến tự cắt vẫn offset được', () => { expect(offsets(P(true, [0, 0], [40, 30], [40, 0], [0, 30]), 2).length).toBe(1); });
  it('elip quá bán kính cong ra hai spline', () => {
    const r = offsets({ type: 'ellipse', c: pt(40, 30), mj: pt(30, 0), ratio: 0.5, a0: 0, a1: 2 * Math.PI }, 12); expect(r.map(s => s.type)).toEqual(['spline', 'spline']);
    const x = r.flatMap(s => (s.type === 'spline' ? [s.c[0], s.c.at(-1)!] : [])).map(p => [+p.x.toFixed(2), +p.y.toFixed(2)]).sort((a, b) => a[0] - b[0]); expect(x[0][0]).toBeCloseTo(24.41, 1); expect(x[3][0]).toBeCloseTo(55.59, 1); expect(x.every(p => Math.abs(p[1] - 30) < 0.02)).toBe(true);
  });
});
it('in nét 0.00 là nét mảnh nhất, không phải 0.25', () => {
  const w = (lw: number) => { const d = new Doc(); d.add(line(pt(0, 0), pt(50, 50)), { layer: '0', lw }); return /<path[^>]*stroke-width="([\d.]+)"/.exec(plot(d, { paper: 'A4', landscape: true, margin: 10, window: null, scale: null, mono: false })!.svg)![1]; };
  expect(+w(0)).toBe(0.05); expect(+w(-3)).toBe(0.25); expect(+w(50)).toBe(0.5);
});
describe('dải màu của hatch chuyển màu', () => {
  const G = (name: string, ang = 0, shift = 0): Grad => ({ name, ang, shift, tint: 0, cols: [{ v: 0, rgb: 0xff0000 }, { v: 1, rgb: 0x0000ff }] });
  /** Mức đỏ tại q. */
  const red = (v: number[][], g: Grad, q: number[]) => { const { round, a, b, stops } = gradFill({ ...mkHatch([P(true, ...v).v], 'SOLID', 1, 0), grad: g }), dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy), t = round ? Math.hypot(q[0] - a.x, q[1] - a.y) / l : ((q[0] - a.x) * dx + (q[1] - a.y) * dy) / l / l, i = Math.max(0, stops.findIndex(s => s[0] >= t) - 1), c = [stops[i], stops[i + 1]].map(s => parseInt(String(s[1]).slice(1, 3), 16)); return c[0] + ((c[1] - c[0]) * (t - stops[i][0])) / (stops[i + 1][0] - stops[i][0]); };
  const box = [[10, 0], [60, 0], [60, 25], [10, 25]], near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(6);
  it('LINEAR xoay: trải theo khung bao, không theo vùng', () => { const tri = [[150, 0], [200, 0], [150, 25]], g = G('LINEAR', Math.PI / 4); near(red(tri, g, [160, 5]), 203); near(red(tri, g, [190, 2]), 111); near(red(tri, g, [175, 11]), 132); });
  it('CYLINDER theo sin, độ lệch 1, SPHERICAL', () => {
    near(red(box, G('CYLINDER'), [20, 10]), 255 * (1 - 0.588)); near(red(box, G('INVCYLINDER'), [20, 10]), 255 * 0.588); for (const s of [0.5, 1]) near(red(box, G('LINEAR', 0, s), [20, 10]), 255 * (1 - 0.329)); near(red(box, G('CYLINDER', 0, 1), [20, 10]), 255 * (1 - 0.863)); near(red(box, G('SPHERICAL'), [22.5, 12.5]), 255 * (1 - 0.707));
  });
  it('chỉ báo tô gần đúng với kiểu chưa khớp', () => { expect(['LINEAR', 'CYLINDER', 'INVCYLINDER'].flatMap(n => [gradExact(G(n)), gradExact(G(n, 0, 1))])).toEqual(Array(6).fill(true)); expect([gradExact(G('CURVED')), gradExact(G('SPHERICAL')), gradExact(G('LINEAR', 0, 0.3))]).toEqual([false, false, false]); expect(gradExact(G('LINEAR', 0, 0.5))).toBe(true); });
});
