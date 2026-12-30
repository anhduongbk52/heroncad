import { expect, it } from 'vitest';
import { STANDARD } from '../src/core/style';
import { Doc } from '../src/core/doc';
import { Entity, Shape, line, poly } from '../src/core/entities';
import { pt } from '../src/core/geom';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { rotation, transform } from '../src/core/ops';
import { frameDef } from '../src/core/frame';
import { Found, SheetOpts, cSheets, corners, fitSheet, guess, inOrder, plotFramed, quarter, sheetsOf } from '../src/core/multiplot';

const D = Math.PI / 180, O: SheetOpts = { paper: '', other: 'A3', margin: 5, scale: null, turn: '' };
const rect = (x: number, y: number, w: number, h: number) => poly([pt(x, y), pt(x + w, y), pt(x + w, y + h), pt(x, y + h)], true) as Shape;
const text = (x: number, y: number, s: string, rot = 0): Shape => ({ type: 'text', p: pt(x, y), h: 5, rot, s, ha: 0, va: 0, st: STANDARD } as Shape);
const block = (name: string, es: Shape[]) => ({ name, base: pt(0, 0), ents: es.map((e, i) => ({ ...e, id: i + 1, layer: '0' }) as Entity) });
const put = (d: Doc, def: ReturnType<typeof block>, x: number, y: number, rot = 0, sx = 1, sy = sx) => { const id = d.add({ type: 'insert', def, p: pt(x, y), rot, sx, sy } as Shape); return id; };
const run = (d: Doc): Found => sheetsOf(d, d.list(0));
/** Điểm của bản vẽ rơi vào đâu trên giấy, y hướng xuống. */
const paperAt = (svg: string, re: RegExp) => { const m = re.exec(svg)!, t = /<g transform="rotate\(([-\d.]+) ([\d.]+) ([\d.]+)\)">/.exec(svg), x = +m[1], y = +m[2]; if (!t) return [x, y]; const a = +t[1] * D, cx = +t[2], cy = +t[3]; return [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)]; };

it('khung ngang và đứng tự chọn hướng giấy, nhận khổ theo tỷ lệ chuẩn', () => {
  const d = new Doc(); d.add(rect(0, 0, 420, 297)); d.add(rect(500, 0, 210, 297)); d.add(rect(800, 0, 300, 100)); d.add(rect(1200, 0, 100, 100.3)); d.add(line(pt(0, 0), pt(1, 1)));
  const f = run(d); expect([f.sheets.length, f.skipped, f.nested]).toEqual([4, 1, 0]);
  expect(f.sheets.map(s => { const g = fitSheet(s, O); return [g.paper, g.w, g.h, g.margin, g.unsure]; })).toEqual([['A3', 420, 297, 0, false], ['A4', 210, 297, 0, false], ['A3', 420, 297, 5, true], ['A3', 420, 297, 5, true]]);
  expect(guess({ w: 8410, h: 5940 }).map(g => [g.paper, g.k])).toEqual([['A3', 1 / 20], ['A1', 1 / 10]]); expect(fitSheet({ ...f.sheets[0], w: 8410, h: 5940 }, { ...O, other: 'A1' }).k).toBe(0.1); expect(fitSheet({ ...f.sheets[0], w: 8410, h: 5940 }, { ...O, other: 'A2' }).unsure).toBe(true);
  expect(fitSheet(f.sheets[0], { ...O, turn: 'P' })).toMatchObject({ w: 297, h: 420, margin: 5 }); expect(fitSheet(f.sheets[0], { ...O, paper: 'A4', scale: 1 }).clipped).toBe(true); expect(fitSheet(f.sheets[0], { ...O, paper: 'A4' }).clipped).toBe(false);
});
it('khối xoay 90 và 30 độ nằm thẳng trên giấy, chữ đọc xuôi', () => {
  for (const a of [0, 90, 180, 270, 30, -145]) {
    const d = new Doc(), b = block('TO', [rect(0, 0, 420, 297), rect(10, 10, 400, 277), text(300, 20, 'KHUNG TEN')]); put(d, b, 1000, 500, a * D); const s = run(d).sheets[0]; expect([s.w, s.h].map(Math.round)).toEqual([420, 297]); expect(Math.cos(s.rot - a * D)).toBeCloseTo(1, 9);
    d.add(line(pt(1000, 500), pt(1000 + 420 * Math.cos(a * D), 500 + 420 * Math.sin(a * D)))); // mép dưới của tờ
    const p = plotFramed(d, s, O, true); expect([p.w, p.h, p.scale]).toEqual([420, 297, 1]); const [x, y] = paperAt(p.svg, /.*<path d="M([-\d.]+) ([-\d.]+)/s); expect(x).toBeCloseTo(0, 0); expect(y).toBeCloseTo(297, 0);
    expect(p.svg).toContain('KHUNG TEN');
  }
});
it('khối lật vẫn xuôi chữ; khung ghép từ đoạn thẳng; khối không khung lấy theo hình', () => {
  const es = [line(pt(0, 0), pt(420, 0)), line(pt(420, 0), pt(420, 297)), line(pt(420, 297), pt(0, 297)), line(pt(0, 297), pt(0, 0)), text(300, 20, 'TEN')] as Shape[], b = block('L', es);
  for (const [sx, sy] of [[-1, 1], [1, -1]]) { const d = new Doc(); put(d, b, 0, 0, 0, sx, sy); const s = run(d).sheets[0]; expect([s.rot, Math.round(s.w), Math.round(s.h)]).toEqual([0, 420, 297]); }
  const d = new Doc(); put(d, b, 0, 0, 30 * D); expect(Math.round(run(d).sheets[0].w)).toBe(420);
  const e = new Doc(); put(e, block('KYHIEU', [rect(0, 0, 5, 5), line(pt(0, 0), pt(200, 0)), line(pt(200, 0), pt(100, 100)), line(pt(100, 100), pt(0, 50)), line(pt(20, 80), pt(150, 90))] as Shape[]), 0, 0); expect([run(e).sheets[0].w, run(e).sheets[0].h]).toEqual([200, 100]);
});
it('khung lồng chỉ ra một trang; thứ tự theo hàng; đường bao quanh nhiều khung bị bỏ', () => {
  const d = new Doc(); for (const [x, y] of [[500, 8], [0, 0], [0, -400], [500, -395]]) { d.add(rect(x, y, 420, 297)); d.add(rect(x + 10, y + 10, 400, 277)); }
  const f = run(d); expect([f.sheets.length, f.nested]).toEqual([4, 4]); expect(f.sheets.map(s => [s.c.x - 210, s.c.y - 148.5].map(Math.round))).toEqual([[0, 0], [500, 8], [0, -400], [500, -395]]);
  const k = new Doc(), a3 = frameDef('A3', true); put(k, a3 as never, 0, 0, 0, 10); put(k, a3 as never, 5000, 0, 90 * D, 10); k.add(rect(-500, -500, 9000, 5500)); const g = run(k); expect([g.sheets.length, g.nested]).toEqual([2, 1]); expect(g.sheets.map(s => fitSheet(s, O)).map(x => [x.paper, x.w, x.k])).toEqual([['A3', 420, 0.1], ['A3', 420, 0.1]]);
  expect(inOrder([])).toEqual([]);
});
it('hình chữ nhật thường theo hướng chữ bên trong; xoay tay từng phần tư', () => {
  const d = new Doc(); d.add(rect(0, 0, 297, 420)); d.add(text(50, 50, 'doc theo canh dung', 90 * D)); const s = run(d).sheets[0]; expect([s.w, s.h]).toEqual([420, 297]); expect(s.rot).toBeCloseTo(90 * D);
  let q = s; for (let i = 0; i < 4; i++) q = quarter(q); expect(q).toEqual(s); const c = corners(quarter(s)); expect(c.length).toBe(4);
  const t = new Doc(); t.add(transform(rect(0, 0, 420, 297), rotation(pt(0, 0), 30 * D))); expect(run(t).sheets[0].rot).toBeCloseTo(30 * D);
});
it('lệnh: lấy mọi khối cùng tên, báo số bỏ qua', () => {
  const h = new Runner(new Doc()); h.register(COMMANDS); const b = block('TO', [rect(0, 0, 210, 297)]), a = put(h.doc, b, 0, 0); put(h.doc, b, 300, 0); h.doc.add(rect(900, 0, 50, 50)); let f: Found | undefined; const c = { name: 'MULTIPLOT', aliases: [], label: '', group: '' };
  h.exec(c as never, cSheets(h, x => (f = x))); h.submit('B'); h.pick(a, pt(0, 0)); if (!f) h.submit(''); expect(f!.sheets.length).toBe(2); expect(h.sel.size).toBe(0);
});
it('in khung trong layout có cả khung nhìn', () => {
  const d = new Doc(), h = new Runner(d); h.register(COMMANDS); d.add(line(pt(0, 0), pt(300, 100))); h.go(d.layouts[0].id); const sp = d.layouts[0].id; d.add(rect(0, 0, 420, 297)); const s = sheetsOf(d, d.list(sp).filter(e => e.type === 'poly')).sheets[0]; expect(s.sp).toBe(sp); expect(plotFramed(d, s, O, true).svg).toContain(`clipPath id="v${sp}_`);
});
