import { describe, expect, it } from 'vitest';
import { COMMANDS } from '../src/core/commands';
import { Doc } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { Entity } from '../src/core/entities';
import { TAU, pt } from '../src/core/geom';
import { ARC, Look, SEG, build } from '../src/core/mesh';
import { moved } from '../src/core/ask';
import * as O from '../src/core/ops';
import { Runner } from '../src/core/runner';

const rig = () => { const h = new Runner(new Doc()); h.register(COMMANDS); return { h, d: h.doc, T: (...s: string[]) => s.forEach(x => h.submit(x)) }; };
const mesh = (d: Doc) => {
  const looks: Look[] = [], es = d.slots(), r = build(es, 0, es.length, l => looks.push(l) - 1), rows = (a: Float32Array, n: number) => Array.from({ length: a.length / n }, (_, i) => [...a.slice(i * n, i * n + n)]);
  return { ...r.mesh, end: r.end, looks, segs: rows(r.mesh.seg, SEG), arcs: rows(r.mesh.arc, ARC) };
};
describe('lưới cho card đồ họa', () => {
  it('đoạn thẳng, đa tuyến có cung, chiều dài cộng dồn cho nét đứt', () => {
    const { d, T } = rig(); T('L', '1000000,1000000', '1000030,1000040', '');
    d.add({ type: 'poly', closed: true, v: [{ x: 1000000, y: 1000000, b: 0 }, { x: 1000010, y: 1000000, b: 1 }, { x: 1000010, y: 1000020, b: 0 }] });
    const m = mesh(d); expect(m.o).toEqual(pt(1000000, 1000000)); expect(m.segs[0].slice(0, 5)).toEqual([0, 0, 30, 40, 0]); // gốc riêng giữ được độ chính xác ở tọa độ lớn
    expect(m.segs).toHaveLength(3); expect(m.arcs).toHaveLength(1); expect(m.arcs[0].slice(0, 3)).toEqual([10, 10, 10]); expect(m.arcs[0][5]).toBeCloseTo(10, 4); expect(m.segs[2][4]).toBeCloseTo(10 + 10 * Math.PI, 3);
    expect(m.box.x1).toBeCloseTo(1000030, 6);
  });
  it('đường tròn là một cung trọn; elip và spline chia đoạn bám sát hình', () => {
    const { d, T } = rig(); T('C', '0,0', '5'); d.add({ type: 'ellipse', c: pt(0, 0), mj: pt(100, 0), ratio: 0.5, a0: 0, a1: TAU } as never);
    const m = mesh(d); expect(m.arcs).toHaveLength(1); expect(m.arcs[0][4]).toBeCloseTo(TAU, 5);
    for (const [x0, y0, x1, y1] of m.segs) { const x = (x0 + x1) / 2 + m.o.x, y = (y0 + y1) / 2 + m.o.y; expect(Math.abs(Math.hypot(x / 100, y / 50) - 1)).toBeLessThan(5e-4); }
  });
  it('khối được mở, chữ và kích thước để canvas vẽ, chỗ đã xóa bỏ qua', () => {
    const { h, d, T } = rig(); T('REC', '0,0', '10,10'); h.sel = new Set(d.list().map(e => e.id)); T('B', 'x', '0,0'); d.add({ type: 'text', p: pt(0, 0), h: 5, rot: 0, s: 'abc', ha: 0, va: 0 }); d.add({ type: 'line', a: pt(0, 0), b: pt(9, 9) }); const m = mesh(d);
    expect(m.segs).toHaveLength(5); expect(m.rest.map(e => e.type)).toEqual(['text']);
    d.remove(d.list().at(-1)!.id); expect(d.slots()).toHaveLength(3); expect(mesh(d).segs).toHaveLength(4); expect(mesh(d).end).toBe(3);
  });
  it('dừng khi khối lưới đã đủ lớn', () => {
    const es = Array.from({ length: 5000 }, (_, i) => ({ type: 'line', a: pt(i, 0), b: pt(i, 1), id: i, layer: '0' }) as Entity), r = build(es, 0, 5000, () => 0); expect(r.end).toBeLessThan(5000); expect(r.end).toBeGreaterThan(500); expect(build(es, r.end, 5000, () => 0).end).toBeGreaterThan(r.end);
  });
  it('xem trước của rất nhiều đối tượng giữ nguyên danh sách', () => {
    const es = Array.from({ length: 401 }, (_, i) => ({ type: 'line', a: pt(i, 0), b: pt(i, 1), id: i, layer: '0' }) as Entity), m = O.translate(pt(1, 2)), g = moved(es, m); expect(g).toHaveLength(1); expect(g[0]).toMatchObject({ type: 'ghost', m }); expect(moved(es.slice(0, 400), m)).toHaveLength(400);
  });
  it('đọc file không để lại bước hoàn tác, sau đó sửa và lùi vẫn đúng', () => {
    const { d, T } = rig(); T('L', '0,0', '10,0', '10,10', ''); const r = readDxf(writeDxf(d)).doc; expect([r.canUndo, r.dirty, r.loading]).toEqual([false, false, false]);
    r.remove(r.list()[0].id); expect(r.list()).toHaveLength(1); r.undo(); expect(r.list()).toHaveLength(2); expect(r.dirty).toBe(false);
  });
});
