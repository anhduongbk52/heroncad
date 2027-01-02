import { describe, expect, it } from 'vitest';
import { TAU, dist, intersect, pt, bulgePrim, Prim } from '../src/core/geom';
import { curveAt, ArcS, CircleS, DimS, EllipseS, LineS, PolyS, Shape, area, bbox, curveLen, dimValue, inWindow, line, nearest, poly, prims } from '../src/core/entities';
import * as O from '../src/core/ops';
import { Doc, mkLayer } from '../src/core/doc';
import { Runner, parseNum, parsePoint } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { expand } from '../src/core/blocks';
import { findSnap } from '../src/core/snap';
import { plainMtext, readDxf, writeDxf } from '../src/core/dxf';

const near = (a: { x: number; y: number }, x: number, y: number, d = 6) => { expect(a.x).toBeCloseTo(x, d); expect(a.y).toBeCloseTo(y, d); };
const circ = (x: number, y: number, r: number): CircleS => ({ type: 'circle', c: pt(x, y), r });
const run = (d = new Doc()) => { const r = new Runner(d); r.register(COMMANDS); const errs: string[] = []; const logs: string[] = []; r.log = (s, e) => { logs.push(s); if (e) errs.push(s); }; return Object.assign(r, { errs, logs }); };
const type = (r: Runner, ...s: string[]) => s.forEach(x => r.submit(x));
const shapes = (r: Runner) => r.doc.list();

describe('hình học', () => {
  it('giao điểm các loại đường', () => {
    const c = prims(circ(0, 0, 5))[0], h: Prim = { k: 's', a: pt(-10, 3), b: pt(10, 3) };
    expect(intersect(h, c).map(p => p.x).sort()).toHaveLength(2);
    expect(intersect({ k: 's', a: pt(-10, 5), b: pt(10, 5) }, c)).toHaveLength(1);
    expect(intersect(c, prims(circ(8, 0, 5))[0]).every(p => Math.abs(p.x - 4) < 1e-9)).toBe(true);
    const e = prims({ type: 'ellipse', c: pt(0, 0), mj: pt(10, 0), ratio: 0.5, a0: 0, a1: TAU })[0];
    expect(intersect(e, h)).toHaveLength(2);
    near(intersect(e, h).sort((a, b) => b.x - a.x)[0], 8, 3);
  });
  it('bulge dương là cung ngược chiều kim đồng hồ', () => {
    const p = bulgePrim(pt(1, 0), pt(-1, 0), 1);
    expect(p.k).toBe('a'); if (p.k === 'a') { near(p.c, 0, 0); expect(p.sw).toBeCloseTo(Math.PI); }
  });
  it('khung bao cung và diện tích có cung', () => {
    const b = bbox({ type: 'arc', c: pt(0, 0), r: 2, a0: -0.1, a1: Math.PI / 2 + 0.1 });
    expect(b.x1).toBeCloseTo(2); expect(b.y1).toBeCloseTo(2);
    expect(area({ type: 'poly', closed: true, v: [{ x: 1, y: 0, b: 1 }, { x: -1, y: 0, b: 1 }] })).toBeCloseTo(Math.PI);
  });
  it('chọn window và crossing', () => {
    const l = line(pt(0, 0), pt(10, 0));
    expect(inWindow(l, { x0: 4, y0: -1, x1: 6, y1: 1 }, false)).toBe(false);
    expect(inWindow(l, { x0: 4, y0: -1, x1: 6, y1: 1 }, true)).toBe(true);
    expect(inWindow(circ(0, 0, 10), { x0: -1, y0: -1, x1: 1, y1: 1 }, true)).toBe(false);
  });
});

describe('hiệu chỉnh', () => {
  it('cắt đoạn giữa của đoạn thẳng', () => {
    const r = O.trimAt(line(pt(0, 0), pt(10, 0)), pt(5, 0), [line(pt(3, -1), pt(3, 1)), line(pt(7, -1), pt(7, 1))])!;
    expect(r.keep).toHaveLength(2); near((r.keep[0] as LineS).b, 3, 0); near((r.keep[1] as LineS).a, 7, 0);
  });
  it('cắt đường tròn thành cung', () => {
    const r = O.trimAt(circ(0, 0, 5), pt(0, 5), [line(pt(-9, 0), pt(9, 0))])!, a = r.keep[0] as ArcS;
    expect(a.type).toBe('arc'); expect(a.a0).toBeCloseTo(Math.PI); expect(curveLen(a)).toBeCloseTo(5 * Math.PI);
    const s = O.trimAt(circ(0, 0, 5), pt(5, 0.0), [line(pt(0, -9), pt(0, 9))])!; // qua điểm 0°
    expect(nearest(s.keep[0], pt(-5, 0))!.d).toBeCloseTo(0); expect(nearest(s.keep[0], pt(5, 0))!.d).toBeGreaterThan(1);
  });
  it('cắt đa tuyến kín đi qua đỉnh đầu', () => {
    const sq = poly([pt(0, 0), pt(10, 0), pt(10, 10), pt(0, 10)], true);
    const r = O.trimAt(sq, pt(1, 0), [line(pt(5, -5), pt(5, 15))])!;
    expect(curveLen(r.keep[0])).toBeCloseTo(20); expect(curveLen(r.cut)).toBeCloseTo(20);
    expect(nearest(r.keep[0], pt(10, 5))!.d).toBeCloseTo(0);
  });
  it('kéo dài đoạn thẳng, cung và đa tuyến', () => {
    near((O.extendTo(line(pt(0, 0), pt(5, 0)), pt(4, 0), [line(pt(9, -1), pt(9, 1)), line(pt(20, -1), pt(20, 1))]) as LineS).b, 9, 0);
    const a = O.extendTo({ type: 'arc', c: pt(0, 0), r: 5, a0: 0, a1: 1 }, pt(2.7, 4.2), [line(pt(-9, 0), pt(-1, 0))]) as ArcS;
    expect(a.a1).toBeCloseTo(Math.PI);
    const p = O.extendTo(poly([pt(0, 0), pt(5, 0), pt(5, 5)]), pt(5, 4), [line(pt(0, 8), pt(9, 8))]) as PolyS;
    near(p.v[2], 5, 8);
  });
  it('song song: hình vuông, bo góc và báo lỗi khi quá xa', () => {
    const sq = poly([pt(0, 0), pt(10, 0), pt(10, 10), pt(0, 10)], true);
    expect(area(O.offset(sq, 1))).toBeCloseTo(64); expect(area(O.offset(sq, -1))).toBeCloseTo(144);
    expect(() => O.offset(sq, 6)).toThrow(O.OpError);
    const f = O.cornerPolyAll(sq, { r: 2 }).e, g = O.offset(f, 1) as PolyS;
    expect(area(f)).toBeCloseTo(100 - (4 - Math.PI) * 4); expect(area(g)).toBeCloseTo(64 - (4 - Math.PI));
    expect(O.sideOf(sq, pt(5, 5))).toBe(1); expect(O.sideOf(sq, pt(-3, -3))).toBe(-1); expect(O.sideOf(sq, pt(12, 12))).toBe(-1);
  });
  it('bo và vát hai đoạn thẳng', () => {
    const a = line(pt(0, 0), pt(10, 0)), b = line(pt(0, 0), pt(0, 10));
    const r = O.cornerLines(a, pt(8, 0), b, pt(0, 8), { r: 2 }), j = r.join as ArcS;
    near(j.c, 2, 2); expect(j.r).toBeCloseTo(2); near(r.l1.a, 2, 0); expect(curveLen(j)).toBeCloseTo(Math.PI);
    const c = O.cornerLines(line(pt(3, 0), pt(10, 0)), pt(8, 0), line(pt(0, 3), pt(0, 10)), pt(0, 8), { r: 0 });
    near(c.l1.a, 0, 0); near(c.l2.a, 0, 0); expect(c.join).toBeNull();
    expect(() => O.cornerLines(a, pt(8, 0), b, pt(0, 8), { r: 20 })).toThrow(O.OpError);
  });
  it('đối xứng cung và co giãn không đều thành elip', () => {
    const a: Shape = { type: 'arc', c: pt(0, 0), r: 5, a0: 0, a1: Math.PI / 2 }, m = O.transform(a, O.mirroring(pt(0, 0), pt(0, 1))) as ArcS;
    expect(m.a0).toBeCloseTo(Math.PI / 2); expect(m.a1).toBeCloseTo(Math.PI);
    const e = O.transform(a, O.scaling(pt(0, 0), 1, 3)) as unknown as EllipseS;
    expect(e.type).toBe('ellipse'); expect(e.ratio).toBeCloseTo(1 / 3);
    for (const [x, y] of [[5, 0], [0, 15]]) expect(nearest(e, pt(x, y))!.d).toBeLessThan(1e-6);
    expect(nearest(e, pt(-5, 0))!.d).toBeGreaterThan(1);
    const f = O.transform(e, O.mirroring(pt(0, 0), pt(1, 0)));
    for (const [x, y] of [[5, 0], [0, -15]]) expect(nearest(f, pt(x, y))!.d).toBeLessThan(1e-6);
  });
  it('nối rồi phân rã', () => {
    const r = O.join([line(pt(0, 0), pt(5, 0)), line(pt(0, 5), pt(0, 0)), O.arc3(pt(5, 0), pt(5 * Math.SQRT1_2, 5 * Math.SQRT1_2), pt(0, 5))!]);
    expect(r.poly.closed).toBe(true); expect(area(r.poly)).toBeCloseTo((25 * Math.PI) / 4);
    expect(O.explode(r.poly)!.map(e => e.type).sort()).toEqual(['arc', 'line', 'line']);
  });
});

describe('dòng lệnh', () => {
  it('phân tích tọa độ', () => {
    near(parsePoint('@10<90', pt(1, 1))!, 1, 11); near(parsePoint('-3.5,2', pt(9, 9))!, -3.5, 2); near(parsePoint('@.5,1', pt(1, 1))!, 1.5, 2);
    expect(parsePoint('abc', pt(0, 0))).toBeNull();
    near(parsePoint('50/2,24*2', pt(9, 9))!, 25, 48); near(parsePoint('@(100-20)/2,-3*2', pt(1, 1))!, 41, -5); near(parsePoint('@20/2<180/2', pt(1, 1))!, 1, 11); expect(parsePoint('5/0,1', pt(0, 0))).toBeNull(); expect(parsePoint('1,2,3', pt(0, 0))).toBeNull();
  });
  it('phép tính ở chỗ nhập số', () => {
    for (const [s, v] of [['50/2', 25], ['24*2', 48], ['-50/2', -25], ['2+3*4', 14], ['(2+3)*4', 20], ['100/2/5', 10], ['10-2-3', 5], ['5*-2', -10], ['.5*4', 2], ['1e2/4', 25], [' 7 ', 7], ['-3.5', -3.5]] as [string, number][]) expect(parseNum(s), s).toBeCloseTo(v, 9);
    for (const s of ['', '50/', '*2', '5/0', '(5', '5)', '5 5', '2(3)', '1.2.3', 'e', 'a*2', '50//2', '()', '-', '5,2']) expect(parseNum(s), s).toBeNull();
    const d = new Doc(), h = new Runner(d); h.register(COMMANDS); h.start('LINE'); h.submit('0,0'); h.cursor = pt(100, 0); h.submit('50/2'); h.cursor = pt(25, 100); h.submit('24*2'); h.submit('@10*3<180/2'); h.submit('5/'); expect(h.active).not.toBeNull(); h.submit('');
    expect(d.list().map(e => (e.type === 'line' ? [e.b.x, e.b.y].map(x => +x.toFixed(6)) : 0))).toEqual([[25, 0], [25, 48], [25, 78]]);
    h.start('CIRCLE'); h.submit('0,0'); h.submit('24*2'); expect(d.list().at(-1)).toMatchObject({ type: 'circle', r: 48 });
  });
  it('LINE có Đóng, Lùi và hoàn tác cả lệnh', () => {
    const r = run(); type(r, 'l', '0,0', '10,0', '@0,10', '@5,5', 'u', 'c');
    expect(shapes(r)).toHaveLength(3); near((shapes(r)[2] as unknown as LineS).b, 0, 0);
    r.undo(); expect(shapes(r)).toHaveLength(0); expect(r.doc.dirty).toBe(false); r.redo(); expect(shapes(r)).toHaveLength(3); expect(r.errs).toEqual([]);
  });
  it('nhập khoảng cách trực tiếp theo hướng con trỏ', () => {
    const r = run(); type(r, 'L', '0,0'); r.cursor = pt(0, 3); type(r, '25', '');
    near((shapes(r)[0] as unknown as LineS).b, 0, 25);
  });
  it('PLINE có cung, giữ lại khi nhấn Esc', () => {
    const r = run(); type(r, 'PL', '0,0', '10,0', 'A', '10,10'); r.cancel();
    const p = shapes(r)[0] as unknown as PolyS; expect(p.v).toHaveLength(3); expect(p.v[1].b).toBeCloseTo(1);
  });
  it('mọi lệnh vẽ còn lại', () => {
    const r = run();
    type(r, 'C', '0,0', 'D', '10', 'C', '2P', '0,0', '4,0', 'C', '3P', '1,0', '0,1', '-1,0', 'A', '1,0', '0,1', '-1,0', 'REC', '0,0', '@20,10', 'POL', '6', '0,0', 'I', '10', 'EL', 'C', '0,0', '10,0', '4', 'PO', '1,1', '', 'T', '0,0', '5', '30', 'Bản vẽ số 1');
    expect(r.errs).toEqual([]); expect(shapes(r).map(e => e.type)).toEqual(['circle', 'circle', 'circle', 'arc', 'poly', 'poly', 'ellipse', 'point', 'text']);
    expect((shapes(r)[0] as unknown as CircleS).r).toBe(5);
  });
  it('MOVE, COPY, ROTATE, MIRROR, SCALE, ARRAY', () => {
    const r = run(); r.doc.add(line(pt(0, 0), pt(10, 0)));
    type(r, 'M', 'ALL', '', '0,0', '5,5', 'RO', 'P', '', '5,5', '90'); near((shapes(r)[0] as unknown as LineS).b, 5, 15);
    type(r, 'SC', 'P', '', '5,5', '2'); near((shapes(r)[0] as unknown as LineS).b, 5, 25);
    type(r, 'MI', 'P', '', '0,0', '0,1', 'N', 'CO', 'P', '', '0,0', '100,0', ''); expect(shapes(r)).toHaveLength(3);
    r.sel = new Set([1]); type(r, 'AR', 'R', '2', '3', '50', '30'); expect(shapes(r)).toHaveLength(8);
    r.sel = new Set([1]); type(r, 'AR', 'PO', '0,0', '4', '360', ''); expect(shapes(r)).toHaveLength(11); expect(r.errs).toEqual([]);
  });
  it('TRIM, OFFSET, FILLET, STRETCH qua chuột', () => {
    const r = run(), a = r.doc.add(line(pt(0, 0), pt(10, 0))); r.doc.add(line(pt(5, -5), pt(5, 5)));
    type(r, 'TR'); r.pick(a, pt(8, 0)); type(r, ''); near((r.doc.get(a) as unknown as LineS).b, 5, 0);
    type(r, 'O', '3'); r.pick(a, pt(2, 0)); r.point(pt(2, 9)); type(r, ''); near((shapes(r)[2] as unknown as LineS).a, 0, 3);
    const q = r.doc.add(poly([pt(0, 0), pt(10, 0), pt(10, 10), pt(0, 10)], true));
    type(r, 'F', 'R', '2'); r.pick(q, pt(9, 0)); r.pick(q, pt(10, 1)); expect((r.doc.get(q) as unknown as PolyS).v).toHaveLength(5);
    const s = r.doc.add(poly([pt(100, 0), pt(110, 0), pt(110, 10), pt(100, 10)], true));
    type(r, 'S', 'C', '105,-5', '115,15', '', '0,0', '7,0'); expect(area(r.doc.get(s) as Shape)).toBeCloseTo(170); expect(r.errs).toEqual([]);
  });
  it('kích thước ngang/đứng theo vị trí con trỏ', () => {
    const r = run(); type(r, 'DLI', '0,0', '30,20', '15,40', 'DLI', '0,0', '30,20', '50,10', 'DAL', '0,0', '30,40', '0,40');
    expect(shapes(r).map(d => dimValue(d as unknown as DimS))).toEqual([30, expect.closeTo(20), 50]);
  });
  it('layer khóa không sửa được, đổi tên layer kéo theo đối tượng', () => {
    const r = run(); r.doc.addLayer(mkLayer('A', 1)); r.doc.add(circ(0, 0, 5), { layer: 'A' }); r.doc.updateLayer('A', { locked: true });
    type(r, 'E', 'ALL', ''); expect(shapes(r)).toHaveLength(1); expect(r.hit(pt(5, 0), 1)).toBeNull();
    r.doc.updateLayer('A', { name: 'B' }); expect(shapes(r)[0].layer).toBe('B'); expect(r.doc.removeLayer('B')).toMatch(/còn đối tượng/);
    r.doc.undo(); expect(shapes(r)[0].layer).toBe('A');
  });
});

it('bắt điểm: cuối, giao, tâm, tiếp tuyến', () => {
  const es: Shape[] = [line(pt(0, 0), pt(10, 10)), line(pt(0, 10), pt(10, 0)), circ(50, 0, 5)];
  expect(findSnap(es, pt(0.3, 0.2), 1, new Set(['end', 'int']))!.mode).toBe('end');
  near(findSnap(es, pt(5.2, 5), 1, new Set(['end', 'int']))!.p, 5, 5);
  near(findSnap(es, pt(53.6, 3.5), 1, new Set(['cen']))!.p, 50, 0);
  near(findSnap(es, pt(53.4, 3.7), 1, new Set(['tan']), pt(50, 5 * Math.SQRT2))!.p, 50 + 5 * Math.SQRT1_2, 5 * Math.SQRT1_2);
});

describe('DXF', () => {
  const sample = () => {
    const d = new Doc(); d.addLayer({ ...mkLayer('Đường tâm', '#12ab34', 'CENTER'), lw: 25, locked: true }); d.addLayer({ ...mkLayer('An', 3), visible: false });
    d.setLtscale(0.5); d.setCurrent('Đường tâm');
    d.add(line(pt(0, 0), pt(1234567.891, -2.5)), { layer: '0', color: 1, ltype: 'DASHED' });
    d.add(circ(5, 5, 3)); d.add({ type: 'arc', c: pt(1, 1), r: 2, a0: 1, a1: 0.5 });
    d.add({ type: 'ellipse', c: pt(0, 0), mj: pt(3, 4), ratio: 0.4, a0: 5, a1: 1 });
    d.add({ type: 'poly', closed: true, v: [{ x: 0, y: 0, b: 0.5 }, { x: 5, y: 0, b: 0 }, { x: 5, y: 5, b: -0.3 }] });
    d.add({ type: 'point', p: pt(7, 8) }, { layer: 'An', color: '#ff8800' });
    d.add({ type: 'text', p: pt(1, 2), h: 3, rot: 0.5, s: 'Máy biến áp Ø50 ±0.1', ha: 1, va: 2 });
    d.add({ type: 'text', p: pt(1, 2), h: 3, rot: 0, s: 'Dòng {1}\nDòng \\2' + 'ệ'.repeat(200), ha: 0, va: 3 });
    const dm = { type: 'dim' as const, h: 3.5, dec: 1 };
    d.add({ ...dm, kind: 'linear', p1: pt(0, 0), p2: pt(30, 20), p3: pt(40, 20), rot: Math.PI / 2 });
    d.add({ ...dm, kind: 'aligned', p1: pt(0, 0), p2: pt(30, 40), p3: pt(-8, 6), rot: 0, text: '<> H7' });
    d.add({ ...dm, kind: 'radius', p1: pt(0, 0), p2: pt(3, 4), p3: pt(6, 8), rot: 0 });
    d.add({ ...dm, kind: 'diameter', p1: pt(-3, -4), p2: pt(3, 4), p3: pt(1.5, 2), rot: 0 });
    return d;
  };
  it('ghi rồi đọc lại giữ nguyên dữ liệu', () => {
    const a = sample(), s = writeDxf(a), r = readDxf(s), b = r.doc;
    expect(/^[\x00-\x7f]*$/.test(s)).toBe(true); expect(r.skipped).toEqual({}); expect(r.converted).toEqual({});
    expect(b.layers).toEqual(a.layers); expect(b.current).toBe('Đường tâm'); expect(b.ltscale).toBe(0.5); expect(b.dirty).toBe(false);
    const xs = a.list(), ys = b.list(); expect(ys).toHaveLength(xs.length);
    const flat = (o: object): [string, unknown][] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v).map(([q, w]): [string, unknown] => [k + '.' + q, w]) : [[k, v] as [string, unknown]])).filter(([, v]) => v !== undefined);
    xs.forEach((x, i) => {
      const m = new Map(flat(ys[i]));
      for (const [k, v] of flat(x)) {
        if (x.type === 'dim' && (k.startsWith('p3') || k === 'rot')) continue; // vị trí tương đương dọc theo đường kích thước
        if (typeof v === 'number') expect(m.get(k), `${x.type}.${k}`).toBeCloseTo(v, 6); else expect(m.get(k), `${x.type}.${k}`).toBe(v);
      }
      expect(bbox(ys[i]).x0).toBeCloseTo(bbox(x).x0, 5); expect(bbox(ys[i]).y1).toBeCloseTo(bbox(x).y1, 5);
    });
  });
  const file = (ents: string, blocks = '') => ['0', 'SECTION', '2', 'BLOCKS', ...blocks.split(' ').filter(Boolean), '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...ents.split(' '), '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
  it('đọc block, xoay và tỷ lệ', () => {
    const b = '0 BLOCK 2 B 10 1 20 0 0 LINE 8 0 62 0 10 1 20 0 11 2 21 0 0 ENDBLK';
    const r = readDxf(file('0 INSERT 8 X 62 3 2 b 10 10 20 10 41 2 42 2 50 90', b)), e = expand(r.doc.list()[0] as never)[0] as unknown as LineS & { layer: string; color: number };
    near(e.a, 10, 10); near(e.b, 10, 12); expect(e.layer).toBe('X'); expect(e.color).toBe(3);
  });
  it('báo đối tượng không hỗ trợ, từ chối file hỏng', () => {
    expect(readDxf(file('0 LEADER 8 0 0 LINE 8 0 10 0 20 0 11 1 21 1')).skipped).toEqual({ LEADER: 1 });
    expect(() => readDxf('xin chào\nđây không phải dxf\n')).toThrow();
  });
  it('POLYLINE kiểu cũ và SPLINE', () => {
    const r = readDxf(file('0 POLYLINE 8 0 70 1 0 VERTEX 10 0 20 0 42 1 0 VERTEX 10 5 20 0 0 SEQEND 0 SPLINE 71 2 40 0 40 0 40 0 40 1 40 1 40 1 10 0 20 0 10 1 20 2 10 2 20 0')).doc.list();
    expect((r[0] as unknown as PolyS).v[0].b).toBe(1); expect(r[1]).toMatchObject({ type: 'spline', deg: 2, closed: false }); near(curveAt(r[1], 0.5), 1, 1); expect(dist(curveAt(r[1], 1), pt(2, 0))).toBeLessThan(1e-9);
  });
  it('bỏ định dạng MTEXT', () => expect(plainMtext('{\\fArial|b0;\\H2.5;Bu l\\U+00F4ng}\\PM12 \\S1/2; %%c20')).toBe('Bu lông\nM12 1/2 Ø20'));
});
