import { describe, expect, it } from 'vitest';
import { TAU, dist, pt } from '../src/core/geom';
import { ArcS, CircleS, DimS, Entity, LineS, PolyS, Shape, bbox, curveLen, dimArc, dimGeo, dimValue, line } from '../src/core/entities';
import * as O from '../src/core/ops';
import { Doc, mkLayer } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { centerMark, tangentCircle } from '../src/core/commands2';
import { readDxf, writeDxf } from '../src/core/dxf';

const run = () => { const r = new Runner(new Doc()), out: string[] = [], errs: string[] = []; r.register(COMMANDS); r.log = (s, e) => { (e ? errs : out).push(s); };
  /** 'p:id:x,y' = chọn đối tượng tại điểm. */
  const go = (...s: string[]) => s.forEach(x => { const m = /^p:(\d+):(.+),(.+)$/.exec(x); if (m) r.pick(+m[1], pt(+m[2], +m[3])); else if (x.startsWith('sel:')) { x.slice(4).split(',').forEach(i => r.sel.add(+i)); r.submit(''); } else r.submit(x); });
  return Object.assign(r, { out, errs, go, of: <T>(t: Shape['type']) => r.doc.list().filter(e => e.type === t) as unknown as (T & Entity)[] }); };

it('tên và bí danh lệnh không trùng nhau', () => {
  const seen = new Map<string, string>(); for (const c of COMMANDS) for (const n of [c.name, ...c.aliases]) { expect(seen.get(n), `${n}: ${c.name}`).toBeUndefined(); seen.set(n, c.name); }
  const r = run(); expect(r.find('LI')!.name).toBe('LIST'); expect(r.find('dimcen')!.name).toBe('DIMCEN');
});
describe('dấu tâm', () => {
  it('DIMCEN dương, âm, bằng 0', () => {
    expect(centerMark(pt(0, 0), 10, 2)).toEqual([line(pt(-2, 0), pt(2, 0)), line(pt(0, -2), pt(0, 2))]);
    const n = centerMark(pt(0, 0), 10, -2); expect(n).toHaveLength(6); expect(n[1]).toEqual(line(pt(4, 0), pt(12, 0))); expect(centerMark(pt(0, 0), 10, 0)).toEqual([]);
    const r = run(); r.go('C', '5,5', '10', 'DIMCEN', '-1', 'DCE', 'p:1:15,5', ''); expect(r.of('line')).toHaveLength(6); expect(r.errs).toEqual([]);
    r.go('DIMCEN', '0', 'DCE'); expect(r.errs[0]).toMatch(/DIMCEN/);
  });
  it('CENTERMARK và CENTERLINE dùng nét đường tâm', () => {
    const r = run(); r.go('C', '0,0', '10', 'CM', 'p:1:10,0', '', 'L', '0,20', '100,20', '', 'L', '100,40', '0,40', '', 'CL', 'p:4:50,20', 'p:5:50,40');
    const c = r.of<LineS>('line').filter(e => e.ltype === 'CENTER'); expect(c).toHaveLength(3); expect(c[2].a).toMatchObject({ x: -5, y: 30 }); expect(c[2].b.x).toBeCloseTo(105);
  });
});
describe('kích thước', () => {
  const two = () => { const r = run(); r.go('L', '0,0', '50,0', '', 'L', '0,0', '30,30', ''); return r; };
  it('góc giữa hai đường: cả bốn góc theo vị trí con trỏ, góc phản', () => {
    for (const [q, v] of [['20,8', 45], ['-5,20', 135], ['-20,-8', 45], ['5,-20', 135]] as const) { const r = two(); r.go('DAN', 'p:1:40,0', 'p:2:25,25', q); expect(dimValue(r.of<DimS>('dim')[0])).toBeCloseTo(v); }
    const r = two(); r.go('DAN', 'V', '0,0', '50,0', '30,30', '-20,-1'); const d = r.of<DimS>('dim')[0]; expect(dimValue(d)).toBeCloseTo(315); expect(dimGeo(d).text.s).toBe('315°');
    const m = O.transform(d as Shape, O.mirroring(pt(0, 0), pt(0, 1))) as DimS; expect(dimValue(m)).toBeCloseTo(315); expect(O.explode(d as Shape)!.some(e => e.type === 'arc')).toBe(true);
    const b = bbox(d as Shape); expect(b.x0).toBeLessThan(-20); expect(r.hit(pt(0, -Math.hypot(20, 1)), 0.5)?.id).toBe(d.id);
  });
  it('góc của cung và hai đường song song', () => {
    const r = run(); r.go('A', 'C', '0,0', '10,0', '0,10', 'DAN', 'p:1:7,7', '12,12'); expect(dimValue(r.of<DimS>('dim')[0])).toBeCloseTo(90);
    r.go('L', '0,20', '10,20', '', 'L', '0,30', '10,30', '', 'DAN', 'p:3:5,20', 'p:4:5,30'); expect(r.errs[0]).toMatch(/song song/);
  });
  it('nối tiếp và chung gốc', () => {
    const r = run(); r.go('DLI', '0,0', '10,0', '5,-10', 'DCO', '25,0', '40,5', ''); let d = r.of<DimS>('dim'); expect(d.map(dimValue)).toEqual([10, 15, 15]); expect(d.every(e => dimGeo(e).def.y === -10)).toBe(true);
    const q = run(); q.go('DLI', '0,0', '10,0', '5,-10', 'DBA', '25,0', '40,0', ''); d = q.of<DimS>('dim'); expect(d.map(dimValue)).toEqual([10, 25, 40]); expect(d.map(e => dimGeo(e).def.y)).toEqual([-10, -17.5, -25]);
  });
  it('DXF giữ kích thước góc, đọc cả loại hai đường', () => {
    const r = two(); r.go('DAN', 'p:1:40,0', 'p:2:25,25', '20,8'); const q = readDxf(writeDxf(r.doc)); expect(q.skipped).toEqual({}); expect(q.converted).toEqual({});
    const a = r.of<DimS>('dim')[0], b = q.doc.list().find(e => e.type === 'dim') as unknown as DimS; expect(dimValue(b)).toBeCloseTo(45); expect(dimArc(b).r).toBeCloseTo(dimArc(a).r);
    const x = [0, 'SECTION', 2, 'ENTITIES', 0, 'DIMENSION', 8, 0, 70, 2, 13, 5, 23, 0, 14, 50, 24, 0, 15, 5, 25, 5, 10, 30, 20, 30, 16, 20, 26, 8, 0, 'ENDSEC', 0, 'EOF', ''].join('\n'); expect(dimValue(readDxf(x).doc.list()[0] as unknown as DimS)).toBeCloseTo(45);
  });
});
describe('vẽ và chia', () => {
  it('đường tròn tiếp xúc hai đường, đường và đường tròn', () => {
    const c = tangentCircle(line(pt(0, 0), pt(100, 0)), pt(20, 0), line(pt(0, 0), pt(0, 100)), pt(0, 20), 10)!; expect([c.c.x, c.c.y]).toEqual([expect.closeTo(10), expect.closeTo(10)]);
    const o: CircleS = { type: 'circle', c: pt(0, 0), r: 20 }, t = tangentCircle(line(pt(-100, 0), pt(100, 0)), pt(28, 0), o, pt(18, 8), 5)!; expect(dist(t.c, o.c)).toBeCloseTo(25); expect(t.c.y).toBeCloseTo(5);
    const r = run(); r.go('L', '0,0', '100,0', '', 'L', '0,0', '0,100', '', 'C', 'T', 'p:1:20,0', 'p:2:0,20', '8'); expect(r.of<CircleS>('circle')[0].r).toBe(8);
  });
  it('chia đều và chia khoảng, kể cả elip', () => {
    const r = run(); r.go('L', '0,0', '100,0', '', 'DIV', 'p:1:10,0', '4', 'ME', 'p:1:95,0', '30'); expect(r.of<{ p: { x: number } }>('point').map(e => e.p.x)).toEqual([25, 50, 75, 70, 40, 10]);
    const q = run(); q.go('EL', 'C', '0,0', '20,0', '10', 'DIV', 'p:1:20,0', '4'); expect(q.of<{ p: { x: number; y: number } }>('point').map(e => [Math.round(e.p.x * 100) / 100 + 0, Math.round(e.p.y * 100) / 100 + 0])).toEqual([[20, 0], [0, 10], [-20, 0], [0, -10]]);
  });
  it('vành khăn, đám mây, biên kín', () => {
    const r = run(); r.go('DO', '4', '10', '0,0', '', 'REVCLOUD', '20,0', '80,40', 'REC', '100,0', '150,50', 'C', '125,25', '10', 'BO', '105,5', ''); expect(r.errs).toEqual([]); expect(r.of('hatch')).toHaveLength(0); const [o, ...p] = r.of<PolyS>('poly'); expect(p).toHaveLength(4); expect(bbox(o as Shape).x1).toBeCloseTo(5); expect(p[0].v).toHaveLength(20); expect(bbox(p[0] as Shape).x0).toBeLessThan(20);
  });
});
describe('hiệu chỉnh', () => {
  it('đổi chiều dài đoạn thẳng và cung', () => {
    const r = run(); r.go('L', '0,0', '10,0', '', 'LEN', 'DE', '5', 'p:1:9,0', 'T', '30', 'p:1:0,0', ''); const l = r.of<LineS>('line')[0]; expect([l.a.x, l.b.x]).toEqual([-15, 15]);
    r.go('A', 'C', '0,0', '10,0', '0,10', 'LEN', 'P', '200', 'p:2:0,10', ''); const a = r.of<ArcS>('arc')[0]; expect(curveLen(a as Shape)).toBeCloseTo(10 * Math.PI); expect(a.a0).toBeCloseTo(0);
  });
  it('gióng thẳng có co giãn; xoay và tỷ lệ theo tham chiếu', () => {
    const r = run(); r.go('L', '0,0', '10,0', ''); r.sel.add(1); r.go('AL', '0,0', '100,100', '10,0', '100,120', '', 'Y'); let l = r.of<LineS>('line')[0]; expect(l.b.x).toBeCloseTo(100); expect(l.b.y).toBeCloseTo(120);
    r.go('RO', 'P', '', '100,100', 'R', '90', '0'); l = r.of<LineS>('line')[0]; expect(l.b.x).toBeCloseTo(120); expect(l.b.y).toBeCloseTo(100);
    r.go('SC', 'P', '', '100,100', 'R', '20', '50'); expect(curveLen(r.of<LineS>('line')[0] as Shape)).toBeCloseTo(50); r.go('SC', 'P', '', '100,100', 'C', '2'); expect(r.of('line')).toHaveLength(2); expect(r.errs).toEqual([]);
  });
  it('chép thuộc tính, sửa đa tuyến, xóa trùng', () => {
    const r = run(); r.doc.addLayer(mkLayer('A', 1)); r.go('L', '0,0', '10,0', '', 'L', '10,0', '10,10', '', 'L', '10,0', '0,0', ''); r.doc.setProps([1], { layer: 'A', color: 3 });
    r.go('MA', 'p:1:5,0', 'sel:2', ''); expect(r.doc.get(2)).toMatchObject({ layer: 'A', color: 3 }); r.go('OVERKILL', 'sel:1,2,3'); expect(r.doc.list()).toHaveLength(3); r.doc.setProps([3], { layer: 'A', color: 3 }); r.go('OVERKILL', 'sel:1,2,3'); expect(r.doc.list()).toHaveLength(2);
    r.go('PE', 'p:1:5,0', 'J', 'sel:2', 'C', 'R', 'X'); const p = r.of<PolyS>('poly')[0]; expect(p.closed).toBe(true); expect(p.v).toHaveLength(3); expect(p.v[0]).toMatchObject({ x: 10, y: 10 }); expect(r.doc.list()).toHaveLength(1);
  });
  it('đảo chiều đa tuyến có cung giữ nguyên hình', () => {
    const r = run(); r.doc.add({ type: 'poly', closed: true, v: [{ x: 0, y: 0, b: 0.5 }, { x: 10, y: 0, b: 0 }, { x: 10, y: 10, b: -0.3 }] }); const b = bbox(r.doc.get(1)!); r.go('PE', 'p:1:10,5', 'R', 'X'); const c = bbox(r.doc.get(1)!); for (const k of ['x0', 'x1', 'y0', 'y1'] as const) expect(c[k]).toBeCloseTo(b[k]);
  });
});
it('layer, dọn dẹp, tìm chữ, kiểu chữ, thông tin', () => {
  const r = run(); r.doc.addLayer(mkLayer('A')); r.doc.addLayer(mkLayer('B')); r.doc.addLayer(mkLayer('Thừa')); r.doc.add(line(pt(0, 0), pt(1, 0)), { layer: 'A' }); r.doc.add(line(pt(0, 0), pt(1, 1)), { layer: 'B' });
  r.go('LAYISO', 'sel:1'); expect(r.doc.visible()).toHaveLength(1); r.go('LAYUNISO'); expect(r.doc.layers.every(l => l.visible)).toBe(true); r.go('LAYLCK', 'p:1:0,0'); expect(r.doc.layer('A').locked).toBe(true); r.go('LAYULK', ''); expect(r.doc.layer('A').locked).toBe(false);
  r.doc.setCurrent('0'); r.go('PU'); expect(r.doc.layers.map(l => l.name)).toEqual(['0', 'A', 'B']);
  r.go('-STYLE', 'Tiêu đề', 'Times New Roman', '0.8', '', 'T', '0,0', '5', '0', 'Máy biến áp', 'FIND', 'biến', 'BIẾN'); const t = r.of<{ s: string; wf: number }>('text')[0]; expect(t.s).toBe('Máy BIẾN áp'); expect(t.wf).toBe(0.8);
  expect(readDxf(writeDxf(r.doc)).doc.textStyle).toMatchObject({ name: 'Tiêu đề', family: 'Times New Roman' }); r.sel = new Set([1]); r.go('LI'); expect(r.out.at(-1)).toMatch(/Đoạn thẳng: .*dài 1.*layer A/); expect(TAU).toBeGreaterThan(6);
});
