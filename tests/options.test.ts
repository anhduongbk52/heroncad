import { describe, expect, it } from 'vitest';
import { Pt, dist, pt } from '../src/core/geom';
import { ArcS, CircleS, DimS, EllipseS, Entity, InsertS, LineS, PolyS, Shape, TextS, area, bbox, curveAt, curveLen, dimValue, line, prims } from '../src/core/entities';
import { Doc, mkLayer } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
const run = (...first: string[]) => {
  const r = new Runner(new Doc()), errs: string[] = [], out: string[] = []; r.register(COMMANDS); r.log = (s, e) => { (e ? errs : out).push(s); };
  /** 'p:id:x,y' chọn đối tượng, 'P:' là giữ Shift, 'sel:1,2' chọn nhóm rồi Enter. */
  const go = (...s: string[]) => { for (const x of s) { const m = /^([pP]):(\d+):(.+),(.+)$/.exec(x); if (m) r.pick(+m[2], pt(+m[3], +m[4]), m[1] === 'P'); else if (x.startsWith('sel:')) { x.slice(4).split(',').forEach(i => r.sel.add(+i)); r.submit(''); } else r.submit(x); } return r.doc.list(); };
  const h = Object.assign(r, { errs, out, go, of: <T>(t: Shape['type']) => r.doc.list().filter(e => e.type === t) as unknown as (T & Entity)[] });
  h.go(...first); return h;
};
const at = (p: Pt, x: number, y: number) => { expect(p.x).toBeCloseTo(x, 4); expect(p.y).toBeCloseTo(y, 4); };
const ends = (e: Shape) => { const n = prims(e).length; return [curveAt(e, 0), curveAt(e, n)]; };

describe('vẽ', () => {
  it('ARC: mọi cách dựng', () => {
    const arc = (...s: string[]) => { const h = run('A', ...s); expect(h.errs).toEqual([]); expect(h.active).toBeNull(); return h.of<ArcS>('arc')[0]; };
    let a = arc('10,0', 'C', '0,0', '0,10'); at(a.c, 0, 0); expect(curveLen(a)).toBeCloseTo(5 * Math.PI);
    a = arc('10,0', 'C', '0,0', 'A', '-90'); at(ends(a)[0], 0, -10); expect(curveLen(a)).toBeCloseTo(5 * Math.PI);
    a = arc('C', '0,0', '10,0', 'L', '10'); expect(curveLen(a)).toBeCloseTo((10 * Math.PI) / 3); a = arc('C', '0,0', '10,0', 'L', '-10'); expect(curveLen(a)).toBeCloseTo((50 * Math.PI) / 3);
    a = arc('0,0', 'E', '10,0', 'A', '180'); at(a.c, 5, 0); expect(bbox(a).y0).toBeCloseTo(-5);
    a = arc('0,0', 'E', '10,0', 'R', '10'); expect(a.r).toBeCloseTo(10); expect(a.c.y).toBeGreaterThan(0); a = arc('0,0', 'E', '10,0', 'R', '-10'); expect(a.c.y).toBeLessThan(0); expect(curveLen(a)).toBeGreaterThan(10 * Math.PI);
    a = arc('0,0', 'E', '10,0', 'D', '0,5'); expect(bbox(a).y1).toBeCloseTo(5); a = arc('10,0', 'E', '0,10', '0,0'); at(a.c, 0, 0);
    const h = run('L', '0,0', '10,0', '', 'A', '', '20,10'); a = h.of<ArcS>('arc')[0]; at(a.c, 10, 10); h.go('L', '', '20,30', ''); at(h.of<LineS>('line')[1].a, 20, 10); expect(h.errs).toEqual([]);
  });
  it('PLINE: độ dài và các kiểu cung', () => {
    const v = (...s: string[]) => { const h = run('PL', ...s, ''); expect(h.errs).toEqual([]); return h.of<PolyS>('poly')[0]; };
    at(v('0,0', '3,4', 'L', '5').v[2], 6, 8); const l = 5 * Math.PI;
    let e = v('0,0', '10,0', 'A', 'A', '90', '20,10'); expect(curveLen(e)).toBeCloseTo(10 + l); at(prims(e)[1].k === 'a' ? (prims(e)[1] as unknown as { c: Pt }).c : pt(0, 0), 10, 10);
    e = v('0,0', '10,0', 'A', 'R', '10', '20,10'); expect(curveLen(e)).toBeCloseTo(10 + l); expect(e.v[1].b).toBeGreaterThan(0); e = v('0,0', '10,0', 'A', 'R', '10', '20,-10'); expect(e.v[1].b).toBeGreaterThan(0); /* AutoCAD luôn quay ngược chiều kim đồng hồ */
    e = v('0,0', 'A', 'S', '5,5', '10,0'); expect(e.v[0].b).toBeCloseTo(-1); e = v('0,0', 'A', 'S', '5,-5', '10,0'); expect(e.v[0].b).toBeCloseTo(1);
    e = v('10,0', 'A', 'CE', '0,0', '0,99'); at(e.v[1], 0, 10); expect(curveLen(e)).toBeCloseTo(l); e = v('0,0', 'A', 'D', '0,5', '10,0', 'L', '20,0'); expect(e.v.map(q => +q.b.toFixed(6))).toEqual([-1, 0, 0]);
  });
  it('CIRCLE nhớ bán kính, POLYGON theo cạnh', () => {
    const h = run('C', '0,0', '7', 'C', '50,0', '', 'C', '90,0', 'D', ''); expect(h.of<CircleS>('circle').map(c => c.r)).toEqual([7, 7, 7]);
    const p = run('POL', '4', 'E', '0,0', '10,0').of<PolyS>('poly')[0]; at(p.v[2], 10, 10); expect(area(p)).toBeCloseTo(100);
  });
  it('ELLIPSE: hai đầu trục, góc nghiêng, cung', () => {
    let e = run('EL', '-20,0', '20,0', '10').of<EllipseS>('ellipse')[0]; at(e.c, 0, 0); expect(e.ratio).toBeCloseTo(0.5); e = run('EL', '-20,0', '20,0', 'R', '60').of<EllipseS>('ellipse')[0]; expect(e.ratio).toBeCloseTo(0.5);
    e = run('EL', 'A', '-20,0', '20,0', '10', '0', '90').of<EllipseS>('ellipse')[0]; at(ends(e)[0], -20, 0); at(ends(e)[1], 0, -10); e = run('EL', 'A', 'C', '0,0', '20,0', '10', '45', 'I', '180').of<EllipseS>('ellipse')[0]; const [a, b] = ends(e); expect(a.x).toBeCloseTo(a.y); at(b, -a.x, -a.y);
    e = run('EL', 'A', '-10,0', '10,0', '20', '0', '90').of<EllipseS>('ellipse')[0]; at(ends(e)[0], 0, -20); at(ends(e)[1], 10, 0);
  });
  it('TEXT căn lề, XLINE, REVCLOUD, DIVIDE bằng khối', () => {
    const t = run('T', 'J', 'TC', '5,5', '3', '0', 'abc'); expect(t.of<TextS>('text')[0]).toMatchObject({ ha: 1, va: 3 });
    const x = run('L', '0,0', '10,10', '', 'XL', 'A', 'R', 'p:1:5,5', '45', '3,0', '', 'XL', 'O', 'T', 'p:1:5,5', '0,20', ''); const [a, b] = x.of<{ u: Pt; p: Pt }>('xline'); expect(Math.abs(a.u.y)).toBeCloseTo(1); expect(b.u.x).toBeCloseTo(b.u.y); at(b.p, 0, 20);
    for (const s of [['0,0', '40,0', '40,40'], ['40,40', '40,0', '0,0']]) { const c = run('REVCLOUD', 'P', ...s, '').of<PolyS>('poly')[0]; expect(Math.abs(area(c)!)).toBeGreaterThan(800); }
    const c = run('C', '0,0', '20', 'REVCLOUD', 'O', 'p:1:20,0'); expect(c.doc.list()).toHaveLength(1); expect(Math.abs(area(c.doc.list()[0])!)).toBeGreaterThan(1256);
    const d = run('L', '0,0', '0,40', ''); d.doc.defineBlock({ name: 'K', base: pt(0, 0), ents: [{ ...line(pt(0, 0), pt(1, 0)), layer: '0', id: 1 } as Entity] }); d.go('DIV', 'p:1:0,5', 'B', 'K', 'Y', '4'); const i = d.of<InsertS>('insert'); expect(i.map(e => +e.p.y.toFixed(6))).toEqual([10, 20, 30]); expect(i[0].rot).toBeCloseTo(Math.PI / 2); expect(d.errs).toEqual([]);
  });
});
describe('hiệu chỉnh', () => {
  const xs = (h: ReturnType<typeof run>) => h.of<LineS>('line').map(l => +l.a.x.toFixed(4));
  it('MOVE, COPY, STRETCH: độ dời, lùi, một lần', () => {
    const h = run('L', '0,0', '0,5', '', 'M', 'sel:1', 'D', '10,0'); expect(xs(h)).toEqual([10]); expect(h.sel.size).toBe(0); h.go('M', 'P', '', '5,0', ''); expect(xs(h)).toEqual([15]);
    h.sel.clear(); h.go('CO', 'sel:1', '0,0', '10,0', '20,0', 'U', '30,0', ''); expect(xs(h)).toEqual([15, 25, 45]); h.undo(); expect(xs(h)).toEqual([15]); h.redo(); expect(xs(h)).toEqual([15, 25, 45]); h.undo();
    h.sel.clear(); h.go('CO', 'P', '', 'O', '0,0', '1,0'); expect(h.active).toBeNull(); expect(xs(h)).toEqual([15, 16]); h.sel.clear(); h.go('E', 'L', ''); expect(xs(h)).toEqual([15]);
    h.sel.clear(); h.go('S', 'C', '14,-1', '16,2', '', 'D', '3,0'); expect(xs(h)).toEqual([18]); expect(h.of<LineS>('line')[0].b.x).toBe(15); expect(h.errs).toEqual([]);
  });
  it('OFFSET: xóa gốc, layer hiện hành, nhiều lần, lùi', () => {
    const h = run('L', '0,0', '10,0', ''); h.go('O', '2', 'p:1:5,0', 'M', '5,9', '5,9', '5,9', 'U', '', ''); expect(h.of<LineS>('line').map(l => l.a.y)).toEqual([0, 2, 4]);
    h.doc.addLayer(mkLayer('X')); h.doc.setCurrent('X'); h.go('O', 'E', 'Y', 'L', 'C', '1', 'p:1:5,0', '5,-9', ''); const l = h.of<LineS>('line'); expect(l.map(e => e.a.y)).toEqual([2, 4, -1]); expect(l[2].layer).toBe('X'); expect(h.errs).toEqual([]);
  });
  const comb = () => { const h = run('L', '0,0', '100,0', ''); for (const x of [10, 20, 30]) h.go('L', `${x},-10`, `${x},10`, ''); return h; };
  it('TRIM: chọn biên, đường quét, khung quét, xóa, lùi', () => {
    let h = comb(); h.go('TR', 'F', '0,5', '50,5', '', ''); expect(h.of<LineS>('line').slice(1).map(l => Math.max(l.a.y, l.b.y))).toEqual([0, 0, 0]); expect(h.errs).toEqual([]);
    h = comb(); h.go('TR', 'C', '5,3', '25,8', 'U', 'C', '5,3', '25,8', ''); expect(h.of<LineS>('line').slice(1).map(l => Math.max(l.a.y, l.b.y))).toEqual([0, 0, 10]);
    h = comb(); h.go('TR', 'T', 'sel:2,4', 'p:1:15,0', 'R', 'sel:3', ''); const l = h.of<LineS>('line'); expect(l).toHaveLength(4); expect(l.filter(e => e.a.y === 0 && e.b.y === 0).map(e => [e.a.x, e.b.x])).toEqual([[0, 10], [30, 100]]); h.undo(); expect(h.doc.list()).toHaveLength(4);
    h = run('L', '0,20', '100,20', '', 'L', '0,40', '100,40', '', 'L', '10,0', '10,10', ''); h.go('EX', 'T', 'sel:2', 'p:3:10,9', ''); expect(h.of<LineS>('line')[2].b.y).toBe(40); h.go('EX', 'F', '5,45', '15,45', ''); expect(h.errs).toHaveLength(1);
  });
  it('FILLET, CHAMFER: không cắt cạnh, nhiều góc, Shift, theo góc, lùi', () => {
    const L = () => run('L', '0,0', '100,0', '', 'L', '0,0', '0,100', ''), len = (h: ReturnType<typeof run>) => h.of<LineS>('line').map(l => +curveLen(l).toFixed(3));
    let h = L(); h.go('F', 'R', '10', 'T', 'p:1:50,0', 'p:2:0,50'); expect(len(h)).toEqual([100, 100]); expect(h.of<ArcS>('arc')[0].r).toBeCloseTo(10); h.go('F', 'T', 'M', 'p:1:50,0', 'p:2:0,50', 'U', 'p:1:50,0', 'p:2:0,50', ''); expect(len(h)).toEqual([90, 90]); expect(h.of('arc')).toHaveLength(2);
    h.go('F', 'p:1:50,0', 'P:2:0,50'); expect(len(h)).toEqual([100, 100]);
    h = L(); h.go('CHA', 'A', '10', '60', 'p:1:50,0', 'p:2:0,50'); expect(len(h).slice(0, 2)).toEqual([90, +(100 - 10 * Math.tan(Math.PI / 3)).toFixed(3)]);
    h = run('REC', '0,0', '100,50', 'CHA', 'D', '10', '20', 'p:1:50,0', 'p:1:0,25'); let v = h.of<PolyS>('poly')[0].v; expect(v.some(p => dist(p, pt(10, 0)) < 1e-6) && v.some(p => dist(p, pt(0, 20)) < 1e-6)).toBe(true);
    h = run('REC', '0,0', '100,50', 'CHA', 'D', '10', '20', 'p:1:0,25', 'p:1:50,0'); v = h.of<PolyS>('poly')[0].v; expect(v.some(p => dist(p, pt(20, 0)) < 1e-6) && v.some(p => dist(p, pt(0, 10)) < 1e-6)).toBe(true); expect(h.errs).toEqual([]);
  });
  it('ARRAY theo đường, tròn không xoay; BREAK; SCALE bằng chuột; LEN DY; PEDIT', () => {
    let h = run('L', '0,0', '0,90', '', 'C', '0,0', '2', 'AR', 'sel:2', 'PA', 'p:1:0,1', 'D', '4', 'Y'); expect(h.of<CircleS>('circle').map(c => +c.c.y.toFixed(6))).toEqual([0, 30, 60, 90]); h.sel.clear(); h.go('AR', 'sel:2', 'PA', 'p:1:0,1', 'M', '40', 'N'); expect(h.of('circle')).toHaveLength(6);
    h = run('L', '10,0', '12,0', '', 'AR', 'sel:1', 'PO', '0,0', '4', '360', 'N'); expect(h.of<LineS>('line').every(l => Math.abs(l.a.y - l.b.y) < 1e-9)).toBe(true); expect(h.of('line')).toHaveLength(4);
    h = run('L', '0,0', '100,0', '', 'BR', 'p:1:40,0', '60,0'); expect(h.of<LineS>('line').map(curveLen)).toEqual([40, 40]); h.go('BR', 'p:1:20,0', 'F', '10,0', ''); expect(h.of<LineS>('line').map(curveLen).sort()).toEqual([10, 30, 40]);
    h = run('C', '0,0', '5', 'SC', 'sel:1', '0,0', '3,0'); expect(h.of<CircleS>('circle')[0].r).toBe(15);
    h = run('L', '0,0', '10,0', '', 'LEN', 'DY', 'p:1:9,0', '25,7', ''); expect(h.of<LineS>('line')[0].b).toEqual(pt(25, 0));
    h = run('PL', '0,0', '10,10', '20,0', '30,10', '', 'PE', 'p:1:5,5', 'S', 'X'); expect(h.of<PolyS>('poly')[0].v.length).toBeGreaterThan(20); h.go('PE', 'p:1:0,0', 'C', 'U', 'X'); expect(h.of<PolyS>('poly')[0].closed).toBe(false);
    h = run('PL', '0,0', '10,10', '20,0', '', 'PE', 'p:1:5,5', 'F', 'D', 'X'); expect(h.of<PolyS>('poly')[0].v).toHaveLength(3); expect(h.errs).toEqual([]);
  });
});
it('kích thước: chọn đối tượng, chữ, hướng, lùi; đường dẫn', () => {
  let h = run('L', '0,0', '30,40', '', 'DLI', '', 'p:1:15,20', 'V', 'T', '<> tối đa', '-10,60'); const d = h.of<DimS>('dim')[0]; expect(dimValue(d)).toBeCloseTo(40); expect(d.text).toBe('<> tối đa'); h.go('DLI', '0,0', '30,40', 'R', '', '0,50', 'DAL', '', 'p:1:15,20', '0,40'); expect(h.of<DimS>('dim').slice(1).map(e => Math.round(dimValue(e)))).toEqual([50, 50]);
  h.go('DLI', '0,0', '10,0', '5,-10', 'DCO', '20,0', '30,0', 'U', '50,0', ''); expect(h.of<DimS>('dim').slice(3).map(dimValue)).toEqual([10, 10, 30]); expect(h.errs).toEqual([]);
  h = run('C', '0,0', '5', 'DRA', 'p:1:5,0', 'T', 'R<>', '9,9', 'LE', '0,0', '10,10', '20,10', 'U', 'A', 'S', '20,0', '30,0', '', 'x'); expect(h.of<DimS>('dim')[0].text).toBe('R<>'); expect(h.of('leader')).toHaveLength(1); expect(h.of('leader')[0]).toMatchObject({ tip: '_NONE', curved: true, text: { s: 'x' } });
});
it('AREA cộng trừ, DIST nhiều điểm, ZOOM, INSERT lật', () => {
  const h = run('REC', '0,0', '10,10', 'C', '5,5', '2', 'AA', '', 'p:1:0,5'); expect(h.out.at(-1)).toMatch(/^Diện tích = 100,/); h.go('AA', 'A', 'O', 'p:1:0,5', '', 'S', 'O', 'p:2:7,5', '', ''); expect(h.out.at(-1)).toBe(`Tổng diện tích = ${+(100 - 4 * Math.PI).toFixed(4)}`); expect(h.active).toBeNull(); h.go('AA', '0,0', '4,0', '0,3', ''); expect(h.out.at(-1)).toMatch(/^Diện tích = 6, chu vi = 12/);
  h.go('DI', '0,0', 'M', '3,4', '3,10', '9,9', 'U', ''); expect(h.out.at(-1)).toMatch(/= 11 qua 3 điểm/);
  const w: number[][] = []; h.view = { ...h.view, box: () => ({ x0: 0, y0: 0, x1: 200, y1: 100 }), window: (a, b) => w.push([a.x, a.y, b.x, b.y].map(v => +v.toFixed(3))) }; h.go('Z', '2x', 'Z', 'S', '0.5', 'Z', 'C', '10,10', '10', 'Z', 'W', '1,1', '2,2'); expect(w).toEqual([[50, 25, 150, 75], [-100, -50, 300, 150], [0, 5, 20, 15], [1, 1, 2, 2]]);
  h.doc.defineBlock({ name: 'K', base: pt(0, 0), ents: [{ ...line(pt(0, 0), pt(1, 1)), layer: '0', id: 1 } as Entity] }); h.go('I', 'K', 'X', '-2', 'Y', '3', '0,0', ''); expect(h.of<InsertS>('insert')[0]).toMatchObject({ sx: -2, sy: 3 }); expect(h.errs).toEqual([]);
});
