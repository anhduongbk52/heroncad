import { describe, expect, it } from 'vitest';
import { pt } from '../src/core/geom';
import { Entity, PolyS, Shape, area, bbox, curveLen, hitDist, inWindow, poly } from '../src/core/entities';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { writeDxf, readDxf } from '../src/core/dxf';
import { plot } from '../src/core/plot';
import * as O from '../src/core/ops';
import { bands, evenWidth, isWide, setWidth } from '../src/core/width';
const run = (...first: string[]) => {
  const r = new Runner(new Doc()), errs: string[] = []; r.register(COMMANDS); r.log = (s, e) => { if (e) errs.push(s); };
  const go = (...s: string[]) => { for (const x of s) { const m = /^p:(\d+):(.+),(.+)$/.exec(x); if (m) r.pick(+m[1], pt(+m[2], +m[3])); else if (x.startsWith('sel:')) { x.slice(4).split(',').forEach(i => r.sel.add(+i)); r.submit(''); } else r.submit(x); } };
  go(...first); return Object.assign(r, { errs, go, poly: (i = 0) => r.doc.list().filter(e => e.type === 'poly')[i] as PolyS & Entity });
};
const ws = (e: PolyS) => e.v.map(v => [v.w0 ?? 0, v.w1 ?? 0].map(x => +x.toFixed(4)));
const box = (e: Shape) => { const b = bbox(e); return [b.x0, b.y0, b.x1, b.y1].map(x => +x.toFixed(3)); };

it('PL: W, H, thuôn dần, cung, lùi, nhớ bề rộng cuối', () => {
  const h = run('PL', '0,0', 'W', '4', '', '50,0', 'W', '10', '0', '70,0', ''); expect(ws(h.poly())).toEqual([[4, 4], [10, 0], [0, 0]]); expect(h.mem.plw).toBe(0);
  h.go('PL', '0,20', 'H', '1', '3', '10,20', '20,20', 'U', '30,20', 'A', '30,40', ''); expect(ws(h.poly(1))).toEqual([[2, 6], [6, 6], [6, 6], [0, 0]]); expect(h.mem.plw).toBe(6);
  h.go('PL', '0,90', '10,90', '10,99', 'C'); expect(ws(h.poly(2))).toEqual([[6, 6], [6, 6], [6, 6]]); expect(h.errs).toEqual([]);
});
it('REC: W, góc vuông khít, bấm chọn, khung chọn', () => {
  const h = run('REC', 'W', '2', '0,0', '100,50'), e = h.poly(); expect(evenWidth(e)).toBe(2); expect(box(e)).toEqual([-1, -1, 101, 51]); expect(area(e)).toBe(5000);
  expect(hitDist(e, pt(50, 0.9))).toBe(0); expect(hitDist(e, pt(50, 3))).toBeCloseTo(2); expect(hitDist(e, pt(50, 25))).toBeCloseTo(24);
  expect(inWindow(e, { x0: 40, y0: 0.5, x1: 41, y1: 0.8 }, true)).toBe(true); expect(inWindow(e, { x0: 40, y0: 10, x1: 41, y1: 12 }, true)).toBe(false);
  h.go('C', '50,0', '0.3'); expect(h.hit(pt(50, 0.31), 0.1)!.type).toBe('circle'); expect(h.hit(pt(20, 0.8), 0.1)!.type).toBe('poly');
});
it('PE: W, bo trơn, đảo chiều, đóng, lùi; MA; DO', () => {
  const h = run('PL', '0,0', 'W', '1', '3', '10,10', '20,0', '30,10', '', 'PE', 'p:1:5,5', 'R', 'X'); expect(ws(h.poly())).toEqual([[3, 3], [3, 3], [3, 1], [0, 0]]);
  h.go('PE', 'p:1:5,5', 'S', 'X'); let w = ws(h.poly()); expect(w[0][0]).toBe(3); expect(w[w.length - 2][1]).toBe(1); h.undo();
  h.go('PE', 'p:1:5,5', 'F', 'D', 'W', '5', 'C', 'X'); expect(ws(h.poly())).toEqual(Array(4).fill([5, 5])); h.go('PE', 'p:1:5,5', 'W', '9', 'U', 'X'); expect(evenWidth(h.poly())).toBe(5);
  h.go('PL', '0,50', 'W', '0', '0', '9,50', '', 'MA', 'p:1:5,5', 'sel:2', ''); expect(evenWidth(h.poly(1))).toBe(5);
  h.go('DO', '4', '10', '200,0', ''); const d = h.poly(2); expect(evenWidth(d)).toBe(3); expect(box(d)).toEqual([195, -5, 205, 5]); expect(h.errs).toEqual([]);
});
describe('sửa hình giữ bề rộng', () => {
  const t = (): PolyS => ({ type: 'poly', closed: false, v: [{ x: 0, y: 0, b: 0, w0: 0, w1: 10 }, { x: 100, y: 0, b: 0, w0: 4, w1: 4 }, { x: 100, y: 100, b: 0 }] });
  it('tỷ lệ, đối xứng, co lệch, cắt, song song, nối', () => {
    expect(ws(O.transform(t(), O.scaling(pt(0, 0), 2)))).toEqual([[0, 20], [8, 8], [0, 0]]);
    expect(ws(O.subCurve(t(), 0.5, 1.5) as PolyS)).toEqual([[5, 10], [4, 4], [0, 0]]);
    expect(ws(O.offset(t(), 5) as PolyS)).toEqual([[0, 10], [4, 4], [0, 0]]); expect(ws(O.offset(setWidth(poly([pt(0, 0), pt(50, 0), pt(50, 50)], true), 3), 5) as PolyS)).toEqual(Array(3).fill([3, 3]));
    expect(ws(O.join([t(), { ...poly([pt(100, 200), pt(100, 100)]), v: [{ x: 100, y: 200, b: 0, w0: 1, w1: 2 }, { x: 100, y: 100, b: 0 }] } as PolyS]).poly)).toEqual([[0, 10], [4, 4], [2, 1], [0, 0]]);
  });
  it('bo góc, thêm và xóa đỉnh, TRIM', () => {
    expect(evenWidth(O.cornerPoly(setWidth(poly([pt(0, 0), pt(50, 0), pt(50, 50)]), 3), 1, { r: 5 }))).toBe(3);
    const h = run('PL', '0,0', 'W', '0', '10', '100,0', '', 'ADDVERTEX', 'p:1:20,0', '25,0', ''); expect(ws(h.poly())).toEqual([[0, 2.5], [2.5, 10], [0, 0]]); h.go('DELVERTEX', 'p:1:25,0', ''); expect(ws(h.poly())).toEqual([[0, 10], [0, 0]]);
    h.go('L', '50,-20', '50,20', '', 'TR', 'p:1:80,0', ''); expect(ws(h.poly())).toEqual([[0, 5], [0, 0]]); expect(h.errs).toEqual([]);
  });
});
it('vùng tô: góc vát khít, góc nhọn không vươn dài', () => {
  const [a, b] = bands(setWidth(poly([pt(0, 0), pt(50, 0), pt(50, 50)]), 4)); expect(a).toContainEqual(pt(52, -2)); expect(a).toContainEqual(pt(48, 2)); expect(b).toContainEqual(pt(52, -2));
  expect(box(setWidth(poly([pt(0, 0), pt(100, 0), pt(0, 2)]), 4))[2]).toBeLessThan(103);
  for (const p of [poly([pt(0, 0), pt(1, 0), pt(1, 1)]), poly([pt(0, 0), pt(0, 0), pt(5, 0)]), poly([pt(0, 0), pt(9, 0), pt(0, 0)])]) expect(box(setWidth(p, 50)).every(Number.isFinite)).toBe(true);
});
it('DXF giữ bề rộng; đọc 43 và POLYLINE kiểu cũ; bản in', () => {
  const h = run('REC', 'W', '2', '0,0', '100,50', 'PL', '0,80', 'W', '10', '0', '20,80', 'A', 'W', '3', '6', '40,90', '', 'PL', '0,120', 'W', '0', '0', '50,120', ''); expect(h.errs).toEqual([]);
  const out = writeDxf(h.doc), r = readDxf(out).doc.list() as (PolyS & Entity)[]; expect(r.map(ws)).toEqual([0, 1, 2].map(i => ws(h.poly(i)))); expect(isWide(r[2])).toBe(false); expect(curveLen(r[1])).toBeCloseTo(curveLen(h.poly(1)));
  const old = readDxf('0\nSECTION\n2\nENTITIES\n0\nPOLYLINE\n8\n0\n66\n1\n70\n0\n40\n3\n41\n3\n0\nVERTEX\n8\n0\n10\n0\n20\n0\n0\nVERTEX\n8\n0\n10\n9\n20\n0\n41\n7\n0\nVERTEX\n8\n0\n10\n9\n20\n9\n0\nSEQEND\n0\nENDSEC\n0\nEOF\n').doc.list()[0] as PolyS & Entity; expect(ws(old).slice(0, 2)).toEqual([[3, 3], [3, 7]]);
  const svg = plot(h.doc, { paper: 'A4', landscape: true, margin: 10, window: null, scale: 1, mono: true })!.svg; expect(svg).toContain('stroke-width="2" stroke-linejoin="miter"'); expect(svg).toMatch(/Z" fill="#000000" stroke="#000000" stroke-width="0.03"/); expect(svg).toContain('stroke-width="0.25"');
});
