import { expect, test } from 'vitest';
import { Doc, mkLayer } from '../src/core/doc';
import { DimS, Entity, PolyS, Shape, TextS, dimGeo, dimValue, line, poly, prims } from '../src/core/entities';
import { readDxf, writeDxf } from '../src/core/dxf';
import { circle } from '../src/core/ask';
import { COMMANDS } from '../src/core/commands';
import { Runner } from '../src/core/runner';
import { dist, primAt, primTangent, pt } from '../src/core/geom';
import { grips, moveGrip } from '../src/core/ops';
import { justify, reverse, trimSide } from '../src/core/commands8';

const seg = (y: number) => line(pt(0, y), pt(10, y));
const mk = () => { const d = new Doc(), h = new Runner(d), out: string[] = []; h.log = s => out.push(s); h.register(COMMANDS); return { d, h, out, run: (cmd: string, sel: number[], ...a: string[]) => { h.cancel(); h.sel = new Set(sel); h.start(cmd); a.forEach(x => h.submit(x)); } }; };
const at = (h: Runner, id: number, x: number, y: number) => h.pick(id, pt(x, y));

test('GROUP: tạo có tên, chọn cả nhóm, chép thành nhóm mới, hoàn tác, bỏ nhóm', () => {
  const { d, h, run } = mk(), a = d.add(seg(0)), b = d.add(seg(1)), c = d.add(seg(5)); d.commit();
  h.start('GROUP'); h.submit('N'); h.submit('Cum1'); h.sel = new Set([a, b]); h.submit('');
  expect(d.group('cum1')!.ids).toEqual([a, b]); expect(new Set(h.kin(a))).toEqual(new Set([a, b])); expect(h.kin(c)).toEqual([c]);
  run('COPY', [a, b], '0,0', '100,0', ''); expect(d.groups.length).toBe(2); expect(d.groups[1].anon).toBe(true); expect(d.groups[1].ids.length).toBe(2);
  run('COPY', [a], '0,0', '0,50', ''); expect(d.groups.length).toBe(2); // chép một phần thì không thành nhóm
  h.undo(); h.undo(); expect(d.groups.length).toBe(1);
  run('ERASE', [a, b]); expect(d.groups.length).toBe(0); h.start('OOPS'); expect(d.group('Cum1')!.ids).toEqual([a, b]);
  Runner.groupPick = false; expect(h.kin(a)).toEqual([a]); Runner.groupPick = true;
  run('UNGROUP', [a]); expect(d.groups.length).toBe(0); expect(d.list().length).toBe(3); h.undo(); expect(d.groups.length).toBe(1);
});
test('GROUPEDIT thêm, bớt, đổi tên; đổi thứ tự vẽ và cắt không làm mất nhóm', () => {
  const { d, h, run } = mk(), a = d.add(seg(0)), b = d.add(seg(1)), c = d.add(seg(5)); d.commit(); run('GROUP', [a, b]);
  run('GROUPEDIT', [a], 'A'); h.sel = new Set([c]); h.submit(''); expect(d.groups[0].ids).toEqual([a, b, c]);
  run('GROUPEDIT', [a], 'R'); h.sel = new Set([b]); expect(h.kin(b)).toEqual([b]); h.submit(''); expect(d.groups[0].ids).toEqual([a, c]); expect(h.solo).toBe(false);
  run('GROUPEDIT', [a], 'REN', 'Moi'); expect(d.group('Moi')!.anon).toBeUndefined();
  const [n] = d.order([a], 'front'); d.commit(); expect(d.group('Moi')!.ids).toContain(n);
  run('BREAKATPOINT', []); at(h, n, 5, 0); h.submit('5,0'); expect(d.group('Moi')!.ids.length).toBe(3);
});
test('nhóm qua DXF và bộ nhớ tạm giữ tên, thành viên, mô tả, cách chọn', () => {
  const { d } = mk(), a = d.add(seg(0)), b = d.add(circle(pt(0, 0), 3)); d.add(seg(9)); d.addGroup([a, b], 'Bu lông', { desc: 'M8', off: true }); d.addGroup([b, a]);
  const r = readDxf(writeDxf(d)).doc; expect(r.groups.map(g => [g.name, g.desc, !!g.off, !!g.anon, g.ids.map(i => r.get(i)!.type).sort()])).toEqual([['Bu lông', 'M8', true, false, ['circle', 'line']], ['*A1', undefined, false, true, ['circle', 'line']]]);
});
test('ẩn tạm: không thấy, không chọn được, hiện lại đủ', () => {
  const { d, h, run } = mk(), a = d.add(seg(0)), b = d.add(seg(1)); d.commit();
  run('HIDEOBJECTS', [a]); expect(d.visible().map(e => e.id)).toEqual([b]); expect(d.near({ x0: 0, y0: 0, x1: 1, y1: 0 }).length).toBe(0); expect(d.isEditable(d.get(a)!)).toBe(false); expect(d.slots()[0]).toBeUndefined();
  expect(readDxf(writeDxf(d)).doc.list().length).toBe(2); h.start('UNISOLATE'); expect(d.visible().length).toBe(2);
  run('ISOLATE', [a]); expect(d.visible().map(e => e.id)).toEqual([a]);
});
test('REVERSE, BLEND, EXTRIM', () => {
  const p: PolyS = { type: 'poly', closed: true, v: [{ x: 0, y: 0, b: 1, w0: 1, w1: 2 }, { x: 4, y: 0, b: 0 }, { x: 4, y: 4, b: 0 }] }, r = reverse(p) as PolyS, L = (e: Shape) => prims(e).map(k => primAt(k, 0.5)).sort((a, b) => a.x - b.x || a.y - b.y);
  L(p).forEach((q, i) => expect(dist(q, L(r)[i])).toBeLessThan(1e-9)); expect((reverse(r) as PolyS).v.map(v => [v.x, v.y, v.b + 0, v.w0, v.w1])).toEqual(p.v.map(v => [v.x, v.y, v.b, v.w0, v.w1]));
  const { d, h } = mk(), a = d.add(line(pt(0, 0), pt(10, 0))), b = d.add(line(pt(20, 10), pt(20, 20))); h.start('BLEND'); at(h, a, 9, 0); at(h, b, 20, 11);
  const s = prims(d.list().at(-1)!); expect(primAt(s[0], 0)).toEqual(pt(10, 0)); expect(dist(primAt(s[0], 1), pt(20, 10))).toBeLessThan(1e-9); expect(Math.abs(primTangent(s[0], 0).y)).toBeLessThan(1e-9); expect(Math.abs(primTangent(s[0], 1).x)).toBeLessThan(1e-9);
  const cut = trimSide(line(pt(-10, 0), pt(10, 0)), circle(pt(0, 0), 5), pt(1, 1))!; expect(cut.length).toBe(2); expect(cut.map(e => dist(primAt(prims(e)[0], 0), primAt(prims(e)[0], 1)))).toEqual([5, 5]);
  const half = trimSide(circle(pt(0, 0), 5), line(pt(-9, 0), pt(9, 0)), pt(0, 3))!; expect(half.length).toBe(1); expect(primAt(prims(half[0])[0], 0.5).y).toBeCloseTo(-5);
});
test('chữ: đổi căn không xê dịch, gộp theo thứ tự trên xuống, đánh số', () => {
  const t: TextS = { type: 'text', p: pt(3, 4), h: 2, rot: 0.3, s: 'AB\nC', ha: 0, va: 0 };
  for (const [a, v] of [[2, 3], [1, 2], [0, 1]] as const) { const n = justify(justify(t, a, v), 0, 0); expect(dist(n.p, t.p)).toBeLessThan(1e-9); }
  const { d, run } = mk(), mkT = (s: string, y: number) => d.add({ type: 'text', p: pt(0, y), h: 2, rot: 0, s, ha: 0, va: 0 }), ids = [mkT('ba', 0), mkT('mot', 20), mkT('hai', 10)]; d.commit();
  run('TCOUNT', ids, 'Y', '1', '1', 'P'); expect(ids.map(i => (d.get(i) as TextS).s)).toEqual(['3 ba', '1 mot', '2 hai']);
  run('TXT2MTXT', ids); expect(d.list().length).toBe(1); expect((d.list()[0] as TextS).s).toBe('1 mot\n2 hai\n3 ba');
});
test('chữ kích thước dời, xoay, đường gióng nghiêng, chiều dài cung: DXF giữ nguyên', () => {
  const { d, h, run } = mk(), k = { h: 2.5, dec: 2, rot: 0 }, a = d.add({ type: 'dim', kind: 'linear', p1: pt(0, 0), p2: pt(100, 0), p3: pt(0, 20), ...k }), arc = d.add({ type: 'arc', c: pt(0, 0), r: 50, a0: 0, a1: Math.PI / 2 }); d.commit();
  h.start('DIMTEDIT'); at(h, a, 50, 20); h.submit('70,30'); let e = d.get(a) as Entity & DimS; expect(e.p3.y).toBeCloseTo(30); expect(dist(dimGeo(e).at, pt(70, 31.875))).toBeLessThan(1e-9); expect(dimValue(e)).toBe(100);
  run('DIMEDIT', [a], 'R', '45'); run('DIMEDIT', [a], 'O', '60');
  h.start('DIMARC'); at(h, arc, 35.355, 35.355); h.submit('45,45'); const c = d.list().at(-1) as Entity & DimS; expect(dimValue(c)).toBeCloseTo(25 * Math.PI, 9); expect(dimGeo(c).text.s).toMatch(/^78[.,]54/); expect(dimGeo(c).deco.length).toBeGreaterThanOrEqual(12);
  const r = readDxf(writeDxf(d)).doc.list().filter((x): x is Entity & DimS => x.type === 'dim'); e = d.get(a) as Entity & DimS;
  expect(dist(dimGeo(r[0]).at, dimGeo(e).at)).toBeLessThan(1e-6); expect(r[0].ta).toBeCloseTo(Math.PI / 4); expect(r[0].ob).toBeCloseTo(Math.PI / 3); expect(r[1].arc).toBe(true); expect(r[1].text).toBeUndefined(); expect(dimValue(r[1])).toBeCloseTo(25 * Math.PI, 6);
  const g = grips(e); expect(dist(g[3], dimGeo(e).at)).toBeLessThan(1e-9); expect(dist(dimGeo(moveGrip(e, 3, pt(20, 40)) as DimS).at, pt(20, 40))).toBeLessThan(1e-9);
  run('DIMEDIT', [a], 'H'); expect((d.get(a) as DimS).tp).toBeUndefined();
});
test('DIMSPACE, DIMOVERRIDE, RENAME, LAYERP, SETBYLAYER, COPYTOLAYER', () => {
  const { d, h, run } = mk(), dim = (y: number): Shape => ({ type: 'dim', kind: 'aligned', p1: pt(0, 0), p2: pt(50, 0), p3: pt(0, y), h: 2, dec: 0, rot: 0 }), [a, b, c] = [10, 13, 40].map(y => d.add(dim(y))); d.commit();
  h.start('DIMSPACE'); at(h, a, 25, 10); h.sel = new Set([c, b]); h.submit(''); h.submit('8'); expect([a, b, c].map(i => (d.get(i) as DimS).p3.y)).toEqual([10, 18, 26]);
  run('DIMOVERRIDE', [a], 'DIMTXT', '5', 'DIMSE1', '1', ''); const o = d.get(a) as DimS; expect(o.ov?.se1).toBe(1); expect(o.h).toBeGreaterThan(2);
  run('DIMOVERRIDE', [a], 'C'); expect((d.get(a) as DimS).ov?.se1).toBeUndefined();
  d.addLayer({ ...mkLayer('Cu'), color: 1 }); d.addLayer(mkLayer('Khac')); d.setProps([a], { layer: 'Cu', color: 3, lw: 50 }); d.commit();
  run('RENAME', [], 'LA', 'Cu', 'Moi'); expect(d.get(a)!.layer).toBe('Moi'); run('SETBYLAYER', [a]); expect('color' in d.get(a)!).toBe(false);
  run('LAYOFF', []); at(h, a, 25, 10); h.submit(''); expect(d.layer('Moi').visible).toBe(false); h.start('LAYERP'); expect(d.layer('Moi').visible).toBe(true);
  run('COPYTOLAYER', [a], 'N', 'khac'); expect(d.list().at(-1)!.layer).toBe('Khac');
});
test('khối: BURST, ATTSYNC, đổi tên; MLINE, ADDSELECTED, MULTIPLE, CAL', () => {
  const { d, h, run, out } = mk(), tag = { type: 'text', p: pt(0, 0), h: 2, rot: 0, s: 'x', ha: 0, va: 0, tag: 'SO', layer: '0', id: 1 } as Entity, def = { name: 'K', base: pt(0, 0), ents: [tag, { ...circle(pt(0, 0), 5), layer: '0', id: 2 } as Entity] };
  d.defineBlock(def); const id = d.add({ type: 'insert', def, p: pt(0, 0), sx: 1, sy: 1, rot: 0 }); d.commit();
  h.start('ATTSYNC'); at(h, id, 5, 0); expect((d.get(id) as { att?: unknown[] }).att?.length).toBe(1);
  run('RENAME', [], 'B', 'k', 'K2'); expect(d.block('K')).toBeUndefined(); expect((d.get(id) as { def: { name: string } }).def.name).toBe('K2');
  run('BURST', [id]); expect(d.list().map(e => e.type).sort()).toEqual(['circle', 'text']); expect((d.list().find(e => e.type === 'text') as TextS).tag).toBeUndefined();
  run('MLINE', [], 'S', '4', '0,0', '10,0', '10,10', ''); expect(d.groups.at(-1)!.ids.length).toBe(2);
  const red = d.add(poly([pt(0, 0), pt(1, 1)]), { layer: '0', color: 1 }); d.commit(); run('ADDSELECTED', [red], '0,0', '5,5', ''); expect(d.list().at(-1)).toMatchObject({ type: 'poly', color: 1 }); expect(d.color).toBeUndefined();
  const n = d.list().length; run('MULTIPLE', [], 'CIRCLE', '0,0', '5', '9,9', '4'); h.cancel(); expect(d.list().length).toBe(n + 2); run('CAL', [], '2*(3+4)', ''); expect(out.at(-1)).toContain('14');
});
