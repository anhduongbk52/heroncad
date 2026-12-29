import { expect, test } from 'vitest';
import { COMMANDS } from '../src/core/commands';
import { clipTo } from '../src/core/commands4';
import { Doc } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { WipeS, Entity, line, poly } from '../src/core/entities';
import { pt } from '../src/core/geom';
import { build } from '../src/core/mesh';
import { explode, grips, moveGrip, rotation, scaling, stretch, transform, trimAt } from '../src/core/ops';
import { plot } from '../src/core/plot';
import { Runner } from '../src/core/runner';

const run = () => { const h = new Runner(new Doc()), errs: string[] = []; h.register(COMMANDS); h.log = (s, e) => { if (e) errs.push(s); }; return Object.assign(h, { errs, cmd: (...a: string[]) => a.forEach(s => h.submit(s)) }); };
const tri: WipeS = { type: 'wipe', v: [pt(0, 0), pt(10, 0), pt(5, 8)] };
const wipes = (d: Doc) => d.list().filter((e): e is Entity & WipeS => e.type === 'wipe');

test('vẽ theo điểm, lùi điểm, khép kín', () => {
  const h = run(); h.cmd('WIPEOUT', '0,0', '10,0', '99,99', 'U', '5,8', ''); expect(wipes(h.doc).map(e => e.v)).toEqual([tri.v]);
  h.cmd('WIPEOUT', '0,0', '1,0', ''); expect(h.errs).toHaveLength(1); expect(wipes(h.doc)).toHaveLength(1);
});
test('lấy từ đa tuyến kín, chọn xóa hoặc giữ; đa tuyến hở hoặc có cung bị từ chối', () => {
  const h = run(), a = h.doc.add(poly([pt(0, 0), pt(9, 0), pt(9, 9)], true)), b = h.doc.add(poly([pt(20, 0), pt(29, 0), pt(29, 9)]));
  h.cmd('WIPEOUT', 'P'); h.pick(a, pt(4, 0)); h.cmd(''); expect(h.doc.get(a)).toBeTruthy(); expect(wipes(h.doc)).toHaveLength(1);
  h.cmd('WIPEOUT', ''); h.pick(a, pt(4, 0)); h.cmd('Y'); expect(h.doc.get(a)).toBeUndefined(); expect(wipes(h.doc)).toHaveLength(2);
  h.cmd('WIPEOUT', 'P'); h.pick(b, pt(24, 0)); expect(h.errs).toHaveLength(1);
});
test('chỉ chọn được bằng khung; khung ẩn thì không', () => {
  const h = run(), id = h.doc.add(tri); expect(h.hit(pt(5, 0.1), 0.5)?.id).toBe(id); expect(h.hit(pt(5, 3), 0.5)).toBeNull();
  h.cmd('WIPEOUT', 'F', '0'); expect(h.doc.wipeFrame).toBe(0); expect(h.hit(pt(5, 0.1), 0.5)).toBeNull(); expect(h.hits(pt(5, 0.1), 0.5)).toEqual([]);
  h.cmd('WIPEOUTFRAME', '2'); expect(h.doc.wipeFrame).toBe(2); h.doc.undo(); expect(h.doc.wipeFrame).toBe(0);
});
test('dời, xoay, tỷ lệ, kéo giãn, nắm đỉnh, xén khung', () => {
  const r = transform(transform(tri, rotation(pt(0, 0), Math.PI / 2)), scaling(pt(0, 0), 2)) as WipeS; expect(r.v[1].x).toBeCloseTo(0); expect(r.v[1].y).toBeCloseTo(20);
  expect((stretch(tri, { x0: 9, y0: -1, x1: 11, y1: 1 }, pt(5, 0)) as WipeS).v[1]).toEqual(pt(15, 0));
  expect(grips(tri)).toHaveLength(3); expect((moveGrip(tri, 2, pt(5, 20)) as WipeS).v[2]).toEqual(pt(5, 20));
  expect(trimAt(tri, pt(5, 0), [line(pt(3, -5), pt(3, 5)), line(pt(7, -5), pt(7, 5))])).toBeNull(); expect(explode(tri)).toBeNull();
  const c = clipTo(tri, pt(0, 0), pt(5, 8)) as WipeS[]; expect(c).toHaveLength(1); expect(c[0].type).toBe('wipe'); expect(Math.max(...c[0].v.map(p => p.x))).toBeCloseTo(5);
});
test('DXF: hình, thứ tự vẽ, khung và trong khối đều giữ nguyên', () => {
  const h = run(), d = h.doc, a = d.add(line(pt(-5, 3), pt(15, 3))), w = d.add({ type: 'wipe', v: [pt(100.125, 7), pt(130, 7.5), pt(117, 31.25), pt(101, 20)] }), z = d.add(line(pt(0, 1), pt(9, 1)));
  d.defineBlock({ name: 'CHE', base: pt(0, 0), ents: [{ ...line(pt(0, 4), pt(9, 4)), id: 1, layer: '0' }, { ...tri, id: 2, layer: '0' }] as Entity[] }); d.add({ type: 'insert', def: d.block('CHE')!, p: pt(50, 50), sx: 2, sy: 2, rot: 0 }); d.setWipeFrame(2);
  const s = writeDxf(d), r = readDxf(s); expect(r.skipped).toEqual({}); expect(r.doc.list().map(e => e.type)).toEqual(['line', 'wipe', 'line', 'insert']); expect([a, w, z]).toEqual([...[a, w, z]].sort((x, y) => x - y));
  const v = wipes(r.doc)[0].v; expect(v).toHaveLength(4); v.forEach((p, i) => { const q = (d.get(w) as Entity & WipeS).v[i]; expect(p.x).toBeCloseTo(q.x, 9); expect(p.y).toBeCloseTo(q.y, 9); });
  expect(r.doc.block('CHE')!.ents.map(e => e.type)).toEqual(['line', 'wipe']); expect(r.doc.wipeFrame).toBe(2);
  expect(s).toContain('AcDbWipeoutVariables'); expect(writeDxf(new Doc())).not.toContain('WIPEOUT');
  const again = readDxf(writeDxf(r.doc)).doc; expect(wipes(again)[0].v.every((p, i) => Math.hypot(p.x - v[i].x, p.y - v[i].y) < 1e-9)).toBe(true);
});
test('in: nền trắng nằm đúng thứ tự, khung chỉ in khi bằng 1', () => {
  const h = run(), d = h.doc; d.add(line(pt(-5, 3), pt(15, 3))); d.add(tri); d.add(line(pt(0, 1), pt(9, 1)));
  const svg = () => plot(d, { paper: 'A4', landscape: true, margin: 10, window: null, scale: null, mono: true })!.svg, count = (s: string) => (s.match(/<path /g) ?? []).length;
  const s = svg(), i = s.indexOf('fill="#ffffff"'); expect(i).toBeGreaterThan(s.indexOf('<path')); expect(s.lastIndexOf('<path')).toBeGreaterThan(i); expect(count(s)).toBe(4);
  d.setWipeFrame(2); expect(count(svg())).toBe(3); d.setWipeFrame(0); expect(count(svg())).toBe(3);
});
test('lưới card đồ họa: khung có dấu riêng, vùng che nằm trong rest', () => {
  const looks: unknown[] = [], e = { ...tri, id: 1, layer: '0' } as Entity, { mesh } = build([e], 0, 1, l => looks.push(l) - 1);
  expect(mesh.rest).toEqual([e]); expect(mesh.seg.length).toBe(18); expect(looks).toMatchObject([{ wipe: 'wipe' }]);
});
test('chép và dán, hoàn tác', () => {
  const h = run(), id = h.doc.add(tri); h.sel = new Set([id]); h.cmd('COPY', '0,0', '20,0', ''); expect(wipes(h.doc)).toHaveLength(2); h.undo(); expect(wipes(h.doc)).toHaveLength(1);
});
test('DXF khai báo đúng số đối tượng của từng lớp: khai 0 thì AutoCAD biến chúng thành proxy', () => {
  const classes = (d: Doc) => { const s = writeDxf(d).split('\r\n'), n: Record<string, number> = {}, out: Record<string, string> = {}; let c = ''; const at = s.indexOf('ENTITIES') > 0 ? s.indexOf('TABLES') : 0;
    for (let i = 0; i < at; i += 2) if (s[i] === '0') c = s[i + 1] === 'CLASS' ? '?' : ''; else if (c === '?' && s[i] === '1') c = s[i + 1]; else if (c && s[i] === '91') out[c] = s[i + 1];
    for (let i = at + 1; i < s.length; i += 2) if (s[i] === '0') n[s[i + 1]] = (n[s[i + 1]] ?? 0) + 1;
    for (const k in out) expect([k, out[k]]).toEqual([k, String(n[k] ?? 0)]); return out; };
  const h = run(), d = h.doc; d.add(tri); d.defineBlock({ name: 'CHE', base: pt(0, 0), ents: [{ ...tri, id: 1, layer: '0' }] as Entity[] }); h.cmd('LAYOUT', 'N', 'Giay'); h.cmd('WIPEOUT', '10,10', '20,10', '20,20', '');
  expect(d.tab).not.toBe(0); expect(classes(d)).toEqual({ WIPEOUT: '3', WIPEOUTVARIABLES: '1' });
  const e = new Doc(); e.setWipeFrame(0); expect(classes(e)).toEqual({ WIPEOUT: '0', WIPEOUTVARIABLES: '1' });
  const g = run(); g.cmd('MLEADER', '0,0', '10,10', 'ghi chú'); g.cmd('MLEADER', '0,0', '10,20', ''); const t = classes(g.doc); expect(t.MULTILEADER).toBe('2'); expect(Number(t.MLEADERSTYLE)).toBeGreaterThan(0);
});
test('MLEADER mới: chữ gõ ngay tại chỗ, để trống thì chỉ có mũi tên', () => {
  const h = run(); h.cmd('MLEADER', '0,0', '10,10'); const r = h.req!; if (r.kind !== 'text') throw new Error(r.kind);
  expect(r.at).toMatchObject({ s: '', ha: 0 }); expect(r.ghost).toHaveLength(1); h.cmd('A\\PB'); const e = h.doc.list()[0]; expect(e).toMatchObject({ type: 'leader', text: { s: 'A\nB', p: r.at!.p, h: r.at!.h } });
  h.cmd('MLEADER', '0,0', '10,20', ''); expect(h.doc.list()).toHaveLength(2); expect(h.doc.list()[1]).not.toHaveProperty('text');
});
