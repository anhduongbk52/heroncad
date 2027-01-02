/** Kiểu tô khi vòng lồng nhau (mã 75), diện tích hatch nhiều vòng, biên elip và spline. Số liệu đo bằng AutoCAD 2027. */
import { expect, it } from 'vitest';
import { oddArea } from '../src/core/bool';
import { Doc } from '../src/core/doc';
import type { HatchS, Shape, Vtx } from '../src/core/entities';
import { readDxf, writeDxf } from '../src/core/dxf';
import { inHatch, mkHatch } from '../src/core/hatch';
import { pt } from '../src/core/geom';
import { trueArea } from '../src/core/true3';

const R = (a: number, b: number, c: number, d: number): Vtx[] => [[a, b], [c, b], [c, d], [a, d]].map(([x, y]) => ({ x, y, b: 0 })), C = (x: number, y: number, r: number): Vtx[] => [{ x: x - r, y, b: 1 }, { x: x + r, y, b: 1 }];
const nest = [R(0, 0, 40, 40), R(5, 5, 35, 35), R(10, 10, 30, 30)], back = (e: HatchS) => { const d = new Doc(); d.add(e as Shape); const s = writeDxf(d); return { s, e: readDxf(s).doc.list(0)[0] as unknown as HatchS }; };
it('giữ kiểu tô đảo qua DXF; điểm trong vùng và diện tích theo đúng kiểu', () => {
  for (const [isl, a, hit] of [[undefined, 1100, [true, false, true]], [1, 700, [true, false, false]], [2, 1600, [true, true, true]]] as [HatchS['isl'], number, boolean[]][]) {
    const e: HatchS = { ...mkHatch(nest, 'ANSI31', 1, 0), ...(isl && { isl }) }, r = back(e); expect(r.s).toMatch(new RegExp(`\\r?\\n *75\\r?\\n *${isl ?? 0}\\r?\\n *76\\r?\\n`)); expect(r.e.isl).toBe(isl); expect(r.e.loops).toHaveLength(3);
    for (const h of [e, r.e]) { expect(trueArea(h as Shape)).toBeCloseTo(a, 6); expect([2, 7, 20].map(x => inHatch(h, pt(x, 20.1)))).toEqual(hit); }
  }
});
it('hai vòng chồng một phần: phần chung không tính; vòng rời, chạm, lồng nhau', () => {
  expect(oddArea([R(0, 0, 10, 10), R(5, 5, 15, 15)])).toBeCloseTo(150, 9); expect(oddArea([R(0, 0, 10, 10), R(20, 0, 30, 10)])).toBeCloseTo(200, 9); expect(oddArea([R(0, 0, 10, 10), R(10, 0, 20, 10)])).toBeCloseTo(200, 9);
  expect(oddArea([R(-50, -50, 50, 50), R(0, 0, 10, 10), R(5, 5, 15, 15)])).toBeCloseTo(9850, 9); expect(oddArea([R(0, 0, 10, 10), R(0, 0, 5, 5)])).toBeCloseTo(75, 9);
  const k = 2 * (100 * Math.acos(0.5) - 5 * Math.sqrt(75)); expect(oddArea([C(0, 0, 10), C(10, 0, 10)])).toBeCloseTo(200 * Math.PI - 2 * k, 6);
});
it('biên là elip hay spline đọc thành cung, không thành đa giác', () => {
  const H = (edge: string) => readDxf(`0\nSECTION\n2\nENTITIES\n0\nHATCH\n8\n0\n100\nAcDbHatch\n10\n0\n20\n0\n30\n0\n2\nSOLID\n70\n1\n71\n0\n91\n1\n92\n1\n${edge}\n97\n0\n75\n0\n76\n1\n98\n0\n0\nENDSEC\n0\nEOF\n`).doc.list(0)[0] as unknown as Shape;
  for (const w of [1, 0]) expect(Math.abs(trueArea(H(`93\n1\n72\n3\n10\n5\n20\n5\n11\n20\n21\n0\n40\n0.5\n50\n0\n51\n360\n73\n${w}`))! - 200 * Math.PI)).toBeLessThan(2e-3);
  const half = H('93\n2\n72\n3\n10\n0\n20\n0\n11\n20\n21\n0\n40\n0.5\n50\n0\n51\n180\n73\n1\n72\n1\n10\n-20\n20\n0\n11\n20\n21\n0'); expect(Math.abs(trueArea(half)! - 100 * Math.PI)).toBeLessThan(2e-3);
  const sp = H('93\n2\n72\n4\n94\n3\n73\n0\n74\n0\n95\n8\n96\n4\n40\n0\n40\n0\n40\n0\n40\n0\n40\n1\n40\n1\n40\n1\n40\n1\n10\n0\n20\n0\n10\n0\n20\n20\n10\n30\n20\n20\n10\n30\n20\n0\n72\n1\n10\n30\n20\n0\n11\n0\n21\n0'); expect(Math.abs(trueArea(sp)! - 360)).toBeLessThan(5e-3);
});
it('nhiều vòng vẫn tính nhanh', () => { const l = [R(-5, -5, 2000, 2000)]; for (let i = 0; i < 50; i++) for (let j = 0; j < 50; j++) l.push(R(i * 10, j * 10, i * 10 + 8, j * 10 + 8)); const t = performance.now(); expect(oddArea(l)).toBeCloseTo(2005 ** 2 - 2500 * 64, 3); expect(performance.now() - t).toBeLessThan(1500); });
it('cờ từng vòng (mã 92) được đọc, dùng để tô và ghi lại; thiếu thì theo độ lồng nhau', () => {
  const fl = (s: string) => { const l = s.split(/\r?\n/).map(x => x.trim()), o: number[] = []; for (let i = l.indexOf('ENTITIES') + 1; i + 1 < l.length && l[i + 1] !== 'ENDSEC'; i += 2) if (l[i] === '92') o.push(+l[i + 1] & 17); return o; };
  const two = [R(0, 0, 10, 10), R(2, 2, 8, 8), R(20, 0, 30, 10), R(4, 4, 6, 6)], h: HatchS = { ...mkHatch(two, 'SOLID', 1, 0), isl: 2 };
  const a = back(h); expect(fl(a.s)).toEqual([1, 16, 1, 0]); expect(a.e.fl).toEqual([1, 16, 1, 0]); expect(trueArea(a.e as Shape)).toBeCloseTo(200, 9);
  // Cờ lạ từ AutoCAD: vòng trong cũng là vòng ngoài thì bị trừ dù là kiểu tô kín
  const b = back({ ...h, fl: [1, 17, 1, 16] }); expect(fl(b.s)).toEqual([1, 17, 1, 16]); expect(trueArea(b.e as Shape)).toBeCloseTo(164, 9); expect(trueArea({ ...b.e, isl: 1 } as Shape)).toBeCloseTo(168, 9);
  expect(trueArea({ ...h, fl: [1, 1] } as Shape)).toBeCloseTo(200, 9); expect(trueArea({ ...h, fl: [0, 0, 0, 0] } as Shape)).toBeCloseTo(200, 9);
});
