import { expect, it } from 'vitest';
import { pt } from '../src/core/geom';
import { DimS, dimValue, line } from '../src/core/entities';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { rect } from '../src/core/ask';
import { dms } from '../src/core/measure';
const mk = () => { const h = new Runner(new Doc()), out: string[] = []; h.register(COMMANDS); h.log = s => out.push(s); return Object.assign(h, { out, go: (...a: string[]) => a.forEach(s => { const m = /^p:(\d+):(.+),(.+)$/.exec(s); if (m) h.pick(+m[1], pt(+m[2], +m[3])); else h.submit(s); }), shown: () => dimValue(h.show!(1).at(-1) as DimS) }); };
it('đo góc: hai đường theo phía bấm, cung, đường tròn, ba điểm', () => {
  const h = mk(), a = 30 * Math.PI / 180; h.doc.add(line(pt(-100, 0), pt(100, 0))); h.doc.add(line(pt(0, 0), pt(100 * Math.cos(a), 100 * Math.sin(a)))); h.doc.add({ type: 'arc', c: pt(0, 0), r: 10, a0: 0, a1: Math.PI * 1.5 }); h.doc.add({ type: 'circle', c: pt(200, 0), r: 10 }); h.doc.add(line(pt(0, 50), pt(9, 50))); const n = h.doc.list().length;
  h.go('MEA', 'A', 'p:1:50,0', 'p:2:43.3,25'); expect(h.out.at(-1)).toBe(`Góc = 30° (30°00'00"), góc bù = 150°`); expect(h.shown()).toBeCloseTo(30);
  h.go('', 'p:1:-50,0', 'p:2:43.3,25'); expect(h.out.at(-1)).toMatch(/^Góc = 150°/); expect(h.shown()).toBeCloseTo(150);
  h.go('A', 'p:3:-10,0'); expect(h.out.at(-1)).toMatch(/^Góc ở tâm = 270° .*bán kính = 10, chiều dài cung = 47.1239/); expect(h.shown()).toBeCloseTo(270);
  h.go('A', 'p:4:210,0', '200,30'); expect(h.out.at(-1)).toMatch(/^Góc = 90° .*góc ngoài = 270°/); expect(h.shown()).toBeCloseTo(90);
  h.go('A', '', '0,0', '10,0', '0,-10'); expect(h.out.at(-1)).toMatch(/^Góc = 90°/); expect(h.shown()).toBeCloseTo(90); h.go('A', 'V', '0,0', '10,0', '-10,0'); expect(h.out.at(-1)).toMatch(/^Góc = 180°/); expect(h.shown()).toBeCloseTo(180);
  h.go('A', 'p:1:5,0', 'p:5:5,50'); expect(h.out.at(-1)).toMatch(/song song.*50/); h.go('X'); expect(h.active).toBeNull(); expect(h.show).toBeNull(); expect(h.doc.list()).toHaveLength(n);
  h.go('MEASUREANGLE'); expect(h.req!.kind).toBe('pick'); h.cancel(); expect(dms(35.5083333)).toBe(`35°30'30"`); expect(dms(59.99999)).toBe(`60°00'00"`);
});
it('đo bán kính, khoảng cách, diện tích', () => {
  const h = mk(); h.doc.add({ type: 'circle', c: pt(0, 0), r: 7 }); h.doc.add(rect(pt(20, 0), pt(30, 5)));
  h.go('MEA', 'R', 'p:1:7,0'); expect(h.out.at(-1)).toBe('Bán kính = 7, đường kính = 14'); h.go('D', '0,0', '3,4'); expect(h.out.at(-1)).toMatch(/^Khoảng cách = 5,/); expect(h.shown()).toBeCloseTo(5);
  h.go('AR', 'p:2:20,2'); expect(h.out.at(-1)).toBe('Diện tích = 50, chu vi = 30'); h.go('AR', '', '0,0', '10,0', '0,10', ''); expect(h.out.at(-1)).toMatch(/^Diện tích = 50,/); h.go('DI', '0,0'); h.cancel();
});
