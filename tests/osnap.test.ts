import { expect, it } from 'vitest';
import { Shape, centroid } from '../src/core/entities';
import { Pt, pt } from '../src/core/geom';
import { DEFAULT_MODES, SNAP_MODES, SnapMode, Tracker, findSnap, fromOsmode, toOsmode } from '../src/core/snap';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { Doc } from '../src/core/doc';
const line = (a: number, b: number, c: number, d: number) => ({ type: 'line', a: pt(a, b), b: pt(c, d) }) as Shape;
const poly = (vs: number[][], closed = true) => ({ type: 'poly', closed, v: vs.map(([x, y, b]) => ({ x, y, b: b ?? 0 })) }) as unknown as Shape;
const S = (...m: SnapMode[]) => new Set(m);
const near = (p: Pt | null | undefined, x: number, y: number) => { expect(p).toBeTruthy(); expect(p!.x).toBeCloseTo(x, 6); expect(p!.y).toBeCloseTo(y, 6); };

it('OSMODE khớp mã của AutoCAD và đổi qua lại không mất kiểu nào', () => {
  expect(toOsmode(new Set(DEFAULT_MODES), true)).toBe(4133);
  expect(toOsmode(new Set(SNAP_MODES.map(m => m.id)), true)).toBe(16383);
  expect(toOsmode(S('end'), false)).toBe(16385);
  for (const m of SNAP_MODES) expect(fromOsmode(m.bit)).toEqual([m.id]);
});
it('chỉ bắt kiểu đang bật', () => {
  const es = [line(0, 0, 100, 0)];
  expect(findSnap(es, pt(1, 1), 5, S('mid'))).toBeNull(); expect(findSnap(es, pt(1, 1), 5, S('end'))!.mode).toBe('end'); expect(findSnap(es, pt(1, 1), 5, S())).toBeNull();
  const t = { type: 'point', p: pt(5, 5) } as Shape; expect(findSnap([t], pt(5, 5), 1, S('ins'))).toBeNull(); expect(findSnap([t], pt(5, 5), 1, S('node'))!.mode).toBe('node');
});
it('trọng tâm hình kín', () => {
  near(centroid(poly([[0, 0], [6, 0], [0, 3]])), 2, 1); near(centroid(poly([[0, 0, 1], [10, 0, 1]])), 5, 0);
  const g = centroid(poly([[0, 0], [10, 0, 1]])); near(g, 5, (4 * 5) / (3 * Math.PI)); // nửa hình tròn phía trên trục X
  expect(centroid(poly([[0, 0], [6, 0], [0, 3]], false))).toBeNull();
  expect(findSnap([poly([[0, 0], [6, 0], [0, 3]])], pt(2.1, 1), 0.5, S('gce'))!.mode).toBe('gce');
});
it('giao kéo dài', () => {
  const es = [line(0, 0, 10, 0), line(20, 5, 20, 15)]; const s = findSnap(es, pt(20.3, 0.2), 1, S('app')); near(s?.p, 20, 0); expect(s!.mode).toBe('app');
  expect(findSnap(es, pt(20.3, 0.2), 1, S('int'))).toBeNull();
});
it('kéo dài: đoạn thẳng, cung, hai phương', () => {
  const es = [line(0, 0, 10, 0), line(20, 5, 20, 15)], t = new Tracker(), m = S('ext');
  expect(t.snap(es, pt(15, 0.2), 1, m)).toBeNull(); // chưa ghi nhận
  expect(t.acquire(es, pt(10, 0.1), 1, m)).toBe(true); expect(t.acquire(es, pt(10, 0.1), 1, m)).toBe(false);
  const s = t.snap(es, pt(15, 0.2), 1, m)!; near(s.p, 15, 0); near(s.along!(7), 17, 0); expect(t.snap(es, pt(5, 0.2), 1, m)).toBeNull();
  t.acquire(es, pt(20, 5), 1, m); const x = t.snap(es, pt(20.2, 0.3), 1, m)!; near(x.p, 20, 0); expect(x.guides).toHaveLength(2);
  const a = [{ type: 'arc', c: pt(0, 0), r: 10, a0: 0, a1: Math.PI / 2 } as Shape], u = new Tracker(); u.acquire(a, pt(0, 10), 1, m); near(u.snap(a, pt(-7.2, 7.1), 1, m)!.p, -10 * Math.cos(Math.atan2(7.1, 7.2)), 10 * Math.sin(Math.atan2(7.1, 7.2)));
  t.clear(); expect(t.snap(es, pt(15, 0.2), 1, m)).toBeNull();
});
it('song song', () => {
  const es = [line(0, 0, 10, 10)], t = new Tracker(), m = S('par'); expect(t.acquire(es, pt(5, 5), 1, m)).toBe(true);
  const s = t.snap(es, pt(35, 15.3), 1, m, pt(20, 0))!; expect(s.mode).toBe('par'); expect(s.p.x - 20).toBeCloseTo(s.p.y, 9); expect(t.snap(es, pt(35, 5), 1, m, pt(20, 0))).toBeNull(); expect(t.snap(es, pt(35, 15.3), 1, m)).toBeNull();
});
it('gõ kiểu bắt một lần giữa lệnh', () => {
  const h = new Runner(new Doc()); h.register(COMMANDS); h.log = () => {}; h.submit('L');
  for (const m of SNAP_MODES) { h.submit(m.word); expect(h.snapOnce).toBe(m.id); } h.submit('NON'); expect(h.snapOnce).toBe('none'); h.point(pt(0, 0)); expect(h.snapOnce).toBeNull();
});
