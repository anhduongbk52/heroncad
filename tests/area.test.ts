/** Diện tích, ghép vùng, phá khối co giãn không đều: số liệu đo từ AutoCAD 2027. */
import { expect, it } from 'vitest';
import { netArea } from '../src/core/bool';
import { COMMANDS } from '../src/core/commands';
import { Doc } from '../src/core/doc';
import { type EllipseS, type Shape, area, curveLen, line, poly } from '../src/core/entities';
import { pt } from '../src/core/geom';
import { Runner } from '../src/core/runner';

const P = (l: number[][], closed = true) => poly(l.map(p => pt(p[0], p[1])), closed), el = { type: 'ellipse', c: pt(0, 0), mj: pt(20, 0), ratio: 0.5, a0: 0, a1: 2 * Math.PI } as EllipseS, ci: Shape = { type: 'circle', c: pt(10, 0), r: 12 };
it('measures self-crossing polylines and open curves like AutoCAD', () => {
  const star = [0, 1, 2, 3, 4].map(i => { const a = ((90 + 144 * i) * Math.PI) / 180; return [10 * Math.cos(a), 10 * Math.sin(a)]; });
  for (const [e, a] of [[P(star), 112.256996], [P([[0, 0], [20, 0], [20, 20], [0, 20], [0, 0], [10, 0], [10, 10], [0, 10]]), 400], [P([[0, 0], [20, 0], [20, 20], [0, 20], [0, 0], [0, 10], [10, 10], [10, 0]]), 300], [P([[0, 0], [10, 10], [10, 0], [0, 6]], false), 42.5], [P([[0, 0], [20, 0], [20, 20], [0, 20]]), 400], [{ ...el, a0: 0.3, a1: 2.5 }, 139.15036]] as [Shape, number][]) expect(netArea(e)).toBeCloseTo(a, 4);
});
const go = (cmd: string, es: Shape[], cut: Shape[] = []) => { const h = new Runner(new Doc()); h.register(COMMANDS); h.sel = new Set(es.map(e => h.doc.add(e))); h.start(cmd); if (cut.length) { h.sel = new Set(cut.map(e => h.doc.add(e))); h.submit(''); } return h.doc.list(0) as unknown as Shape[]; };
it('joins ellipses as regions with the right area and perimeter', () => {
  for (const [r, a, l] of [[go('UNION', [el, ci]), 758.067706, 107.016079], [go('INTERSECT', [el, ci]), 322.640167, 65.266627], [go('SUBTRACT', [el], [ci]), 305.678364, 77.996084], [go('REGION', [el]), 628.318531, 96.884482]] as [Shape[], number, number][]) { expect(r).toHaveLength(1); expect(area(r[0])).toBeCloseTo(a, 2); expect(curveLen(r[0])).toBeCloseTo(l, 2); }
  const half = go('REGION', [{ ...el, a1: Math.PI }, line(pt(-20, 0), pt(20, 0))]); expect(half).toHaveLength(1); expect(area(half[0])).toBeCloseTo(314.159265, 2);
});
it('explodes a block with unequal scales into exact elliptical arcs', () => {
  const h = new Runner(new Doc()); h.register(COMMANDS); const box: Shape = { type: 'poly', closed: true, v: [{ x: 0, y: 0, b: 0.5 }, { x: 10, y: 0, b: 0 }, { x: 10, y: 5, b: 0 }, { x: 0, y: 5, b: 0 }] };
  const a = h.doc.add(box); h.start('-BLOCK'); ['B1', '0,0'].forEach(s => h.submit(s)); h.sel = new Set([a]); h.submit(''); const def = h.doc.block('B1')!;
  h.doc.list(0).forEach(e => h.doc.remove([e.id])); h.sel = new Set([h.doc.add({ type: 'insert', def, p: pt(0, 0), sx: 2, sy: 1, rot: 0 } as Shape)]); h.start('EXPLODE');
  const r = h.doc.list(0) as unknown as Shape[], e = r.find(x => x.type === 'ellipse') as EllipseS; expect(r.filter(x => x.type === 'line')).toHaveLength(3); expect(e.c.x).toBeCloseTo(10); expect(e.c.y).toBeCloseTo(3.75); expect(Math.abs(e.mj.x)).toBeCloseTo(12.5); expect(e.ratio).toBeCloseTo(0.5); expect(Math.abs(e.a1 - e.a0)).toBeCloseTo(1.8546, 3);
});
it('uses the signed area for picked points and the winding area for the same object', () => {
  const pts = [[13.66, 29.16], [78.93, 26.35], [1.7, 51.68], [66.26, 14.61]], h = new Runner(new Doc()), log: string[] = []; h.log = s => { log.push(s); }; h.register(COMMANDS);
  h.start('AREA'); pts.forEach(p => h.submit(p.join(','))); h.submit(''); expect(log.join(' ')).toMatch(/212[.,]869|212[.,]87/);
  const s = P([[69.51, 52.88], [66.88, 20.76], [20.65, 56.24]]); s.v[0].b = 0; expect(netArea(s)).toBeCloseTo(area(s)!, 9);
});
it('keeps one arc when a union leaves more than half a circle', () => {
  const r = go('UNION', [{ type: 'circle', c: pt(0, 0), r: 10 }, P([[5, -3], [30, -3], [30, 3], [5, 3]])]); expect(r).toHaveLength(1); expect((r[0] as { v: unknown[] }).v).toHaveLength(4);
});
it('đa tuyến tự cắt có cung: diện tích đúng cả phần cung', () => {
  const V = (l: number[][]): Shape => ({ type: 'poly', closed: true, v: l.map(([x, y, b = 0]) => ({ x, y, b })) });
  for (const [e, a] of [[V([[-3.292188, 11.17877], [1.807761, 7.443069, 0.0536843315], [16.291533, -0.945053], [-33.096405, 9.560361], [8.831507, -29.83548]]), 549.6846], [V([[-15.664497, 22.592097], [1.29616, 21.1344, 0.7120085703], [22.78438, 69.375353], [25.746064, 20.058868], [-4.688082, 72.044542]]), 1211.4919],
    [V([[2.279678, 24.533214], [16.361884, 36.651432, -1.2962342449], [21.860075, 25.383966], [-18.098936, 32.937961], [16.164668, 48.710409]]), 422.4691], [V([[-63.381519, 23.465169], [-12.557126, 11.233676, 3.2316417026], [-35.533106, 36.679483], [-22.833187, -7.75172], [-64.582995, 37.225354]]), 3243.1597]] as [Shape, number][]) expect(Math.abs(netArea(e)! - a)).toBeLessThan(5e-4);
});
