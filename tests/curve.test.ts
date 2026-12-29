import { describe, expect, it } from 'vitest';
import { BezP, Pt, TAU, bezCut, clipSeg, dist, intersect, primAt, primLen, pt } from '../src/core/geom';
import { Entity, LineS, PolyS, Shape, SplineS, XlineS, area, bbox, curveAt, curveLen, hitDist, inWindow, line, nearest, prims, xline } from '../src/core/entities';
import { bezOf, cvSpline, cutSpline, fitSpline, mkSpline } from '../src/core/spline';
import * as O from '../src/core/ops';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { findSnap } from '../src/core/snap';
import { plot } from '../src/core/plot';
import { readDxf, writeDxf } from '../src/core/dxf';

const near = (p: Pt, x: number, y: number, d = 6) => { expect(p.x).toBeCloseTo(x, d); expect(p.y).toBeCloseTo(y, d); };
const run = () => { const r = new Runner(new Doc()), errs: string[] = []; r.register(COMMANDS); r.log = (s, e) => { if (e) errs.push(s); };
  const go = (...s: string[]) => s.forEach(x => { const m = /^p:(\d+):(.+),(.+)$/.exec(x); if (m) r.pick(+m[1], pt(+m[2], +m[3])); else r.submit(x); });
  return Object.assign(r, { errs, go, of: <T>(t: Shape['type']) => r.doc.list().filter(e => e.type === t) as unknown as (T & Entity)[] }); };
const W = [pt(0, 0), pt(10, 8), pt(25, -4), pt(40, 10), pt(50, 0)];

describe('spline', () => {
  it('đi qua mọi điểm, trơn tới đạo hàm bậc hai, hai đầu tự do', () => {
    for (const closed of [false, true]) {
      const s = fitSpline(W, closed)!, b = bezOf(s); expect(s.closed).toBe(closed); expect(b).toHaveLength(closed ? 5 : 4);
      W.forEach(p => expect(nearest(s, p)!.d).toBeLessThan(1e-7));
      const h = W.map((p, i) => dist(p, W[(i + 1) % 5])), d1 = (p: BezP, e: number, k: number) => { const c = p.c, i = e ? 2 : 0; return pt((c[i + 1].x - c[i].x) * 3 / k, (c[i + 1].y - c[i].y) * 3 / k); };
      const d2 = (p: BezP, e: number, k: number) => { const c = p.c, i = e ? 1 : 0; return pt((c[i].x - 2 * c[i + 1].x + c[i + 2].x) * 6 / k / k, (c[i].y - 2 * c[i + 1].y + c[i + 2].y) * 6 / k / k); };
      for (let i = 0; i < (closed ? 5 : 3); i++) { const j = (i + 1) % 5; expect(dist(d1(b[i], 1, h[i]), d1(b[j], 0, h[j]))).toBeLessThan(1e-9); expect(dist(d2(b[i], 1, h[i]), d2(b[j], 0, h[j]))).toBeLessThan(1e-9); }
      if (!closed) expect(dist(d2(b[0], 0, h[0]), pt(0, 0))).toBeLessThan(1e-9);
    }
  });
  it('NURBS có trọng số cho đúng đường tròn', () => {
    const q = Math.SQRT1_2, c = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0]].map(([x, y]) => pt(x * 10, y * 10)), s = mkSpline(2, [0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4], c, [1, q, 1, q, 1, q, 1, q, 1])!;
    expect(s.closed).toBe(true); expect(area(s)).toBeCloseTo(Math.PI * 100, 4); expect(curveLen(s)).toBeCloseTo(TAU * 10, 5); for (let u = 0; u < 4; u += 0.13) expect(dist(curveAt(s, u), pt(0, 0))).toBeCloseTo(10, 9);
    const b = bbox(s); expect([b.x0, b.x1, b.y0, b.y1].map(v => Math.round(v * 1e6) / 1e6)).toEqual([-10, 10, -10, 10]);
    const k = cutSpline(s, 3.5, 0.25); for (let u = 0; u < prims(k).length; u += 0.1) expect(dist(curveAt(k, u), pt(0, 0))).toBeCloseTo(10, 8);
  });
  it('cắt giữ nguyên hình; giao với đường thẳng, cung, spline khác', () => {
    const s = fitSpline(W)!, k = cutSpline(s, 0.3, 2.6); near(curveAt(k, 0), curveAt(s, 0.3).x, curveAt(s, 0.3).y); for (let u = 0; u <= 3; u += 0.2) expect(nearest(s, curveAt(k, u))!.d).toBeLessThan(1e-6);
    expect(primLen(bezCut(bezOf(s)[0], 0, 0.5)) + primLen(bezCut(bezOf(s)[0], 0.5, 1))).toBeCloseTo(primLen(bezOf(s)[0]), 3);
    const t = O.transform(s, O.mirroring(pt(0, 2), pt(1, 2))), xs = bezOf(s).flatMap(p => bezOf(t).flatMap(q => intersect(p, q))); expect(xs.length).toBeGreaterThan(2); xs.forEach(x => { expect(nearest(s, x)!.d).toBeLessThan(1e-7); expect(nearest(t, x)!.d).toBeLessThan(1e-7); });
    const r = O.trimAt(s, pt(10, 8), [line(pt(5, -20), pt(5, 20)), line(pt(18, -20), pt(18, 20))])!; expect(r.keep).toHaveLength(2); expect(curveLen(r.keep[0]) + curveLen(r.keep[1]) + curveLen(r.cut)).toBeCloseTo(curveLen(s), 3);
  });
  it('song song cách đều, báo lỗi khi quá cong', () => {
    const s = fitSpline(W)!; for (const e of [s, fitSpline(W, true)!, { type: 'ellipse', c: pt(0, 0), mj: pt(30, 0), ratio: 0.5, a0: 0, a1: TAU }] as Shape[]) { const o = O.offset(e, -0.8); for (let u = 0.05; u < prims(o).length; u += prims(o).length / 37) expect(nearest(e, curveAt(o, u))!.d).toBeCloseTo(0.8, 2); }
    expect(() => O.offset(s, 200)).toThrow(/bán kính cong/);
  });
  it('lệnh SPLINE: đi qua điểm, đóng, điểm điều khiển, kéo điểm nắm', () => {
    const r = run(); r.go('SPL', '0,0', '10,10', '20,0', '30,30', 'U', '30,10', ''); let s = r.of<SplineS>('spline')[0]; expect(s.fit).toHaveLength(4);
    near(O.grips(O.moveGrip(s as Shape, 1, pt(10, 5)))[1], 10, 5); expect(nearest(O.moveGrip(s as Shape, 1, pt(10, 5)), pt(10, 5))!.d).toBeLessThan(1e-7);
    r.go('SPL', 'M', '0,0', '10,0', '10,10', '0,10', 'C'); s = r.of<SplineS>('spline')[1]; expect(s.closed).toBe(true); expect(s.fit).toBeUndefined(); const m = O.moveGrip(s as Shape, 0, pt(-5, -5)) as SplineS; expect(m.closed).toBe(true); expect(prims(m)).toHaveLength(4);
    r.go('PE', 'p:2:5,0', 'X'); expect(r.doc.get(2)).toMatchObject({ type: 'poly', closed: true }); expect(r.errs).toEqual([]);
  });
  it('bắt điểm: đầu mút thật, tiếp tuyến', () => {
    const s = fitSpline(W)!, all = new Set(['end', 'mid', 'cen', 'node'] as const); expect(findSnap([s], pt(0.1, 0.1), 1, all)!.mode).toBe('end'); expect(findSnap([s], pt(25, -4), 1, all)!.mode).toBe('node');
    const base = pt(10, 30), x = findSnap([s], pt(1, 2), 40, new Set(['per'] as const), base)!; const n = nearest(s, base)!; expect(x.mode).toBe('per'); expect(n.d).toBeLessThanOrEqual(dist(base, x.p) + 1e-9);
  });
});
describe('đường dựng hình', () => {
  it('giao chính xác, không làm phình khung nhìn', () => {
    const a = xline(pt(3, 7), pt(1, 2)), b = xline(pt(-4, 11), pt(-3, 1)), x = intersect(prims(a)[0], prims(b)[0])[0]; expect(Math.abs((x.x - 3) * 2 - (x.y - 7))).toBeLessThan(1e-13);
    expect(O.boundsOf([a, line(pt(0, 0), pt(5, 5))])).toEqual({ x0: 0, y0: 0, x1: 5, y1: 5 }); expect(hitDist(a, pt(1003, 2007))).toBeLessThan(1e-6); expect(inWindow(a, { x0: 0, y0: 0, x1: 10, y1: 10 }, false)).toBe(false); expect(inWindow(a, { x0: 0, y0: 0, x1: 10, y1: 10 }, true)).toBe(true); expect(inWindow(xline(pt(0, 0), pt(1, 0), true), { x0: -9, y0: -1, x1: -5, y1: 1 }, true)).toBe(false);
    expect(clipSeg(pt(-1e7, 5), pt(1e7, 5), { x0: 0, y0: 0, x1: 10, y1: 10 })!.map(p => Math.round(p.x))).toEqual([0, 10]); expect(clipSeg(pt(0, 20), pt(9, 20), { x0: 0, y0: 0, x1: 10, y1: 10 })).toBeNull();
  });
  it('cắt: vô hạn thành tia và đoạn thẳng, kể cả khi hai đường cắt sát nhau', () => {
    const v = (x: number) => line(pt(x, -5), pt(x, 5)), t = O.trimAt(xline(pt(100, 0), pt(1, 0)), pt(10.05, 0), [v(10), v(10.1)])!; expect(t.keep.map(e => e.type)).toEqual(['xline', 'xline']); const [l, r] = t.keep as XlineS[]; expect(l.ray && r.ray).toBe(true); near(l.p, 10, 0); expect(l.u.x).toBeCloseTo(-1); near(r.p, 10.1, 0); near((t.cut as LineS).b, 10.1, 0);
    const y = O.trimAt(xline(pt(0, 0), pt(1, 0), true), pt(50, 0), [v(0.05)])!; expect(y.keep).toHaveLength(1); expect(y.keep[0].type).toBe('line'); expect(curveLen(y.keep[0])).toBeCloseTo(0.05);
  });
  it('mọi tùy chọn của XLINE và RAY', () => {
    const r = run(); r.go('XL', '0,0', '10,10', '0,5', '', 'XL', 'H', '0,20', '', 'XL', 'V', '30,0', '', 'XL', 'A', '30', '0,0', '', 'XL', 'B', '0,0', '10,0', '0,10', '', 'XL', 'O', '5', 'p:3:5,20', '0,40', '', 'RAY', '1,1', '1,9', '');
    const x = r.of<XlineS>('xline'); expect(r.errs).toEqual([]); expect(x.map(e => Math.round((Math.atan2(e.u.y, e.u.x) * 180) / Math.PI))).toEqual([45, 90, 0, 90, 30, 45, 0, 90]); expect(x[6].p.y).toBe(25); expect(x[7].ray).toBe(true);
    const m = O.offset(x[2] as Shape, 3) as XlineS; expect(m.p.y).toBe(23); r.go('DIV', 'p:3:5,20'); expect(r.errs[0]).toMatch(/không chia/);
    r.go('BO', '20,22', ''); expect(r.of<PolyS>('poly').length).toBe(1);
  });
});
it('DXF và in: giữ nguyên XLINE, RAY, SPLINE', () => {
  const d = new Doc(), src: Shape[] = [xline(pt(1, 2), pt(3, 4)), xline(pt(1, 2), pt(-1, 0), true), fitSpline(W)!, fitSpline(W, true)!, cvSpline(W)!, cvSpline(W, true)!, O.subCurve(fitSpline(W)!, 0.5, 2.5)]; src.forEach(s => d.add(s));
  const q = readDxf(writeDxf(d)); expect(q.skipped).toEqual({}); expect(q.converted).toEqual({}); q.doc.list().forEach((e, i) => { expect(e.type).toBe(src[i].type); if (e.type === 'spline') { const s = src[i] as SplineS; expect(e.closed).toBe(s.closed); expect(e.fit?.length).toBe(s.fit?.length); expect(curveLen(e)).toBeCloseTo(curveLen(s), 5); } });
  const p = plot(d, { paper: 'A4', landscape: true, margin: 10, window: null, scale: null, mono: true })!; expect(p.svg).toMatch(/C[\d.]/); expect(p.svg).not.toMatch(/[MLC ]-?\d{5}/);
});
