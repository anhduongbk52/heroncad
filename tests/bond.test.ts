import { describe, expect, it } from 'vitest';
import { Pt, pt } from '../src/core/geom';
import { Entity, HatchS, InsertS, PolyS, Shape, Vtx, bbox, line, poly } from '../src/core/entities';
import { circle, rect } from '../src/core/ask';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { boundOf, flatten } from '../src/core/hatch';
import { grips, moveGrip, rotation, transform, translate } from '../src/core/ops';
import { fitSpline } from '../src/core/spline';
import { extract, makeClip, openBlock, pasteCmd, saveBlock } from '../src/core/clip';
import { RefEdit } from '../src/core/refedit';
import { readDxf, writeDxf } from '../src/core/dxf';

type Hat = Entity & HatchS;
const mk = (...es: Shape[]) => { const d = new Doc(), h = new Runner(d); h.register(COMMANDS); const logs: string[] = []; h.log = s => { logs.push(s); }; const ids = es.map(e => d.add(e)); return { d, h, logs, ids }; };
const cmd = (h: Runner, name: string, sel: number[], ...ls: string[]) => { h.sel = new Set(sel); h.start(name); ls.forEach(l => h.submit(l)); if (h.active) h.cancel(true); h.sel.clear(); };
const hats = (d: Doc) => d.every().filter((e): e is Hat => e.type === 'hatch');
/** Chọn đối tượng rồi tạo gạch. */
const byObj = (h: Runner, ids: number[]) => { h.start('HATCH'); h.submit('S'); h.sel = new Set(ids); h.submit(''); if (h.active) h.cancel(); h.sel.clear(); return hats(h.doc).at(0)!.id; };
const byPt = (h: Runner, ...ps: Pt[]) => { h.start('HATCH'); for (const p of ps) h.point(p); h.submit(''); if (h.active) h.cancel(); return hats(h.doc).at(0)!.id; };
const area = (v: Vtx[]) => Math.abs(flatten(v).reduce((s, p, i, f) => { const q = f[(i + 1) % f.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
const box = (v: Vtx[]) => { const b = bbox({ type: 'poly', closed: true, v } as PolyS); return [b.x0, b.y0, b.x1, b.y1].map(x => Math.round(x * 1000) / 1000 + 0); };
const tied = (d: Doc, id: number) => { const e = d.get(id) as Hat; return boundOf(e, i => d.get(i))?.map(l => l.map(x => x.id)) ?? null; };
const loops = (d: Doc, id: number) => (d.get(id) as Hat).loops;
const LOST = 'Đã bỏ liên kết của vùng gạch với đường bao.';
const R = rect(pt(0, 0), pt(40, 20));
const LINES = [line(pt(0, 0), pt(40, 0)), line(pt(40, 0), pt(40, 20)), line(pt(0, 20), pt(0, 0)), line(pt(40, 20), pt(0, 20))];

describe('gạch theo đường bao', () => {
  it('tạo liên kết khi chọn đối tượng, khi bấm điểm, và theo HPASSOC', () => {
    const a = mk(R, circle(pt(15, 10), 4)); const x = byObj(a.h, a.ids); expect(tied(a.d, x)).toEqual([[a.ids[0]], [a.ids[1]]]); expect((a.d.get(x) as Hat).bond!.flags).toEqual([1, 16]);
    const b = mk(R, circle(pt(15, 10), 4)); const y = byPt(b.h, pt(2, 2)); expect(tied(b.d, y)).toEqual([[b.ids[0]], [b.ids[1]]]);
    const c = mk(...LINES); expect(tied(c.d, byPt(c.h, pt(2, 2)))![0].sort()).toEqual([...c.ids].sort());
    const e = mk(R); cmd(e.h, 'HPASSOC', [], '0'); expect(e.h.mem.hAssoc).toBe(0); expect((e.d.get(byObj(e.h, e.ids)) as Hat).bond).toBeUndefined();
  });
  it('-HATCH: nhiều điểm bấm vào một vùng gạch', () => {
    const { d, h, ids } = mk(R, circle(pt(100, 0), 5)); h.start('-HATCH'); h.point(pt(2, 2)); h.point(pt(100, 0)); h.submit(''); const x = hats(d)[0].id;
    expect(tied(d, x)).toEqual([[ids[0]], [ids[1]]]); cmd(h, 'MOVE', [ids[1]], '0,0', '0,50'); expect(box(loops(d, x)[1])).toEqual([95, 45, 105, 55]); expect(box(loops(d, x)[0])).toEqual([0, 0, 40, 20]);
  });
  const one = () => { const m = mk(R), x = byObj(m.h, m.ids); return { ...m, x, b: m.ids[0] }; };
  it('dời, phóng, xoay riêng đường bao; hoàn tác và làm lại trong một bước', () => {
    const { d, h, x, b } = one(), n = d.depth, was = d.get(x);
    cmd(h, 'MOVE', [b], '0,0', '0,50'); expect(box(loops(d, x)[0])).toEqual([0, 50, 40, 70]); expect(tied(d, x)).toEqual([[b]]); expect(d.depth).toBe(n + 1);
    h.undo(); expect(d.get(x)).toBe(was); expect(tied(d, x)).toEqual([[b]]); h.redo(); expect(box(loops(d, x)[0])).toEqual([0, 50, 40, 70]); h.undo();
    cmd(h, 'SCALE', [b], '0,0', '1.5'); expect(box(loops(d, x)[0])).toEqual([0, 0, 60, 30]);
    cmd(h, 'ROTATE', [b], '0,0', '90'); expect(box(loops(d, x)[0])).toEqual([-30, 0, 0, 60]); expect((d.get(x) as Hat).angle).toBe(0); expect(tied(d, x)).toEqual([[b]]);
  });
  it('dời hoặc xoay cả hai rồi sửa riêng đường bao vẫn theo', () => {
    const { d, h, x, b, logs } = one(); cmd(h, 'MOVE', [b, x], '0,0', '0,50'); expect(box(loops(d, x)[0])).toEqual([0, 50, 40, 70]); cmd(h, 'MOVE', [b], '0,0', '0,10'); expect(box(loops(d, x)[0])).toEqual([0, 60, 40, 80]);
    cmd(h, 'ROTATE', [b, x], '0,60', '30'); expect((d.get(x) as Hat).angle * 180 / Math.PI).toBeCloseTo(30); expect(tied(d, x)).toEqual([[b]]); expect(logs).not.toContain(LOST);
  });
  it('sửa hình đường bao: ngắt, bo góc, kéo giãn, nắm', () => {
    const { d, h, x, b } = one(); d.replace(b, { ...R, v: R.v.map((p, i) => (i === 2 ? { ...p, x: 50, y: 30 } : p)) }); expect(box(loops(d, x)[0])).toEqual([0, 0, 50, 30]); h.undo();
    h.start('BREAK'); h.pick(b, pt(20, 20)); h.point(pt(10, 20)); expect(d.get(b)).toMatchObject({ closed: false }); expect(area(loops(d, x)[0])).toBeCloseTo(800); expect(loops(d, x)[0]).toHaveLength(6); expect(tied(d, x)).toEqual([[b]]);
    cmd(h, 'MOVE', [b], '0,0', '5,0'); expect(box(loops(d, x)[0])).toEqual([5, 0, 45, 20]); h.undo(); h.undo();
    h.start('FILLET'); h.submit('R'); h.submit('5'); h.submit('P'); h.pick(b, pt(20, 20)); if (h.active) h.cancel(); expect(area(loops(d, x)[0])).toBeCloseTo(800 - (4 - Math.PI) * 25, 1); expect(tied(d, x)).toEqual([[b]]);
  });
  it('lật bỏ gốc giữ liên kết; chép, lật giữ gốc, mảng tạo liên kết mới', () => {
    const a = one(); cmd(a.h, 'MIRROR', [a.b, a.x], '0,30', '40,30', 'Y'); expect(box(loops(a.d, a.x)[0])).toEqual([0, 40, 40, 60]); expect(tied(a.d, a.x)).toEqual([[a.b]]);
    const m = one(); cmd(m.h, 'MIRROR', [m.b, m.x], '0,30', '40,30', 'N'); const c = one(); cmd(c.h, 'COPY', [c.b, c.x], '0,0', '0,50', '');
    for (const t of [m, c]) { const n = hats(t.d).find(e => e.id !== t.x)!, l = tied(t.d, n.id)!; expect(l[0][0]).not.toBe(t.b); expect(tied(t.d, t.x)).toEqual([[t.b]]); const was = loops(t.d, t.x), y = box(n.loops[0]); cmd(t.h, 'MOVE', l[0], '0,0', '3,0'); expect(box(loops(t.d, n.id)[0])).toEqual([y[0] + 3, y[1], y[2] + 3, y[3]]); expect(loops(t.d, t.x)).toBe(was); expect(t.logs).not.toContain(LOST); }
  });
  it('mất liên kết và giữ hình cuối: dời riêng gạch, xóa, phân rã, chép riêng', () => {
    for (const [name, on, args, y] of [['MOVE', 'x', ['0,0', '0,50'], 50], ['ERASE', 'b', [], 0], ['EXPLODE', 'b', [''], 0]] as [string, 'x' | 'b', string[], number][]) {
      const t = one(); cmd(t.h, name, [t[on]], ...args); expect((t.d.get(t.x) as Hat).bond, name).toBeUndefined(); expect(box(loops(t.d, t.x)[0])).toEqual([0, y, 40, y + 20]); expect(t.logs, name).toContain(LOST); t.h.undo(); expect(tied(t.d, t.x)).toEqual([[t.b]]);
    }
    const c = one(); cmd(c.h, 'COPY', [c.x], '0,0', '0,50', ''); const n = hats(c.d).find(e => e.id !== c.x)!; expect(n.bond).toBeUndefined(); expect(tied(c.d, c.x)).toEqual([[c.b]]); expect(c.logs).toContain(LOST);
  });
  it('nắm giữa của vùng gạch: dời riêng nên mất liên kết', () => {
    const { d, h, x, logs } = one(), e = d.get(x) as Hat, g = grips(e); expect(g).toHaveLength(1); d.replace(x, moveGrip(e, 0, pt(g[0].x + 5, g[0].y))); h.told();
    expect((d.get(x) as Hat).bond).toBeUndefined(); expect(box(loops(d, x)[0])).toEqual([5, 0, 45, 20]); expect(logs).toContain(LOST); expect(grips(d.get(x) as Hat).length).toBeGreaterThan(1);
  });
  it('đổi mẫu, màu, layer, thứ tự vẽ không làm mất liên kết', () => {
    const { d, h, x, b } = one(); d.setProps([x, b], { color: 1 }); d.order([b], 'front'); const [nb] = d.list().filter(e => e.type === 'poly').map(e => e.id); expect(tied(d, x)).toEqual([[nb]]); cmd(h, 'MOVE', [nb], '0,0', '1,0'); expect(box(loops(d, x)[0])).toEqual([1, 0, 41, 20]);
  });
  describe('bốn cạnh rời', () => {
    const four = (pick = false) => { const m = mk(...LINES), x = pick ? byPt(m.h, pt(3, 3)) : byObj(m.h, m.ids); return { ...m, x }; };
    it.each([false, true])('kéo góc thì theo; hở thì giữ hình cũ, khép lại thì theo tiếp (bấm điểm: %s)', p => {
      const { d, h, x, ids } = four(p); d.run(() => { d.replace(ids[1], line(pt(40, 0), pt(50, 30))); d.replace(ids[3], line(pt(50, 30), pt(0, 20))); }); expect(box(loops(d, x)[0])).toEqual([0, 0, 50, 30]); h.undo();
      cmd(h, 'MOVE', [ids[3]], '0,0', '0,5'); expect(box(loops(d, x)[0])).toEqual([0, 0, 40, 20]); expect(tied(d, x)![0]).toHaveLength(4);
      d.run(() => { d.replace(ids[1], line(pt(40, 0), pt(40, 25))); d.replace(ids[2], line(pt(0, 25), pt(0, 0))); }); expect(box(loops(d, x)[0])).toEqual([0, 0, 40, 25]); expect(tied(d, x)![0]).toHaveLength(4);
    });
    it('dời riêng gạch lúc đường bao đang hở vẫn mất liên kết', () => { const { d, h, x, ids } = four(); cmd(h, 'MOVE', [ids[3]], '0,0', '0,5'); cmd(h, 'MOVE', [x], '0,0', '9,0'); expect((d.get(x) as Hat).bond).toBeUndefined(); expect(box(loops(d, x)[0])).toEqual([9, 0, 49, 20]); });
    it('dời, chép cả bộ lúc đường bao đang hở, khép lại thì theo tiếp', () => {
      const { d, h, x, ids } = four(); cmd(h, 'MOVE', [ids[3]], '0,0', '0,5'); cmd(h, 'MOVE', [...ids, x], '0,0', '100,0'); expect(box(loops(d, x)[0])).toEqual([100, 0, 140, 20]); cmd(h, 'COPY', [...ids, x], '0,0', '0,200', ''); const n = hats(d).find(e => e.id !== x)!; expect(box(n.loops[0])).toEqual([100, 200, 140, 220]);
      for (const [i, y] of [[x, 0], [n.id, 200]]) { const top = tied(d, i)![0].filter(k => { const e = d.get(k)!; return e.type === 'line' && e.a.y === e.b.y && e.a.y > y; }); expect(top).toHaveLength(1); cmd(h, 'MOVE', top, '0,0', '0,-5'); expect(box(loops(d, i)[0])).toEqual([100, y, 140, y + 20]); cmd(h, 'MOVE', tied(d, i)![0], '0,0', '1,0'); expect(box(loops(d, i)[0])).toEqual([101, y, 141, y + 20]); }
    });
    it('xóa một cạnh thì mất', () => { const { d, h, x, ids } = four(); cmd(h, 'ERASE', [ids[0]]); expect((d.get(x) as Hat).bond).toBeUndefined(); expect(box(loops(d, x)[0])).toEqual([0, 0, 40, 20]); });
  });
  it('đảo: dời, dời ra ngoài, xóa', () => {
    const { d, h, ids } = mk(R, circle(pt(12, 10), 4), circle(pt(28, 10), 3)), x = byObj(h, ids); cmd(h, 'MOVE', [ids[1]], '0,0', '2,0'); expect(box(loops(d, x)[1])).toEqual([10, 6, 18, 14]);
    cmd(h, 'MOVE', [ids[1]], '0,0', '0,50'); expect(box(loops(d, x)[1])).toEqual([10, 56, 18, 64]); expect(tied(d, x)).toHaveLength(3); h.undo();
    cmd(h, 'ERASE', [ids[1]]); expect(tied(d, x)).toEqual([[ids[0]], [ids[2]]]); expect((d.get(x) as Hat).bond!.flags).toEqual([1, 16]); cmd(h, 'MOVE', [ids[2]], '0,0', '1,0'); expect(box(loops(d, x)[1])).toEqual([26, 7, 32, 13]);
    cmd(h, 'ERASE', [ids[0]]); expect((d.get(x) as Hat).bond).toBeUndefined(); expect(loops(d, x)).toHaveLength(2);
  });
  it('vùng giữa hai hình tròn cắt nhau: đúng phần đã chọn sau khi dời, xoay, phóng', () => {
    for (const p of [pt(-3, 0), pt(3, 0), pt(9, 0)]) {
      const { d, h, ids } = mk(circle(pt(0, 0), 5), circle(pt(6, 0), 5)), x = byPt(h, p), s = area(loops(d, x)[0]); expect(tied(d, x)![0]).toHaveLength(2);
      cmd(h, 'MOVE', ids, '0,0', '500,300'); expect(area(loops(d, x)[0])).toBeCloseTo(s, 4); const m = box(loops(d, x)[0]); expect(m[0] - 500).toBeLessThanOrEqual(p.x); expect(m[2] - 500).toBeGreaterThanOrEqual(p.x);
      cmd(h, 'ROTATE', ids, '500,300', '180'); const r = box(loops(d, x)[0]); expect(500 - r[2]).toBeLessThanOrEqual(p.x); expect(500 - r[0]).toBeGreaterThanOrEqual(p.x); cmd(h, 'SCALE', ids, '500,300', '2'); expect(area(loops(d, x)[0])).toBeCloseTo(4 * s, 3);
    }
  });
  it('vùng do các đường cắt chéo tạo thành', () => {
    const { d, h, ids } = mk(line(pt(-10, 0), pt(50, 0)), line(pt(-10, 20), pt(50, 20)), line(pt(0, -10), pt(0, 30)), line(pt(40, -10), pt(40, 30))), x = byPt(h, pt(5, 5)); expect(tied(d, x)![0]).toHaveLength(4);
    cmd(h, 'MOVE', [ids[3]], '0,0', '5,0'); expect(box(loops(d, x)[0])).toEqual([0, 0, 45, 20]); cmd(h, 'MOVE', [...ids, x], '0,0', '100,0'); expect(box(loops(d, x)[0])).toEqual([100, 0, 145, 20]); expect(tied(d, x)![0]).toHaveLength(4);
  });
  it('đường bao có khe hở nhỏ từ trước: dời cả bộ thì theo, khe rộng ra thì giữ hình cũ', () => {
    const { d, h, ids } = mk(line(pt(0, 0), pt(40, 0)), line(pt(40, 0.1), pt(40, 20)), line(pt(40, 20), pt(0, 20)), line(pt(0, 20), pt(0, 0.1))), v = R.v, x = d.add({ type: 'hatch', loops: [v], pattern: 'SOLID', scale: 1, angle: 0, lines: [] });
    d.replace(x, { ...(d.get(x) as Hat), bond: { loops: (d.get(x) as Hat).loops, ids: [ids], es: [ids.map(i => d.get(i)!)], flags: [1] } });
    cmd(h, 'MOVE', ids, '0,0', '100,0'); expect(box(loops(d, x)[0])).toEqual([100, 0, 140, 20]); cmd(h, 'MOVE', [ids[0]], '0,0', '0,-5'); expect(box(loops(d, x)[0])).toEqual([100, 0, 140, 20]); expect(tied(d, x)![0]).toHaveLength(4);
  });
  it('hai hình chữ nhật kề nhau: chỉ liên kết với hình chứa điểm bấm', () => { const { d, h, ids } = mk(rect(pt(40, 0), pt(80, 20)), R), x = byPt(h, pt(5, 5)); expect(tied(d, x)).toEqual([[ids[1]]]); cmd(h, 'ERASE', [ids[0]]); expect(tied(d, x)).toEqual([[ids[1]]]); });
  it.each([
    ['cung', () => [{ type: 'arc', c: pt(20, 0), r: 20, a0: 0, a1: Math.PI } as Shape, line(pt(0, 0), pt(40, 0))]],
    ['elip', () => [{ type: 'ellipse', c: pt(20, 10), mj: pt(20, 0), ratio: 0.5, a0: 0, a1: Math.PI * 2 } as Shape]],
    ['đường cong kín', () => [fitSpline([pt(0, 0), pt(40, 0), pt(40, 20), pt(0, 20)], true)!]],
    ['đường cong hở và đoạn thẳng', () => [fitSpline([pt(0, 0), pt(10, 30), pt(30, 30), pt(40, 0)])!, line(pt(0, 0), pt(40, 0))]],
    ['đa tuyến có cung', () => [{ type: 'poly', closed: true, v: [{ x: 0, y: 0, b: 0 }, { x: 40, y: 0, b: 1 }, { x: 40, y: 20, b: 0 }, { x: 0, y: 20, b: 0.3 }] } as Shape]],
  ] as [string, () => Shape[]][])('%s: theo khi dời, phóng, xoay và sau khi lưu mở lại', (_, f) => {
    let { d, h, ids } = mk(...f()), x = byPt(h, pt(20, 6)); const s = area(loops(d, x)[0]), b = box(loops(d, x)[0]); expect(tied(d, x)![0]).toHaveLength(ids.length);
    cmd(h, 'MOVE', ids, '0,0', '7,9'); box(loops(d, x)[0]).forEach((v, i) => expect(v).toBeCloseTo(b[i] + (i % 2 ? 9 : 7), 2)); cmd(h, 'SCALE', ids, '0,0', '2'); expect(area(loops(d, x)[0]) / s / 4).toBeCloseTo(1, 4);
    const r = readDxf(writeDxf(d)).doc, y = hats(r)[0]; expect(tied(r, y.id)![0]).toHaveLength(ids.length); const h2 = new Runner(r); h2.register(COMMANDS); cmd(h2, 'MOVE', tied(r, y.id)![0], '0,0', '100,0'); expect(box(loops(r, y.id)[0])[0]).toBeCloseTo(box(y.loops[0])[0] + 100, 2); expect(area(loops(r, y.id)[0]) / s / 4).toBeCloseTo(1, 3);
  });
  it('mở file không tính lại; hình trong file lệch đường bao vẫn giữ tới khi sửa', () => {
    const { d, x, b } = one(), t = writeDxf(d), a = readDxf(t).doc; expect(a.dirty).toBe(false); expect(a.canUndo).toBe(false); expect(hats(a)[0].loops[0]).toHaveLength(4); expect(t).toMatch(/\n71\r\n1\r\n91\r\n1\r\n/); expect(tied(a, hats(a)[0].id)).toHaveLength(1);
    d.replace(b, transform(d.get(b) as Shape, translate(pt(1, 0)))); expect(box(hats(readDxf(writeDxf(d)).doc)[0].loops[0])).toEqual(box(loops(d, x)[0]));
  });
  it('gạch bấm điểm ghi cờ 4, cỡ điểm ảnh và một điểm trong mỗi vùng; chọn đối tượng thì không', () => {
    const tail = (d: Doc) => { const t = writeDxf(d).replace(/\r/g, ''), a = t.slice(t.indexOf('AcDbHatch')), end = /\n47\n([\d.]+)\n98\n(\d+)\n((?:10\n[-\d.]+\n20\n[-\d.]+\n)*)/.exec(a); return { flags: [...a.matchAll(/\n92\n(\d+)\n72\n/g)].map(m => +m[1]), px: end && +end[1], n: end ? +end[2] : 0, at: end ? [...end[3].matchAll(/10\n(.+)\n20\n(.+)\n/g)].map(m => pt(+m[1], +m[2])) : [] }; };
    const s = one(); expect(tail(s.d)).toMatchObject({ flags: [3], px: null }); const a = mk(line(pt(-5, 0), pt(45, 0)), line(pt(-5, 20), pt(45, 20)), line(pt(0, -5), pt(0, 25)), line(pt(40, -5), pt(40, 25)), circle(pt(20, 10), 6), circle(pt(20, 10), 2)); a.h.start('-HATCH'); a.h.point(pt(3, 3)); a.h.point(pt(20, 10)); a.h.submit(''); const x = hats(a.d)[0].id;
    for (const [dx, d] of [[0, a.d], [100, a.d]] as [number, Doc][]) { if (dx) cmd(a.h, 'MOVE', a.ids, '0,0', '100,0'); const r = tail(d); const n = dx ? 3 : 4; /* dời đường bao: AutoCAD bỏ vòng lấy hai lần */ expect(r.flags).toEqual([7, 22, 6, 6].slice(0, n)); expect(r.n).toBe(n); expect(r.px).toBeCloseTo(0.01, 6); expect(r.at).toHaveLength(n); expect([r.at[1], r.at[2]]).toEqual([r.at[0], r.at[0]]); const [p, , , q] = r.at.map(p => pt(p.x - dx, p.y)); expect(p.x > 0 && p.x < 40 && p.y > 0 && p.y < 20 && Math.hypot(p.x - 20, p.y - 10) > 6).toBe(true); if (q) expect(Math.hypot(q.x - 20, q.y - 10)).toBeLessThan(2); }
    const b = readDxf(writeDxf(a.d)).doc; expect(tail(b)).toEqual(tail(a.d)); cmd(a.h, 'MOVE', [a.ids[1]], '0,0', '0,50'); expect((a.d.get(x) as Hat).bond).toBeDefined(); expect(tail(readDxf(writeDxf(a.d)).doc).flags).toEqual(tail(a.d).flags);
    const o = mk(...LINES), y = byPt(o.h, pt(3, 3)); cmd(o.h, 'MOVE', [o.ids[3]], '0,0', '0,5'); expect(tail(o.d)).toMatchObject({ flags: [3], px: null }); expect(tied(o.d, y)![0]).toHaveLength(4); // đang hở: AutoCAD dò lại sẽ không ra
  });
  describe('ghi đường bao trước gạch, giữ thứ tự vẽ', () => {
    /** Mọi handle là duy nhất; mỗi 330 trong gạch đã xuất hiện trước nó. */
    const sound = (t: string) => {
      const L = t.split('\r\n'), seen = new Set<string>(), used = new Set<string>(); let type = '', n = 0, sub = '';
      for (let i = 0; i + 1 < L.length; i += 2) { const [c, v] = [L[i], L[i + 1]]; if (c === '0') { type = v; sub = ''; } if (c === '100') sub = v; if ((c === '5' && sub !== 'AcDbSortentsTable' && type !== 'DIMSTYLE') || (c === '105' && type === 'DIMSTYLE')) { if (type !== 'SECTION') { expect(used.has(v), `${type} ${v}`).toBe(false); used.add(v); seen.add(v); } } if (type === 'HATCH' && sub === 'AcDbHatch' && c === '330') { n++; expect(seen.has(v)).toBe(true); } }
      return n;
    };
    const key = (e: Entity) => `${e.type} ${Math.round(bbox(e as Shape).x0)} ${Math.round(bbox(e as Shape).y0)}`, seq = (es: readonly Entity[]) => es.map(key);
    const scene = () => { const m = mk(R, circle(pt(15, 10), 4), rect(pt(100, 0), pt(140, 20)), line(pt(-5, -5), pt(200, -5)), circle(pt(120, 10), 3)); byObj(m.h, [m.ids[0], m.ids[1]]); byPt(m.h, pt(103, 3)); return m; };
    it('mô hình, kể cả sau DRAWORDER', () => {
      const { d } = scene(); let t = writeDxf(d); expect(sound(t)).toBe(4); expect(t).toContain('SORTENTSTABLE'); expect(seq(readDxf(t).doc.list())).toEqual(seq(d.list())); expect(d.list()[0].type).toBe('hatch');
      const c = d.list().find(e => e.type === 'circle')!, l = d.list().find(e => e.type === 'line')!; d.order([c.id], 'back'); d.order([l.id], 'back'); d.order([hats(d)[0].id], 'front'); t = writeDxf(d); expect(sound(t)).toBe(4); const r = readDxf(t).doc; expect(seq(r.list())).toEqual(seq(d.list())); expect(hats(r).every(e => tied(r, e.id))).toBe(true); expect(seq(readDxf(writeDxf(r)).doc.list())).toEqual(seq(d.list()));
    });
    it('gạch đã nằm trên đường bao thì không cần bảng thứ tự', () => { const { d } = scene(); d.order(hats(d).map(e => e.id), 'front'); const t = writeDxf(d); expect(t).not.toContain('SORTENTSTABLE'); expect(sound(t)).toBe(4); expect(seq(readDxf(t).doc.list())).toEqual(seq(d.list())); });
    it('trong khối và trên layout, có chữ, khối, LEADER cũ và nhóm xen giữa', () => {
      const { d, h } = scene(); d.add({ type: 'leader', old: true, z: 2, arms: [{ p: pt(10, 40), u: pt(1, 0), land: 2, lines: [[pt(0, 30)]] }], text: { type: 'text', p: pt(13, 40), h: 2, rot: 0, s: 'A', ha: 0, va: 0 } } as unknown as Shape); d.add({ type: 'text', p: pt(0, 60), h: 2, rot: 0, s: 'a\nb', ha: 0, va: 0 });
      d.order(d.list().filter(e => e.type === 'line' || e.type === 'leader').map(e => e.id), 'back'); d.addGroup(d.list().map(e => e.id), 'G');
      const all = d.list(), was = seq(d.list()); let r = readDxf(writeDxf(d)).doc; expect(sound(writeDxf(d))).toBe(4); expect(seq(r.list())).toEqual(was); expect(r.groups[0].ids).toHaveLength(all.length);
      h.start('BLOCK'); h.submit('KH'); h.sel = new Set(d.list().filter(e => e.type !== 'leader').map(e => e.id)); h.submit(''); h.submit('0,0'); const k = d.block('KH')!.ents; expect(sound(writeDxf(d))).toBe(4); r = readDxf(writeDxf(d)).doc; expect(seq(r.block('KH')!.ents)).toEqual(seq(k)); expect(r.block('KH')!.ents.filter(e => e.type === 'hatch' && e.bond)).toHaveLength(2);
      d.go(d.layouts[0].id); d.add(R); h.start('HATCH'); h.submit('S'); h.sel = new Set(d.list().map(e => e.id)); h.submit(''); if (h.active) h.cancel(); const p = seq(d.list()); expect(p[0]).toMatch(/^hatch/); const t = writeDxf(d); expect(sound(t)).toBe(5); r = readDxf(t).doc; r.go(r.layouts[0].id); expect(seq(r.list())).toEqual(p);
    });
  });
  it('BREAK đa tuyến kín không bỏ đoạn chứa đỉnh đầu, bấm thứ tự nào cũng vậy', () => {
    const go = (a: Pt, b: Pt) => { const t = one(); t.h.start('BREAK'); t.h.pick(t.b, a); t.h.point(b); return { ...t, v: (t.d.get(t.b) as Entity & PolyS).v.map(p => [p.x, p.y]) }; };
    for (const [a, b, want] of [[pt(10, 20), pt(20, 20), [[10, 20], [0, 20], [0, 0], [40, 0], [40, 20], [20, 20]]], [pt(10, 0), pt(30, 0), [[30, 0], [40, 0], [40, 20], [0, 20], [0, 0], [10, 0]]], [pt(10, 0), pt(0, 10), [[0, 10], [0, 0], [10, 0]]]] as [Pt, Pt, number[][]][])
      for (const t of [go(a, b), go(b, a)]) { expect(t.v).toEqual(want); if (want.length > 3) expect(tied(t.d, t.x)).toEqual([[t.b]]); else { expect((t.d.get(t.x) as Hat).bond).toBeUndefined(); expect(box(loops(t.d, t.x)[0])).toEqual([0, 0, 40, 20]); } }
  });
  it('dời gạch cùng đường ngoài mà bỏ quên đảo: mất liên kết, lỗ dời theo', () => {
    const { d, h, ids, logs } = mk(R, circle(pt(15, 10), 4)), x = byObj(h, ids); cmd(h, 'MOVE', [x, ids[0]], '0,0', '0,50'); expect((d.get(x) as Hat).bond).toBeUndefined(); expect(box(loops(d, x)[1])).toEqual([11, 56, 19, 64]); expect(logs).toContain(LOST);
    h.undo(); cmd(h, 'MOVE', [x, ids[1]], '0,0', '0,50'); expect((d.get(x) as Hat).bond).toBeUndefined(); expect(box(loops(d, x)[0])).toEqual([0, 50, 40, 70]);
  });
  it('dán, tách file, tạo khối, phá khối, sửa khối', () => {
    const { d, h, x, b } = one(), es = [d.get(b)!, d.get(x)!]; h.exec({ name: 'P', aliases: [], label: '', group: '' }, pasteCmd(h, makeClip(d, es, pt(0, 0)), 'at')); h.point(pt(0, 100)); const n = hats(d).find(e => e.id !== x)!; expect(tied(d, n.id)![0][0]).not.toBe(b); expect(box(n.loops[0])).toEqual([0, 100, 40, 120]);
    const w = extract(d, es), y = hats(w)[0].id; expect(tied(w, y)).toHaveLength(1);
    const o = mk(); o.h.exec({ name: 'P', aliases: [], label: '', group: '' }, pasteCmd(o.h, makeClip(w, w.list(), pt(0, 0)), 'orig')); expect(tied(o.d, hats(o.d)[0].id)).toHaveLength(1);
    cmd(h, 'BLOCK', []); h.start('BLOCK'); h.submit('KH'); h.sel = new Set([b, x]); h.submit(''); h.submit('0,0'); const k = d.block('KH')!, inK = (e: Hat, l: Entity[]) => boundOf(e, i => l.find(q => q.id === i)); expect(inK(k.ents.find((e): e is Hat => e.type === 'hatch')!, k.ents)).toHaveLength(1);
    const t = openBlock(d, k), th = hats(t)[0], tb = t.list().find(e => e.type === 'poly')!; expect(tied(t, th.id)).toEqual([[tb.id]]); t.replace(tb.id, transform(tb as Shape, translate(pt(0, 7)))); expect(saveBlock(d, t, 'KH')).toBeNull();
    const k2 = d.block('KH')!, kh = k2.ents.find((e): e is Hat => e.type === 'hatch')!; expect(box(kh.loops[0])).toEqual([0, 7, 40, 27]); expect(inK(kh, k2.ents)).toHaveLength(1);
    const ins = d.list().find((e): e is Entity & InsertS => e.type === 'insert')!; cmd(h, 'EXPLODE', [ins.id], ''); const out = hats(d).filter(e => e.id !== n.id); expect(out).toHaveLength(1); const m = tied(d, out[0].id)!; cmd(h, 'MOVE', m[0], '0,0', '0,3'); expect(box(loops(d, out[0].id)[0])).toEqual([0, 10, 40, 30]);
  });
  it('REFEDIT: sửa đường bao trong khối, xóa đường bao trong khối', () => {
    const { d, h, x, b } = one(); h.start('BLOCK'); h.submit('KH'); h.sel = new Set([b, x]); h.submit(''); h.submit('0,0'); const id = d.list().find(e => e.type === 'insert')!.id; d.replace(id, transform(d.get(id) as Shape, rotation(pt(0, 0), Math.PI / 2)));
    const open = () => new RefEdit(d, [d.get(id) as Entity & InsertS]), s = open(), p = s.doc.list().find(e => e.type === 'poly')!; s.doc.replace(p.id, transform(p as Shape, translate(pt(0, 5)))); expect(s.save()).toBeNull();
    const k = d.block('KH')!, kh = k.ents.find((e): e is Hat => e.type === 'hatch')!; expect(box(kh.loops[0])).toEqual([5, 0, 45, 20]); expect(boundOf(kh, i => k.ents.find(q => q.id === i))).toHaveLength(1);
    const s2 = open(); s2.doc.remove(s2.doc.list().find(e => e.type === 'poly')!.id); expect(s2.save()).toBeNull(); const only = d.block('KH')!.ents; expect(only).toHaveLength(1); expect((only[0] as Hat).bond).toBeUndefined(); expect(box((only[0] as Hat).loops[0])).toEqual([5, 0, 45, 20]);
  });
  it('bản nháp của trợ lý nhập lại thành một bước, gạch theo đúng', () => { const { d, h, x, b } = one(), f = d.fork(), n = d.depth; f.replace(b, transform(f.get(b) as Shape, translate(pt(0, 8)))); d.absorb(f); expect(box(loops(d, x)[0])).toEqual([0, 8, 40, 28]); expect(d.depth).toBe(n + 1); h.undo(); expect(box(loops(d, x)[0])).toEqual([0, 0, 40, 20]); });
  it('bản vẽ nhiều vùng gạch: chỉ tính lại vùng bị ảnh hưởng', () => {
    const { d } = mk(), h = new Runner(d); h.register(COMMANDS); const ids: number[] = []; d.run(() => { for (let i = 0; i < 3000; i++) ids.push(d.add(poly([pt(i * 10, 0), pt(i * 10 + 8, 0), pt(i * 10 + 8, 8), pt(i * 10, 8)], true))); });
    h.start('HATCH'); h.submit('S'); h.sel = new Set(ids.slice(0, 1)); h.submit(''); const x = hats(d)[0]; d.run(() => { const from = [d.get(ids[0])!, x]; for (let i = 1; i < 3000; i++) { const to = [ids[i], d.add(transform(x, translate(pt(i * 10, 0))))]; d.retie(from, to); } });
    expect(hats(d).every(e => e.bond)).toBe(true); const was = new Map(hats(d).map(e => [e.id, e])), t = performance.now(); d.replace(ids[1500], transform(d.get(ids[1500]) as Shape, translate(pt(0, 1)))); expect(performance.now() - t).toBeLessThan(100); expect(hats(d).filter(e => was.get(e.id) !== e)).toHaveLength(1);
  });
});
