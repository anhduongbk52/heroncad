import { expect, it } from 'vitest';
import { pt } from '../src/core/geom';
import { dynApply, dynFields } from '../src/core/dyn';
const at = (p: { x: number; y: number }, x: number, y: number) => { expect(p.x).toBeCloseTo(x); expect(p.y).toBeCloseTo(y); };
const q = { kind: 'point' as const, msg: '' };
it('khóa chiều dài và góc', () => {
  const r = { ...q, base: pt(10, 10) };
  at(dynApply(r, pt(10, 13), [50, undefined]), 10, 60); at(dynApply(r, pt(10, 13), [undefined, 0]), 13, 10); at(dynApply(r, pt(99, 13), [20, 90]), 10, 30);
  expect(dynFields(r, pt(10, 13)).map(f => f.value)).toEqual([3, 90]);
});
it('rộng/cao theo phía con trỏ, tọa độ tuyệt đối', () => {
  at(dynApply({ ...q, rect: pt(0, 0) }, pt(-5, 3), [20, 10]), -20, 10); at(dynApply({ ...q, rect: pt(0, 0) }, pt(5, 3), [-20, undefined]), -20, 3);
  at(dynApply(q, pt(5, 3), [undefined, 8]), 5, 8);
});
