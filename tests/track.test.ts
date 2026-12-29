import { expect, test } from 'vitest';
import { COMMANDS } from '../src/core/commands';
import { Doc } from '../src/core/doc';
import { TextS, line } from '../src/core/entities';
import { pt } from '../src/core/geom';
import { Runner } from '../src/core/runner';
import { Tracker } from '../src/core/snap';

const RIGHT = [0, Math.PI / 2], POLAR = [0, Math.PI / 6, Math.PI / 3, Math.PI / 2, (2 * Math.PI) / 3, (5 * Math.PI) / 6];
test('ghi nhận điểm bắt; dừng lại lần nữa thì bỏ', () => {
  const t = new Tracker(), a = pt(10, 20); expect(t.mark(a)).toBe(true); expect(t.mark(a)).toBe(false); expect(t.points).toEqual([a]);
  t.leave(a); expect(t.mark(a)).toBe(false); t.leave(null); expect(t.mark(a)).toBe(true); expect(t.points).toEqual([]);
  for (let i = 0; i < 9; i++) t.mark(pt(i, 0)); expect(t.points.map(p => p.x)).toEqual([2, 3, 4, 5, 6, 7, 8]); t.clear(); expect(t.points).toEqual([]);
});
test('dò ngang, đứng, theo góc và gõ khoảng cách', () => {
  const t = new Tracker(); t.mark(pt(10, 20));
  const s = t.align(pt(40, 20.4), 1, RIGHT)!; expect(s.p).toEqual(pt(40, 20)); expect(s.from).toEqual([{ d: 30, a: 0 }]); expect(s.along!(5)).toEqual(pt(15, 20));
  const l = t.align(pt(-20, 19.6), 1, RIGHT)!; expect(l.from![0].a).toBeCloseTo(Math.PI); expect(l.along!(5).x).toBeCloseTo(5);
  expect(t.align(pt(10.3, 50), 1, RIGHT)!.p.x).toBeCloseTo(10); expect(t.align(pt(40, 25), 1, RIGHT)).toBeNull();
  const q = pt(10 + 20 * Math.cos(Math.PI / 6), 30.2); expect(t.align(q, 1, RIGHT)).toBeNull(); expect(t.align(q, 1, POLAR)!.from![0].a).toBeCloseTo(Math.PI / 6);
});
test('chỗ gặp nhau: hai điểm, đường từ điểm trước, phương kéo dài', () => {
  const t = new Tracker(); t.mark(pt(0, 0)); t.mark(pt(50, 30));
  const s = t.align(pt(50.3, 0.2), 1, RIGHT)!; expect(s.p.x).toBeCloseTo(50); expect(s.p.y).toBeCloseTo(0); expect(s.guides).toHaveLength(2); expect(s.along).toBeUndefined();
  expect(t.align(pt(30, 0.2), 1, RIGHT, undefined, false, true)).toBeNull();
  t.clear(); t.mark(pt(50, 30)); const b = t.align(pt(49.8, 10.2), 1, RIGHT, { p: pt(0, 10), angles: RIGHT })!; expect(b.p.x).toBeCloseTo(50); expect(b.p.y).toBeCloseTo(10);
  t.clear(); t.acquire([line(pt(0, 0), pt(10, 10))], pt(10, 10), 1, new Set(['ext'])); t.mark(pt(30, 0));
  const e = t.align(pt(30.2, 30.1), 1, RIGHT, undefined, true)!; expect(e.p.x).toBeCloseTo(30); expect(e.p.y).toBeCloseTo(30);
});
test('lệnh chữ đưa kèm hình của chữ để giao diện mở ô gõ tại chỗ; gõ dòng lệnh vẫn như cũ', () => {
  const h = new Runner(new Doc()); h.register(COMMANDS); const go = (...a: string[]) => a.forEach(s => h.submit(s));
  go('TEXT', '5,6', '3', '90'); const r = h.req; expect(r).toMatchObject({ kind: 'text', at: { type: 'text', p: { x: 5, y: 6 }, h: 3, s: '' } });
  go('một\nhai'); const e = h.doc.list()[0] as TextS & { id: number }; expect(e.s).toBe('một\nhai');
  h.sel = new Set([e.id]); go('DDEDIT'); expect(h.req).toMatchObject({ at: { s: 'một\nhai', id: e.id }, once: false }); go('ba\\Pbốn'); expect((h.doc.get(e.id) as TextS).s).toBe('ba\nbốn');
});
