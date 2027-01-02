import { describe, expect, it } from 'vitest';
import { TAU, dist, pt } from '../src/core/geom';
import { Entity, HatchS, InsertS, LineS, Shape, TextS, bbox, edges, line, poly } from '../src/core/entities';
import { hatchSegs, mkHatch, flatten, restyle } from '../src/core/hatch';
import { buildRegions, regionAt } from '../src/core/region';
import { expand } from '../src/core/blocks';
import * as O from '../src/core/ops';
import { Doc, mkLayer } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { readDxf, writeDxf } from '../src/core/dxf';
import { plot } from '../src/core/plot';

const area = (l: { x: number; y: number; b: number }[]) => { const f = flatten(l); return f.reduce((s, p, i) => { const q = f[(i + 1) % f.length]; return s + (p.x * q.y - q.x * p.y) / 2; }, 0); };
const circ = (x: number, y: number, r: number): Shape => ({ type: 'circle', c: pt(x, y), r });
const reg = (es: Shape[], x: number, y: number) => regionAt(buildRegions(es.flatMap(edges)), pt(x, y))?.map(area) ?? null;
const run = () => { const r = new Runner(new Doc()), errs: string[] = []; r.register(COMMANDS); r.log = (s, e) => { if (e) errs.push(s); }; return Object.assign(r, { errs, go: (...s: string[]) => s.forEach(x => r.submit(x)) }); };
const total = (h: HatchS) => hatchSegs(h)!.reduce((s, [a, b]) => s + dist(a, b), 0);
const sq = (x: number, y: number, a: number) => poly([pt(x, y), pt(x + a, y), pt(x + a, y + a), pt(x, y + a)], true);

describe('dò vùng', () => {
  it('đường thừa đầu, nhánh cụt và vùng hở', () => {
    const l = [line(pt(-5, 0), pt(15, 0)), line(pt(10, -5), pt(10, 15)), line(pt(15, 10), pt(-5, 10)), line(pt(0, 15), pt(0, -5)), line(pt(5, 0), pt(5, 4))];
    expect(reg(l, 5, 5)![0]).toBeCloseTo(100); expect(reg(l, 12, 5)).toBeNull(); expect(reg(l.slice(1), 5, 5)).toBeNull();
  });
  it('lỗ, đảo lồng nhau và hình tròn chia đôi', () => {
    const es = [sq(0, 0, 100), circ(50, 50, 20), circ(50, 50, 10), circ(10, 10, 5)];
    expect(reg(es, 80, 80)!.map(v => Math.round(v))).toEqual([10000, -1256, -79].map(v => expect.closeTo(v, -1)));
    expect(reg(es, 50, 65)).toHaveLength(2); expect(reg(es, 50, 50)).toHaveLength(1);
    expect(reg([circ(0, 0, 10), line(pt(-20, 0), pt(20, 0))], 0, 5)![0]).toBeCloseTo(50 * Math.PI, 0);
  });
  it('cạnh chồng nhau, tiếp tuyến và elip', () => {
    expect(reg([sq(0, 0, 10), sq(10, 0, 10)], 15, 5)![0]).toBeCloseTo(100); expect(reg([sq(0, 0, 10), poly([pt(10, 2), pt(20, 2), pt(20, 8), pt(10, 8)], true)], 5, 5)![0]).toBeCloseTo(100);
    expect(reg([sq(0, 0, 10), circ(5, 5, 5)], 0.3, 0.3)![0]).toBeCloseTo((100 - 25 * Math.PI) / 4, 1);
    expect(reg([{ type: 'ellipse', c: pt(0, 0), mj: pt(20, 0), ratio: 0.5, a0: 0, a1: TAU }], 0, 0)![0]).toBeCloseTo(200 * Math.PI, 0);
  });
});
describe('gạch', () => {
  it('mật độ nét khớp diện tích, có lỗ và mẫu đứt', () => {
    const h = mkHatch([sq(0, 0, 100).v, sq(40, 40, 20).v], 'ANSI31', 1, 0);
    expect(total(h) * 3.175 / 9600).toBeCloseTo(1, 1); expect(hatchSegs(h)!.some(([a, b]) => { const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2; return x > 41 && x < 59 && y > 41 && y < 59; })).toBe(false);
    expect(total(mkHatch([sq(0, 0, 200).v], 'BRICK', 1, 0)) * 6.35 / 40000).toBeCloseTo(1.5, 1);
    expect(hatchSegs(mkHatch([sq(0, 0, 1e6).v], 'ANSI31', 0.001, 0))).toBeNull();
  });
  it('biến đổi và đổi kiểu', () => {
    const h = mkHatch([sq(0, 0, 100).v], 'ANSI31', 1, 0), m = O.transform(h, O.scaling(pt(0, 0), 2)), f = O.transform(h, O.mirroring(pt(0, 0), pt(0, 1)));
    expect(total(m) / total(h)).toBeCloseTo(2, 1); expect(total(f)).toBeCloseTo(total(h), 3); expect(total(restyle(h, 'ANSI31', 2, 0)) / total(h)).toBeCloseTo(0.5, 1);
  });
});
describe('khối', () => {
  const setup = () => {
    const r = run(); r.doc.addLayer(mkLayer('A', 1)); r.doc.addLayer(mkLayer('B', 5));
    r.doc.add(line(pt(10, 10), pt(20, 10)), { layer: '0' }); r.doc.add(circ(10, 10, 2), { layer: 'B', color: 0 });
    r.go('ATT', '', 'ten', 'Tên bản vẽ', 'Chưa đặt', '10,15', '3', '0', 'B', 'Khung', 'ALL', '', '10,10');
    return r;
  };
  it('tạo, chèn, thuộc tính, kế thừa layer và màu', () => {
    const r = setup(); expect(r.errs).toEqual([]); expect(r.doc.list()).toHaveLength(1);
    r.doc.setCurrent('A'); r.go('I', 'khung', 'S', '2', 'R', '90', '100,100', 'Máy biến áp', '');
    const e = r.doc.list()[1] as Entity & InsertS, k = expand(e); expect(r.errs).toEqual([]);
    expect(k.map(x => x.type)).toEqual(['line', 'circle', 'text']);
    const l = k[0] as unknown as LineS; expect(l.b.x).toBeCloseTo(100); expect(l.b.y).toBeCloseTo(120);
    expect(k[0].layer).toBe('A'); expect(k[1].layer).toBe('B'); expect(r.doc.colorOf(k[1])).toBe(1); expect((k[2] as unknown as TextS).s).toBe('Máy biến áp');
    expect(r.hit(pt(100, 110), 0.5)?.id).toBe(e.id);
    const m = O.transform(e as Shape, O.mirroring(pt(0, 0), pt(0, 1))); expect(bbox(m).x1).toBeCloseTo(-bbox(e).x0 - 0.27 * 6, 2); // nét dưới của chữ y, p nằm trong khung lật, như AutoCAD
  });
  it('định nghĩa lại cập nhật mọi chỗ chèn, giữ thuộc tính, hoàn tác được', () => {
    const r = setup(); r.go('I', 'Khung', '100,100', 'ABC', '');
    r.doc.defineBlock({ ...r.doc.block('Khung')!, ents: r.doc.block('Khung')!.ents.filter(e => e.type !== 'circle') });
    const e = () => r.doc.list()[1] as unknown as InsertS; expect(expand(e()).map(x => x.type)).toEqual(['line', 'text']); expect(e().att![0].s).toBe('ABC');
    r.undo(); expect(expand(e())).toHaveLength(3);
    expect(r.doc.defineBlock({ name: 'Khung', base: pt(0, 0), ents: [r.doc.list()[0]] })).toMatch(/chính nó/); expect(r.doc.removeBlock('khung')).toMatch(/đang được dùng/);
    r.sel = new Set([1, 2, 3, 4, 5].filter(i => r.doc.get(i))); r.go('X'); expect(r.doc.list().every(x => x.type !== 'insert')).toBe(true); expect(r.doc.removeBlock('Khung')).toBeNull();
  });
  it('khối lồng, đổi tên layer trong khối', () => {
    const r = setup(); r.sel = new Set([r.doc.list()[0].id]); r.go('B', 'Ngoài', '0,0'); r.go('I', 'Ngoài', '50,0', '');
    const e = () => r.doc.list()[1] as unknown as InsertS; expect(r.errs).toEqual([]); expect(expand(e())).toHaveLength(3); expect((expand(e())[0] as unknown as LineS).a.x).toBeCloseTo(60);
    expect(r.doc.updateLayer('B', { name: 'BB' })).toBe(true); expect(expand(e())[1].layer).toBe('BB'); expect(r.doc.removeLayer('BB')).toMatch(/trong khối/);
  });
  it('lệnh HATCH qua điểm trong và chọn đối tượng', () => {
    const r = run(); r.go('REC', '0,0', '50,50', 'C', '25,25', '10', 'H', '5,5', '25,25', '100,100', ''); expect(r.errs).toHaveLength(1);
    const hs = r.doc.list().filter(e => e.type === 'hatch') as unknown as HatchS[]; expect(hs.map(x => x.loops.length)).toEqual([1, 2]);
    r.go('H', 'P', '1', 'S'); r.sel.add(1); r.go(''); expect((r.doc.list()[0] as unknown as HatchS).pattern).toBe('SOLID');
    expect(r.hit(pt(35, 25), 1)?.type).toBe('circle'); expect(r.hit(pt(5, 5), 1)?.type).toBe('hatch');
    expect(plot(r.doc, { paper: 'A4', landscape: true, margin: 10, window: null, scale: 1, mono: true })!.svg).toContain('fill-rule="evenodd"');
  });
  it('DXF giữ khối, thuộc tính và gạch', () => {
    const r = setup(); r.go('I', 'Khung', 'S', '2', '100,100', 'Số 1', '', 'C', '300,0', '30', 'H', '300,0', ''); r.go('B', 'Thử', 'ALL', '', '0,0', 'I', 'Thử', '9,9', '');
    const a = writeDxf(r.doc), q = readDxf(a); expect(q.skipped).toEqual({}); expect(q.converted).toEqual({}); expect(r.errs).toEqual([]);
    expect(q.doc.blocks.map(b => b.name).sort()).toEqual(['Khung', 'Thử']); const z = (d: Doc) => d.list().flatMap(e => (e.type === 'insert' ? expand(e) : [e])).map(e => { const b = bbox(e); return [e.type, e.layer, d.colorOf(e), ...[b.x0, b.y0, b.x1, b.y1].map(v => v.toFixed(4))].join(); });
    expect(z(q.doc)).toEqual(z(r.doc)); expect(z(q.doc).length).toBeGreaterThan(8);
    const h = (d: Doc) => d.list().flatMap(e => (e.type === 'insert' ? expand(e) : [e])).find(e => e.type === 'hatch') as unknown as HatchS; expect(total(h(q.doc))).toBeCloseTo(total(h(r.doc)), 3);
  });
  it('đọc HATCH có biên dạng cạnh, cung cùng chiều kim đồng hồ', () => {
    const t = '0 SECTION 2 ENTITIES 0 HATCH 8 0 10 0 20 0 2 SOLID 70 1 71 0 91 1 92 1 93 3 72 1 10 0 20 0 11 10 21 0 72 2 10 0 20 0 40 10 50 0 51 90 73 1 72 1 10 0 20 10 11 0 21 0 97 0 75 0 76 1 98 0 0 HATCH 8 0 10 0 20 0 2 SOLID 70 1 71 0 91 1 92 1 93 2 72 2 10 0 20 0 40 10 50 180 51 360 73 0 72 1 10 10 20 0 11 -10 21 0 97 0 98 0 0 ENDSEC 0 EOF'.split(' ').join('\n') + '\n';
    const hs = readDxf(t).doc.list() as unknown as HatchS[]; expect(Math.abs(area(hs[0].loops[0]))).toBeCloseTo(25 * Math.PI, 0); expect(Math.abs(area(hs[1].loops[0]))).toBeCloseTo(50 * Math.PI, 0); expect(bbox(hs[1]).y1).toBeCloseTo(10);
  });
  it('tốc độ với nhiều khối và vùng dò lớn', () => {
    const r = setup(), def = r.doc.block('Khung')!; for (let i = 0; i < 10000; i++) r.doc.add({ type: 'insert', def, p: pt((i % 100) * 30, Math.floor(i / 100) * 30), sx: 1, sy: 1, rot: 0 });
    const T = (n: string, f: () => unknown) => { const t = performance.now(); f(); console.log('TOCDO', n, Math.round(performance.now() - t), 'ms'); };
    let s = ''; T('ghi', () => { s = writeDxf(r.doc); }); T('đọc', () => readDxf(s)); T('hit lần đầu', () => r.hit(pt(15, 0), 1)); T('hit', () => r.hit(pt(15, 0), 1));
    const g: Shape[] = []; for (let i = 0; i < 100; i++) g.push(line(pt(0, i * 10), pt(990, i * 10)), line(pt(i * 10, 0), pt(i * 10, 990)));
    T('dò lưới 100x100', () => expect(reg(g, 5, 5)![0]).toBeCloseTo(100)); T('gạch 1000x1000', () => hatchSegs(mkHatch([sq(0, 0, 1000).v], 'ANSI37', 1, 0)));
  });
});
