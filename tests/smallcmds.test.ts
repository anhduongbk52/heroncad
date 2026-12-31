import { describe, expect, it } from 'vitest';
import { Pt, dist, primAt, pt } from '../src/core/geom';
import { Entity, InsertS, PolyS, Shape, SplineS, bbox, curveLen, line, nearest, poly, prims } from '../src/core/entities';
import { expand, makeAtts, tagsOf } from '../src/core/blocks';
import { misspelt, suggest, suspect } from '../src/core/spell';
import { fitSpline } from '../src/core/spline';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { readDxf, writeDxf } from '../src/core/dxf';
import { compare, wild } from '../src/core/setup';
import { toPaper } from '../src/core/vport';

const setup = () => { const doc = new Doc(), h = new Runner(doc), log: string[] = []; h.register(COMMANDS); h.log = s => { log.push(s); }; const add = (s: Shape) => { const id = doc.add(s); doc.commit(); return id; }, run = (c: string, ...a: (string | Pt)[]) => { h.start(c); for (const x of a) if (typeof x === 'string') h.submit(x); else h.point(x); }; return { doc, h, log, add, run }; };
const xs = (d: Doc) => d.list().flatMap(e => (e.type === 'insert' ? expand(e) : [e])).map(e => { const b = bbox(e); return `${Math.round(b.x0 * 100) / 100},${Math.round(b.y0 * 100) / 100}`; }).sort();

describe('mảng liên kết', () => {
  it('tạo, sửa, đọc ghi DXF, phân rã', () => {
    const { doc, h, add, run } = setup(); h.mem.arrAssoc = 1; h.sel = new Set([add(line(pt(0, 0), pt(5, 5)))]); run('ARRAYRECT', '2', '3', '20', '10'); expect(h.active).toBeNull(); expect(doc.list().length).toBe(1); expect(xs(doc)).toEqual(['0,0', '0,20', '10,0', '10,20', '20,0', '20,20']);
    const d2 = readDxf(writeDxf(doc)).doc, e = d2.list()[0] as InsertS; expect(e.arr).toEqual({ k: 'R', rows: 2, cols: 3, dx: 10, dy: 20 });
    h.doc = d2; h.sel = new Set([d2.list()[0].id]); h.start('ARRAYEDIT'); h.submit('COL'); h.submit('2'); h.submit('S'); h.submit('7'); h.submit('8'); h.submit('X'); expect(h.active).toBeNull(); expect(xs(d2)).toEqual(['0,0', '0,7', '8,0', '8,7']); expect(d2.blocks.length).toBe(2);
    h.undo(); expect(xs(d2).length).toBe(6); h.redo(); h.sel = new Set([d2.list()[0].id]); h.start('EXPLODE'); expect(d2.list().map(e => e.type)).toEqual(['line', 'line', 'line', 'line']);
  });
  it('mảng tròn, giữ hướng; dán sang bản vẽ khác không lẫn khối ẩn danh', () => {
    const { doc, h, add, run } = setup(); h.mem.arrAssoc = 1; h.sel = new Set([add({ type: 'circle', c: pt(10, 0), r: 1 })]); run('ARRAYPOLAR', pt(0, 0), '4', '360', 'N'); expect(xs(doc)).toEqual(['-1,-11', '-1,9', '-11,-1', '9,-1']);
    const b = setup(); b.h.mem.arrAssoc = 1; b.h.sel = new Set([b.add(line(pt(0, 0), pt(1, 1)))]); b.run('ARRAYRECT', '1', '2', '5'); const was = xs(b.doc); b.doc.add(doc.list()[0] as Shape); expect(xs(b.doc)).toEqual([...was, ...xs(doc)].sort());
  });
});

describe('SPLINEDIT', () => {
  const s0 = fitSpline([pt(0, 0), pt(10, 8), pt(20, 0), pt(30, 6)])!;
  it('thêm điểm điều khiển, nâng bậc: hình không đổi', () => {
    for (const steps of [['E', 'A', pt(8, 7), 'X', 'X'], ['E', 'E', '5', 'X', 'X']] as (string | Pt)[][]) { const { doc, h, add } = setup(), id = add(s0); h.sel = new Set([id]); h.start('SPLINEDIT'); for (const x of steps) if (typeof x === 'string') h.submit(x); else h.point(x); expect(h.active).toBeNull(); const e = doc.get(id) as Entity & SplineS; expect(e.c.length).toBeGreaterThan(s0.c.length); for (const p of prims(s0)) for (const t of [0.2, 0.7]) expect(nearest(e, primAt(p, t))!.d).toBeLessThan(1e-6); }
  });
  it('đóng, mở, nối cung, đổi thành đa tuyến, điểm đi qua', () => {
    const { doc, h, add } = setup(), id = add(s0), end = pt(30, 6), go = (...a: (string | Pt)[]) => { h.sel = new Set([id]); h.start('SPLINEDIT'); for (const x of a) if (typeof x === 'string') h.submit(x); else h.point(x); }, get = () => doc.get(id) as Entity & SplineS;
    go('C', 'X'); expect(get().closed).toBe(true); go('O', 'X'); expect(get().closed).toBe(false); expect(get().fit!.length).toBe(4);
    go('F', 'A', pt(25, 1), 'M', pt(0, 0), pt(-5, 0), 'D', pt(10, 8), 'X', 'X'); expect(h.active).toBeNull(); expect(get().fit).toEqual([pt(-5, 0), pt(20, 0), pt(25, 1), pt(30, 6)]);
    const arc = add({ type: 'arc', c: pt(30, 16), r: 10, a0: -Math.PI / 2, a1: Math.PI / 2 }), l = curveLen(get()); void end; h.sel = new Set([id]); h.start('SPLINEDIT'); h.submit('J'); h.sel = new Set([arc]); h.submit(''); h.submit('X'); expect(doc.get(arc)).toBeUndefined(); expect(curveLen(get())).toBeCloseTo(l + Math.PI * 10, 3);
    go('P', '10'); expect(doc.get(id)!.type).toBe('poly'); expect(curveLen(doc.get(id)!)).toBeCloseTo(l + Math.PI * 10, 0);
  });
});

describe('nét đôi', () => {
  const two = (tool: string, a: Pt, b: Pt, down = -50) => { const { doc, h, run } = setup(); run('MLINE', 'S', '10', 'J', 'Z', pt(-50, 0), pt(50, 0), ''); run('MLINE', pt(0, down), pt(0, 50), ''); expect(doc.list().length).toBe(4); const at = (p: Pt) => doc.list().reduce((x, e) => (nearest(e, p)!.d < nearest(x, p)!.d ? e : x)); h.start('MLEDIT'); h.submit(tool); h.pick(at(a).id, a); h.pick(at(b).id, b); h.submit(''); return { doc, has: (p: Pt) => doc.list().some(e => nearest(e, p)!.d < 1e-6) }; };
  it('giao kín, giao hở', () => {
    const a = two('CC', pt(-30, 5), pt(5, 30)); expect([a.has(pt(0, 5)), a.has(pt(0, -5)), a.has(pt(5, 0)), a.has(pt(-5, 0)), a.has(pt(-30, -5))]).toEqual([false, false, true, true, true]);
    const b = two('OC', pt(-30, 5), pt(5, 30)); expect([b.has(pt(0, 5)), b.has(pt(5, 0)), b.has(pt(5, 6)), b.has(pt(6, 5))]).toEqual([false, false, true, true]);
  });
  it('chữ T, góc', () => {
    const a = two('OT', pt(5, 30), pt(-30, 5)); expect([a.has(pt(5, 6)), a.has(pt(5, 0)), a.has(pt(5, -20)), a.has(pt(0, 5)), a.has(pt(0, -5))]).toEqual([true, false, false, false, true]);
    const b = two('CJ', pt(-30, 5), pt(5, 30)); expect([b.has(pt(4, -5)), b.has(pt(5, -4)), b.has(pt(6, -5)), b.has(pt(-6, 5)), b.has(pt(-4, 5)), b.has(pt(-5, 6)), b.has(pt(-5, 4)), b.has(pt(0, -20))]).toEqual([true, true, false, true, false, true, false, false]);
  });
  it('MLSTYLE: tạo kiểu, vẽ ba nét, kiểu còn trong DXF', () => {
    const { doc, h, run } = setup(); h.start('MLSTYLE'); for (const s of ['N', 'TUONG', '0.5', '1', '', '0', '3', '', '-0.5', '', '', '', 'B']) h.submit(s); expect(h.active).toBeNull(); expect(doc.mlStyles[0].els).toEqual([{ o: 0.5, color: 1 }, { o: 0, color: 3 }, { o: -0.5 }]);
    run('MLINE', 'S', '20', 'J', 'Z', pt(0, 0), pt(100, 0), ''); expect(doc.list().map(e => e.type)).toEqual(['poly', 'poly', 'poly', 'line', 'line']); expect(doc.list()[0].color).toBe(1); const d = readDxf(writeDxf(doc)).doc; expect(d.mlStyles).toEqual(doc.mlStyles); expect(d.mlCur).toBe('TUONG');
  });
  it('đọc MLINE của phần mềm khác', () => {
    const v = (x: number, y: number) => `11\n${x}\n21\n${y}\n31\n0\n12\n1\n22\n0\n32\n0\n13\n0\n23\n1\n33\n0\n74\n2\n41\n5\n41\n0\n75\n0\n74\n2\n41\n-5\n41\n0\n75\n0\n`, r = readDxf(`0\nSECTION\n2\nENTITIES\n0\nMLINE\n5\nA1\n8\n0\n100\nAcDbMline\n2\nSTANDARD\n40\n10\n70\n1\n71\n1\n72\n2\n73\n2\n10\n0\n20\n0\n30\n0\n${v(0, 0)}${v(100, 0)}0\nENDSEC\n0\nEOF\n`);
    expect(r.doc.list().map(e => (e as PolyS).v.map(p => [p.x, p.y]))).toEqual([[[0, 5], [100, 5]], [[0, -5], [100, -5]]]); expect(r.doc.groups.length).toBe(1);
  });
});

describe('thiết lập, layer, khung nhìn', () => {
  it('UNITS, LIMITS', () => {
    const { doc, h, run, log } = setup(); run('UNITS', 'M', '2', '1'); expect(doc.units).toBe(6); const d = readDxf(writeDxf(doc)).doc; expect([d.units, d.digits('LUPREC'), d.digits('AUPREC')]).toEqual([6, 2, 1]);
    run('LIMITS', pt(0, 0), pt(100, 50)); run('LIMITS', 'ON'); h.start('LINE'); h.point(pt(200, 0)); expect(log.at(-1)).toMatch(/LIMITS/); h.point(pt(10, 10)); h.point(pt(20, 20)); h.submit(''); expect(doc.list().length).toBe(1); h.undo(); h.undo(); h.undo(); h.undo(); expect(doc.units).toBe(4);
  });
  it('LAYWALK trả lại như cũ, giữ khi gõ K; LAYTRANS', () => {
    const { doc, h } = setup(); for (const n of ['A1', 'A2', 'B']) { doc.addLayer({ name: n, color: 1, ltype: 'CONTINUOUS', lw: -3, visible: n !== 'B', locked: false }); doc.add(line(pt(0, 0), pt(1, 1)), { layer: n }); } doc.commit(); const vis = () => doc.layers.filter(l => l.visible).map(l => l.name);
    h.start('LAYWALK'); h.submit('B'); expect(vis()).toEqual(['B']); h.submit('A*'); expect(vis()).toEqual(['A1', 'A2']); h.submit(''); expect(vis()).toEqual(['0', 'A1', 'A2']); h.start('LAYWALK'); h.submit('B'); h.submit('K'); expect(vis()).toEqual(['B']);
    h.start('LAYTRANS'); h.submit('A*'); h.submit('B'); h.submit(''); expect(doc.layers.map(l => l.name)).toEqual(['0', 'B']); expect(doc.list().every(e => e.layer === 'B')).toBe(true); expect(wild('a?,x*')('A1')).toBe(true);
  });
  it('LAYTRANS theo bản vẽ mẫu và PSETUPIN', () => {
    const { doc, h } = setup(); doc.addLayer({ name: 'CU', color: 1, ltype: 'CONTINUOUS', lw: -3, visible: true, locked: false }); doc.add(line(pt(0, 0), pt(1, 1)), { layer: 'CU' }); doc.commit(); const src = new Doc(); src.addLayer({ name: 'Moi', color: 5, ltype: 'HIDDEN', lw: 50, visible: true, locked: false }); src.updateLayout(1, { w: 841, h: 594 }); let cb: ((d: Doc, n: string) => void) | null = null; h.io = { other: f => { cb = f; }, show() {} };
    h.start('LAYTRANS'); h.submit('F'); cb!(src, 'mau.dxf'); h.submit('CU'); h.submit('moi'); h.submit(''); expect(doc.list()[0].layer).toBe('Moi'); expect(doc.layer('Moi')).toMatchObject({ color: 5, ltype: 'HIDDEN', lw: 50 });
    h.start('PSETUPIN'); cb!(src, 'mau.dxf'); h.submit(''); h.submit('A'); expect(doc.layouts[0]).toMatchObject({ name: 'Layout1', w: 841, h: 594 });
  });
  it('VPCLIP, ALIGNSPACE', () => {
    const { doc, h, run } = setup(); doc.add(line(pt(0, 0), pt(100, 0))); h.go(1); const id = doc.viewports()[0]?.id ?? doc.add({ type: 'viewport', c: pt(200, 150), w: 200, h: 100, vc: pt(50, 0), k: 1 }); doc.commit(); const v = () => doc.get(id) as Entity & Extract<Shape, { type: 'viewport' }>;
    run('VPCLIP', 'P', pt(150, 100), pt(250, 100), pt(200, 180), ''); expect(v().clip!.length).toBe(3); const a = toPaper(v(), pt(0, 0)), b = toPaper(v(), pt(100, 0)); run('ALIGNSPACE', a, pt(160, 110), b, pt(240, 110)); expect(h.active).toBeNull(); expect(dist(toPaper(v(), pt(0, 0)), pt(160, 110))).toBeLessThan(1e-6); expect(dist(toPaper(v(), pt(100, 0)), pt(240, 110))).toBeLessThan(1e-6); expect(v().k).toBeCloseTo(0.8, 9);
  });
});

describe('khác', () => {
  it('REGION, SKETCH', () => {
    const { doc, h, add } = setup(), ids = [add(line(pt(0, 0), pt(10, 0))), add(line(pt(10, 0), pt(5, 8))), add(line(pt(5, 8), pt(0, 0))), add({ type: 'circle', c: pt(50, 0), r: 5 })]; h.sel = new Set(ids); h.start('REGION'); expect(doc.list().map(e => e.type === 'poly' && e.closed)).toEqual([true, true]);
    h.start('SKETCH'); h.submit('I'); h.submit('1'); h.point(pt(0, 100)); const r = h.req; if (r?.kind === 'point') for (let i = 1; i <= 20; i++) r.preview!(pt(i * 0.6, 100)); h.point(pt(12, 100)); h.submit(''); const e = doc.list().at(-1) as PolyS; expect(e.type).toBe('poly'); expect(e.v.length).toBeGreaterThan(8); expect(curveLen(e)).toBeCloseTo(12, 9);
  });
  it('COMPARE', () => {
    const { doc, add } = setup(); add(line(pt(0, 0), pt(10, 0))); add({ type: 'circle', c: pt(50, 0), r: 5 }); add({ type: 'text', p: pt(0, 50), h: 3, rot: 0, s: 'A', ha: 0, va: 0 }); const b = readDxf(writeDxf(doc)).doc; expect(compare(doc, b)).toMatchObject({ mine: 0, other: 0, both: 3 });
    b.replace(b.list()[1].id, { type: 'circle', c: pt(50, 0), r: 6 }); b.add(poly([pt(0, 0), pt(1, 1)])); const r = compare(doc, b); expect([r.mine, r.other, r.both]).toEqual([1, 2, 2]); expect(r.doc.list().filter(e => e.layer === 'COMPARE_OTHER_ONLY').length).toBe(2); expect(r.marks.length).toBe(2);
    const id = doc.add(line(pt(0, 9), pt(9, 9)), { color: 1 }); doc.commit(); expect(compare(doc, new Doc()).doc.list().every(e => e.color === undefined)).toBe(true); doc.remove([id]);
  });
});

it('đang chọn sẵn đối tượng khác loại thì SPLINEDIT, ARRAYEDIT vẫn hỏi chọn', () => {
  for (const c of ['SPLINEDIT', 'ARRAYEDIT']) { const { h, add } = setup(); h.sel = new Set([add(line(pt(0, 0), pt(9, 0)))]); h.start(c); expect(h.active).not.toBeNull(); expect(h.req!.kind).toBe('pick'); h.cancel(); }
});
describe('BATTMAN, SPELL', () => {
  const block = () => { const s = setup(), { doc } = s, T = (tag: string, y: number, v: string) => ({ type: 'text', p: pt(0, y), h: 3, rot: 0, s: v, ha: 0, va: 0, tag, prompt: tag, layer: '0', id: y + 2 }) as unknown as Entity;
    doc.defineBlock({ name: 'KT', base: pt(0, 0), ents: [{ type: 'line', a: pt(0, 0), b: pt(9, 0), layer: '0', id: 1 } as unknown as Entity, T('A', 0, 'a0'), T('B', 5, 'b0')] });
    const def = doc.block('KT')!, ins: InsertS = { type: 'insert', def, p: pt(100, 0), sx: 1, sy: 1, rot: 0 }, id = doc.add({ ...ins, att: makeAtts(ins, t => 'x' + t) }); doc.commit(); return { ...s, id }; };
  it('đổi thứ tự, mã, giá trị mặc định; giá trị đã điền còn nguyên', () => {
    const { doc, h, id } = block(), att = () => (doc.get(id) as InsertS).att!.map(a => `${a.tag}=${a.s}`);
    h.sel = new Set([id]); h.start('BATTMAN'); for (const s of ['D', 'A']) h.submit(s); expect(att()).toEqual(['B=xB', 'A=xA']);
    for (const s of ['E', 'A', 'T', 'MA_MOI', 'E', 'MA_MOI', 'V', 'moi', 'R', 'B', 'X']) h.submit(s);
    expect(h.active).toBeNull(); expect(att()).toEqual(['MA_MOI=xA']); expect(tagsOf(doc.block('KT')!).map(t => [t.tag, t.s])).toEqual([['MA_MOI', 'moi']]); expect(doc.block('KT')!.ents.length).toBe(2);
    h.undo(); expect(att()).toEqual(['A=xA', 'B=xB']);
  });
  it('âm tiết tiếng Việt', () => {
    const ok = 'Bản vẽ kỹ thuật máy biến áp, khoảng cách điện giữa các cuộn dây quấn, nghiêng, huỳnh quang, khuếch tán, giếng, gìn giữ, quyển, quốc, thuở, yêu, ruột, gỗ, ngoằn ngoèo, tuýp, thép tấm dày, mặt bích, đường kính, chiều rộng, lỗ, số lượng, tỷ lệ, người vẽ, ý kiến, uống, ướt, xoong, bulông'.split(/[ ,]+/).filter(w => w !== 'bulông');
    expect(ok.filter(suspect)).toEqual([]); expect(['kỷ', 'nghành', 'đuờng', 'thếp', 'kỉch', 'cẹnh', 'thuậtt', 'gế', 'ngiêng', 'bulông'].filter(suspect)).toEqual(['nghành', 'đuờng', 'kỉch', 'cẹnh', 'thuậtt', 'gế', 'ngiêng']);
    expect(suggest('đuờng')).toContain('đường'); expect(misspelt('%%c20 Đuờng kính M12đ')).toEqual([{ w: 'Đuờng', i: 6 }]);
  });
  it('SPELL sửa chữ, sửa mọi chỗ giống nhau', () => {
    const { doc, h, add } = setup(), t = (s: string, y: number) => add({ type: 'text', p: pt(0, y), h: 3, rot: 0, s, ha: 0, va: 0 }), a = t('Đuờng kính', 0), b = t('ĐUờng', 9), c = t('Đuờng hàn', 20), d = t('Drawing 01', 30); h.start('SPELL'); h.submit('Đường'); h.submit('0'); expect(h.active).toBeNull();
    expect([a, b, c, d].map(i => (doc.get(i) as { s?: string }).s)).toEqual(['Đường kính', 'ĐUờng', 'Đuờng hàn', 'Drawing 01']); h.start('SPELL'); h.submit('*'); h.submit('Đường'); expect((doc.get(c) as { s?: string }).s).toBe('Đường hàn');
  });
});
