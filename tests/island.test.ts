/** Kiểu tô khi vòng lồng nhau (mã 75), diện tích hatch nhiều vòng, biên elip và spline. Số liệu đo bằng AutoCAD 2027. */
import { describe, expect, it } from 'vitest';
import { arced, combine, oddArea } from '../src/core/bool';
import { Doc } from '../src/core/doc';
import type { Entity, HatchS, Shape, Vtx } from '../src/core/entities';
import { readDxf, writeDxf } from '../src/core/dxf';
import { inHatch, loopFlags, mkHatch, nested } from '../src/core/hatch';
import { pt } from '../src/core/geom';
import { trueArea } from '../src/core/true3';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';

const R = (a: number, b: number, c: number, d: number): Vtx[] => [[a, b], [c, b], [c, d], [a, d]].map(([x, y]) => ({ x, y, b: 0 })), C = (x: number, y: number, r: number): Vtx[] => [{ x: x - r, y, b: 1 }, { x: x + r, y, b: 1 }];
const nest = [R(0, 0, 40, 40), R(5, 5, 35, 35), R(10, 10, 30, 30)], back = (e: HatchS) => { const d = new Doc(); d.add(e as Shape); const s = writeDxf(d); return { s, e: readDxf(s).doc.list(0)[0] as unknown as HatchS }; };
it('giữ kiểu tô đảo qua DXF; điểm trong vùng và diện tích theo đúng kiểu', () => {
  for (const [isl, a, hit] of [[undefined, 1100, [true, false, true]], [1, 700, [true, false, false]], [2, 1600, [true, true, true]]] as [HatchS['isl'], number, boolean[]][]) {
    const e: HatchS = { ...mkHatch(nest, 'ANSI31', 1, 0), ...(isl && { isl }) }, r = back(e); expect(r.s).toMatch(new RegExp(`\\r?\\n *75\\r?\\n *${isl ?? 0}\\r?\\n *76\\r?\\n`)); expect(r.e.isl).toBe(isl); expect(r.e.loops).toHaveLength(3);
    for (const h of [e, r.e]) { expect(trueArea(h as Shape)).toBeCloseTo(a, 6); expect([2, 7, 20].map(x => inHatch(h, pt(x, 20.1)))).toEqual(hit); }
  }
});
it('hai vòng chồng một phần: phần chung không tính; vòng rời, chạm, lồng nhau', () => {
  expect(oddArea([R(0, 0, 10, 10), R(5, 5, 15, 15)])).toBeCloseTo(150, 9); expect(oddArea([R(0, 0, 10, 10), R(20, 0, 30, 10)])).toBeCloseTo(200, 9); expect(oddArea([R(0, 0, 10, 10), R(10, 0, 20, 10)])).toBeCloseTo(200, 9);
  expect(oddArea([R(-50, -50, 50, 50), R(0, 0, 10, 10), R(5, 5, 15, 15)])).toBeCloseTo(9850, 9); expect(oddArea([R(0, 0, 10, 10), R(0, 0, 5, 5)])).toBeCloseTo(75, 9);
  const k = 2 * (100 * Math.acos(0.5) - 5 * Math.sqrt(75)); expect(oddArea([C(0, 0, 10), C(10, 0, 10)])).toBeCloseTo(200 * Math.PI - 2 * k, 6);
});
it('biên là elip hay spline đọc thành cung, không thành đa giác', () => {
  const H = (edge: string) => readDxf(`0\nSECTION\n2\nENTITIES\n0\nHATCH\n8\n0\n100\nAcDbHatch\n10\n0\n20\n0\n30\n0\n2\nSOLID\n70\n1\n71\n0\n91\n1\n92\n1\n${edge}\n97\n0\n75\n0\n76\n1\n98\n0\n0\nENDSEC\n0\nEOF\n`).doc.list(0)[0] as unknown as Shape;
  for (const w of [1, 0]) expect(Math.abs(trueArea(H(`93\n1\n72\n3\n10\n5\n20\n5\n11\n20\n21\n0\n40\n0.5\n50\n0\n51\n360\n73\n${w}`))! - 200 * Math.PI)).toBeLessThan(2e-3);
  const half = H('93\n2\n72\n3\n10\n0\n20\n0\n11\n20\n21\n0\n40\n0.5\n50\n0\n51\n180\n73\n1\n72\n1\n10\n-20\n20\n0\n11\n20\n21\n0'); expect(Math.abs(trueArea(half)! - 100 * Math.PI)).toBeLessThan(2e-3);
  // Cạnh elip dở dang: mã 50, 51 là góc thật. Cung từ góc 45 độ tới 180 độ, khép bằng đoạn thẳng qua tâm
  const k = 20 / Math.sqrt(5), u = Math.atan2(2, 1), line = (a: number, b: number, c: number, d: number) => `72\n1\n10\n${a}\n20\n${b}\n11\n${c}\n21\n${d}`;
  for (const [s, e, w] of [[45, 180, 1], [-315, -180, 1], [180, 315, 0]]) { const g = H(`93\n3\n72\n3\n10\n0\n20\n0\n11\n20\n21\n0\n40\n0.5\n50\n${s}\n51\n${e}\n73\n${w}\n${w ? line(-20, 0, 0, 0) + '\n' + line(0, 0, k, k) : line(k, k, 0, 0) + '\n' + line(0, 0, -20, 0)}`); expect(Math.abs(trueArea(g)! - 100 * (Math.PI - u))).toBeLessThan(2e-3); }
  const sp = H('93\n2\n72\n4\n94\n3\n73\n0\n74\n0\n95\n8\n96\n4\n40\n0\n40\n0\n40\n0\n40\n0\n40\n1\n40\n1\n40\n1\n40\n1\n10\n0\n20\n0\n10\n0\n20\n20\n10\n30\n20\n20\n10\n30\n20\n0\n72\n1\n10\n30\n20\n0\n11\n0\n21\n0'); expect(Math.abs(trueArea(sp)! - 360)).toBeLessThan(5e-3);
});
it('nhiều vòng vẫn tính nhanh', () => { const l = [R(-5, -5, 2000, 2000)]; for (let i = 0; i < 50; i++) for (let j = 0; j < 50; j++) l.push(R(i * 10, j * 10, i * 10 + 8, j * 10 + 8)); const t = performance.now(); expect(oddArea(l)).toBeCloseTo(2005 ** 2 - 2500 * 64, 3); expect(performance.now() - t).toBeLessThan(1500); });
it('cờ từng vòng (mã 92) được đọc, dùng để tô và ghi lại; thiếu thì theo độ lồng nhau', () => {
  const fl = (s: string) => { const l = s.split(/\r?\n/).map(x => x.trim()), o: number[] = []; for (let i = l.indexOf('ENTITIES') + 1; i + 1 < l.length && l[i + 1] !== 'ENDSEC'; i += 2) if (l[i] === '92') o.push(+l[i + 1] & 17); return o; };
  const two = [R(0, 0, 10, 10), R(2, 2, 8, 8), R(20, 0, 30, 10), R(4, 4, 6, 6)], h: HatchS = { ...mkHatch(two, 'SOLID', 1, 0), isl: 2 };
  const a = back(h); expect(fl(a.s)).toEqual([1, 16, 1, 0]); expect(a.e.fl).toEqual([1, 16, 1, 0]); expect(trueArea(a.e as Shape)).toBeCloseTo(200, 9);
  // Cờ lạ từ AutoCAD: vòng trong cũng là vòng ngoài thì bị trừ dù là kiểu tô kín
  const b = back({ ...h, fl: [1, 17, 1, 16] }); expect(fl(b.s)).toEqual([1, 17, 1, 16]); expect(trueArea(b.e as Shape)).toBeCloseTo(164, 9); expect(trueArea({ ...b.e, isl: 1 } as Shape)).toBeCloseTo(168, 9);
  expect(trueArea({ ...h, fl: [1, 1] } as Shape)).toBeCloseTo(200, 9); expect(trueArea({ ...h, fl: [0, 0, 0, 0] } as Shape)).toBeCloseTo(200, 9);
});

it('bỏ cạnh elip đi ngược mà AutoCAD ghi thừa', () => {
  const ell = (a: number, b: number, w: number) => `72\n3\n10\n600.29626\n20\n154.0559\n11\n16.69178\n21\n0\n40\n0.60000012\n50\n${a}\n51\n${b}\n73\n${w}`, arc = (x: number, y: number, r: number, a: number, b: number) => `72\n2\n10\n${x}\n20\n${y}\n40\n${r}\n50\n${a}\n51\n${b}\n73\n0`;
  const es = [ell(-194.3132940494628, 32.50311243952505, 0), arc(604.07529, 151.18222, 8.84617, 29.95744316830977, 126.6086164455611), ell(98.53151032996455, 120.4974971113563, 0), ell(194.3132940494628, 239.5025028886436, 1), arc(591.48508, 150.302, 6.55154, 60.26478631109831, 178.5544729988223)];
  const A = (l: string[]) => trueArea(readDxf(`0\nSECTION\n2\nENTITIES\n0\nHATCH\n8\n0\n100\nAcDbHatch\n10\n0\n20\n0\n30\n0\n2\nSOLID\n70\n1\n71\n0\n91\n1\n92\n1\n93\n${l.length}\n${l.join('\n')}\n97\n0\n75\n0\n76\n1\n98\n0\n0\nENDSEC\n0\nEOF\n`).doc.list(0)[0] as unknown as Shape)!;
  expect(Math.abs(A(es) - 561.9)).toBeLessThan(0.1); expect(A(es)).toBeCloseTo(A(es.filter((_, i) => i !== 3)), 6);
});
describe('dò đảo như AutoCAD (đo bằng AutoCAD 2027)', () => {
  const P = (v: Vtx[]): Shape => ({ type: 'poly', closed: true, v }), O = (x: number, y: number, r: number): Shape => ({ type: 'circle', c: pt(x, y), r }), nest = [P(R(0, 0, 60, 60)), O(30, 30, 24), P(R(18, 18, 42, 42)), O(30, 30, 6)];
  const bench = (isl: number, pts: [number, number][] | null, shapes: Shape[] = nest) => {
    const d = new Doc(), h = new Runner(d); h.register(COMMANDS); const ids = shapes.map(s => d.add(s)); h.mem.hIsl = isl; h.mem.hatch = 'SOLID'; h.start('-HATCH');
    if (pts) pts.forEach(([x, y]) => h.point(pt(x, y))); else { h.submit('S'); h.sel = new Set(ids); h.submit(''); } h.submit('');
    const one = () => d.list().find(e => e.type === 'hatch') as Entity & HatchS; return { d, h, ids, one, area: () => trueArea(one() as Shape)! };
  };
  const shift = (b: ReturnType<typeof bench>, i: number, y: number) => { b.h.sel = new Set([b.ids[i]]); b.h.start('MOVE'); b.h.submit('0,0'); b.h.submit(`0,${y}`); };
  it('bấm vành ngoài thì lấy mọi vòng bên trong; mặc định chỉ tô vành ngoài', () => {
    expect(new Runner(new Doc()).mem.hIsl).toBe(1);
    [2253.3, 1790.4, 3600].forEach((a, k) => { const b = bench(k, [[2, 2]]); expect(b.one().loops).toHaveLength(4); expect(loopFlags(b.one())).toEqual([1, 16, 0, 0]); expect(b.area()).toBeCloseTo(a, 1); expect(b.one().isl).toBe(k || undefined); });
  });
  it('bấm hai vùng lồng nhau: vòng chung lấy hai lần, sửa đường bao thì còn một', () => {
    [[3137.1, 2253.3], [1790.4, 1790.4], [3600, 3600]].forEach(([a, z], k) => { const b = bench(k, [[2, 2], [30, 15]]); expect(b.one().loops).toHaveLength(5); expect(b.area()).toBeCloseTo(a, 1); const r = readDxf(writeDxf(b.d)).doc.list().find(e => e.type === 'hatch') as HatchS; expect(trueArea(r as Shape)).toBeCloseTo(a, 1); shift(b, 3, 2); expect(b.one().loops).toHaveLength(4); expect(b.one().bond).toBeDefined(); expect(b.area()).toBeCloseTo(z, 1); });
  });
  it('đảo bị dời ra cắt vòng chứa nó thì cờ được tính lại', () => {
    [2431, 1855, 3600].forEach((a, k) => { const b = bench(k, null); shift(b, 3, 21); expect(loopFlags(b.one())).toEqual([1, 16, 0, 16]); expect(Math.abs(b.area() - a)).toBeLessThan(0.6); });
  });
  it('cờ của các vòng cắt, chạm, trùng nhau', () => {
    // Cần cả đối tượng: điểm đầu của đường tròn quyết định bậc 17
    const V = (s: Shape): Vtx[] => { const a = arced(s); return a.type === 'poly' ? a.v : a.type === 'circle' ? C(a.c.x, a.c.y, a.r) : []; }, f = (...s: Shape[]) => nested(s.map(V), false, s.map(x => [{ ...x, id: 1, layer: '0' } as Entity]));
    expect(f(O(30, 30, 20), O(50, 30, 15))).toEqual([1, 1]); expect(f(P(R(0, 0, 70, 60)), O(25, 30, 15), O(42, 30, 12))).toEqual([1, 16, 16]); expect(f(O(30, 30, 25), O(55, 30, 15), O(25, 30, 10))).toEqual([1, 1, 17]);
    expect(f(O(30, 30, 25), O(50, 30, 22), O(42, 30, 4))).toEqual([1, 1, 17]); expect(f(P(R(0, 0, 60, 40)), P(R(0, 10, 30, 30)))).toEqual([1, 17]); expect(f(P(R(0, 0, 60, 40)), P(R(0, 0, 60, 40)))).toEqual([17, 17]); expect(f(P(R(0, 0, 60, 50)), O(30, 25, 15), O(30, 25, 15))).toEqual([1, 16, 16]);
    expect(f(P(R(0, 0, 70, 60)), P(R(5, 5, 65, 55)), O(25, 30, 15), O(42, 30, 12))).toEqual([1, 16, 0, 0]); expect(f(P(R(0, 0, 50, 60)), O(25, 30, 15), O(50, 30, 8), O(50, 30, 3))).toEqual([1, 16, 1, 17]);
  });
  it('đường tròn đồng tâm chọn bằng đối tượng: mỗi bậc chỉ tính một nửa', () => {
    const c = [35, 26, 17, 8, 3].map(r => O(0, 0, r)), fl = (isl: number, s: Shape[], p: [number, number][] | null = null) => loopFlags(bench(isl, p, s).one());
    expect(fl(1, c.slice(0, 2))).toEqual([1, 17]); expect(fl(1, c)).toEqual([1, 17, 16, 16, 0]); expect(fl(1, [...c.slice(0, 4)].reverse())).toEqual([16, 16, 17, 1]); expect(fl(1, [O(0, 0, 35), O(0, 1, 26), O(0, 0, 17)])).toEqual([1, 16, 0]);
    expect(fl(1, [P(R(-38, -38, 38, 38)), ...c])).toEqual([1, 16, 16, 0, 0, 0]); expect(fl(1, [O(0, 2, 35), O(5, 2, 4)])).toEqual([1, 17]); expect(fl(1, [O(0, 1e-9, 35), O(0, 0, 8)])).toEqual([1, 16]);
    const E = (a: number): Shape => ({ type: 'ellipse', c: pt(0, 0), mj: pt(30 * Math.cos(a), 30 * Math.sin(a)), ratio: 0.6, a0: 0, a1: 2 * Math.PI }); expect(fl(1, [E(0), O(3, 0, 8)])).toEqual([1, 17]); expect(fl(1, [E(0), O(3, 2, 8)])).toEqual([1, 16]); expect(fl(1, [E(Math.PI / 2), O(3, 0, 8)])).toEqual([1, 16]); expect(fl(1, [E(Math.PI), O(3, 0, 8)])).toEqual([1, 16]);
    expect(fl(1, [O(33, 20, 6), O(0, 0, 35), O(0, 1, 26), O(0, 2, 17)])).toEqual([1, 1, 16, 0]); // bị vòng khác cắt qua thì không đổi bậc
    expect(fl(1, c.slice(0, 3), [[30, 0]])).toEqual([1, 16, 0]); // bấm điểm: đường tròn bắt đầu từ bên trái nên tính đủ bậc, chỉ elip bao ngoài mới có nửa bậc
    expect(fl(1, [E(0), O(0, 0, 8)], [[28, 1]])).toEqual([1, 17]); expect(fl(1, [E(0), O(0, 0, 14), O(0, 0, 5)], [[28, 1]])).toEqual([1, 17, 16]); expect(fl(1, [E(0), O(0, 3, 8)], [[28, 1]])).toEqual([1, 16]); expect(fl(1, [E(Math.PI), O(0, 0, 8)], [[28, 1]])).toEqual([1, 16]);
    const k = bench(2, null, [E(0), O(3, 0, 8)]), a = k.area(); k.h.sel = new Set(k.ids); k.h.start('SCALE'); k.h.submit('0,0'); k.h.submit('1.3'); expect(k.area() / a).toBeCloseTo(1.69, 6);
  });
  it('bấm hai vùng lồng nhau: bản sau của vòng lấy hai lần giữ cờ theo điểm đầu của nó (AutoCAD)', () => {
    const el = (r: number, a: number, k = 0.7): Shape => ({ type: 'ellipse', c: pt(0, 0), mj: pt(r * Math.cos(a), r * Math.sin(a)), ratio: k, a0: 0, a1: 2 * Math.PI }), fl = (q: number[][], es: Shape[]) => [...loopFlags(bench(1, q, es).one())], ring = [37.3, 0.37], mid = [2.1, 1.37];
    expect(fl([ring, mid], [O(0, 0, 60), O(0, 0, 26)])).toEqual([1, 16, 0]);
    for (const [a, f] of [[0, 16], [30, 16], [45, 16], [80, 16], [90, 0], [140, 0], [180, 0], [270, 16], [320, 16]]) expect(fl([ring, mid], [O(0, 0, 60), el(26, (a * Math.PI) / 180)])).toEqual([1, 16, f]);
    const k = bench(1, [[-6.47, -16.46], [-9.91, 6.13]], [el(22.303, 0, 0.6), el(12.606, 0, 0.6), el(32, 0, 0.6)]); expect([...loopFlags(k.one())].sort((a, b) => a - b)).toEqual([0, 1, 16, 17]); expect(k.area()).toBeCloseTo(Math.PI * 32 * 32 * 0.6, 0);
    // Đa giác: đảo dò từ đỉnh gần chỗ bấm; đỉnh thấp nhất thì bản sau là 16
    const box = P(R(-26, -18.2, 26, 18.2)), dia = P([[0, -26], [26, 0], [0, 26], [-26, 0]].map(([x, y]) => ({ x, y, b: 0 })));
    for (const [q, f] of [[[42.9, 2.3], 16], [[28.9, 32], 0], [[-2.3, 42.9], 0], [[-42.9, -2.3], 0], [[2.3, -42.9], 16], [[32, -28.9], 16]] as [number[], number][]) expect(fl([mid, q], [O(0, 0, 60), box])).toEqual([16, 1, f]);
    for (const [q, f] of [[[42.9, 2.3], 0], [[-2.3, 42.9], 0], [[2.3, -42.9], 16], [[32, -28.9], 16]] as [number[], number][]) expect(fl([mid, q], [O(0, 0, 60), dia])).toEqual([16, 1, f]);
    expect(fl([ring, mid], [O(0, 0, 60), box])).toEqual([1, 16, 0]);
  });
  it('dời hatch cùng cả đường bao thì vùng tô giữ nguyên; xoay thì tính lại', () => {
    const go = (...c: string[]) => { const b = bench(1, null, [O(12, 0, 8), O(12, 0, 20), P(R(-32, -25.6, 32, 25.6))]), e = b.one(); expect(loopFlags(e)).toEqual([16, 17, 1]); b.d.replace(e.id, { ...e, fl: [16, 0, 1] }); b.h.sel = new Set(b.d.list().map(x => x.id)); b.h.start(c[0]); c.slice(1).forEach(s => b.h.submit(s)); expect(b.one().bond).toBeDefined(); return b.one().fl; };
    expect(go('MOVE', '0,0', '13.7,5.3')).toEqual([16, 0, 1]); expect(go('ROTATE', '0,0', '33')).toBeUndefined();
  });
  it('bấm hai vùng lồng nhau rồi lật, xoay, phóng: vòng lấy hai lần còn một, vùng tô không lệ thuộc hướng elip (AutoCAD)', () => {
    const ring = Math.PI * (33 * 33 - 18 * 12.6);
    for (const a of [0, 20, 90, 140, 180, 320]) for (const keep of ['', 'N']) for (const c of [['MIRROR', '-100,7', '3,90', keep || 'Y'], ['MIRROR', '50,0', '50,1', keep || 'Y'], keep ? ['ROTATE', '90,9', 'C', '33'] : ['ROTATE', '90,9', '100'], ...(keep ? [] : [['SCALE', '9,9', '1.7']])]) {
      const t = (a * Math.PI) / 180, b = bench(1, [[25.3, 0.37], [2.1, 1.37]], [O(0, 0, 33), { type: 'ellipse', c: pt(0, 0), mj: pt(18 * Math.cos(t), 18 * Math.sin(t)), ratio: 0.7, a0: 0, a1: 2 * Math.PI }]);
      b.h.sel = new Set(b.d.list().map(e => e.id)); b.h.start(c[0]); c.slice(1).forEach(s => b.h.submit(s)); const hs = b.d.list().filter((e): e is Entity & HatchS => e.type === 'hatch');
      expect(hs).toHaveLength(keep ? 2 : 1); const two = hs.find(x => x.loops.length === 2)!; expect(loopFlags(two), c.join()).toEqual([1, 16]); expect(two.bond!.ids).toHaveLength(2); expect(trueArea(two as Shape)! / (c[0] === 'SCALE' ? 2.89 : 1)).toBeCloseTo(ring, 1); if (keep) expect(hs.find(x => x !== two)!.loops).toHaveLength(3);
    }
  });
  it('hình nằm giữa nhóm đảo cắt nhau là đảo riêng', () => {
    const F = P(R(0, 0, 100, 100)), AB = [O(40, 50, 25), O(65, 50, 25)], u = 3159.26;
    for (const [s, n, a] of [[[O(40, 50, 6)], 3, 113.1], [[O(40, 46, 6), O(40, 54, 6)], 3, 201.4], [[O(40, 42, 4), O(40, 58, 4)], 4, 100.5], [[O(40, 50, 8), O(40, 50, 3)], 4, 201.06 - 28.27], [[P(R(30, 40, 75, 60))], 3, 900]] as [Shape[], number, number][]) {
      const b = bench(0, [[2, 2]], [F, ...AB, ...s]); expect(b.one().loops).toHaveLength(n); expect(Math.abs(b.area() - (10000 - u + a))).toBeLessThan(0.2); expect(Math.abs(bench(1, [[2, 2]], [F, ...AB, ...s]).area() - (10000 - u))).toBeLessThan(0.2);
    }
  });
  it('biên elip, spline vẫn là cung sau khi sửa; diện tích đúng', () => {
    const e: Shape = { type: 'ellipse', c: pt(0, 0), mj: pt(40, 0), ratio: 0.6, a0: 0, a1: 2 * Math.PI }, b = bench(1, null, [e]); shift(b, 0, 7); expect(b.one().bond).toBeDefined(); expect(b.area() / (Math.PI * 40 * 24)).toBeCloseTo(1, 6);
    const c = bench(1, [[0, 0]], [e]); expect(c.area() / (Math.PI * 40 * 24)).toBeCloseTo(1, 6); c.d.replace(c.ids[0], { ...e, mj: pt(50, 0), ratio: 0.5 } as Shape); expect(c.one().loops[0].length).toBeLessThan(200);
  });
  it('MIRROR hatch nghiêng giữ mặt phẳng và góc mẫu', () => {
    const d = new Doc(), h = new Runner(d); h.register(COMMANDS); const n = [0.6, 0, 0.8], t = writeDxf((() => { const q = new Doc(); q.add(mkHatch([R(0, 0, 10, 10)], 'ANSI31', 1, 0.5)); return q; })()).replace(/(AcDbHatch[\s\S]*?\n210\r?\n)0\.0(\r?\n220\r?\n)0\.0(\r?\n230\r?\n)1\.0/, `$1${n[0]}$2${n[1]}$3${n[2]}`);
    const e = readDxf(t).doc.list()[0] as Entity & HatchS; expect(e.lift?.s).toBeDefined(); const id = d.add(e as Shape); h.sel = new Set([id]); h.start('MIRROR'); for (const s of ['0,0', '0,10', 'Y']) h.submit(s);
    const g = d.get(id) as Entity & HatchS; expect(g.lift?.n?.map(v => +v.toFixed(6) + 0)).toEqual([-0.6, 0, 0.8]); expect((g.lift!.s as HatchS).angle).toBeCloseTo((e.lift!.s as HatchS).angle, 9); expect((g.lift!.s as HatchS).lines[0].a).toBeCloseTo((e.lift!.s as HatchS).lines[0].a, 9); expect(trueArea(g as Shape)).toBeCloseTo(100, 6);
  });
  it('bấm hai vùng hai bên đường chia: đảo mang cờ 16, không phải 17', () => {
    const L: Shape = { type: 'line', a: pt(30, 0), b: pt(30, 60) }, b = bench(2, [[2, 2], [58, 2]], [P(R(0, 0, 60, 60)), L, O(45, 30, 6)]); expect([...loopFlags(b.one())].sort()).toEqual([1, 1, 16]); expect(b.area()).toBeCloseTo(3600, 6);
    expect(b.one().bond!.flags.map(f => f & 17).sort()).toEqual([1, 1, 16]); const r = readDxf(writeDxf(b.d)).doc.list().find(e => e.type === 'hatch') as HatchS; expect(trueArea({ ...r, fl: undefined } as Shape)).toBeCloseTo(3600, 6);
  });
  it('cắt hatch bằng đa giác: phần trong cộng phần ngoài bằng cả hatch, kể cả khi đỉnh vùng cắt nằm trên đường cong', () => {
    const arc = (x: number, y: number, a: number, k: number, t: number) => { const q = arced({ type: 'ellipse', c: pt(x, y), mj: pt(a * Math.cos(t), a * Math.sin(t)), ratio: k, a0: 0, a1: 2 * Math.PI }); return q.type === 'poly' ? q.v : []; };
    const cut = [[-32, -14.4], [16, -21.6], [28, 4.8], [0, -2.4], [-16, 19.2]].map(([x, y]) => ({ x, y, b: 0 }));
    for (let i = 0; i < 24; i++) for (const loops of [[arc(0, 0, 40, 0.6, 0), arc(-4 + i, i / 3, 9 + i / 7, 0.45 + i / 60, i / 4)], [C(0, 0, 50), arc(20 - i, 5, 6, 0.7, i / 5)]]) { const all = oddArea(loops), a = oddArea(combine([loops], [[cut]], 'and')), b = oddArea(combine([loops], [[cut]], 'not')); expect(Math.abs(a + b - all), `${i}`).toBeLessThan(1e-3 * all ** 0.5); }
  });
  it('UNION spline với elip ở tọa độ lớn: không mất vòng (AutoCAD 2244)', () => {
    const v = ([{"type": "spline", "deg": 3, "knots": [0, 0, 0, 0, 24.23217530379143, 48.46435207724417, 72.6965141560089, 96.92868668702722, 121.1608641671324, 145.3927391984626, 145.3927391984626, 145.3927391984626, 145.3927391984626], "c": [{"x": 300921.15153, "y": 300900}, {"x": 300921.1514892374, "y": 300909.7694894393}, {"x": 300916.921180895, "y": 300929.3084855263}, {"x": 300888.3665363783, "y": 300920.1495094803}, {"x": 300866.1575457361, "y": 300899.9997542053}, {"x": 300888.3668266792, "y": 300879.8503161201}, {"x": 300916.9215040361, "y": 300870.6917895375}, {"x": 300921.1515707622, "y": 300890.2306316193}, {"x": 300921.15153, "y": 300900}], "closed": true}, {"type": "ellipse", "c": {"x": 300888.49195, "y": 300917.89682}, "mj": {"x": 22.28214000002481, "y": 0}, "ratio": 0.5999998204833608, "a0": 0, "a1": 6.283185307179586}] as Shape[]).map(e => { const q = arced(e); return q.type === 'poly' ? q.v : []; });
    expect(Math.abs(oddArea(combine([[v[0]]], [[v[1]]], 'or')) - 2244.29)).toBeLessThan(0.1);
  });
});
