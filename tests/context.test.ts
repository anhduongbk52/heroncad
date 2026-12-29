import { expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { pt } from '../src/core/geom';
import { Script } from '../src/core/script';

const line = (n: number) => ({ type: 'line', a: pt(0, n), b: pt(9, n) }) as const;
const ids = (d: Doc) => { const u = d.userEdits(); return [u.added, u.changed, u.deleted].map(l => l.map(e => e.id)); };
it('chỉ kể việc người dùng làm, mỗi lần xem tính lại từ đầu', () => {
  const d = new Doc(), a = d.add(line(1)), b = d.add(line(2)); expect(ids(d)).toEqual([[a, b], [], []]); expect(ids(d)).toEqual([[], [], []]);
  const c = d.asAi(() => d.add(line(3))); expect(ids(d)).toEqual([[], [], []]);
  d.replace(a, line(5)); d.remove(b); const t = d.add(line(6)); d.remove(t); expect(ids(d)).toEqual([[], [a], [b]]);
  d.undo(); d.redo(); expect(ids(d)).toEqual([[], [], []]); d.remove(c); d.undo(); expect(ids(d)).toEqual([[], [], []]);
});
it('người dùng lùi việc của trợ lý thì trợ lý biết; mã của trợ lý không tính là của người dùng', () => {
  const d = new Doc(); d.add(line(1)); d.settle(); expect(ids(d)).toEqual([[], [], []]);
  const s = new Script(d, {} as never); s.call('draw', JSON.stringify([[{ type: 'circle', center: [0, 0], radius: 5 }]])); const r = d.asAi(() => s.finish(false)); expect(r.added).toHaveLength(1); expect(ids(d)).toEqual([[], [], []]);
  d.undo(); expect(ids(d)).toEqual([[], [], r.added]); expect(() => d.asAi(() => { throw new Error('x'); })).toThrow('x'); const n = d.add(line(9)); expect(ids(d)[0]).toEqual([n]);
});
