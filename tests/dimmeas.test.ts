import { describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { METRIC, angle, length } from '../src/core/dimstyle';
import { DimS, dimValue } from '../src/core/entities';
import { pt } from '../src/core/geom';

/** Mã 42 trong phần AcDbDimension của từng DIMENSION. */
const measures = (t: string) => { const L = t.split('\r\n'), out: number[] = []; let type = '', sub = ''; for (let i = 0; i + 1 < L.length; i += 2) { if (L[i] === '0') { type = L[i + 1]; sub = ''; } if (L[i] === '100') sub = L[i + 1]; if (type.endsWith('DIMENSION') && sub === 'AcDbDimension' && L[i] === '42') out.push(+L[i + 1]); } return out; };
describe('số đo thật (42) của DIMENSION', () => {
  const p = { p1: pt(0, 0), p2: pt(30, 40), p3: pt(20, 60), rot: 0 }, corner = { p1: pt(10, 0), p2: pt(0, 10), p3: pt(7, 7), p4: pt(0, 0), rot: 0 };
  const cases: [string, Partial<DimS>, number][] = [
    ['dài', { kind: 'linear', ...p }, 30], ['dài đứng', { kind: 'linear', ...p, rot: Math.PI / 2 }, 40], ['thẳng', { kind: 'aligned', ...p }, 50], ['bán kính', { kind: 'radius', ...p }, 50], ['đường kính', { kind: 'diameter', ...p }, 50],
    ['góc, radian', { kind: 'angular', ...corner }, Math.PI / 2], ['góc phía ngoài', { kind: 'angular', ...corner, p3: pt(-7, -7) }, Math.PI * 1.5], ['chiều dài cung', { kind: 'angular', arc: true, ...corner }, Math.PI * 5], ['tọa độ X', { kind: 'ordinate', p1: pt(12, 5), p2: pt(12, 30), p3: pt(12, 30), p4: pt(0, 0), rot: 0 }, 12],
  ];
  for (const [n, g, v] of cases) it(n, () => { const d = new Doc(); d.add({ type: 'dim', h: 2.5, dec: 2, ...g } as DimS); const m = measures(writeDxf(d)); expect(m).toHaveLength(1); expect(m[0]).toBeCloseTo(v, 6); });
  it('nhân DIMLFAC, trừ góc; có cả trong khối và còn sau khi mở lại', () => {
    const d = new Doc(); d.add({ type: 'dim', h: 2.5, dec: 2, kind: 'linear', ...p, lf: 0.25 } as DimS); expect(measures(writeDxf(d))[0]).toBeCloseTo(7.5, 6);
    const r = readDxf(writeDxf(d)).doc; expect(dimValue(r.list()[0] as DimS)).toBeCloseTo(7.5, 6); expect(measures(writeDxf(r))[0]).toBeCloseTo(7.5, 6);
    const e = new Doc(); e.defineBlock({ name: 'K', base: pt(0, 0), ents: [{ type: 'dim', h: 2.5, dec: 2, kind: 'linear', ...p, layer: '0', id: 1 } as never] }); expect(measures(writeDxf(e))).toEqual([30]);
  });
});
describe('làm tròn đúng nửa đơn vị', () => {
  const n = (v: number, d = 2, u = 2, rnd = 0) => length(v, u, d, 0, '.', rnd);
  it('nửa thì tròn lên dù số thực hụt một chút', () => { for (const [v, s] of [[22.425, '22.43'], [22.424999999998, '22.43'], [0.125, '0.13'], [1.005, '1.01'], [-1.005, '-1.01'], [-0.125, '-0.13']] as const) expect(n(v)).toBe(s); });
  it('dưới nửa thật thì tròn xuống', () => { for (const [v, s] of [[22.4249, '22.42'], [22.42499, '22.42'], [-22.4249, '-22.42'], [-0.001, '0.00'], [0, '0.00']] as const) expect(n(v)).toBe(s); expect(n(0.000000004, 8)).toBe('0.00000000'); });
  it('phần bù chỉ bằng của AutoCAD: thiếu 1e-10 còn tròn lên, thiếu 1e-9 thì tròn xuống', () => { for (const [v, s] of [[22.4249999999, '22.43'], [1000.0049999999, '1000.01'], [22.424999999, '22.42'], [1000.004999999, '1000.00'], [30000.004999999, '30000.00'], [0.1249999999, '0.12'], [22.42500000000291, '22.43'], [2.675, '2.68'], [10.005, '10.01'], [1000.005, '1000.01'], [585.565, '585.57']] as const) expect(n(v)).toBe(s); });
  it('bước làm tròn, số mũ, phân số, foot, góc', () => {
    expect(n(0.3 - 0.05 - 1e-15, 2, 2, 0.5)).toBe('0.50'); expect(n(-0.25, 2, 2, 0.5)).toBe('-0.50'); expect(n(1.005, 2, 1)).toBe('1.01E+00'); expect(n(0.0625 - 1e-15, 3, 5)).toBe('1/8'); expect(n(11.995 - 1e-13, 2, 3)).toBe("1'");
    expect(angle(45.005, METRIC, 2)).toBe('45.01°'); expect(angle(45.0049, METRIC, 2)).toBe('45°'); expect(angle(10.5 - 1e-13, { ...METRIC, aunit: 1 }, 0)).toBe('11°');
  });
});
