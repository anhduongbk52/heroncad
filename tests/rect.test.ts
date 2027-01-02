import { expect, it } from 'vitest';
import { pt } from '../src/core/geom';
import { Entity, PolyS, area } from '../src/core/entities';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { dynApply, dynFields } from '../src/core/dyn';
const run = () => { const r = new Runner(new Doc()), errs: string[] = []; r.register(COMMANDS); r.log = (s, e) => { if (e) errs.push(s); };
  return Object.assign(r, { errs, go: (...s: string[]) => { s.forEach(x => r.submit(x)); return r.doc.list() as unknown as (PolyS & Entity)[]; } }); };
const near = (e: PolyS, ps: number[][]) => { expect(e.v).toHaveLength(ps.length); e.v.forEach((v, i) => { expect(v.x).toBeCloseTo(ps[i][0]); expect(v.y).toBeCloseTo(ps[i][1]); }); };
it('D: rộng, cao rồi bấm chọn phía', () => {
  const r = run(); near(r.go('REC', '10,10', 'd', '30', '20', '0,0')[0], [[10, 10], [-20, 10], [-20, -10], [10, -10]]);
  near(r.go('REC', '0,0', 'D', '', '', '')[1], [[0, 0], [30, 0], [30, 20], [0, 20]]); expect(r.active).toBeNull(); expect(r.errs).toEqual([]);
  r.go('REC', '0,0', 'D', '-5'); expect(r.req).toMatchObject({ msg: 'Chiều rộng' }); r.cancel(); expect(r.doc.list()).toHaveLength(2);
});
it('hai góc và @rộng,cao vẫn như cũ', () => { const r = run(); near(r.go('REC', '5,5', '@10,-4')[0], [[5, 5], [15, 5], [15, 1], [5, 1]]); r.go('REC', '0,0', '10,0'); expect(r.errs).toHaveLength(1); r.go('@3,4'); near(r.doc.list()[1] as unknown as PolyS, [[0, 0], [3, 0], [3, 4], [0, 4]]); });
it('R: xoay, ô nhập theo trục xoay, góc được nhớ', () => {
  const r = run(); near(r.go('REC', '0,0', 'R', '90', 'D', '30', '20', '')[0], [[0, 0], [0, 30], [-20, 30], [-20, 0]]); near(r.go('REC', '0,0', '-2,3')[1], [[0, 0], [0, 3], [-2, 3], [-2, 0]]);
  const q = { kind: 'point' as const, msg: '', rect: pt(0, 0), rot: Math.PI / 2 }; expect(dynFields(q, pt(-2, 3)).map(f => +f.value.toFixed(6))).toEqual([3, 2]); const p = dynApply(q, pt(-2, 3), [30, 20]); expect(p.x).toBeCloseTo(-20); expect(p.y).toBeCloseTo(30);
});
it('F, C: bo và vát mọi hướng; quá nhỏ thì để góc vuông', () => {
  for (const to of ['40,20', '-40,20', '-40,-20', '40,-20']) { const [e] = run().go('REC', 'F', '5', '0,0', to); expect(e.v).toHaveLength(8); expect(Math.abs(area(e)!)).toBeCloseTo(800 - (4 - Math.PI) * 25); }
  const [e] = run().go('REC', 'C', '3', '', '0,0', '40,20'); expect(Math.abs(area(e)!)).toBeCloseTo(800 - 18);
  expect(run().go('REC', 'F', '5', '0,0', '8,20')[0].v).toHaveLength(4); expect(run().go('REC', 'F', '5', '0,0', '40,10')[0].v).toHaveLength(6);
});
it('A: diện tích, có bù phần bo', () => { near(run().go('REC', '0,0', 'A', '200', 'W', '10')[0], [[0, 0], [20, 0], [20, 10], [0, 10]]); expect(Math.abs(area(run().go('REC', 'F', '2', '0,0', 'A', '200', '', '20')[0])!)).toBeCloseTo(200); });
