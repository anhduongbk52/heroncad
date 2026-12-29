import { expect, it } from 'vitest';
import { pt } from '../src/core/geom';
import { line } from '../src/core/entities';
import { Doc, mkLayer } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
const run = () => { const h = new Runner(new Doc()); h.register(COMMANDS); h.log = () => {}; h.doc.addLayer(mkLayer('A')); h.doc.add(line(pt(0, 0), pt(9, 0)), { layer: 'A', color: 3, ltype: 'CENTER' }); for (const y of [1, 2, 3]) h.doc.add(line(pt(0, y), pt(9, y)), { layer: '0', color: 1 }); return h; };
const tap = (h: Runner, ...ids: number[]) => { ids.forEach(i => h.sel.add(i)); h.selected(); };
it('MA đổi ngay sau mỗi lần bấm, hoàn tác một lần', () => {
  const h = run(); h.submit('ma'); h.pick(1, pt(5, 0)); tap(h, 2);
  expect(h.doc.get(2)).toMatchObject({ layer: 'A', color: 3, ltype: 'CENTER' }); expect(h.sel.size).toBe(0); expect(h.active).toBeTruthy(); expect(h.doc.get(3)).toMatchObject({ layer: '0', color: 1 });
  tap(h, 3, 4); expect(h.doc.get(4)!.layer).toBe('A'); h.submit(''); expect(h.active).toBeNull(); h.undo(); expect([2, 3, 4].map(i => h.doc.get(i)!.layer)).toEqual(['0', '0', '0']);
});
it('chọn mẫu trước; Esc giữ phần đã đổi', () => { const h = run(); h.sel.add(1); h.submit('MA'); tap(h, 2); h.cancel(); expect(h.doc.get(2)!.layer).toBe('A'); });
it('thiết lập phần được chép', () => {
  const h = run(); h.submit('MA'); h.pick(1, pt(5, 0)); ['S', 'L', ''].forEach(s => h.submit(s)); tap(h, 2); expect(h.doc.get(2)).toMatchObject({ layer: '0', color: 3, ltype: 'CENTER' });
  ['S', 'L', 'Q'].forEach(s => h.submit(s)); tap(h, 2); expect(h.doc.get(2)!.layer).toBe('A');
});
it('lệnh khác vẫn chờ Enter khi chọn', () => { const h = run(); h.submit('E'); tap(h, 2); expect(h.doc.get(2)).toBeTruthy(); h.submit(''); expect(h.doc.get(2)).toBeUndefined(); });
