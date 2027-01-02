import { expect, it } from 'vitest';
import { pt } from '../src/core/geom';
import { Entity, PolyS, Shape, Vtx, area, bbox, curveLen, line, poly } from '../src/core/entities';
import { rect, circle } from '../src/core/ask';
import { mkHatch } from '../src/core/hatch';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { BoolOp, MORE4, addVertex, chainOf, clipTo, combine, delVertex } from '../src/core/commands4';

const R = (x0: number, y0: number, x1: number, y1: number) => rect(pt(x0, y0), pt(x1, y1)).v, C = (x: number, y: number, r: number): Vtx[] => [{ x: x + r, y, b: 1 }, { x: x - r, y, b: 1 }];
const total = (ls: Vtx[][]) => ls.reduce((s, v) => { const g = v.reduce((t, p, i) => { const q = v[(i + 1) % v.length]; const w = 4 * Math.atan(p.b), c = (q.x - p.x) ** 2 + (q.y - p.y) ** 2, r2 = p.b ? (c * (1 + p.b * p.b) ** 2) / (16 * p.b * p.b) : 0; return t + p.x * q.y - q.x * p.y + r2 * (w - Math.sin(w)); }, 0); return s + Math.sign(g) * area({ type: 'poly', closed: true, v } as PolyS)!; }, 0);
const op = (a: Vtx[], b: Vtx[], o: BoolOp) => combine([[a]], [[b]], o);
const run = (...es: Shape[]) => { const h = new Runner(new Doc()), out: string[] = [], errs: string[] = []; h.register(MORE4); h.log = (s, e) => { (e ? errs : out).push(s); }; es.forEach(e => h.doc.add(e)); const go = (...s: string[]) => s.forEach(x => { const m = /^p:(\d+):(.+),(.+)$/.exec(x); if (m) h.pick(+m[1], pt(+m[2], +m[3])); else if (x.startsWith('sel:')) { x.slice(4).split(',').forEach(i => h.sel.add(+i)); h.submit(''); } else h.submit(x); }); return Object.assign(h, { go, out, errs }); };

it('ghép hai chữ nhật chồng nhau', () => {
  const a = R(0, 0, 10, 10), b = R(5, 5, 15, 15); expect(op(a, b, 'or').map(v => v.length)).toEqual([8]); expect(total(op(a, b, 'or'))).toBeCloseTo(175); expect(total(op(a, b, 'and'))).toBeCloseTo(25); expect(op(a, b, 'and')[0]).toHaveLength(4); expect(total(op(a, b, 'not'))).toBeCloseTo(75); expect(total(op(a, b, 'xor'))).toBeCloseTo(150);
});
it('cạnh chung, rời nhau, lồng nhau, vòng tròn', () => {
  const a = R(0, 0, 10, 10); expect(op(a, R(10, 0, 20, 10), 'or')).toHaveLength(1); expect(op(a, R(10, 0, 20, 10), 'or')[0]).toHaveLength(4); expect(op(a, R(10, 0, 20, 10), 'and')).toEqual([]);
  expect(op(a, R(30, 0, 40, 10), 'or')).toHaveLength(2); const hole = op(a, C(5, 5, 2), 'not'); expect(hole).toHaveLength(2); expect(total(hole)).toBeCloseTo(100 - 4 * Math.PI); expect(total(op(a, C(5, 5, 2), 'or'))).toBeCloseTo(100);
  const u = op(C(0, 0, 5), C(6, 0, 5), 'or'), i = op(C(0, 0, 5), C(6, 0, 5), 'and'); expect(total(u) + total(i)).toBeCloseTo(50 * Math.PI, 5); expect(i[0].length).toBeLessThanOrEqual(4); expect(total(op(C(10, 5, 5), a, 'not'))).toBeCloseTo(12.5 * Math.PI, 5); expect(op(a, a, 'not')).toEqual([]);
});
it('hoán vị và xoay nhiều cấu hình: hợp + giao = tổng diện tích', () => {
  for (let k = 0; k < 40; k++) { const t = k * 0.37, a = poly(Array.from({ length: 5 }, (_, i) => pt(10 * Math.cos(t + i * 1.2566), 10 * Math.sin(t + i * 1.2566))), true).v, b = k % 2 ? C(3 + (k % 7), k % 5, 6) : R(k % 6, -3, 14, 4 + (k % 4)), A = area({ type: 'poly', closed: true, v: a })! + area({ type: 'poly', closed: true, v: b })!; expect(total(op(a, b, 'or')) + total(op(a, b, 'and'))).toBeCloseTo(A, 4); expect(total(op(a, b, 'not')) + total(op(a, b, 'and'))).toBeCloseTo(area({ type: 'poly', closed: true, v: a })!, 4); }
});
it('lệnh SUBTRACT, UNION, INTERSECT và hoàn tác', () => {
  const h = run(rect(pt(0, 0), pt(10, 10)), circle(pt(5, 5), 2), line(pt(0, 0), pt(1, 1))); h.go('SU', 'sel:1,3', 'sel:2'); expect(h.doc.list()).toHaveLength(3); expect(h.errs[0]).toMatch(/không kín/); expect(h.out.at(-1)).toMatch(/1 hình và 1 lỗ, diện tích = 87.4336/); h.undo(); expect(h.doc.list().map(e => e.type)).toEqual(['poly', 'circle', 'line']);
  h.sel.clear(); h.go('UNI', 'sel:1'); expect(h.errs.at(-1)).toMatch(/ít nhất hai/); const g = run(rect(pt(0, 0), pt(10, 10)), rect(pt(5, 0), pt(15, 10)), rect(pt(8, 0), pt(9, 5))); g.go('IN', 'sel:1,2,3'); expect(area(g.doc.list()[0])).toBeCloseTo(5);
});
it('cắt theo khung', () => {
  const c = (e: Shape) => clipTo(e, pt(0, 0), pt(10, 10))!; expect(c(line(pt(-5, 5), pt(20, 5)))).toMatchObject([{ a: { x: 0, y: 5 }, b: { x: 10, y: 5 } }]); expect(c(line(pt(20, 0), pt(20, 9)))).toEqual([]);
  const q = c(circle(pt(0, 0), 5)); expect(q).toHaveLength(1); expect(curveLen(q[0])).toBeCloseTo(2.5 * Math.PI); const w = c(circle(pt(5, 5), 6)); expect(w).toHaveLength(4); w.forEach(s => { const b = bbox(s); expect(b.x0).toBeGreaterThan(-1e-6); expect(b.x1).toBeLessThan(10 + 1e-6); });
  const p = c(rect(pt(5, 5), pt(15, 15))); expect(p).toHaveLength(1); expect(curveLen(p[0])).toBeCloseTo(10); const ht = c(mkHatch([R(5, 5, 15, 15)], 'SOLID', 1, 0))[0]; expect(ht.type === 'hatch' && ht.loops.map(v => total([v]))[0]).toBeCloseTo(25);
  const h = run(line(pt(-5, 5), pt(20, 5)), line(pt(30, 0), pt(40, 0))); h.go('CLIP', 'sel:1,2', '0,0', '10,10'); expect(h.doc.list()).toHaveLength(1); expect(h.errs).toEqual([]);
});
it('chia đoạn, di chuyển kèm xoay, hình sao', () => {
  for (const e of [line(pt(0, 0), pt(9, 0)), circle(pt(0, 0), 5), rect(pt(0, 0), pt(6, 3)), { type: 'ellipse', c: pt(0, 0), mj: pt(8, 0), ratio: 0.5, a0: 0, a1: 2 * Math.PI } as Shape]) { const h = run(e); h.go('SPLITEQUAL', 'p:1:9,0', '3'); const l = h.doc.list().map(x => curveLen(x)); expect(l).toHaveLength(3); l.forEach(v => expect(v / (curveLen(e) / 3)).toBeCloseTo(1, 2)); }
  const h = run(line(pt(0, 0), pt(10, 0))); h.go('MR', 'sel:1', '0,0', '5,5', '90'); expect(bbox(h.doc.list()[0])).toMatchObject({ y0: 5, y1: 15 }); h.sel.clear(); h.go('MR', 'sel:1', '5,5', '0,0', 'C', ''); expect(h.doc.list()).toHaveLength(2); h.go('STAR', '5', '0,0', '10', ''); expect((h.doc.list()[2] as PolyS & Entity).v).toHaveLength(10); expect(h.errs).toEqual([]);
});
it('đổi cỡ chữ, căn hàng, dàn đều', () => {
  const t = (x: number, y: number, s: string): Shape => ({ type: 'text', p: pt(x, y), h: 3, rot: 0, s, ha: 0, va: 0 }), h = run(t(0, 0, 'a'), t(7, 10, 'bb'), t(3, 20, 'ccc')); h.go('SCALETEXT', 'sel:1,2', 'E', '5'); expect(h.doc.list().map(e => e.type === 'text' && e.h)).toEqual([5, 5, 3]); h.sel.clear(); h.go('SCALETEXT', 'sel:3', 'E', 'S', '2'); h.sel.clear(); h.go('SCALETEXT', 'sel:1', 'E', 'M', 'p:3:0,0'); expect(h.doc.list().map(e => e.type === 'text' && e.h)).toEqual([6, 5, 6]);
  h.sel.clear(); h.go('ALIGNOBJ', 'sel:1,2,3', 'L', 'p:2:0,0'); expect(h.doc.list().map(e => bbox(e).x0)).toEqual([7, 7, 7].map(v => expect.closeTo(v, 6))); const g = run(rect(pt(0, 0), pt(2, 2)), rect(pt(3, 0), pt(7, 2)), rect(pt(18, 0), pt(20, 2))); g.go('ALIGNOBJ', 'sel:1,2,3', 'H'); expect(bbox(g.doc.list()[1])).toMatchObject({ x0: 8, x1: 12 });
});
it('thêm và xóa đỉnh, giữ độ cong', () => {
  const p = poly([pt(0, 0), pt(10, 0), pt(10, 10)]); expect(addVertex(p, pt(4, 0), pt(4, 3)).v.map(v => [v.x, v.y])).toEqual([[0, 0], [4, 3], [10, 0], [10, 10]]); expect(delVertex(p, pt(9, 1)).v).toHaveLength(2); expect(() => delVertex(delVertex(p, pt(9, 1)), pt(0, 0))).toThrow();
  const a: PolyS = { type: 'poly', closed: false, v: [{ x: 10, y: 0, b: 1 }, { x: -10, y: 0, b: 0 }] }; expect(curveLen(addVertex(a, pt(0, 10), pt(0, 10)))).toBeCloseTo(10 * Math.PI);
});
it('chọn chuỗi, đảo chọn, tổng chiều dài', () => {
  const h = run(line(pt(0, 0), pt(10, 0)), line(pt(10, 5), pt(10, 0)), line(pt(10, 5), pt(0, 5)), line(pt(50, 0), pt(60, 0)), circle(pt(0, 0), 1)); expect(chainOf(h.doc.list(), 1).sort()).toEqual([1, 2, 3]); h.go('SELCHAIN', 'p:3:5,5'); expect([...h.sel].sort()).toEqual([1, 2, 3]); h.go('INVERTSEL'); expect([...h.sel]).toEqual([4, 5]); h.sel.clear(); h.go('SUMLENGTH', 'sel:1,2,3,4'); expect(h.out.at(-1)).toBe('Tổng chiều dài 4 đường = 35');
});
