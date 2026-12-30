import { describe, expect, it } from 'vitest';
import { pt, primLen } from '../src/core/geom';
import { DimS, Entity, HatchS, InsertS, Shape, TextS, curveLen, dimValue, line, prims } from '../src/core/entities';
import { rect } from '../src/core/ask';
import { Doc, mkLayer } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { plot } from '../src/core/plot';
import { codeOf, coded, editOf, layout, retyped, runsOf, swapped } from '../src/core/mtext';
import { mkHatch, restyle } from '../src/core/hatch';
import { expand, makeAtts, topOn } from '../src/core/blocks';
import { rotation, scaling, transform } from '../src/core/ops';
import { build } from '../src/core/mesh';
import { findSnap } from '../src/core/snap';
import { readDxf, writeDxf } from '../src/core/dxf';

const run = (d = new Doc()) => { const h = new Runner(d), errs: string[] = []; h.register(COMMANDS); h.log = (s, e) => { if (e) errs.push(s); };
  return Object.assign(h, { errs, go: (...s: string[]) => s.forEach(x => { if (x.startsWith('sel:')) { h.sel.add(+x.slice(4)); h.submit(''); } else h.submit(x); }) }); };
const svg = (d: Doc) => plot(d, { paper: 'A4', landscape: true, margin: 10, window: null, scale: null, mono: false })!.svg;
const text = (s: string): TextS => ({ type: 'text', p: pt(0, 0), h: 5, rot: 0, ha: 0, va: 0, ...coded(s) });
const look = (s: string) => layout(text(s))[0].runs.map(r => [r.s, `${r.u ? 'u' : ''}${r.o ? 'o' : ''}${r.k ? 'k' : ''}`]);

describe('mã %% trong TEXT, theo số đo AutoCAD', () => {
  it.each([['A%%%B', 'A%B'], ['A%%%%B', 'A%%B'], ['A%%%%%B', 'A%B'], ['A%%%%%%B', 'A%%B'], ['A%%B', 'AB'], ['A%%xB', 'AxB'], ['A%%', 'A'], ['A%', 'A%'], ['5%%%%c', '5%%c'], ['A%%%dB', 'A%dB'], ['50% 100%% A', '50% 100 A'],
    ['%%65B %%0650', 'AB A0'], ['%%065%%066 x', 'AB x'], ['%%nA', 'nA'], ['20%%d %%P1 %%c5', '20° ±1 Ø5'], ['%%uAB%%u%%oC', 'ABC']])('%s ra %s', (raw, s) => { expect(coded(raw).s).toBe(s); expect(codeOf(coded(raw))).toBe(raw); });
  it('gạch dưới, gạch trên, gạch ngang chồng nhau, không cần tắt ở cuối', () => {
    expect(look('%%u%%oAB%%uC')).toEqual([['AB', 'uo'], ['C', 'o']]); expect(look('%%UAB')).toEqual([['AB', 'u']]); expect(look('%%kA%%uB%%kC%%u')).toEqual([['A', 'k'], ['B', 'uk'], ['C', 'u']]); expect(look('%%u')).toEqual([['', '']]);
  });
  it('MTEXT chỉ đổi ba ký hiệu', () => {
    const m = (s: string) => runsOf(s, 5).map(l => l.map(r => r.s).join('')).join('\n');
    for (const [a, b] of [['%%c5 %%d %%P1', 'Ø5 ° ±1'], ['%%065 %%%d', '%%065 %°'], ['5%%%%c %%%', '5%%Ø %%%'], ['%%nA %%oB %%uC %%kD', '%%nA %%oB %%uC %%kD']]) expect(m(a)).toBe(b);
  });
  it('mở rồi lưu còn nguyên mã, ở cả chữ, thuộc tính và định nghĩa thuộc tính', () => {
    const d = new Doc(); for (const s of ['%%uGạch%%u 5%%d', '100%% A', '%%065']) d.add(text(s));
    d.defineBlock({ name: 'K', base: pt(0, 0), ents: [{ ...text('%%oMẫu'), tag: 'T', prompt: 'Hỏi', layer: '0', id: 1 } as Entity] });
    d.add({ type: 'insert', def: d.block('K')!, p: pt(0, 0), sx: 1, sy: 1, rot: 0, att: [{ ...text('%%uGiá trị'), tag: 'T', layer: '0' }] } as unknown as Shape);
    const r = readDxf(writeDxf(d)).doc, l = r.list(); expect(l.slice(0, 3).map(e => codeOf(e as TextS))).toEqual(['%%uGạch%%u 5%%d', '100%% A', '%%065']); expect((l[0] as TextS).s).toBe('Gạch 5°');
    const i = l[3] as unknown as InsertS; expect(i.att![0]).toMatchObject({ s: 'Giá trị', pc: '%%uGiá trị' }); expect(i.def.ents[0]).toMatchObject({ s: 'Mẫu', pc: '%%oMẫu' }); expect(expand(i).map(e => layout(e as TextS)[0].runs[0].u)).toEqual([true]);
  });
  it('sửa chữ: ô sửa hiện mã khi có gạch, dấu %% thật không bị đọc thành mã', () => {
    expect(editOf(text('%%uA%%u B'))).toBe('%%uA%%u B'); expect(editOf(text('20%%d'))).toBe('20°'); const t = text('20%%d'); expect(retyped(t, '20°')).toBe(t);
    expect(retyped(t, '%%c30')).toMatchObject({ s: 'Ø30', pc: '%%c30' }); const p = { ...text(''), s: 'A%%uB' }; expect(coded(codeOf(p)).s).toBe('A%%uB'); expect(editOf(p)).toBe(codeOf(p));
    expect(swapped(text('%%uCŨ%%u x'), s => s.replace('CŨ', 'MỚI'))).toMatchObject({ s: 'MỚI x', pc: '%%uMỚI%%u x' });
    const h = run(); h.go('TEXT', '0,0', '5', '0', '%%uAB%%u %%c9'); expect(h.doc.list()[0]).toMatchObject({ s: 'AB Ø9', pc: '%%uAB%%u %%c9' }); h.go('FIND', 'AB', 'CD'); expect(h.doc.list()[0]).toMatchObject({ s: 'CD Ø9', pc: '%%uCD%%u %%c9' });
  });
});

const GRAD = { name: 'LINEAR', ang: 0, shift: 0, tint: 0, cols: [{ v: 0, aci: 1, rgb: 0xff0000 }, { v: 1, aci: 5, rgb: 0x0000ff }] };
const shade = (g = GRAD): HatchS => ({ ...mkHatch([rect(pt(0, 0), pt(20, 10)).v], 'SOLID', 1, 0), grad: g });
describe('hatch chuyển màu', () => {
  it('còn đủ khi lưu, chép, co giãn, xoay, nằm trong khối và phá khối', () => {
    const h = run(), d = h.doc; d.add(shade()); d.defineBlock({ name: 'G', base: pt(0, 0), ents: [{ ...shade({ ...GRAD, name: 'SPHERICAL', ang: 1 }), layer: '0', id: 1 } as Entity] }); d.add({ type: 'insert', def: d.block('G')!, p: pt(50, 0), sx: 1, sy: 1, rot: Math.PI / 2 });
    const f = readDxf(writeDxf(d)), l = f.doc.list(); expect((l[0] as HatchS).grad).toEqual(GRAD); expect((f.doc.block('G')!.ents[0] as HatchS).grad).toMatchObject({ name: 'SPHERICAL', ang: 1 }); expect(Object.keys(f.converted).join()).toMatch(/SPHERICAL/);
    h.go('X', 'sel:2'); expect((d.list().at(-1) as HatchS).grad!.ang).toBeCloseTo(1 + Math.PI / 2); h.sel.clear(); h.go('CO', 'sel:1', '0,0', '100,0', ''); expect((d.list().at(-1) as HatchS).grad).toEqual(GRAD); expect(h.errs).toEqual([]);
    const a = (m: Parameters<typeof transform>[1]) => (transform(shade({ ...GRAD, ang: Math.PI / 4 }), m) as HatchS).grad!.ang; expect(a(rotation(pt(3, 4), 1))).toBeCloseTo(Math.PI / 4 + 1); expect(a(scaling(pt(0, 0), 5, 5))).toBeCloseTo(Math.PI / 4); expect(a(scaling(pt(0, 0), -1, 1))).toBeCloseTo(Math.PI * 0.75);
  });
  it('in ra dải màu; đổi mẫu khác thì hết chuyển màu', () => {
    const d = new Doc(); d.add(shade()); const s = svg(d); expect(s).toMatch(/<linearGradient[^>]*>.*#ff0000.*#0000ff/); expect(s).toMatch(/fill="url\(#g\d+\)"/);
    expect(restyle(shade(), 'ANSI31', 1, 0).grad).toBeUndefined(); expect(restyle(shade(), 'SOLID', 1, 1).grad!.ang).toBe(1);
  });
});

describe('khối nằm trên layer tắt hoặc đóng băng', () => {
  const make = (p: object) => {
    const h = run(), d = h.doc; for (const n of ['T', 'B', 'ON']) d.addLayer(mkLayer(n));
    const c = (x: number, layer: string, id: number) => ({ ...line(pt(x, 0), pt(x, 10)), layer, id }) as Entity;
    d.defineBlock({ name: 'BL', base: pt(0, 0), ents: [c(0, '0', 1), c(5, 'B', 2)] }); const ins = (y: number, layer: string, id: number) => ({ type: 'insert', def: d.block('BL')!, p: pt(0, y), sx: 1, sy: 1, rot: 0, layer, id }) as Entity;
    d.defineBlock({ name: 'NG', base: pt(0, 0), ents: [ins(0, '0', 1), ins(20, 'ON', 2)] }); d.add({ type: 'insert', def: d.block('NG')!, p: pt(0, 0), sx: 1, sy: 1, rot: 0 }, { layer: 'T' }); d.updateLayer('T', p); return h;
  };
  /** Vị trí (x, y) các nét đang hiện, và số nét in ra. */
  const seen = (d: Doc) => d.visible().flatMap(e => expand(d.face(e) as Entity & InsertS)).map(e => { const l = e as unknown as { a: { x: number; y: number } }; return `${l.a.x},${l.a.y}`; }).sort(), inked = (d: Doc) => (svg(d).match(/<path d="M[^"]*" stroke=/g) ?? []).length;
  it('tắt: chỉ ẩn hình layer 0 theo khối; đóng băng: ẩn hết', () => {
    const on = make({}).doc; expect(seen(on)).toEqual(['0,0', '0,20', '5,0', '5,20']); expect(inked(on)).toBe(4);
    const off = make({ visible: false }).doc; expect(seen(off)).toEqual(['0,20', '5,0', '5,20']); expect(inked(off)).toBe(3);
    const f = make({ frozen: true }).doc; expect(seen(f)).toEqual([]); f.add(line(pt(0, 0), pt(9, 9))); expect(inked(f)).toBe(1);
    off.updateLayer('ON', { frozen: true }); expect(seen(off)).toEqual(['5,0']); off.updateLayer('B', { visible: false }); expect(seen(off)).toEqual([]); expect(topOn(off.list()[0], off.vis())).toBe(false);
  });
  it('chọn và bắt điểm chỉ dính phần đang hiện', () => {
    const h = make({ visible: false }), d = h.doc; expect(h.hit(pt(5, 5), 1)?.id).toBe(1); expect(h.hit(pt(0, 5), 1)).toBeNull(); expect(h.hit(pt(0, 25), 1)?.id).toBe(1);
    const snap = (x: number, y: number) => findSnap(d.near({ x0: x, y0: y, x1: x, y1: y }, 1).map(d.face), pt(x, y), 1, new Set(['end'])); expect(snap(5, 10)?.p).toMatchObject(pt(5, 10)); expect(snap(0, 10)).toBeNull();
  });
});

describe('DIMANGULAR', () => {
  it('Enter ở câu đầu là chỉ đỉnh; đỉnh giữa hai điểm thẳng hàng ra 180 độ', () => {
    const h = run(); h.go('DAN', '', '15,0', '5,0', '25,0', '15,8'); const e = h.doc.list()[0] as unknown as DimS; expect(dimValue(e)).toBeCloseTo(180); expect(h.errs).toEqual([]);
    expect(writeDxf(h.doc)).toMatch(/\r\n42\r\n3\.14159/);
  });
});

describe('đối tượng ẩn (mã 60)', () => {
  const rec = (...c: (string | number)[]) => c.join('\n') + '\n';
  const ln = (x: number, hid = false) => rec(0, 'LINE', 100, 'AcDbEntity', 8, 0, ...(hid ? [60, 1] : []), 100, 'AcDbLine', 10, x, 20, 0, 11, x, 21, 10);
  const att = (tag: string, s: string, hid: boolean) => rec(0, 'ATTRIB', 100, 'AcDbEntity', 8, 0, ...(hid ? [60, 1] : []), 100, 'AcDbText', 10, 5, 20, 5, 40, 2, 1, s, 100, 'AcDbAttribute', 2, tag, 70, 0);
  const src = rec(0, 'SECTION', 2, 'BLOCKS', 0, 'BLOCK', 2, 'B', 70, 0, 10, 0, 20, 0) + ln(1) + ln(500, true) + rec(0, 'ENDBLK', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES') + ln(20) + ln(900, true)
    + rec(0, 'INSERT', 100, 'AcDbEntity', 8, 0, 66, 1, 100, 'AcDbBlockReference', 2, 'B', 10, 0, 20, 0) + att('T', 'ANGIAU', true) + att('U', 'HIENRA', false) + rec(0, 'SEQEND', 0, 'ENDSEC', 0, 'EOF');
  const open = () => readDxf(src);
  const ins = (d: Doc) => d.list().find(e => e.type === 'insert') as Entity & InsertS;
  it('giữ qua lưu và mở lại, không báo bỏ qua', () => {
    const { doc, skipped } = open(); expect(Object.keys(skipped)).toEqual([]);
    for (const d of [doc, readDxf(writeDxf(doc)).doc]) {
      expect(d.list().map(e => !!e.inv)).toEqual([false, true, false]); expect(d.block('B')!.ents.map(e => !!e.inv)).toEqual([false, true]);
      expect(ins(d).att!.map(a => [a.tag, a.s, !!a.inv, !!a.hid])).toEqual([['T', 'ANGIAU', true, false], ['U', 'HIENRA', false, false]]);
    }
  });
  it('không vẽ, không chọn được, không bắt điểm, không tính khung bao', () => {
    const { doc } = open(), hid = doc.list().find(e => e.inv)!, h = run(doc);
    expect(doc.visible().length).toBe(2); expect(doc.isEditable(hid)).toBe(false); expect(topOn(hid, doc.vis())).toBe(false);
    expect(expand(ins(doc)).map(e => (e.type === 'text' ? e.s : e.type))).toEqual(['line', 'HIENRA']);
    expect(build(doc.slots(), 0, 9, () => 0).mesh.box.x1).toBeLessThan(100); expect(svg(doc)).not.toContain('ANGIAU');
    expect(doc.near({ x0: 890, y0: -5, x1: 910, y1: 15 })).toEqual([]);
    h.go('ERASE', 'ALL', ''); expect(doc.list().map(e => !!e.inv)).toEqual([true]);
  });
  it('sửa giá trị thuộc tính, đổi hình, phá khối đều không làm hiện ra', () => {
    const { doc } = open(), i = ins(doc); expect(makeAtts({ ...i, def: { ...i.def, ents: [{ ...text('x'), tag: 'T', layer: '0', id: 9 }] } }, () => 'MOI')![0]).toMatchObject({ s: 'MOI', inv: true });
    const h = run(doc); h.go('EXPLODE', `sel:${i.id}`); expect(doc.list().filter(e => e.inv).length).toBe(2); expect(doc.list().some(e => e.type === 'text' && e.s === 'ANGIAU')).toBe(false);
  });
});

describe('chiều dài elip', () => {
  const el = (a: number, b: number, a0 = 0, a1 = 2 * Math.PI): Shape => ({ type: 'ellipse', c: pt(3, 4), mj: pt(a * 0.6, a * 0.8), ratio: b / a, a0, a1 });
  it.each([[10, 4, 46.02623], [10, 1, 40.63974], [5, 5, 10 * Math.PI]])('trục %d và %d', (a, b, l) => { expect(curveLen(el(a, b))).toBeCloseTo(l, 4); });
  it('cung elip khớp tích phân số, kể cả elip rất dẹt', () => {
    for (const b of [4, 1, 0.1, 0.001]) for (const [a0, a1] of [[0.3, 1.1], [1, 4], [5, 7.5], [2.9, 3.3]]) {
      let l = 0; const n = 200000; for (let i = 0; i < n; i++) { const t = a0 + ((a1 - a0) * (i + 0.5)) / n; l += Math.hypot(10 * Math.sin(t), b * Math.cos(t)); }
      expect(primLen(prims(el(10, b, a0, a1 % (2 * Math.PI)))[0])).toBeCloseTo((l * (a1 - a0)) / n, 4);
    }
  });
});
