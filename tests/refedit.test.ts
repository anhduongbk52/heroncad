import { describe, expect, it } from 'vitest';
import { Pt, pt } from '../src/core/geom';
import { ArcS, CircleS, Entity, HatchS, InsertS, LineS, Shape, TextS, bbox, line } from '../src/core/entities';
import { circle, rect } from '../src/core/ask';
import { BlockDef, expand, insertMat, makeAtts } from '../src/core/blocks';
import { Doc, mkLayer } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { boundOf, mkHatch } from '../src/core/hatch';
import { apply, compose, transform, translate } from '../src/core/ops';
import type { ImageS } from '../src/core/image';
import type { Ole } from '../src/core/ole';
import { local, refsIn } from '../src/core/field';
import { fieldsOf } from '../src/core/table';
import { RefEdit, inPlace, refeditCmd, refsetCmd } from '../src/core/refedit';
import { readDxf, writeDxf } from '../src/core/dxf';

type Ins = Entity & InsertS;
const text = (s: string, p: Pt, o: Partial<TextS> = {}): TextS => ({ type: 'text', p, h: 2, rot: 0, s, ha: 0, va: 0, ...o });
const def = (name: string, base: Pt, ...es: (Shape & Partial<Entity>)[]): BlockDef => ({ name, base, ents: es.map((e, i) => ({ layer: '0', ...e, id: i + 1 }) as Entity) });
const K = () => {
  const r = rect(pt(0, 0), pt(10, 6)), h = mkHatch([r.v], 'ANSI31', 1, 0), d = def('K', pt(3, 2), r, circle(pt(5, 3), 1.5), { type: 'arc', c: pt(8, 3), r: 1, a0: 0.3, a1: 2 } as ArcS, { ...line(pt(0, 0), pt(10, 6)), color: 0, ltype: 'BYBLOCK', lts: 0.5 }, h, text('Chữ', pt(1, 1)), text('X1', pt(2, 7), { tag: 'SO', prompt: 'Số' }));
  (d.ents[4] as HatchS).bond = { loops: h.loops, ids: [[1]], es: [[d.ents[0]]], flags: [1] }; return d;
};
const put = (d: Doc, name: string, p: Pt, sx = 1, sy = sx, rot = 0, layer = '0'): Ins => { const i: InsertS = { type: 'insert', def: d.block(name)!, p, sx, sy, rot }; return d.get(d.add({ ...i, att: makeAtts(i, () => `v${p.x}`) }, { layer })) as Ins; };
const near = (a: Pt, b: Pt) => { expect(a.x).toBeCloseTo(b.x, 8); expect(a.y).toBeCloseTo(b.y, 8); };
const shot = (d: Doc) => JSON.stringify(d.list().map(e => bbox(e as Shape)).map(b => [b.x0, b.y0, b.x1, b.y1].map(v => v.toFixed(6))));
const SPOTS: [string, number, number, number][] = [['thẳng', 1, 1, 0], ['xoay', 1, 1, 0.7], ['phóng to', 2.5, 2.5, 0], ['lật gương', -1, 1, 0], ['lật dọc, xoay, thu nhỏ', 0.4, -0.4, 2.1], ['lật cả hai', -2, -2, 1]];

describe('sửa khối tại chỗ', () => {
  it.each(SPOTS)('%s: nằm đúng chỗ, lưu mà không sửa thì định nghĩa y nguyên', (_, sx, sy, rot) => {
    const d = new Doc(); d.defineBlock(K()); const i = put(d, 'K', pt(100, 50), sx, sy, rot), was = d.block('K')!, n = d.depth, s = new RefEdit(d, [i]);
    const seen = s.doc.list().filter(e => !(e.type === 'text' && e.tag)).map(e => bbox(e as Shape)), real = expand({ ...i, att: undefined }).map(e => bbox(e as Shape)); seen.forEach((b, k) => { near(pt(b.x0, b.y0), pt(real[k].x0, real[k].y0)); near(pt(b.x1, b.y1), pt(real[k].x1, real[k].y1)); });
    expect(s.doc.dirty).toBe(false); expect(s.back.get(i.id)).toBeUndefined(); expect(d.get(i.id)).toBe(i);
    expect(s.save()).toBeNull(); expect(d.block('K')).toBe(was); expect(d.depth).toBe(n);
  });
  it.each(SPOTS)('%s: sửa ở đâu ghi đúng chỗ đó, phần không đụng tới vẫn là bản gốc', (_, sx, sy, rot) => {
    const d = new Doc(); d.defineBlock(K()); const i = put(d, 'K', pt(-20, 7), sx, sy, rot), was = d.block('K')!, s = new RefEdit(d, [i]), t = s.doc, m = insertMat(i), T = (e: Shape) => transform(e, compose(m, compose(translate(pt(4, -1)), s['inv'])));
    const [, c, a, , , x] = t.list(); for (const e of [c, a, x]) t.replace(e.id, T(e as Shape)); t.add(circle(apply(m, pt(20, 20)), 3 * Math.abs(sx)), { layer: '0' });
    expect(s.save()).toBeNull(); const n = d.block('K')!.ents; expect(n).toHaveLength(8); for (const k of [0, 3, 4, 6]) expect(n[k]).toBe(was.ents[k]);
    near((n[1] as CircleS).c, pt(9, 2)); expect((n[1] as CircleS).r).toBeCloseTo(1.5); const o = n[2] as ArcS; near(o.c, pt(12, 2)); expect(o.a0).toBeCloseTo(0.3); expect(o.a1).toBeCloseTo(2);
    const w = n[5] as TextS; near(w.p, pt(5, 0)); expect(w.h).toBeCloseTo(2); expect(Math.cos(w.rot)).toBeCloseTo(1); near((n[7] as CircleS).c, pt(20, 20)); expect((n[7] as CircleS).r).toBeCloseTo(3); expect(new Set(n.map(e => e.id)).size).toBe(8);
  });
  it.each([...SPOTS, ['xoay 0,5, phóng 2', 2, 2, 0.5], ['đứng', 1, 1, Math.PI / 2]] as typeof SPOTS)('%s: ảnh OLE dời đi dời lại giữ cỡ, làm nhiều lần không phình', (_, sx, sy, rot) => {
    const ole = { head: [], tail: [], data: new Uint8Array(), at: [pt(0, 0), pt(1, 1)] } as unknown as Ole, img = (w: number, h: number, name = 'O'): ImageS => ({ type: 'image', def: { name, path: 'OLE', w: 1, h: 1, state: 'ok', ole }, o: pt(4, 5), u: pt(w, 0), v: pt(0, h) });
    const d = new Doc(); d.defineBlock(def('B', pt(1, 1), img(12, 3), line(pt(0, 0), pt(9, 9)))); const i = put(d, 'B', pt(30, 20), sx, sy, rot), was = d.block('B')!.ents[0] as Entity & ImageS, M = (m: Pt) => translate(m), get = (k = 0) => d.block('B')!.ents[k] as Entity & ImageS, v = apply(insertMat(i), pt(3, 2)), z = apply(insertMat(i), pt(0, 0)), go = pt(v.x - z.x, v.y - z.y);
    const edit = (f: (s: RefEdit, e: Entity & ImageS) => void) => { const s = new RefEdit(d, [d.get(i.id) as Ins]); f(s, s.doc.list()[0] as Entity & ImageS); expect(s.save()).toBeNull(); };
    edit((s, e) => { s.doc.replace(e.id, transform(transform(e, M(go)), M(pt(-go.x, -go.y)))); }); near(get().o, was.o); near(get().u, was.u); near(get().v, was.v);
    for (let n = 1; n < 4; n++) { edit((s, e) => { s.doc.replace(e.id, transform(e, M(go))); }); near(get().o, pt(4 + 3 * n, 5 + 2 * n)); near(get().u, was.u); near(get().v, was.v); }
    edit((s, e) => { s.doc.add(transform(e, M(go)), { layer: '0' }); s.doc.replace(e.id, transform(e, { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 })); }); expect(get().u.x).toBeCloseTo(24); expect(get().v.y).toBeCloseTo(6); expect(get(2).u.x).toBeCloseTo(12); expect(get(2).v.y).toBeCloseTo(3);
    const x = d.add(img(8, 2, 'X')); edit(s => { s.take([x]); }); const y = d.block('B')!.ents.at(-1) as Entity & ImageS, k = Math.abs(sx), t = Math.abs(Math.sin(rot)) > Math.abs(Math.cos(rot)); expect(y.u.x).toBeCloseTo((t ? 2 : 8) / k); expect(y.v.y).toBeCloseTo((t ? 8 : 2) / k);
  });
  it('hai chỗ chèn khác góc, khác tỷ lệ cùng đổi; hoàn tác một bước; bỏ thì bản vẽ nguyên vẹn', () => {
    const d = new Doc(); d.defineBlock(K()); const a = put(d, 'K', pt(0, 0)), b = put(d, 'K', pt(80, 0), -3, 3, 1), before = shot(d), n = d.depth;
    const s = new RefEdit(d, [b]); s.doc.remove(s.doc.list()[1].id); s.doc.add(line(apply(insertMat(b), pt(0, 0)), apply(insertMat(b), pt(0, 40))), { layer: '0' }); expect(shot(d)).toBe(before); expect(d.depth).toBe(n); // chưa lưu thì bản vẽ chính không đổi
    s.save(); expect(d.depth).toBe(n + 1); for (const i of [a, b]) { const e = d.get(i.id) as Ins, l = expand(e), z = l[l.length - 2] as LineS; expect(l.filter(x => x.type === 'circle')).toHaveLength(0); near(z.b, apply(insertMat(e), pt(0, 40))); expect(e.att).toEqual(i.att); }
    d.undo(); expect(shot(d)).toBe(before); d.redo(); expect(shot(d)).not.toBe(before);
  });
  it('khối lồng: đi từ ngoài vào trong, chỉ sửa khối được chọn, phần khác của khối ngoài thành nền', () => {
    const d = new Doc(); d.defineBlock(def('CON', pt(1, 1), rect(pt(0, 0), pt(4, 4)))); d.defineBlock(def('CHA', pt(5, 0), circle(pt(30, 0), 2), { type: 'insert', def: d.block('CON')!, p: pt(10, 10), sx: 2, sy: 2, rot: 0.5 } as InsertS));
    const i = put(d, 'CHA', pt(200, 0), 1.5, -1.5, 0.3), h = new Runner(d); let s: RefEdit | null = null; h.register(COMMANDS);
    const v = (expand(i)[1] as unknown as { v: Pt[] }).v; h.exec({ name: 'REFEDIT', aliases: [], label: '', group: '' }, refeditCmd(h, x => { s = x; }, () => {})); h.pick(i.id, pt((v[0].x + v[1].x) / 2, (v[0].y + v[1].y) / 2)); expect(h.req).toMatchObject({ opts: { 1: 'CHA', 2: 'CON' } }); h.submit('2');
    const e = s! as RefEdit; expect(e.def.name).toBe('CON'); near((e.doc.list()[0] as unknown as { v: Pt[] }).v[0], v[0]); expect(expand(e.back.get(i.id) as Ins).map(x => x.type)).toEqual(['circle']);
    e.doc.add(circle(v[2], 3), { layer: '0' }); expect(e.save()).toBeNull(); const c = d.block('CON')!.ents[1] as CircleS; near(c.c, pt(4, 4)); expect(c.r).toBeCloseTo(1); expect(expand(d.get(i.id) as Ins)).toHaveLength(3); expect(d.block('CHA')!.ents).toHaveLength(2);
  });
  it('tỷ lệ X khác Y: nói rõ và mời mở BEDIT, không sửa tại chỗ', () => {
    const d = new Doc(); d.defineBlock(K()); const i = put(d, 'K', pt(0, 0), 2, 1), h = new Runner(d), out: string[] = [], said: string[] = []; h.log = s => { said.push(s); }; h.sel = new Set([i.id]);
    h.exec({ name: 'REFEDIT', aliases: [], label: '', group: '' }, refeditCmd(h, () => out.push('tại chỗ'), b => out.push(b.name))); h.submit(''); expect(out).toEqual(['K']); expect(said.join()).toContain('K'); expect(() => new RefEdit(d, [i])).toThrow();
  });
  it('REFSET: đưa vào, bớt ra, hoàn tác từng bước, lưu một bước', () => {
    const d = new Doc(); d.addLayer(mkLayer('A')); d.defineBlock(K()); const i = put(d, 'K', pt(50, 0), 2, 2, Math.PI / 2), o = d.add(circle(pt(0, 0), 4), { layer: 'A', color: 3 }), z = d.add(line(pt(0, 0), pt(1, 1)), { layer: '0' }), h = new Runner(d), s = new RefEdit(d, [i]), t = s.doc, n = d.depth, was = shot(d);
    h.doc = t; h.ref = s; const go = (w: 'A' | 'R') => h.exec({ name: 'REFSET', aliases: [], label: '', group: '' }, refsetCmd(h, w));
    go('A'); expect(h.hit(pt(4, 0), 0.1)?.id).toBe(o); expect(h.hit(apply(s.m, pt(0, 3)), 0.1)).toBeNull(); h.sel.add(o); h.submit(''); expect(h.sel.size).toBe(0); expect(t.list()).toHaveLength(8); expect(s.back.get(o)).toBeUndefined();
    t.undo(); expect(s.back.get(o)).toBeTruthy(); expect(t.list()).toHaveLength(7); t.redo(); expect(s.back.get(o)).toBeUndefined();
    go('R'); h.sel.add(t.list()[1].id); h.submit(''); expect(t.list()).toHaveLength(7); expect(s.back.list().map(e => e.type)).toEqual(['line', 'circle']); expect(shot(d)).toBe(was);
    expect(s.save()).toBeNull(); expect(d.depth).toBe(n + 1); expect(d.list().map(e => e.type)).toEqual(['insert', 'line', 'circle']); expect(d.get(z)).toBeTruthy();
    const c = d.block('K')!.ents.at(-1) as CircleS & Entity; expect(c).toMatchObject({ type: 'circle', layer: 'A', color: 3 }); expect(c.r).toBeCloseTo(2); near(apply(insertMat(i), c.c), pt(0, 0)); const u = d.list()[2] as CircleS; expect(u.r).toBeCloseTo(3); near(u.c, apply(insertMat(i), pt(5, 3)));
    d.undo(); expect(shot(d)).toBe(was); expect(d.block('K')!.ents).toHaveLength(7);
  });
  it('chọn trước đối tượng ngoài rồi thêm; lệnh khác không đụng tới; hoàn tác một lần trả lại đủ', () => {
    const d = new Doc(); d.addLayer({ ...mkLayer('KHOA'), locked: true }); d.defineBlock(K()); const i = put(d, 'K', pt(50, 0)), a = d.add(circle(pt(0, 0), 4), { layer: '0' }), b = d.add(line(pt(0, 20), pt(9, 20)), { layer: '0' }), x = d.add(circle(pt(0, 40), 4), { layer: 'KHOA' }), was = shot(d);
    const h = new Runner(d); h.register(COMMANDS); const s = new RefEdit(d, [i]), t = s.doc; h.doc = t; h.ref = s; const add = () => h.exec({ name: 'REFSET', aliases: [], label: '', group: '' }, refsetCmd(h, 'A')), inside = t.list()[1].id;
    h.takeFar([a, b, x, inside, 999]); expect([...h.far]).toEqual([a, b]); h.takeFar([b], true); expect([...h.far]).toEqual([a]);
    h.sel = new Set([inside]); h.start('ERASE'); expect(h.far.size).toBe(0); expect(t.list()).toHaveLength(6); expect(s.back.get(a)).toBeTruthy(); h.undo(); expect(t.list()).toHaveLength(7);
    h.takeFar([a]); h.cancel(true); expect(h.far.size).toBe(1); h.cancel(); expect(h.far.size).toBe(0);
    h.sel = new Set([inside]); h.takeFar([a, b]); add(); expect(h.active).toBeNull(); expect(h.far.size).toBe(0); expect(t.list()).toHaveLength(9); expect(s.back.get(a)).toBeUndefined();
    add(); expect(h.req?.kind).toBe('select'); h.cancel();
    expect(s.save()).toBeNull(); expect(d.block('K')!.ents).toHaveLength(9); expect(d.list().map(e => e.id)).toEqual([i.id, x]); d.undo(); expect(shot(d)).toBe(was); expect(d.block('K')!.ents).toHaveLength(7);
  });
  it('lần chèn nào chuyển sang sửa tại chỗ được', () => {
    const d = new Doc(); d.addLayer({ ...mkLayer('KHOA'), locked: true }); d.defineBlock(K());
    expect([put(d, 'K', pt(0, 0), -2, 2, 1), put(d, 'K', pt(0, 0), 2, 1), put(d, 'K', pt(0, 0), 1, 1, 0, 'KHOA'), d.get(d.add(circle(pt(0, 0), 1), { layer: '0' })), undefined].map(e => inPlace(d, e))).toEqual([true, false, false, false, false]);
  });
  it('đưa vào rồi trả lại ngay: đối tượng giữ id cũ; khối chứa chính nó thì từ chối', () => {
    const d = new Doc(); d.defineBlock(K()); const i = put(d, 'K', pt(0, 0)), j = put(d, 'K', pt(90, 0)), o = d.add(circle(pt(0, 60), 4), { layer: '0' }), s = new RefEdit(d, [i]);
    s.give(s.take([o])); s.save(); expect(d.list().filter(e => e.type === 'circle')).toHaveLength(1); expect(d.block('K')!.ents).toHaveLength(7); expect(() => new RefEdit(d, [i]).take([j.id])).toThrow();
  });
  it('mặt cắt vẫn liên kết khi đổi layer, thứ tự; thuộc tính đã dời của từng chỗ chèn đứng yên; layer mới được thêm', () => {
    const d = new Doc(); d.defineBlock(K()); const i = put(d, 'K', pt(0, 0), 1, 1, 1), j = put(d, 'K', pt(50, 0)); d.replace(j.id, { ...j, att: j.att!.map(a => ({ ...a, p: pt(77, 77) })) });
    const s = new RefEdit(d, [i]), t = s.doc, id = t.list().map(e => e.id); t.addLayer(mkLayer('MỚI')); t.setProps([id[4]], { layer: 'MỚI' }); t.order([id[1]], 'back'); t.order([id[0]], 'front'); s.save();
    const b = d.block('K')!, h = b.ents.find(e => e.type === 'hatch') as HatchS & Entity; expect(b.ents.map(e => e.type)).toEqual(['circle', 'arc', 'line', 'hatch', 'text', 'text', 'poly']); expect(h.layer).toBe('MỚI'); expect(boundOf(h, k => b.ents.find(e => e.id === k))?.[0]).toHaveLength(1);
    expect(d.layers.map(l => l.name)).toContain('MỚI'); expect((d.get(j.id) as Ins).att![0]).toMatchObject({ p: pt(77, 77), s: 'v50' }); expect(b.ents[2]).toMatchObject({ color: 0, ltype: 'BYBLOCK', lts: 0.5 });
  });
  it('sửa ATTDEF: giá trị ở từng chỗ chèn giữ nguyên; ghi DXF rồi đọc lại vẫn đúng', () => {
    const d = new Doc(); d.defineBlock(K()); const i = put(d, 'K', pt(0, 0), 2, 2, 0.4); put(d, 'K', pt(50, 0)); const s = new RefEdit(d, [i]), t = s.doc, a = t.list()[6] as TextS & Entity; t.replace(a.id, { ...a, h: 6 }); s.save();
    const r = readDxf(writeDxf(d)).doc, l = r.list() as Ins[]; expect((r.block('K')!.ents[6] as TextS)).toMatchObject({ tag: 'SO', s: 'X1' }); expect((r.block('K')!.ents[6] as TextS).h).toBeCloseTo(3); expect(l.map(e => e.att![0].s)).toEqual(['v0', 'v50']); expect(l[0].att![0].h).toBeCloseTo(6); expect(shot(r)).toBe(shot(d));
  });
  it('chữ lộn ngược trong khối lật gương không bị xoay khi sửa', () => {
    const d = new Doc(); d.defineBlock(def('C', pt(0, 0), text('ABC', pt(0, 0), { rot: Math.PI }))); const i = put(d, 'C', pt(9, 9), -1, 1), s = new RefEdit(d, [i]), e = s.doc.list()[0]; s.doc.replace(e.id, transform(e as Shape, translate(pt(-5, 0)))); s.save();
    const w = d.block('C')!.ents[0] as TextS; near(w.p, pt(5, 0)); expect(w.rot).toBeCloseTo(Math.PI);
  });
  it('trường trong khối: không nhầm sang đối tượng khác khi id đổi', () => {
    const f = (id: number) => ({ fld: { t: `%<\\AcObjProp Object(%<\\_ObjId ${id}>%).Radius>%`, v: '4' } }), d = new Doc(), o = d.add(circle(pt(0, 60), 4), { layer: '0' }); d.defineBlock(K()); const i = put(d, 'K', pt(0, 0)), s = new RefEdit(d, [i]), t = s.doc, c = t.list()[1].id;
    expect(t.env().get(o)?.type).toBe('circle'); t.add({ ...text('4', pt(0, 0)), ...f(o) } as TextS, { layer: '0' }); t.add({ ...text('4', pt(0, 9)), ...f(c) } as TextS, { layer: '0' }); s.save();
    const [a, b] = d.block('K')!.ents.slice(-2) as TextS[]; expect(a.fld?.t).toContain(`ObjId ${o}>`); const r = d.block('K')!.ents[1]; expect(b.fld?.t).toContain(`ObjId ${local(r.id)}>`); expect(new RefEdit(d, [d.get(i.id) as Ins]).doc.list().filter(e => fieldsOf(e).some(x => refsIn(x.t).some(k => k > 1000000)))).toHaveLength(1);
  });
  it('trong layout: khối trên giấy, đối tượng trả ra nằm trên giấy', () => {
    const d = new Doc(); d.defineBlock(K()); d.go(d.layouts[0].id); const i = put(d, 'K', pt(20, 20)), s = new RefEdit(d, [i]); expect(s.doc.space).toBe(0); expect(s.doc.list()).toHaveLength(7); s.give([s.doc.list()[1].id]); s.save(); expect(d.list().map(e => e.type)).toEqual(['insert', 'circle']); expect(d.list(0)).toHaveLength(0); expect('sp' in d.block('K')!.ents[0]).toBe(false);
  });
});
