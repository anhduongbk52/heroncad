/** Kích thước liên kết: chạy theo hình, gỡ, gắn lại, chép, lưu và mở. Số đối chiếu lấy từ AutoCAD 2027. */
import { expect, test } from 'vitest';
import { circle, clone } from '../src/core/ask';
import { COMMANDS } from '../src/core/commands';
import { addDim, type DimE } from '../src/core/dimbond';
import { Doc } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { type DimS, type InsertS, type PolyS, type Shape, dimValue, line, poly } from '../src/core/entities';
import { type Pt, pt } from '../src/core/geom';
import * as O from '../src/core/ops';
import { RefEdit } from '../src/core/refedit';
import { Runner } from '../src/core/runner';
import { mkVp } from '../src/core/vport';

const mk = () => { const d = new Doc(), h = new Runner(d), out: string[] = []; h.log = s => { out.push(s); }; h.register(COMMANDS); return { d, h, out, type: (...a: string[]) => a.forEach(x => h.submit(x)) }; };
const dim = (kind: DimS['kind'], p1: Pt, p2: Pt, p3: Pt, more: Partial<DimS> = {}): DimS => ({ type: 'dim', kind, p1, p2, p3, rot: 0, h: 2.5, dec: 2, ...more });
const at = (d: Doc, id: number) => d.get(id) as DimE;
const near = (a: Pt | undefined, x: number, y: number, n = 3) => { expect(a!.x).toBeCloseTo(x, n); expect(a!.y).toBeCloseTo(y, n); };
const set = (d: Doc, id: number, s: Partial<Shape>) => d.run(() => d.replace(id, { ...d.get(id)!, ...s } as Shape));
const kinds = (e: DimE) => e.bond?.map(p => p.s + p.k).join() ?? '';

test('kích thước ngang và thẳng: giữ khoảng cách tới điểm gần đường kích thước, như AutoCAD', () => {
  const { d } = mk(), L1 = d.add(line(pt(0, 0), pt(100, 0))), L2 = d.add(line(pt(0, 100), pt(80, 140)));
  const a = addDim(d, dim('linear', pt(0, 0), pt(100, 0), pt(100, -20))), b = addDim(d, dim('aligned', pt(0, 100), pt(80, 140), pt(72, 156)));
  expect(kinds(at(d, a))).toBe('p1e,p2e');
  set(d, L1, { b: pt(130, 0) }); set(d, L2, { b: pt(80, 180) });
  expect(dimValue(at(d, a))).toBe(130); expect(at(d, a).p3.y).toBeCloseTo(-20, 9); expect(dimValue(at(d, b))).toBeCloseTo(113.137, 3);
  { const e = at(d, b), n = { x: -Math.SQRT1_2, y: Math.SQRT1_2 }; expect((e.p3.x - 80) * n.x + (e.p3.y - 180) * n.y).toBeCloseTo(17.8885, 3); }
  d.run(() => d.replace(L1, O.transform(d.get(L1)!, O.translate(pt(0, 30))))); expect(at(d, a).p3.y).toBeCloseTo(10, 9);
  d.undo(); expect(at(d, a).p3.y).toBeCloseTo(-20, 9); d.undo(); d.undo(); expect(dimValue(at(d, a))).toBe(100); d.redo(); expect(dimValue(at(d, a))).toBe(130);
  // chỉ một điểm dời theo phương vuông góc: đường kích thước theo điểm gần nó nhất
  const X = d.add(line(pt(500, 0), pt(600, 0))), c = addDim(d, dim('linear', pt(530, 0), pt(600, 0), pt(600, -20))); expect(kinds(at(d, c))).toBe('p1n,p2e');
  set(d, X, { b: pt(700, 0) }); expect(dimValue(at(d, c))).toBeCloseTo(140, 9); d.run(() => d.replace(X, O.transform(d.get(X)!, O.rotation(pt(500, 0), Math.PI / 4))));
  near(at(d, c).p1, 542.426, 42.4264); expect(at(d, c).p3.y).toBeCloseTo(22.4264, 3); expect(dimValue(at(d, c))).toBeCloseTo(98.9949, 3);
});
test('bán kính, đường kính, góc phần tư, tọa độ', () => {
  const { d } = mk(), C = d.add(circle(pt(200, 0), 20)), u = (r: number, x: number, y: number) => { const l = Math.hypot(x, y); return pt(200 + (r * x) / l, (r * y) / l); };
  const r = addDim(d, dim('radius', pt(200, 0), u(20, 10, 40), pt(210, 40))), D = addDim(d, dim('diameter', u(-20, 40, 10), u(20, 40, 10), pt(240, 10)));
  const q = addDim(d, dim('linear', pt(200, 20), pt(200, 0), pt(150, 0), { rot: Math.PI / 2 })), o = addDim(d, dim('ordinate', pt(200, 0), pt(200, -50), pt(200, -50), { p4: pt(0, 0) }));
  expect([r, D, q, o].map(i => kinds(at(d, i)))).toEqual(['cc', 'cc', 'p1q,p2c', 'p1c']);
  set(d, C, { r: 25 }); near(at(d, r).p2, 206.063, 24.2536); near(at(d, r).p3, 210, 40); near(at(d, D).p1, 175.746, -6.06339); near(at(d, D).p2, 224.254, 6.06339); expect(dimValue(at(d, q))).toBeCloseTo(25, 9);
  set(d, C, { c: pt(210, 10) }); near(at(d, r).p2, 216.063, 34.2536); near(at(d, r).p3, 220, 50); near(at(d, o).p2, 210, -50); expect(at(d, q).p3.x).toBeCloseTo(160, 9); expect(dimValue(at(d, o))).toBeCloseTo(210, 9);
});
test('góc giữa hai đường và góc ba điểm: giữ bán kính và tỷ lệ góc', () => {
  const { d } = mk(), A = d.add(line(pt(300, 0), pt(400, 0))), B = d.add(line(pt(300, 10), pt(380, 80))), c = pt(300 - 80 / 7, 0);
  const two = addDim(d, dim('angular', pt(380, 80), pt(400, 0), pt(372.871302, 20.594745), { p4: c }), [pt(340, 45), pt(350, 0)]); expect(kinds(at(d, two))).toBe('a1e,a2e,b1e,b2e');
  const three = addDim(d, dim('angular', pt(400, 0), pt(380, 80), pt(395.133, 25.4907), { p4: pt(300, 0) })); expect(kinds(at(d, three))).toBe('p1e,p2e,p4e');
  set(d, B, { b: pt(350, 90) }); near(at(d, two).p3, 375.636, 28.7268); near(at(d, two).p4, 293.75, 0); expect(dimValue(at(d, two))).toBeCloseTo((1.0122 * 180) / Math.PI, 2); near(at(d, three).p3, 392.362, 34.1936, 2);
  d.run(() => { for (const i of [A, B]) d.replace(i, O.transform(d.get(i)!, O.translate(pt(0, -10)))); }); near(at(d, two).p3, 375.636, 18.7268); near(at(d, three).p3, 392.362, 24.1936, 2);
  d.run(() => { for (const i of [A, B, two, three]) d.replace(i, O.transform(d.get(i)!, O.rotation(pt(0, 0), 1))); }); expect(kinds(at(d, two))).toBe('a1e,a2e,b1e,b2e'); expect(kinds(at(d, three))).toBe('p1e,p2e,p4e');
  d.run(() => d.replace(two, O.transform(d.get(two)!, O.translate(pt(5, 0))))); expect(kinds(at(d, two))).toBe('');
});
test('chiều dài cung, giữa cạnh, giao điểm, chân đường vuông góc', () => {
  const { d } = mk(), arc = d.add({ type: 'arc', c: pt(500, 200), r: 30, a0: 0, a1: Math.PI / 2 }), l = addDim(d, dim('angular', pt(530, 200), pt(500, 230), pt(536.742, 221.213), { p4: pt(500, 200), arc: true }));
  expect(kinds(at(d, l))).toBe('p1e,p2e,p4c'); set(d, arc, { r: 40 }); expect(dimValue(at(d, l))).toBeCloseTo(62.8319, 3); near(at(d, l).p3, 536.742, 221.213);
  const P = d.add(poly([pt(0, 200), pt(60, 200), pt(60, 240), pt(0, 240)], true)), m = addDim(d, dim('linear', pt(30, 200), pt(60, 240), pt(80, 240), { rot: Math.PI / 2 })); expect(kinds(at(d, m))).toBe('p1m,p2e');
  d.run(() => d.replace(P, { ...(d.get(P) as PolyS), v: [[0, 200], [80, 210], [70, 245], [0, 240]].map(([x, y]) => ({ x, y, b: 0 })) })); near(at(d, m).p1, 40, 205); near(at(d, m).p2, 70, 245); expect(at(d, m).p3.x).toBeCloseTo(90, 3);
  d.add(line(pt(200, 200), pt(280, 280))); const y = d.add(line(pt(190, 270), pt(260, 200))), x = addDim(d, dim('linear', pt(230, 230), pt(260, 200), pt(260, 180))); expect(kinds(at(d, x))).toBe('p1x,p2e');
  set(d, y, { a: pt(200, 250) }); near(at(d, x).p1, 227.27273, 227.27273); expect(at(d, x).p3.y).toBeCloseTo(180, 9);
  const g = d.add(line(pt(0, 0), pt(100, 0))); d.add(line(pt(0, 50), pt(100, 70))); const w = addDim(d, dim('aligned', pt(20, 54), pt(20, 0), pt(10, 20))); expect(kinds(at(d, w))).toBe('p1n,p2p');
  set(d, g, { b: pt(130, 10) }); const e = at(d, w); expect((e.p2.x - e.p1.x) * 130 + (e.p2.y - e.p1.y) * 10).toBeCloseTo(0, 6);
});
test('hình trong khối và kích thước trên giấy qua khung nhìn', () => {
  const { d } = mk(); d.defineBlock({ name: 'BB', base: pt(0, 0), ents: [{ ...line(pt(0, 0), pt(30, 0)), layer: '0', id: 1 }] }); const I = d.add({ type: 'insert', def: d.block('BB')!, p: pt(700, 0), sx: 1, sy: 1, rot: 0 } as InsertS);
  const b = addDim(d, dim('linear', pt(700, 0), pt(730, 0), pt(730, -20))); expect(at(d, b).bond!.every(p => p.id === I && p.sub?.[0] === 1)).toBe(true);
  set(d, I, { rot: Math.PI / 6 }); near(at(d, b).p2, 725.981, 15); expect(at(d, b).p3.y).toBeCloseTo(-20, 9);
  const L = d.add(line(pt(0, 0), pt(100, 0))); d.go(1); const V = d.add(mkVp({ x0: 10, y0: 10, x1: 210, y1: 160 }, { x0: -50, y0: -75, x1: 350, y1: 225 })), v = d.get(V)!; if (v.type !== 'viewport') throw new Error('khung nhìn');
  const p = (x: number, y: number) => pt(v.c.x + (x - v.vc.x) * v.k, v.c.y + (y - v.vc.y) * v.k), s = addDim(d, dim('linear', p(0, 0), p(100, 0), p(50, -20))); expect(at(d, s).bond?.map(q => [q.id, q.vp])).toEqual([[L, V], [L, V]]); expect(dimValue(at(d, s))).toBeCloseTo(100, 9);
  d.go(0); set(d, L, { b: pt(130, 0) }); expect(dimValue(at(d, s))).toBeCloseTo(130, 9);
  d.go(1); d.look(V, { ...v, k: v.k * 2 }); d.look(V, { ...v, k: v.k / 2 }); expect(dimValue(at(d, s))).toBeCloseTo(130, 9); near(at(d, s).p1, v.c.x - (v.vc.x * v.k) / 2, v.c.y - (v.vc.y * v.k) / 2, 6); d.undo(); near(at(d, s).p1, p(0, 0).x, p(0, 0).y, 6);
});
test('kéo riêng kích thước, xóa hình, phá khối, ngắt, nối, đảo chiều', () => {
  const { d, h, out, type } = mk(), L = d.add(line(pt(0, 0), pt(100, 0))), a = addDim(d, dim('linear', pt(0, 0), pt(100, 0), pt(50, -20)));
  h.sel = new Set([a]); type('M', '0,0', '0,5'); expect(at(d, a).bond).toBeUndefined(); expect(out.at(-1)).toBe('Kích thước không còn bám vào hình.'); h.undo(); expect(at(d, a).bond).toHaveLength(2);
  const grip = (i: number, x: number, y: number) => d.run(() => d.replace(a, O.moveGrip(d.get(a)!, i, pt(x, y)))); grip(2, 50, -40); expect(at(d, a).bond).toHaveLength(2); grip(1, 50, 0); expect(kinds(at(d, a))).toBe('p1e,p2m'); grip(1, 60, 7); expect(kinds(at(d, a))).toBe('p1e'); d.undo(); d.undo();
  h.sel = new Set(); h.start('BREAK'); h.pick(L, pt(30, 0)); type('60,0'); expect(d.list().filter(e => e.type === 'line')).toHaveLength(2); expect(dimValue(at(d, a))).toBe(100); expect(at(d, a).bond).toHaveLength(2); h.undo();
  const m = d.add(line(pt(100, 0), pt(100, 50))); h.sel = new Set([L, m]); type('J'); const P = d.list().find(e => e.type === 'poly')!; expect(at(d, a).bond?.map(p => p.id)).toEqual([P.id, P.id]);
  h.sel = new Set([P.id]); type('REVERSE'); expect(dimValue(at(d, a))).toBe(100); expect(at(d, a).bond).toHaveLength(2); h.sel = new Set([P.id]); type('X'); expect(dimValue(at(d, a))).toBe(100); expect(at(d, a).bond).toHaveLength(2);
  d.run(() => d.remove(d.list().filter(e => e.type === 'line').map(e => e.id))); expect(at(d, a).bond).toBeUndefined(); expect(dimValue(at(d, a))).toBe(100);
});
test('chép kèm hình thì bám vào bản chép, chép riêng thì không', () => {
  const { d, h } = mk(), L = d.add(line(pt(0, 0), pt(100, 0))), a = addDim(d, dim('linear', pt(0, 0), pt(100, 0), pt(50, -20))), arc = d.add({ type: 'arc', c: pt(0, 200), r: 30, a0: 0, a1: 1 });
  const s = addDim(d, dim('angular', pt(30, 200), pt(30 * Math.cos(1), 200 + 30 * Math.sin(1)), pt(40, 215), { p4: pt(0, 200), arc: true }));
  let to: number[] = []; d.run(() => { to = clone(h, [L, a].map(i => d.get(i)!), O.translate(pt(0, 100))); }); expect(at(d, to[1]).bond?.map(p => p.id)).toEqual([to[0], to[0]]); set(d, to[0], { b: pt(70, 100) }); expect(dimValue(at(d, to[1]))).toBe(70); expect(dimValue(at(d, a))).toBe(100);
  d.run(() => { to = clone(h, [d.get(a)!], O.translate(pt(0, 100))); }); expect(at(d, to[0]).bond).toBeUndefined();
  d.run(() => { to = clone(h, [arc, s].map(i => d.get(i)!), O.mirroring(pt(100, 0), pt(100, 1))); }); expect(at(d, to[1]).bond).toHaveLength(3); set(d, to[0], { r: 60 }); expect(dimValue(at(d, to[1]))).toBeCloseTo(60, 9);
  h.sel = new Set([L, a]); for (const x of ['CO', '0,0', '0,-300', '']) h.submit(x); expect(d.list().filter(e => e.type === 'dim' && e.p1.y === -300 && e.bond?.length === 2)).toHaveLength(1);
});
test('lệnh vẽ kích thước bám sẵn; DIMASSOC, DDA, DRE', () => {
  const { d, h, out, type } = mk(), L = d.add(line(pt(0, 0), pt(100, 0))); type('DLI', '0,0', '100,0', '50,-20'); const a = d.list().at(-1)!.id; expect(at(d, a).bond).toHaveLength(2); set(d, L, { b: pt(120, 0) }); expect(dimValue(at(d, a))).toBe(120);
  h.sel = new Set([a]); type('DDA'); expect(at(d, a).bond).toBeUndefined(); set(d, L, { b: pt(150, 0) }); expect(dimValue(at(d, a))).toBe(120);
  h.sel = new Set([a]); type('DRE', '', '150,0'); expect(dimValue(at(d, a))).toBe(150); expect(kinds(at(d, a))).toBe('p2e'); h.sel = new Set([a]); type('DRE', 'A'); expect(kinds(at(d, a))).toBe('p1e,p2e'); expect(out.at(-1)).toBe('Đã gắn 1 trong 1 kích thước vào hình.');
  type('DIMASSOC', '1'); expect(d.dimAssoc).toBe(1); type('DAL', '0,0', '150,0', '50,20'); expect(at(d, d.list().at(-1)!.id).bond).toBeUndefined(); h.undo(); h.undo(); expect(d.dimAssoc).toBe(2);
});
const recs = (s: string, type: string) => { const l = s.split('\r\n'), out: [number, string][][] = []; let cur: [number, string][] | null = null; for (let i = 0; i + 1 < l.length; i += 2) if (l[i] === '0') { cur = l[i + 1] === type ? [] : null; if (cur) out.push(cur); } else cur?.push([+l[i], l[i + 1]]); return out; };
test('lưu rồi mở lại: DIMASSOC như AutoCAD ghi, kích thước vẫn chạy theo hình', () => {
  const { d } = mk(), L = d.add(line(pt(0, 0), pt(100, 0))), M = d.add(line(pt(300, 10), pt(380, 80))), C = d.add(circle(pt(200, 0), 20)); d.add(line(pt(300, 0), pt(400, 0)));
  const P = d.add(poly([pt(0, 200), pt(60, 200), pt(60, 240), pt(0, 240)], true)); d.add(line(pt(0, 50), pt(100, 70)));
  addDim(d, dim('linear', pt(0, 0), pt(100, 0), pt(100, -20))); addDim(d, dim('radius', pt(200, 0), pt(220, 0), pt(240, 0))); addDim(d, dim('angular', pt(380, 80), pt(400, 0), pt(372.871302, 20.594745), { p4: pt(300 - 80 / 7, 0) }), [pt(340, 45), pt(350, 0)]);
  addDim(d, dim('linear', pt(30, 200), pt(0, 200), pt(0, 180))); addDim(d, dim('aligned', pt(20, 54), pt(20, 0), pt(10, 20))); d.add(dim('aligned', pt(0, 200), pt(60, 240), pt(0, 250)));
  const s = writeDxf(d), a = recs(s, 'DIMASSOC'), g = (r: [number, string][], ...c: number[]) => r.filter(p => c.includes(p[0])).map(p => p[1]).join(' '); expect(a).toHaveLength(5);
  expect(a.map(r => g(r, 90))).toEqual(['3', '2', '15', '3', '3']); expect(a.map(r => g(r, 72))).toEqual(['13 1', '3', '13 1 13 1', '2 1', '10 8 10']); expect(g(a[3], 91)).toBe('1 4'); expect(g(a[4], 75)).toBe('0 1 0');
  const D = recs(s, 'DIMENSION'); expect(g(D[2], 100)).toContain('AcDb2LineAngularDimension'); expect(g(D[1], 70)).toBe('164'); expect(D.map(r => g(r, 102).includes('{ACAD_XDICTIONARY'))).toEqual([true, true, true, true, true, false]);
  { const h = g(a[0], 5); expect(recs(s, 'LINE').filter(l => l.some(p => p[0] === 330 && p[1] === h))).toHaveLength(1); expect(D[0].some(p => p[0] === 330 && p[1] === h)).toBe(true); } expect(s).toContain('$DIMASSOC');
  const r = readDxf(s), q = r.doc, l = q.list().filter((e): e is DimE => e.type === 'dim'); expect(r.converted).toEqual({}); expect(l.map(kinds)).toEqual(['p1e,p2e', 'cc', 'a1e,a2e,b1e,b2e', 'p1m,p2e', 'p1n,p2p', '']); expect(q.canUndo).toBe(false);
  set(q, L, { b: pt(150, 0) }); expect(dimValue(at(q, l[0].id))).toBe(150); set(q, C, { r: 30 }); expect(dimValue(at(q, l[1].id))).toBe(30); set(q, M, { b: pt(350, 90) }); near(at(q, l[2].id).p3, 375.636, 28.7268); q.run(() => q.replace(P, O.transform(q.get(P)!, O.translate(pt(5, 5))))); near(at(q, l[3].id).p1, 35, 205);
  expect(recs(writeDxf(q), 'DIMASSOC')).toHaveLength(5);
  // hình đã khác lúc ghi liên kết: báo, không gắn sai chỗ
  const k = s.indexOf('\r\nENTITIES\r\n'), i = s.indexOf('\r\n11\r\n100.0\r\n', k), bad = s.slice(0, i) + '\r\n11\r\n99.5\r\n' + s.slice(i + 13), b = readDxf(bad); expect(b.converted).toEqual({ 'Kích thước không bám được vào hình': 1 }); expect(dimValue(b.doc.list().find((e): e is DimE => e.type === 'dim')!)).toBe(100);
});
test('khối có kích thước liên kết bên trong: lưu, mở, sửa tại chỗ', () => {
  const { d } = mk(), t = new Doc(), x = t.add(line(pt(0, 0), pt(30, 0))), y = addDim(t, dim('linear', pt(0, 0), pt(30, 0), pt(30, -5))); d.defineBlock({ name: 'BB', base: pt(0, 0), ents: [t.get(x)!, t.get(y)!] });
  const I = d.add({ type: 'insert', def: d.block('BB')!, p: pt(100, 0), sx: 1, sy: 1, rot: 0 } as InsertS), q = readDxf(writeDxf(d)).doc, b = q.block('BB')!; expect(b.ents.map(e => (e.type === 'dim' ? kinds(e) : e.type))).toEqual(['line', 'p1e,p2e']);
  { const e = new RefEdit(q, [q.get(I) as never]); expect(e.save()).toBeNull(); expect(q.block('BB')).toBe(b); }
  const e = new RefEdit(q, [q.get(I) as never]), w = e.doc, l = w.list().find(o => o.type === 'line')!; w.run(() => w.replace(l.id, { ...l, b: pt(150, 0) } as Shape)); expect(e.save()).toBeNull();
  const n = q.block('BB')!.ents.find((o): o is DimE => o.type === 'dim')!; expect(dimValue(n)).toBeCloseTo(50, 9); expect(kinds(n)).toBe('p1e,p2e'); expect(n.bond!.every(p => q.block('BB')!.ents.some(o => o.id === p.id && o.type === 'line'))).toBe(true);
});
