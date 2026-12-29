import { expect, it } from 'vitest';
import { pt } from '../src/core/geom';
import { line } from '../src/core/entities';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { DEFAULTS, VARS, clean } from '../src/ui/config';
import { lookOf } from '../src/ui/cursor';

it('cấu hình hỏng hoặc thiếu quay về mặc định', () => {
  expect(clean(null)).toEqual(DEFAULTS); expect(clean({ cursor: 0, pickbox: 5.5, polar: 'x', bg: 'red', rclick: 'zz', grips: 1, saveMin: NaN })).toEqual(DEFAULTS);
  expect(clean({ cursor: 100, bg: '#000000', polar: 22.5, grips: false, rclick: 'menu', la: 1 })).toEqual({ ...DEFAULTS, cursor: 100, bg: '#000000', polar: 22.5, grips: false, rclick: 'menu' });
  expect(clean({ ortho: true, polarOn: true })).toMatchObject({ ortho: true, polarOn: false });
  const names = new Set(COMMANDS.flatMap(c => [c.name, ...c.aliases])); for (const [n] of VARS) expect(names.has(n)).toBe(false); expect(names.has('OP')).toBe(false);
});
it('con trỏ đổi theo bước của lệnh', () => {
  const h = new Runner(new Doc()); h.register(COMMANDS); h.doc.add(line(pt(0, 0), pt(9, 0))); h.doc.add(line(pt(0, 5), pt(9, 5)));
  expect(lookOf(h)).toEqual({ cross: true, box: true });
  h.submit('MA'); expect(lookOf(h)).toEqual({ cross: false, box: true, badge: undefined }); h.pick(1, pt(5, 0)); expect(lookOf(h)).toEqual({ cross: false, box: true, badge: 'brush' }); h.submit('S'); expect(lookOf(h)).toMatchObject({ cross: false, box: false }); h.cancel();
  h.submit('L'); expect(lookOf(h)).toEqual({ cross: true, box: false, badge: undefined }); h.cancel(); h.submit('E'); expect(lookOf(h).badge).toBe('erase'); h.cancel();
  h.submit('M'); expect(lookOf(h)).toMatchObject({ cross: false, box: true, badge: undefined }); h.sel.add(1); h.submit(''); expect(lookOf(h)).toMatchObject({ cross: true, box: false, badge: 'move' });
});
