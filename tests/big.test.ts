import { describe, expect, it } from 'vitest';
import { pt, primAt } from '../src/core/geom';
import { Entity, Shape, TextS, bbox, line, poly, prims } from '../src/core/entities';
import { Doc, mkLayer } from '../src/core/doc';
import { fitSpline } from '../src/core/spline';
import { plainMtext, readDxf, writeDxf } from '../src/core/dxf';

const dxf = (...c: (string | number)[]) => ['0', 'SECTION', '2', 'ENTITIES', ...c, '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
const mtext = ['0', 'MTEXT', '8', '0', '10', '22000', '20', '10000', '40', '100', '71', '1', '1', 'Lead Exit', '7', 'Standard'];
const embedded = ['101', 'Embedded Object', '70', '1', '10', '1.0', '20', '0.0', '11', '22000', '21', '10000', '40', '5'];
describe('đọc DXF', () => {
  it('MTEXT kèm Embedded Object không bị xoay, không đổi vị trí', () => {
    const [a] = readDxf(dxf(...mtext, ...embedded)).doc.list() as (TextS & Entity)[]; expect(a.rot).toBe(0); expect(a.p).toEqual(pt(22000, 10000)); expect(a.h).toBe(100);
    const [b] = readDxf(dxf(...mtext, '11', '0', '21', '1', ...embedded)).doc.list() as (TextS & Entity)[]; expect(b.rot).toBeCloseTo(Math.PI / 2);
  });
  it('tab và xuống dòng trong MTEXT', () => { expect(plainMtext('a^Ib^Jc')).toBe('a    b\nc'); expect(plainMtext('x^ 2')).toBe('x^2'); expect(plainMtext('\\S1^ 2;')).toBe('1/ 2'); });
  it('mọi kiểu xuống dòng, file thiếu dòng cuối, file hỏng', () => {
    const t = dxf('0', 'LINE', '8', '0', '10', '1', '20', '2', '11', '3', '21', '4'); for (const s of [t, t.replace(/\n/g, '\r\n'), t.replace(/\n/g, '\r'), t.trimEnd(), t + '\n\n']) expect(readDxf(s).doc.list()[0]).toMatchObject({ a: pt(1, 2), b: pt(3, 4) });
    expect(() => readDxf('0\nSECTION\n2\nENTITIES\nabc\nx\n')).toThrow('dòng 5'); expect(() => readDxf('')).toThrow('không phải'); expect(() => readDxf('0\nLINE\n')).toThrow('không phải');
  });
});
it('khối ẩn danh lồng trong khối khác không mất khi lưu', () => {
  const blk = (n: string, ...c: (string | number)[]) => ['0', 'BLOCK', '2', n, '10', '0', '20', '0', ...c, '0', 'ENDBLK'];
  const ins = (n: string) => ['0', 'INSERT', '8', '0', '2', n, '10', '0', '20', '0'], ln = ['0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '7', '21', '0'];
  const src = ['0', 'SECTION', '2', 'BLOCKS', ...blk('*U1', ...ln), ...blk('*U2', ...ins('*U1')), ...blk('NGOAI', ...ins('*U2')), '0', 'ENDSEC', ''].join('\n') + dxf(...ins('NGOAI'));
  const d = readDxf(src).doc; expect(d.blocks.map(b => b.name).sort()).toEqual(['*U1', '*U2', 'NGOAI']); const r = readDxf(writeDxf(d)).doc; expect(bbox(r.list()[0]).x1).toBe(7); expect(r.blocks).toHaveLength(3);
});
it('tìm quanh con trỏ luôn khớp với duyệt toàn bộ, kể cả sau sửa, hoàn tác, đổi thứ tự, đổi layer', () => {
  const d = new Doc(); let s = 7; const R = (n: number) => (s = (s * 16807) % 2147483647) % n;
  const same = () => { for (let i = 0; i < 6; i++) { const x = R(1000), y = R(1000), b = { x0: x, y0: y, x1: x + 150, y1: y + 150 }; expect(d.near(b, 3)).toEqual(d.visible().filter(e => { const q = bbox(e); return q.x0 <= b.x1 + 3 && q.x1 >= b.x0 - 3 && q.y0 <= b.y1 + 3 && q.y1 >= b.y0 - 3; })); } };
  const mk = (): Shape => { const x = R(1000), y = R(1000); return line(pt(x, y), pt(x + R(90), y + R(90))); };
  d.addLayer(mkLayer('X')); for (let i = 0; i < 300; i++) d.add(mk(), { layer: i % 3 ? '0' : 'X' }); same();
  for (let k = 0; k < 60; k++) {
    const ids = d.list().map(e => e.id), id = ids[R(ids.length)], op = R(8);
    if (op < 2) d.add(mk()); else if (op === 2) d.replace(id, mk()); else if (op === 3) d.remove(id); else if (op === 4) d.undo(); else if (op === 5) d.redo(); else if (op === 6) d.order([id], (['front', 'back'] as const)[R(2)]); else d.updateLayer('X', { visible: !!R(2) });
    same(); expect(d.list().map(e => e.id)).toEqual([...d.list().map(e => e.id)].sort((a, b) => a - b));
  }
  for (let i = 0; i < 2000; i++) d.add(mk()); same();
});
it('khung bao spline ôm khít đường cong', () => {
  for (const ps of [[0, 0, 5, 9, 12, -4, 20, 3], [0, 0, 10, 0, 20, 0, 30, 0], [0, 0, 0, 5, 9, 5, 3, 1], [3, 3, 3, 8, 3, 12, 3, 20]]) {
    const e = fitSpline(Array.from({ length: ps.length / 2 }, (_, i) => pt(ps[2 * i], ps[2 * i + 1])), false)!, b = bbox(e), q = prims(e).flatMap(p => Array.from({ length: 2001 }, (_, i) => primAt(p, i / 2000)));
    const m = [Math.min(...q.map(p => p.x)), Math.min(...q.map(p => p.y)), Math.max(...q.map(p => p.x)), Math.max(...q.map(p => p.y))]; [b.x0, b.y0, b.x1, b.y1].forEach((v, i) => expect(v).toBeCloseTo(m[i], 4));
  }
  expect(bbox(poly([pt(0, 0), pt(1, 1)]))).toEqual({ x0: 0, y0: 0, x1: 1, y1: 1 });
});
it('cỡ chữ kích thước lấy theo hình vẽ sẵn khi khác kiểu', () => {
  const d = (h: string, s = '100') => readDxf(['0', 'SECTION', '2', 'BLOCKS', '0', 'BLOCK', '2', '*D1', '10', '0', '20', '0', '0', 'MTEXT', '10', '5', '20', '5', '40', h, '1', s, '0', 'ENDBLK', '0', 'ENDSEC', ''].join('\n') + dxf('0', 'DIMENSION', '2', '*D1', '10', '0', '20', '20', '13', '0', '23', '0', '14', '100', '24', '0', '70', '32')).doc.list()[0];
  expect(d('187.5')).toMatchObject({ type: 'dim', h: 187.5 }); expect(d('0')).toMatchObject({ h: 2.5 }); expect(d('9', '\\H0.5x;100')).toMatchObject({ h: 2.5 });
});
