import { expect, it } from 'vitest';
import { TAU, dist, pt } from '../src/core/geom';
import { DimS, InsertS, PolyS, Shape, TextS, curveLen, line, poly } from '../src/core/entities';
import { circle, rect } from '../src/core/ask';
import { tableOf } from '../src/core/table';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { MORE5, autoTrim, breakLine, gapOf, section, tangents, textAlong } from '../src/core/commands5';
const run = (...es: Shape[]) => { const h = new Runner(new Doc()), out: string[] = [], errs: string[] = []; h.register(MORE5); h.log = (s, e) => { (e ? errs : out).push(s); }; es.forEach(e => h.doc.add(e)); const go = (...s: string[]) => s.forEach(x => { const m = /^p:(\d+):(.+),(.+)$/.exec(x); if (m) h.pick(+m[1], pt(+m[2], +m[3])); else if (x.startsWith('sel:')) { x.slice(4).split(',').forEach(i => h.sel.add(+i)); h.submit(''); } else h.submit(x); }); return Object.assign(h, { go, out, errs }); };
const ring = (x: number, y: number, r: number) => [{ x: x + r, y, b: 1 }, { x: x - r, y, b: 1 }];

it('đánh số tăng dần, lùi, bỏ đường dẫn', () => {
  const h = run(), t = () => h.doc.list().filter(e => e.type === 'text').map(e => (e as TextS).s); h.go('DANHSO', '7', '0,0', '30,30', '10,0', '40,30'); expect(t()).toEqual(['7', '8']); expect(h.doc.list()).toHaveLength(8); h.go('U'); expect(t()).toEqual(['7']);
  h.go('L', 'P', 'A', '50,0', ''); expect(t()).toEqual(['7', 'A8']); expect(h.active).toBeNull(); h.go('DANHSO', '', '60,0', ''); expect(t().at(-1)).toBe('A9'); expect(h.errs).toEqual([]);
});
it('ký hiệu cắt lìa và khung bao', () => {
  const b = breakLine(pt(0, 0), pt(100, 0), 10); expect(b.v[0].x).toBe(-5); expect(b.v[5].x).toBe(105); expect(Math.max(...b.v.map(v => v.y))).toBe(10);
  const h = run(circle(pt(0, 0), 5)); h.go('BREAKLINE', 'S', '4', '0,0', '3,0'); expect(h.errs[0]).toMatch(/quá gần/); h.go('BOUNDINGBOX', 'sel:1', '2'); expect(curveLen(h.doc.list()[1])).toBeCloseTo(56);
});
it('chữ theo đường thẳng, cung, trên và dưới', () => {
  const s = textAlong(line(pt(100, 0), pt(0, 0)), pt(50, 1), 'ABC', 5); expect(s).toHaveLength(1); expect(s[0].rot).toBeCloseTo(0); expect(s[0].p.y).toBeGreaterThan(0); expect(textAlong(line(pt(0, 0), pt(100, 0)), pt(50, -1), 'ABC', 5)[0].p.y).toBeLessThan(-5);
  const c = textAlong(circle(pt(0, 0), 50), pt(0, 51), 'MÁY BA', 5); expect(c.map(t => t.s).join('')).toBe('MÁYBA'); expect(c[0].p.x).toBeLessThan(c.at(-1)!.p.x); c.forEach(t => expect(dist(t.p, pt(0, 0))).toBeCloseTo(51.75)); const d = textAlong(circle(pt(0, 0), 50), pt(0, -51), 'ABC', 5); expect(d[0].p.x).toBeLessThan(d[2].p.x); expect(dist(d[1].p, pt(0, 0))).toBeGreaterThan(55);
  expect(() => textAlong(line(pt(0, 0), pt(5, 0)), pt(1, 0), 'QUÁ DÀI', 5)).toThrow(/dài/);
});
it('tiếp tuyến: 4 đường, điểm tới tròn, không có', () => {
  const l = tangents({ c: pt(0, 0), r: 5 }, { c: pt(30, 10), r: 8 }); expect(l).toHaveLength(4); for (const [p, q] of l) { expect((p.x * (q.x - p.x) + p.y * (q.y - p.y))).toBeCloseTo(0); expect((q.x - 30) * (q.x - p.x) + (q.y - 10) * (q.y - p.y)).toBeCloseTo(0); }
  expect(tangents({ c: pt(0, 0), r: 0 }, { c: pt(13, 0), r: 5 }).map(([p, q]) => dist(p, q))).toEqual([expect.closeTo(12), expect.closeTo(12)]); expect(tangents({ c: pt(0, 0), r: 9 }, { c: pt(1, 0), r: 2 })).toEqual([]);
  const h = run(circle(pt(0, 0), 5), circle(pt(20, 0), 5)); h.go('LINETAN', 'p:1:0,5', 'p:2:20,5'); expect(h.doc.list()[2]).toMatchObject({ a: { y: expect.closeTo(5) }, b: { y: expect.closeTo(5) } });
});
it('khớp hai đầu: cắt, kéo dài, đường tròn', () => {
  const w = [line(pt(0, -5), pt(0, 5)), line(pt(10, -5), pt(10, 5))], x = (e: Shape, q = pt(5, 0)) => autoTrim(e, q, w, w); expect(x(line(pt(-5, 0), pt(15, 0)))).toMatchObject({ a: { x: 0 }, b: { x: 10 } }); expect(x(line(pt(3, 0), pt(7, 0)))).toMatchObject({ a: { x: 0 }, b: { x: 10 } }); expect(x(line(pt(-5, 0), pt(7, 0)))).toMatchObject({ a: { x: 0 }, b: { x: 10 } }); expect(x(line(pt(0, 0), pt(10, 0)))).toBeNull(); expect(x(circle(pt(0, 0), 3), pt(3, 0))!.type).toBe('arc');
});
it('khe hở trên đường và đường tròn', () => { const h = run(line(pt(0, 0), pt(20, 0)), circle(pt(50, 0), 10)); h.go('KHEHO', 'W', '4', 'p:1:10,0', 'p:2:60,0', ''); const l = h.doc.list(); expect(l).toHaveLength(3); expect(l.reduce((s, e) => s + curveLen(e), 0)).toBeCloseTo(16 + 20 * Math.PI - 4); expect(h.errs).toEqual([]); });
it('khoảng cách hai đối tượng', () => {
  const d = (a: Shape, b: Shape) => dist(...gapOf(a, b)!); expect(d(circle(pt(0, 0), 5), circle(pt(20, 0), 5))).toBeCloseTo(10); expect(d(line(pt(0, 0), pt(10, 0)), line(pt(13, 4), pt(20, 9)))).toBeCloseTo(5); expect(d(rect(pt(0, 0), pt(10, 10)), circle(pt(20, 5), 3))).toBeCloseTo(7); expect(d(circle(pt(0, 0), 5), line(pt(-9, 0), pt(9, 0)))).toBe(0); expect(d({ type: 'ellipse', c: pt(0, 0), mj: pt(10, 0), ratio: 0.5, a0: 0, a1: TAU }, line(pt(-20, 9), pt(20, 9)))).toBeCloseTo(4, 4);
  const h = run(circle(pt(0, 0), 5), circle(pt(20, 0), 5)); h.go('DISTOBJ', 'p:1:0,0', 'p:2:0,0'); expect(h.out.at(-1)).toMatch(/= 10, ΔX = 10/); expect((h.show!(1)[0] as DimS).kind).toBe('aligned');
});
it('đặc trưng tiết diện chữ nhật, tròn, có lỗ', () => {
  const s = section([rect(pt(100, 50), pt(120, 80)).v]); expect(s.A).toBeCloseTo(600); expect(s.c).toMatchObject({ x: expect.closeTo(110), y: expect.closeTo(65) }); expect(s.ix).toBeCloseTo((20 * 30 ** 3) / 12); expect(s.iy).toBeCloseTo((30 * 20 ** 3) / 12); expect(s.ixy).toBeCloseTo(0);
  const c = section([ring(5, 5, 10)]); expect(c.ix / ((Math.PI * 1e4) / 4)).toBeCloseTo(1, 5); const o = section([ring(5, 5, 6), ring(5, 5, 10)]); expect(o.A / (64 * Math.PI)).toBeCloseTo(1, 5); expect(o.ix / ((Math.PI * (1e4 - 1296)) / 4)).toBeCloseTo(1, 5);
  const t = section([poly([pt(0, 0), pt(6, 0), pt(0, 3)], true).v]); expect(t.ixy).toBeCloseTo(-(36 * 9) / 72); const h = run(rect(pt(0, 0), pt(2, 4))); h.go('MASSPROP', 'sel:1', 'Y'); expect(h.doc.list()[1]).toMatchObject({ type: 'point', p: { x: 1, y: 2 } });
});
it('thống kê khối thành bảng', () => {
  const h = run(), def = (n: string) => ({ name: n, base: pt(0, 0), ents: [{ ...circle(pt(0, 0), 1), layer: '0', id: 1 }] }); for (const n of ['Bu lông M16', 'Bu lông M8', 'Bu lông M16']) h.doc.add({ type: 'insert', def: def(n) as InsertS['def'], p: pt(0, 0), sx: 1, sy: 1, rot: 0 });
  h.go('THONGKE', '100,100'); expect(tableOf(h.doc.list().at(-1))!.rows).toEqual([['STT', 'Tên khối', 'Số lượng'], ['1', 'Bu lông M8', '1'], ['2', 'Bu lông M16', '2']]); h.go('THONGKE', '200,100'); expect(tableOf(h.doc.list().at(-1))!.rows).toHaveLength(3); expect(h.errs).toEqual([]);
});
