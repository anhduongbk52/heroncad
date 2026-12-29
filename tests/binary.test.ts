import { expect, it } from 'vitest';
import { decodeDxf, readDxf } from '../src/core/dxf';
import type { TextS } from '../src/core/entities';

type V = [number, 's' | 'd' | 'h' | 'i' | 'b' | 'x', string | number];
function enc(vs: V[], wide: boolean): ArrayBuffer {
  const o: number[] = [...new TextEncoder().encode('AutoCAD Binary DXF\r\n\x1a\0')];
  const num = (n: number, f: (d: DataView) => void) => { const d = new DataView(new ArrayBuffer(n)); f(d); o.push(...new Uint8Array(d.buffer)); };
  for (const [c, k, v] of vs) {
    if (wide) num(2, d => d.setUint16(0, c, true)); else if (c > 254) { o.push(255); num(2, d => d.setUint16(0, c, true)); } else o.push(c);
    if (k === 's') o.push(...new TextEncoder().encode(String(v)), 0); else if (k === 'x') o.push(3, 0, 10, 0);
    else if (k === 'd') num(8, d => d.setFloat64(0, +v, true)); else if (k === 'h') num(2, d => d.setInt16(0, +v, true)); else if (k === 'i') num(4, d => d.setInt32(0, +v, true)); else o.push(+v);
  }
  return new Uint8Array(o).buffer;
}
const file = (ver: string): V[] => [[0, 's', 'SECTION'], [2, 's', 'HEADER'], [9, 's', '$ACADVER'], [1, 's', ver], [0, 's', 'ENDSEC'], [0, 's', 'SECTION'], [2, 's', 'ENTITIES'],
  [0, 's', 'CIRCLE'], [8, 's', '0'], [62, 'h', 3], [420, 'i', 255], [290, 'b', 1], [310, 'x', ''], [10, 'd', 1.5], [20, 'd', -2], [40, 'd', 7.25],
  [0, 's', 'TEXT'], [8, 's', '0'], [10, 'd', 0], [20, 'd', 0], [40, 'd', 5], [1, 's', ver > 'AC1020' ? 'Mặt đứng' : 'MAT DUNG'], [1070, 'h', 5], [0, 's', 'ENDSEC'], [0, 's', 'EOF']];
it('đọc DXF nhị phân, mã nhóm 2 byte và 1 byte', () => {
  for (const [ver, wide, s] of [['AC1032', true, 'Mặt đứng'], ['AC1009', false, 'MAT DUNG']] as const) {
    const r = readDxf(decodeDxf(enc(file(ver), wide))), [c, t] = r.doc.list();
    expect(r.skipped).toEqual({}); expect(c).toMatchObject({ type: 'circle', c: { x: 1.5, y: -2 }, r: 7.25 }); expect((t as unknown as TextS).s).toBe(s);
  }
  expect(() => decodeDxf(enc(file('AC1032'), true).slice(0, 150))).toThrow(/cụt hoặc hỏng/);
});
