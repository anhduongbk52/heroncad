/** Số đo lấy từ AutoCAD 2027: cùng lệnh, cùng điểm gõ thì phải ra cùng hình. */
import { describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { Scr } from '../src/core/scr';
import { readDxf, writeDxf } from '../src/core/dxf';
import { type DimS, type Entity, type LineS, type PolyS, type TextS, type HatchS, type Shape, type SplineS, curveLen, dimGeo, dimValue, line, prims } from '../src/core/entities';
import { mkHatch } from '../src/core/hatch';
import { restAt } from '../src/core/dimgeo';
import { tolDef } from '../src/core/tol';
import { cornerPair } from '../src/core/corners';
import { offsets } from '../src/core/offset';
import { sideOf } from '../src/core/ops';
import { cvSpline } from '../src/core/spline';
import { type Pt, dist, primAt, primNearest, pt } from '../src/core/geom';

/** Mỗi dòng là một lệnh, | thay cho Enter. */
const run = (...ls: string[]) => play(new Doc(), ...ls);
function play(d: Doc, ...ls: string[]): Doc {
  const h = new Runner(d); h.register(COMMANDS); h.view.box = () => ({ x0: -60, y0: -60, x1: 160, y1: 120 });
  for (const l of ls) { const s = new Scr(h, l.split('|').join('\n') + '\n'); s.begin(); for (;;) { const r = s.step(); if (r.at === 'end') break; if (r.at === 'stop') throw new Error(`${l}: ${r.why}`); if (r.at === 'act') r.go(); } if (h.active) h.cancel(); }
  return d;
}
const last = <T>(d: Doc) => d.list().at(-1) as Entity & T;
const near = (p: Pt, x: number, y: number, t = 0.05) => { expect(Math.abs(p.x - x), `${p.x},${p.y}`).toBeLessThan(t); expect(Math.abs(p.y - y), `${p.x},${p.y}`).toBeLessThan(t); };
const again = (d: Doc) => { const r = readDxf(writeDxf(d)); expect(r.skipped).toEqual({}); expect(r.converted).toEqual({}); return r.doc; };
const dims = (d: Doc) => d.list().filter((e): e is Entity & DimS => e.type === 'dim');

describe('hệ trục người dùng đang xoay', () => {
  it.each([[1, 17.321, 10], [2, 34.641, 20]])('khối ghi theo trục đang dùng, chèn tỷ lệ X %s', (k, x, y) => { near(last<LineS>(run('UCS|Z|30', 'LINE|0,0|20,0|', '-BLOCK|B|0,0|L|', `-INSERT|B|0,0|${k}|1|0`, 'EXPLODE|L|')).b, x, y); });
  it('khối tạo trong hệ xoay, chèn ở World thì nằm ngang', () => { near(last<LineS>(run('UCS|Z|30', 'LINE|0,0|20,0|', '-BLOCK|B|0,0|L|', 'UCS|W', '-INSERT|B|0,0|1|1|0', 'EXPLODE|L|')).b, 20, 0); });
  it('lệnh BLOCK thay hình bằng khối đúng chỗ cũ', () => {
    const d = run('UCS|Z|30', 'LINE|5,0|20,0|'), h = new Runner(d); h.register(COMMANDS); h.start('BLOCK'); h.submit('K'); h.sel.add(d.list()[0].id); h.submit(''); h.submit('5,0');
    const e = d.list()[0]; expect(e).toMatchObject({ type: 'insert' }); if (e.type === 'insert') { expect(e.rot).toBeCloseTo(Math.PI / 6); const l = e.def.ents[0] as LineS; expect(l.b.y - l.a.y).toBeCloseTo(0); expect(l.b.x - l.a.x).toBeCloseTo(15); }
  });
  it.each([
    ['30', 'DIMLINEAR|0,0|0,40|20,10', 5.674, 26.37, 120], ['120', 'DIMLINEAR|0,0|40,0|10,20', -28.967, 6.37, 120], ['180', 'DIMLINEAR|0,0|40,0|10,20', -20, -21.901, 180],
    ['90', 'DIMLINEAR|0,0|0,40|20,10', -20, 18.099, 180], ['120', 'DIMALIGNED|0,0|40,10|10,20', -27.903, 1.697, 134.036], ['120', 'DIMANGULAR||0,0|40,0|20,40|40,30', -45.706, 24.592, 61.717],
  ])('chữ kích thước đọc theo trục đang dùng: %s %s', (u, l, x, y, r) => {
    const d = run(`UCS|Z|${u}`, l); for (const e of [last<DimS>(d), dims(again(d))[0]]) { const g = dimGeo(e); near(g.at, x, y); expect((g.text.rot * 180) / Math.PI).toBeCloseTo(r, 1); }
  });
  it('xoay kích thước thì chữ vẫn theo phương ngang cũ, đưa vào khối thì theo khối', () => {
    near(dimGeo(last<DimS>(run('UCS|Z|30', 'DIMLINEAR|0,0|40,0|20,10', 'UCS|W', 'ROTATE|L||0,0|100'))).at, -19.06, 10.115);
    near(dimGeo(last<DimS>(run('UCS|Z|120', 'DIMLINEAR|0,0|40,0|20,10', '-BLOCK|K|0,0|L|', 'UCS|W', '-INSERT|K|0,0|1|1|0', 'EXPLODE|L|'))).at, 20, 11.901);
    near(dimGeo(last<DimS>(run('UCS|Z|120', 'DIMLINEAR|0,0|40,0|20,10', '-BLOCK|K|0,0|L|', '-INSERT|K|0,0|1|1|0', 'EXPLODE|L|'))).at, -17.014, 13.271);
  });
  it('kích thước tọa độ qua DXF', () => { const d = run('UCS|10,20|', 'UCS|Z|30', 'DIMORDINATE|20,30|20,60'); for (const e of [last<DimS>(d), dims(again(d))[0]]) near(dimGeo(e).at, -5.543, 83.118, 0.1); });
});

describe('kích thước', () => {
  it.each([['60,0', '80,20', 0], ['60,0', '200,3', 0], ['60,0', '-50,10', 0], ['0,60', '20,80', 90], ['0,60', '3,200', 90], ['0,60', '10,-50', 90], ['60,30', '70,35', 0], ['60,30', '-20,-10', 0], ['60,30', '100,31', 0], ['60,30', '80,10', 90], ['60,30', '30,50', 0]])('hướng DIMLINEAR 0,0 tới %s, đặt ở %s', (b, q, r) => {
    expect((last<DimS>(run(`DIMLINEAR|0,0|${b}|${q}`)).rot * 180) / Math.PI).toBeCloseTo(r);
  });
  it('kéo giãn kích thước xiên cho cùng kết quả trước và sau khi lưu', () => {
    const go = (d: Doc) => dimGeo(dims(play(d, 'STRETCH|C|65,35|55,25||0,0|20,-30'))[0]).def;
    const d = run('DIMALIGNED|0,0|60,30|20,40'), d2 = again(d); near(dims(d)[0].p3, 48, 54); const a = go(d), b = go(d2); near(a, 80, 54); near(b, 80, 54);
  });
  const exts = (d: Doc) => { const g = dimGeo(dims(d)[0]); return g.segs.slice(0, g.ne).flatMap(s => s.flatMap(p => [p.x, p.y])).map(v => Math.round(v * 10) / 10 + 0); };
  it.each([['60,25', []], ['100,40', [80.6, 0, 109, 0, 50.4, 50.4, 77, 77]], ['-30,-10', [-0.6, 0, -32.9, 0, -0.4, -0.4, -23.2, -23.2]], ['5,50', [-0.6, 0, -51.5, 0]]])('đường gióng của góc giữa hai đường, đặt ở %s', (q, want) => {
    const d = run('LINE|20,0|80,0|', 'LINE|15,15|50,50|', `DIMANGULAR|40,0|40,40|${q}`); expect(exts(d)).toEqual(want); expect(exts(again(d))).toEqual(want); expect(writeDxf(d)).toContain('AcDb2LineAngularDimension');
  });
  it('kéo một đầu đường làm góc đổi theo', () => { const g = dimGeo(dims(run('LINE|0,0|40,0|', 'LINE|0,0|40,40|', 'DIMANGULAR|30,0|20,20|25,10', 'STRETCH|C|45,45|35,35||0,0|0,20'))[0]); near(g.at, 25.417, 13.603); });
  const round = (...l: string[]) => { const g = dimGeo(last<DimS>(run('CIRCLE|0,0|25', ...l))); return { x: g.at.x, n: g.tris.length, segs: g.segs.map(s => s.map(p => p.x).sort((a, b) => a - b)) }; };
  it('bán kính, đường kính: chữ trong chỉ một mũi tên, đường chạy hết chữ', () => {
    for (const k of ['DIMRADIUS', 'DIMDIAMETER']) { const r = round(`${k}|25,0|12,0`); expect(r.n).toBe(1); expect(r.segs).toHaveLength(1); expect(r.segs[0][0]).toBeCloseTo(8.3, 0); expect(r.segs[0][1]).toBe(25); expect(round(`${k}|25,0|24,0`).x).toBeCloseTo(16.5, 0); }
  });
  it('bán kính, đường kính: chữ ngoài', () => {
    const r = round('DIMRADIUS|25,0|40,0'), d = round('DIMDIAMETER|25,0|40,0'); expect(r.n).toBe(1); expect(r.segs).toContainEqual([0, 25]); expect(d.n).toBe(2); expect(d.segs).toContainEqual([-25, 25]); expect(d.segs).toContainEqual([-30, -25]); expect(round('DIMRADIUS|25,0|26,0').x).toBeCloseTo(33.6, 0);
  });
});

describe('nối và gõ điểm', () => {
  const q = (d: number) => `${50 * Math.cos((d * Math.PI) / 180)},${50 * Math.sin((d * Math.PI) / 180)}`, arcs = (l: [number, number][]) => last<{ a0: number; a1: number }>(run(...l.map(([a, b]) => `ARC|C|0,0|${q(a)}|${q(b)}`), `JOIN|${l.map(([a, b]) => q((a + b) / 2)).join('|')}|`));
  it.each([[[[60, 90], [0, 30]], [60, 30]], [[[0, 90], [180, 270]], [0, 270]], [[[0, 30], [180, 240]], [0, 240]], [[[60, 90], [0, 30], [180, 240]], [60, 30]]] as [[number, number][], [number, number]][])('cung %j nối ngược chiều kim đồng hồ từ cung chọn trước', (l, [a, b]) => {
    const e = arcs(l); expect(e.type).toBe('arc'); expect((e.a0 * 180) / Math.PI).toBeCloseTo(a); expect((e.a1 * 180) / Math.PI).toBeCloseTo(b);
  });
  it('phím @ là điểm vừa gõ', () => {
    const l = last<LineS>(run('LINE|10,10|30,20|', 'LINE|@|50,50|')); near(l.a, 30, 20); near(l.b, 50, 50);
    expect(last(run('CIRCLE|7,8|2', 'CIRCLE|@|5'))).toMatchObject({ type: 'circle', c: { x: 7, y: 8 }, r: 5 });
    const b = run('LINE|0,0|60,0|', 'BREAK|30,0|@').list() as unknown as LineS[]; expect(b).toHaveLength(2); near(b[0].b, 30, 0); near(b[1].a, 30, 0);
  });
  it('đoạn nối vào đa tuyến có bề rộng nhận bề rộng ở chỗ nối', () => {
    const w = (d: Doc) => { const p = d.list()[0] as Entity & PolyS; return p.v.slice(0, -1).map(v => [v.w0, v.w1]); };
    expect(w(run('PLINE|0,0|W|2|4|50,0|', 'LINE|50,0|50,50|', 'PEDIT|20,0|J|50,30||'))).toEqual([[2, 4], [4, 4]]); expect(w(run('PLINE|0,0|W|2|4|40,0|', 'LINE|0,0|-20,20|', 'JOIN|20,0|-10,10|'))).toEqual([[2, 4], [2, 4]]);
  });
  it.each([['TL', -3.793, 10.421], ['TC', 23.104, 20.21], ['MC', 25, 15], ['BR', 53.793, 19.579]])('MTEXT xoay 20 độ căn %s', (j, x, y) => { near(last<TextS>(run(`-MTEXT|0,0|J|${j}|R|20|50,30|hello|`)).p, x, y, 0.002); });
});

describe('lật, xoay, phóng, phân rã', () => {
  const deg = (a: number) => +((a * 180) / Math.PI).toFixed(3);
  it.each([[0, 0], [60, 120 + 180], [90, 90], [100, 80 + 180], [180, 180], [225, 135], [270, 270], [300, 60]])('lật ngang chữ xoay %d độ ra %d', (a, b) => { const t = last<TextS>(run(`TEXT|10,20|5|${a}|abc|`, 'MIRROR|L||0,0|100,0|Y|')); expect(deg(t.rot)).toBe(b % 360); });
  it('chữ có nét xuống dưới đường chân lật qua cả nét đó', () => { near(last<TextS>(run('TEXT|0,2.855|1|0|Hello this is a single line text|', 'MIRROR|L||0,0|100,0|Y|')).p, 0, -3.624, 0.04); near(last<TextS>(run('TEXT|0,2|1|0|ABC|', 'MIRROR|L||0,0|100,0|Y|')).p, 0, -3, 0.001); });
  const hatched = (pat: string) => { const d = new Doc(), h = mkHatch([[[0, 0], [20, 0], [20, 10], [0, 10]].map(([x, y]) => ({ x, y, b: 0 }))], pat, 1, 0.3); d.add(h); return { d, h }; };
  it('lật vùng gạch chỉ lật đường bao, xoay thì mẫu xoay theo', () => { const { d, h } = hatched('ANSI31'); play(d, 'MIRROR|ALL||0,0|100,0|Y|'); const m = last<HatchS>(d); expect(m.angle).toBe(h.angle); expect(m.lines).toEqual(h.lines); expect(Math.min(...m.loops[0].map(v => v.y))).toBeCloseTo(-10); play(d, 'ROTATE|ALL||0,0|30|'); expect(deg(last<HatchS>(d).angle)).toBeCloseTo(deg(0.3) + 30, 2); });
  it('phân rã kích thước giữ mũi tên tô đặc, vùng tô đặc không phân rã', () => {
    const d = run('DIMLINEAR|0,0|100,0|50,20|', 'EXPLODE|ALL||'), s = d.list().filter((e): e is Entity & HatchS => e.type === 'hatch'); expect(s.length).toBe(2); expect(s.every(e => e.pattern === 'SOLID' && e.loops[0].length === 3)).toBe(true); expect(again(d).list().filter(e => e.type === 'hatch').length).toBe(2);
    const t = hatched('SOLID').d; expect(() => play(t, 'EXPLODE|ALL||')).toThrow('phân rã'); expect(t.list().map(e => e.type)).toEqual(['hatch']);
  });
  it('xoay kích thước tọa độ: vẫn đo theo trục cũ nên số đổi', () => { const d = run('DIMORDINATE|20,30|X|20,60|', 'ROTATE|ALL||0,0|30|'), e = last<DimS>(d); expect(dimValue(e)).toBeCloseTo(2.321, 3); expect(dimValue(last<DimS>(again(d)))).toBeCloseTo(2.321, 3); });
  it('phóng kích thước bán kính: khoảng từ mũi tên tới chữ mặc định không đổi, chữ đặt tay thì đi theo', () => {
    const d = run('CIRCLE|0,0|20|', 'DIMRADIUS|20,0|20.001,0|'), g = (e: DimS) => dist(dimGeo(e).at, e.p2), e = last<DimS>(d), rest = restAt(e)!; expect(rest).toBeTruthy(); d.replace(e.id, { ...e, p3: rest }); const was = g(last<DimS>(d)); play(d, 'SCALE|ALL||0,0|2|'); expect(g(last<DimS>(d))).toBeCloseTo(was, 6); expect(dist(last<DimS>(d).p1, last<DimS>(d).p2)).toBeCloseTo(40);
    d.replace(e.id, { ...last<DimS>(d), p3: pt(100, 0) }); play(d, 'SCALE|ALL||0,0|2|'); expect(last<DimS>(d).p3.x).toBeCloseTo(200);
  });
  it('khung dung sai đã phóng trong AutoCAD: cỡ chữ lấy từ giá trị đặt riêng', () => {
    const d = new Doc(); d.add({ type: 'insert', def: tolDef('DUNG_SAI_1', '{\\Fgdt;j}%%v0.1', 2.5), p: pt(0, 0), sx: 1, sy: 1, rot: 0 } as Shape); const t = writeDxf(d), i = t.indexOf('AcDbFcf'); expect(i).toBeGreaterThan(0);
    const end = i + t.slice(i).search(/\r?\n *0\r?\n/), x = ['1001', 'ACAD', '1000', 'DSTYLE', '1002', '{', '1070', '140', '1040', '5.0', '1070', '147', '1040', '1.25', '1002', '}'].join('\n');
    const r = readDxf(t.slice(0, end) + '\n' + x + t.slice(end)).doc.list()[0] as Entity & { def: { tol: { h: number } } }; expect(r.def.tol.h).toBe(5);
  });
});

describe('FILLET và OFFSET', () => {
  const arc = (x: number, y: number, r: number, a0: number, a1: number): Shape => ({ type: 'arc', c: pt(x, y), r, a0, a1 }), circ = (x: number, y: number, r: number): Shape => ({ type: 'circle', c: pt(x, y), r }), L = (a: number, b: number, c: number, d: number): Shape => line(pt(a, b), pt(c, d));
  const join = (a: Shape, qa: Pt, b: Shape, qb: Pt, r: number) => (cornerPair(a, qa, b, qb, { r }).join as { c: Pt }).c;
  it('đường thẳng với hình tròn, bấm quá tiếp điểm một chút', () => { const a = L(44.25, 66.46, 29.64, 33.6), b = circ(57.94, 45.3, 28.3); near(join(a, pt(33.006, 41.171), b, pt(30.149, 39.956), 1.74), 31.561, 42.204, 0.002); near((cornerPair(a, pt(33.006, 41.171), b, pt(30.149, 39.956), { r: 1.74 }).a as LineS).b, 33.151, 41.497, 0.002); });
  it('hai nét giao nhau nông, bấm gần góc', () => { near(join(arc(57.83, 48.73, 32.64, 0.81, 4.63), pt(29.702, 65.289), circ(48.95, 59.74, 19.14), pt(30.669, 65.41), 1.73), 28.198, 57.526, 0.01); near(join(arc(37.47, 38.95, 31.92, 4.6, 5.9), pt(62.011, 18.539), arc(49.79, 43.74, 26.8, 1.79, 6.26), pt(61.517, 19.642), 1.56), 58.017, 16.6, 0.01); near(join(L(22.54, 39.58, 99.41, 5.26), pt(39.234, 32.127), arc(47.55, 43.29, 15.55, 4.31, 5.94), pt(56.374, 30.486), 4.93), 38.401, 37.898, 0.01); });
  it('hai cung', () => near(join(arc(30.98, 31.42, 34.63, 4.15, 0.287), pt(62.905, 18.002), arc(45.48, 41.72, 32.52, 4.18, 1.677), pt(63.886, 14.91), 2.02), 65.287, 18.527, 0.01));
  it('bỏ cả phần nhìn thấy khi vòng đúng phía nằm ở phần kéo dài', () => near(join(L(44.45, 19.68, 71.91, 45.04), pt(51.864, 26.527), arc(32.18, 56.9, 30.96, 1.36, 5.83), pt(9.601, 78.083), 11.8), 22.309, 15.295, 0.01));
  it('bán kính 0: kéo dài đầu cung gần chỗ bấm', () => { const f = (a0: number, a1: number, q: Pt, c: Shape, qc: Pt) => cornerPair(c, qc, arc(36.98, 38.11, 21.22, a0, a1), q, { r: 0 }).b as { a0: number; a1: number }, r = f(0.11, 2.38, pt(45.567, 57.515), L(90.26, 80.71, 13.83, 9.46), pt(25.294, 20.147)); expect(r.a0).toBeCloseTo(4.138, 2); expect(r.a1).toBeCloseTo(2.38, 5); });
  it('đường thẳng với cạnh đầu đa tuyến: giữ phía được bấm', () => { const v = [[92.41, 62.32], [23.9, 73.75], [8.89, 36.64], [59.92, 17.76]].map(([x, y]) => ({ x, y, b: 0 })), r = cornerPair(L(66.22, 34.5, 70, 84.8), pt(68.172, 60.479), { type: 'poly', closed: false, v }, pt(76.672, 64.946), { r: 2.66 }).poly!; expect(r.v.length).toBe(4); for (const [x, y] of [[92.41, 62.32], [71.481, 65.812], [68.391, 63.387], [66.22, 34.5]]) expect(Math.min(...r.v.map(p => dist(p, pt(x, y))))).toBeLessThan(0.002); });
  const P = (...v: number[][]): PolyS => ({ type: 'poly', closed: false, v: v.map(([x, y, b = 0]) => ({ x, y, b })) });
  const made = (a: Shape, qa: Pt, b: Shape, qb: Pt, r: number, to: number[][]) => { for (const [x, qx, y, qy] of [[a, qa, b, qb], [b, qb, a, qa]] as [Shape, Pt, Shape, Pt][]) { const v = cornerPair(x, qx, y, qy, { r }).poly!.v; expect(v.length).toBe(to.length); const w = dist(v[0], pt(to[0][0], to[0][1])) < 0.01 ? v : [...v].reverse(); to.forEach(([x, y], i) => near(w[i], x, y, 0.002)); } };
  it('đường thẳng với cạnh giữa đa tuyến hở, hai chiều', () => {
    made(L(70.04, 91.89, 33.41, 21.73), pt(56.198, 65.377), P([88.52, 50.97, 0.24], [47.56, 74.15], [30.24, 53.77, 0.41], [41.68, 11.64, 0.29], [72.98, 33.3]), pt(45.889, 72.184), 4.84, [[33.41, 21.73], [61.849, 76.201], [53.87, 81.575], [30.24, 53.77], [41.68, 11.64], [72.98, 33.3]]);
    made(L(96.47, 25.67, 53.59, 95.89), pt(69.043, 70.584), P([86.55, 50.77, 0.75], [52.13, 78.97], [16.46, 67.54], [12.36, 41.17], [52.8, 5.51, 0.56], [68.88, 22.22]), pt(56, 80.3), 4.53, [[96.47, 25.67], [63.328, 79.943], [58.061, 81.89], [52.13, 78.97], [16.46, 67.54], [12.36, 41.17], [52.8, 5.51], [68.88, 22.22]]);
  });
  it('có đa tuyến thì bán kính được vượt chiều dài cạnh', () => made(L(41.65, 82.38, 65.27, 53.24), pt(57.475, 62.856), P([18.4, 44.8, -0.56], [28.84, 85.02], [65.45, 71.89], [79.11, 39.44]), pt(76.707, 45.148), 14.41, [[18.4, 44.8], [28.84, 85.02], [65.45, 71.89], [42.69, 125.957], [18.215, 111.292], [41.65, 82.38]]));
  it('cung bo của đa tuyến có bề rộng: chuyển từ cuối cạnh trước sang đầu cạnh sau', () => { const a: PolyS = { type: 'poly', closed: false, v: [{ x: 24, y: 89.28, b: 0, w0: 0.24, w1: 4.89 }, { x: 50.48, y: 50.37, b: 0, w0: 4.89, w1: 4.89 }, { x: 86.51, y: 38.14, b: 0 }] }, r = cornerPair(L(77.47, 59.78, 1.34, 67.51), pt(39.056528, 67.155774), a, pt(30.178044, 64.581876), { r: 17.09 }).poly!.v, v = r[0].x < 2 ? r : [...r].reverse(); near(v[1], 5.106, 67.128); const i = r.findIndex(x => Math.abs(x.b) > 0.1), fwd = r[0].x < 2; expect([r[i].w0 ?? 0, r[i].w1 ?? 0]).toEqual(fwd ? [0, 4.89] : [4.89, 0]); });
  it('AutoCAD không bo thì ở đây cũng báo: cung rời với đa tuyến, và khi cạnh không còn gì', () => {
    expect(() => cornerPair(arc(70.721, 48.502, 25.789, 1.53, 3.78), pt(52.7867, 67.0337), P([2.51, 55.72], [45.83, 23.62], [81.54, 10.36]), pt(53.568, 20.747), { r: 10.03 })).toThrow();
    expect(() => cornerPair(P([2.82, 85.38, -0.78], [26.48, 83.27], [41.27, 26.43, 0.81], [62.79, 15.93], [85.85, 62.38]), pt(44.597, 14.704), L(39.65, 89.07, 4.1, 48.22), pt(10.332, 55.381), { r: 24.66 })).toThrow();
  });
  it('OFFSET đa tuyến có cung nhỏ hơn khoảng cách không lại gần nét gốc', () => {
    const e: PolyS = { type: 'poly', closed: false, v: [[2.64, 54.27, 0.5], [27.71, 20.6, -0.75], [51.04, 86.84, 0], [71.75, 87.4, 0], [88.58, 25.64, 0]].map(([x, y, b]) => ({ x, y, b })) }, r = offsets(e, 9.39 * sideOf(e, pt(79.25, 69.97))); expect(r.length).toBe(1); near((r[0] as PolyS).v[0], 4.959, 63.369, 0.01);
    for (const p of prims(r[0])) for (let i = 0; i <= 20; i++) expect(Math.min(...prims(e).map(q => primNearest(q, primAt(p, i / 20)).d))).toBeGreaterThan(9.389);
  });
  it('OFFSET spline không để lại mẩu vụn', () => { const e = cvSpline([pt(10.83, 30.62), pt(31.15, 27.27), pt(41.57, 73.23), pt(61.07, 29.35)])! as SplineS, r = offsets(e, 13.29 * sideOf(e, pt(39.27, 50.74))); expect(r.length).toBe(1); expect(curveLen(r[0])).toBeGreaterThan(20); });
});

describe('FILLET chọn cung và PEDIT Fit', () => {
  /** So các đỉnh [x, y, độ phình, rộng đầu, rộng cuối], không kể chiều và đỉnh bắt đầu. */
  const sameAs = (e: PolyS, want: number[][]) => {
    const wide = want[0].length > 3, of = (v: PolyS['v']) => v.map((q, i) => [q.x, q.y, ...(!e.closed && i === v.length - 1 ? [0, 0, 0] : [q.b, q.w0 ?? 0, q.w1 ?? 0])].slice(0, wide ? 5 : 3));
    const n = e.v.length, back = e.v.map((_, i) => { const a = e.v[n - 1 - i], b = e.v[(2 * n - 2 - i) % n]; return { x: a.x, y: a.y, b: -b.b, w0: b.w1, w1: b.w0 }; });
    const all = [e.v, back].flatMap(v => (e.closed ? v.map((_, i) => of([...v.slice(i), ...v.slice(0, i)])) : [of(v)]));
    expect(n).toBe(want.length); const off = (r: number[][]) => Math.max(...r.flatMap((a, i) => a.map((x, j) => Math.abs(x - want[i][j])))); expect(Math.min(...all.map(off)), JSON.stringify(of(e.v))).toBeLessThan(0.006);
  };
  const ROWS: [string, string[], number[][]][] = [
    ['cạnh cong cuối, hai cung bo cùng hợp lệ', ['PLINE|11.63,19.75|A|S|11.6021,42.7385|27.72,59.13|L|55.94,42|71.87,15.95|A|S|104.0006,42.7912|85.79,80.49|', 'LINE|45.29,69.15|64.54,77.23|', 'FILLET|R|12.46', 'FILLET|49.0245,70.71752|104.573041,46.351224'], [[11.63, 19.75, -0.41], [27.72, 59.13, 0], [55.94, 42, 0], [71.87, 15.95, 0.804], [83.981, 81.318, 0.202], [74.308, 81.33, 0], [45.29, 69.15, 0]]],
    ['cạnh cong ở giữa, R 0', ['PLINE|14.1,36.62|29,53.92|A|S|41.0872,46.8748|53.51,53.31|L|92.33,78.44|', 'LINE|53.05,57.63|58.4,94.76|', 'FILLET|R|0', 'FILLET|54.94711,70.796298|33.154595,49.473082'], [[14.1, 36.62, 0], [29, 53.92, 0.503], [52.183, 51.615, 0], [58.4, 94.76, 0]]],
    ['R 0, giao điểm xa chỗ bấm trên đoạn thẳng', ['PLINE|23.54,46.61|A|S|56.305841,52.35688|58.79,85.53|L|77.21,36.91|55.27,58.85|', 'LINE|10.41,39.06|49.97,75.75|', 'FILLET|R|0', 'FILLET|32.988552,60.000522|61.906218,61.914939'], [[23.54, 46.61, 0.761], [59.428, 84.522, 0], [10.41, 39.06, 0]]],
    ['R 0, hai giao điểm đều nằm trên cung', ['PLINE|22.96,5.49|A|S|41.435279,21.668127|65.67,17.7|L|25.93,19.31|41.19,34.18|', 'LINE|23.47,13.63|67.73,29.45|', 'FILLET|R|0', 'FILLET|39.988718,21.213031|45.382844,21.462381'], [[22.96, 5.49, -0.296], [49.056, 22.775, 0], [23.47, 13.63, 0]]],
    ['hai bề rộng khác nhau', ['PLINE|44,50|W|.2|.6|40,12|10,10|', 'PLINE|60,20|W|.7|.7|95,40|90,80|', 'FILLET|R|4', 'FILLET|43,40.5|80,31.428571'], [[44, 50, 0, 0.2, 0.6], [40.433, 16.118, 0.611, 0.6, 0.7], [46.396, 12.226, 0, 0.7, 0.7], [95, 40, 0, 0.7, 0.7], [90, 80, 0, 0, 0]]],
    ['một bên không có bề rộng', ['PLINE|44,50|W|.4|.4|40,12|10,10|', 'PLINE|60,20|W|0|0|95,40|90,80|', 'FILLET|R|4', 'FILLET|43,40.5|80,31.428571'], [[44, 50, 0, 0.4, 0.4], [40.433, 16.118, 0.611, 0.4, 0], [46.396, 12.226, 0, 0, 0], [95, 40, 0, 0, 0], [90, 80, 0, 0, 0]]],
    ['nối với đoạn thẳng rời', ['PLINE|44,50|W|.4|.4|40,12|10,10|', 'LINE|95,40|60,20|', 'FILLET|R|4', 'FILLET|43,40.5|80,31.428571'], [[44, 50, 0, 0.4, 0.4], [40.433, 16.118, 0.611, 0.4, 0], [46.396, 12.226, 0, 0, 0], [95, 40, 0, 0, 0]]],
    ['bề rộng thay đổi, R 0', ['PLINE|90,80|W|.5|.3|95,40|60,20|', 'PLINE|44,50|W|.2|.6|40,12|10,10|', 'FILLET|R|0', 'FILLET|80,31.428571|43,40.5'], [[90, 80, 0, 0.5, 0.3], [95, 40, 0, 0.3, 0.3], [39.616, 8.352, 0, 0.6, 0.2], [44, 50, 0, 0, 0]]],
    ['năm đỉnh', ['PLINE|43.72,46.39|66.05,73|18.43,78.69|40.67,23.85|82.11,82.84|', 'PEDIT|54.885000,59.695000|F|'], [[43.72, 46.39, 0.199], [61.689, 55.718, 0.229], [66.05, 73, 0.323], [49.132, 88.539, 0.218], [18.43, 78.69, 0.314], [12.513, 52.579, 0.198], [40.67, 23.85, 0.355], [82.717, 35.782, 0.323], [82.11, 82.84, 0]]],
    ['tam giác kín', ['PLINE|55.17,1.24|83.3,46.13|40.99,62.77|C', 'PEDIT|69.235000,23.685000|F|'], [[55.17, 1.24, 0.303], [79.158, 12.016, 0.223], [83.3, 46.13, 0.223], [63.897, 66.662, 0.278], [40.99, 62.77, 0.278], [28.932, 25.953, 0.303]]],
    ['kín năm đỉnh', ['PLINE|27.99,32.12|25.94,44.36|74.94,31.59|12.4,52.33|33.56,85.01|C', 'PEDIT|26.965000,38.240000|F|'], [[27.99, 32.12, -0.057], [25.141, 42.058, -0.255], [25.94, 44.36, -0.369], [41.899, 44.838, 0.149], [74.94, 31.59, 2.097], [51.188, 66.688, -0.496], [12.4, 52.33, -0.417], [3.865, 91.453, -0.691], [33.56, 85.01, -0.063], [34.66, 33.085, -0.778]]],
    ['đóng lại thì làm trơn lại', ['PLINE|9.12,87.82|69.39,24.45|40.61,3.24|', 'PEDIT|39.255000,56.135000|F|C|'], [[9.12, 87.82, -0.356], [49.002, 82.766, -0.215], [69.39, 24.45, -0.215], [59.311, 6.503, -0.235], [40.61, 3.24, -0.235], [-5.11, 46.005, -0.356]]],
    ['mở ra thì làm trơn lại', ['PLINE|79.21,55.27|43.15,79.92|42.67,32.3|71.51,16.87|C', 'PEDIT|61.180000,67.595000|F|O|'], [[79.21, 55.27, 0.255], [67.179, 78.872, 0.285], [43.15, 79.92, 0.268], [33.36, 63.372, 0.152], [42.67, 32.3, 0.122], [54.406, 21.694, 0.109], [71.51, 16.87, 0]]],
    ['đảo chiều rồi làm trơn lần nữa', ['PLINE|83.37,10.49|20.18,2.55|31.08,81.15|', 'PEDIT|51.775000,6.520000|F|R|F|'], [[31.08, 81.15, 0.271], [2.638, 45.039, 0.271], [20.18, 2.55, 0.196], [53.395, -6.373, 0.196], [83.37, 10.49, 0]]],
    ['cạnh thẳng giữ nguyên', ['PLINE|0,0|10,0|20,0|30,10|', 'PEDIT|5,0|F|'], [[0, 0, 0], [10, 0, 0], [20, 0, 0.199], [25.134, 2.127, 0.116], [30, 10, 0]]],
    ['quay ngược trên chính nó', ['PLINE|0,0|40,0|20,0|20,30|', 'PEDIT|5,0|F|'], [[0, 0, 0], [40, 0, 0], [20, 0, -0.414], [9.542, 10.458, -0.251], [20, 30, 0]]],
    ['chia bề rộng theo chiều dài cung', ['PLINE|32.73,16.84|W|.3|.7|34.81,32.27|82.55,20.54|19.64,31.94|', 'PEDIT|33.770000,24.555000|F|C|'], [[32.73, 16.84, 0.831, 0.3, 0.499], [33.691, 24.58, -0.849, 0.499, 0.7], [34.81, 32.27, -0.065, 0.7, 0.7], [83.024, 26.882, -0.846, 0.7, 0.7], [82.55, 20.54, -0.127, 0.7, 0.7], [53.179, 25.323, 0.11, 0.7, 0.7], [19.64, 31.94, 0.634, 0.7, 0.7], [16.067, 23.847, 0.233, 0.7, 0.7]]],
  ];
  it.each(ROWS)('%s', (_, ls, want) => { const d = run(...ls); expect(d.list()).toHaveLength(1); sameAs(last<PolyS>(d), want); });
  it('R 0 vẫn nối khi phải kéo cung gần kín vòng', () => { const d = run('PLINE|93.02,14.11|A|S|72.314538,28.225264|49.12,18.74|L|82.61,66.46|64.52,42.25|', 'LINE|8,39.24|29.19,24.9|', 'FILLET|R|0', 'FILLET|81.764453,25.377785|17.399669,32.878921'), e = last<PolyS>(d); expect(d.list()).toHaveLength(1); expect(Math.max(...e.v.map(q => Math.abs(4 * Math.atan(q.b)))) * 180 / Math.PI).toBeCloseTo(347, -0.5); });
  it('không kéo dài cung hơn nửa vòng để bo', () => {
    const d = new Doc(); play(d, 'PLINE|51.15,57.63|44.27,5.24|79.98,50.84|A|S|70.709412,62.209197|56.61,66.26|', 'LINE|91.84,12.94|80.97,50.24|', 'FILLET|R|1.09');
    expect(() => play(d, 'FILLET|76.771505,56.523388|89.428801,21.21394')).toThrow('Bán kính quá lớn'); expect(d.list()).toHaveLength(2);
  });
});
