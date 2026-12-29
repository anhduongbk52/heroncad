import { expect, test } from 'vitest';
import { Doc } from '../src/core/doc';
import { line, poly } from '../src/core/entities';
import { Runner } from '../src/core/runner';
import { pt } from '../src/core/geom';
import { clean } from '../src/ui/config';

test('hits: đủ các đối tượng chồng nhau, cái hit() chọn đứng đầu, mỗi nhóm một đại diện, bỏ layer khóa', () => {
  const d = new Doc(), h = new Runner(d), a = d.add(line(pt(0, 0), pt(10, 0))), b = d.add(line(pt(2, 0), pt(8, 0))), c = d.add(poly([pt(0, 0.3), pt(10, 0.3)])), far = d.add(line(pt(0, 5), pt(10, 5))); d.commit();
  const ids = () => h.hits(pt(5, 0), 0.5).map(e => e.id);
  expect(ids()).toEqual([b, a, c]); expect(ids()[0]).toBe(h.hit(pt(5, 0), 0.5)!.id); expect(ids()).not.toContain(far);
  d.addGroup([a, b]); expect(ids()).toEqual([b, c]);
  expect(h.hits(pt(5, 20), 0.5)).toEqual([]);
  d.updateLayer('0', { locked: true }); expect(ids()).toEqual([]);
});
test('SELECTIONCYCLING chỉ nhận -2 đến 2', () => { expect(clean({ selCycle: 2 }).selCycle).toBe(2); expect(clean({ selCycle: 3 }).selCycle).toBe(-2); });
