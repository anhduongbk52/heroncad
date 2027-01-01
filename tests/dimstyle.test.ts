/** Kiểu kích thước: viết số, xếp chỗ, sửa kiểu, đi qua DXF. HERONCAD_DIMS = tên file để ghi bảng mẫu (.dxf và .svg). */
import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { pt } from '../src/core/geom';
import { DimS, TextS, bbox, dimGeo } from '../src/core/entities';
import { ACAD, DimOver, DimStyle, METRIC, TIPS, VARS, angle, diff, dimText, length } from '../src/core/dimstyle';
import { applyDim, setCurDim, setDimStyles, setTextStyles } from '../src/core/dimcmd';
import { dressed } from '../src/core/dimgeo';
import { Doc, mkLayer } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { STANDARD } from '../src/core/style';
import { readDxf, writeDxf } from '../src/core/dxf';
import { plot } from '../src/core/plot';

const run = (...s: string[]) => { const r = new Runner(new Doc()), errs: string[] = [], out: string[] = []; r.register(COMMANDS); r.log = (t, e) => (e ? errs : out).push(t); const go = (...s: string[]) => s.forEach(x => r.submit(x)); go(...s); return Object.assign(r, { errs, out, go }); };
const S = (o: DimOver, name = 'T'): DimStyle => ({ ...METRIC, name, ...o });
const hor = (l: number, o: DimOver = {}, x = 0, y = 0): DimS => ({ type: 'dim', kind: 'linear', p1: pt(x, y), p2: pt(x + l, y), p3: pt(x, y + 10), rot: 0, ...dressed(S(o), 'linear') });
const angD = (deg: number, r: number, o: DimOver = {}, x = 0, y = 0): DimS => { const a = (deg * Math.PI) / 180; return { type: 'dim', kind: 'angular', p1: pt(x + r * 0.6, y), p2: pt(x + r * 0.6 * Math.cos(a), y + r * 0.6 * Math.sin(a)), p3: pt(x + r * Math.cos(a / 2), y + r * Math.sin(a / 2)), p4: pt(x, y), rot: 0, ...dressed(S(o), 'angular') }; };

it('viết số theo đơn vị, làm tròn, bỏ số 0', () => {
  expect(length(1234.5, 2, 3, 0)).toBe('1234.500'); expect(length(1234.5, 2, 3, 8)).toBe('1234.5'); expect(length(0.25, 2, 2, 4 + 8, ',')).toBe(',25'); expect(length(-0.001, 2, 2, 8)).toBe('0'); expect(length(10.3, 2, 2, 8, '.', 0.5)).toBe('10.5'); expect(length(100, 2, 0, 8)).toBe('100');
  expect(length(1234.5, 1, 2, 0)).toBe('1.23E+03'); expect(length(15.5, 4, 4, 0)).toBe('1\'-3 1/2"'); expect(length(24, 4, 4, 0)).toBe('2\''); expect(length(24, 4, 4, 1)).toBe('2\'-0"'); expect(length(6, 4, 4, 0)).toBe('6"'); expect(length(6, 4, 4, 1)).toBe('0\'-6"'); expect(length(15.5, 3, 2, 0)).toBe('1\'-3.50"'); expect(length(15.75, 5, 3, 0)).toBe('15 3/4'); expect(length(11.99, 4, 1, 0)).toBe('1\'');
  const a = (v: number, u: number, d: number) => angle(v, { aunit: u, azin: 2, dsep: 46 }, d); expect(a(30.5, 0, 2)).toBe('30.5°'); expect(a(30.5, 1, 2)).toBe('30°30\''); expect(a(30.5125, 1, 4)).toBe('30°30\'45"'); expect(a(90, 2, 0)).toBe('100g'); expect(a(180, 3, 4)).toBe('3.1416r'); expect(a(59.99999, 1, 4)).toBe('60°0\'0"');
});
it('tiền tố, đơn vị phụ, dung sai', () => {
  const t = (o: DimOver, k: DimS['kind'] = 'linear', own?: string) => dimText(S(o), k, 25, 2, own);
  expect(t({}).s).toBe('25'); expect(t({ post: '<> mm' }).s).toBe('25 mm'); expect(t({ post: ' mm' }).s).toBe('25 mm'); expect(t({}, 'radius').s).toBe('R25'); expect(t({ post: '4x<>' }, 'diameter').s).toBe('4x25'); expect(t({ alt: 1, altd: 2, altz: 8 }).s).toBe('25 [0.98]'); expect(t({}, 'linear', '<> H7').s).toBe('25 H7'); expect(t({ tol: 1 }, 'linear', 'tay').s).toBe('tay');
  expect(t({ tol: 1, tp: 0.1, tm: 0.1 }).s).toBe('25±0.1'); expect(t({ tol: 1, tp: 0.2, tm: 0.1 })).toEqual({ s: '25', stacks: [{ up: '+0.2', low: '-0.1', next: '' }] }); expect(t({ tol: 1, tp: 0.2, tm: -0.1 })).toMatchObject({ stacks: [{ up: '+0.2', low: '+0.1' }] }); expect(t({ lim: 1, tp: 0.2, tm: 0.1 })).toEqual({ s: '25.2\n24.9', limits: true });
});
it('xếp chữ và mũi tên như AutoCAD', () => {
  const g = (l: number, o: DimOver = {}) => dimGeo(hor(l, o)), xs = (d: ReturnType<typeof g>) => d.segs.slice(d.ne).flatMap(([a, b]) => [a.x, b.x]).map(v => +v.toFixed(3));
  let d = g(100); expect(d.ne).toBe(2); expect(d.segs[0].map(p => p.y)).toEqual([0.625, 11.25]); expect(xs(d)).toEqual([0, 100]); expect(d.text.p.x).toBeCloseTo(50); expect(d.text.p.y).toBeCloseTo(10 + 0.625 + 1.25); expect(d.tris).toHaveLength(2);
  expect(d.tris[0][1].x).toBeCloseTo(2.5); d = g(100, { tad: 0 }); expect(xs(d)).toHaveLength(4); expect(d.text.p.y).toBeCloseTo(10);
  // Không đủ chỗ: chữ và mũi tên cùng ra ngoài; TIX giữ chữ lại
  d = g(3); expect(d.text.p.x).toBeCloseTo(1.5); d = g(3.25); expect(d.tris[0][1].x).toBeCloseTo(-2.5); expect(d.text.p.x).toBeGreaterThan(3.25); expect(Math.min(...xs(d))).toBeCloseTo(-5); d = g(3, { tix: 1 }); expect(d.text.p.x).toBeCloseTo(1.5); expect(d.tris).toHaveLength(2); d = g(3, { tix: 1, soxd: 1 }); expect(d.tris).toHaveLength(0); expect(xs(g(3, { tofl: 0, atfit: 0 })).some((v, i, a) => i % 2 === 0 && v < 1 && a[i + 1] > 2)).toBe(false);
  expect(g(100, { se1: 1 }).ne).toBe(1); expect(g(100, { sd1: 1 }).tris).toHaveLength(1); expect(xs(g(100, { sd1: 1 }))).toEqual([50, 100]); expect(g(100, { fxlon: 1, fxl: 3 }).segs[0].map(p => +p.y.toFixed(3))).toEqual([7, 11.25]); expect(g(100, { gap: -1 }).deco).toHaveLength(4);
  expect(xs(g(100, { blk: '_ARCHTICK', dle: 2 }))).toEqual([-2, 102]); expect(g(100, { tsz: 2 }).deco).toHaveLength(2); expect(g(100, { just: 1 }).text.p.x).toBeLessThan(15); expect(g(100, { tol: 1, tp: 0.2, tm: 0.1 }).more).toHaveLength(2); expect(dimGeo(hor(100, { scale: 2 })).text.h).toBe(5);
  const v = dimGeo({ ...hor(0), p2: pt(0, 50), p3: pt(-10, 0), rot: Math.PI / 2 }); expect(v.text.rot).toBeCloseTo(Math.PI / 2); expect(v.text.p.x).toBeLessThan(-10); expect(dimGeo({ ...hor(0, { tih: 1 }), p2: pt(0, 50), p3: pt(-10, 0), rot: Math.PI / 2 }).text.rot).toBe(0);
  const a = dimGeo(angD(60, 50)); expect(a.text.s).toBe('60°'); expect(a.arcs).toHaveLength(1); expect(a.arcs[0].sw).toBeCloseTo(Math.PI / 3); expect(dimGeo(angD(2, 30)).arcs.length).toBeGreaterThan(1);
});
it('sửa kiểu đổi mọi kích thước đang dùng, giữ giá trị đặt riêng; hoàn tác được', () => {
  const r = run('DLI', '0,0', '100,0', '0,20', 'DIMTXT', '5', 'DLI', '0,0', '100,0', '0,40'), d = r.doc, dim = (i: number) => d.list()[i] as unknown as DimS; expect(r.errs).toEqual([]); expect([dim(0).h, dim(1).h]).toEqual([2.5, 5]); expect(d.dimOver).toEqual({ txt: 5 });
  const old = d.dimCur(), n = { ...old, asz: 4, dec: 0, txt: 3 }; expect(setDimStyles(d, [n], new Map([[n, old]]))).toBe(2); expect(dim(0)).toMatchObject({ h: 3, dec: 0, ds: { asz: 4 } }); expect(dim(1)).toMatchObject({ h: 5, dec: 0 }); r.undo(); expect(dim(0).h).toBe(2.5); expect(d.dimCur().asz).toBe(2.5); r.redo(); expect(d.dimCur().asz).toBe(4);
  // Kiểu con cho góc và lưu, dùng, áp kiểu bằng dòng lệnh
  const kid = { ...n, name: 'Standard$2', dec: 1, adec: 1 }; setDimStyles(d, [n, kid], new Map()); r.go('DAN', 'V', '0,0', '50,0', '0,50', '30,30'); expect((d.list().at(-1) as unknown as DimS).ds!.name).toBe('Standard$2');
  r.go('DIMTAD', '0', '-DIMSTYLE', 'S', 'Thử'); expect(d.dimStyles.map(s => s.name)).toEqual(['Standard', 'Standard$2', 'Thử']); expect(d.dimCur()).toMatchObject({ name: 'Thử', tad: 0, txt: 5 }); expect(d.dimOver).toEqual({}); expect(applyDim(d, [1])).toBe(1); expect(dim(0)).toMatchObject({ h: 5, ds: { name: 'Thử' } });
  r.go('-DIMSTYLE', 'R', 'không có'); expect(r.errs.at(-1)).toMatch(/không có/); r.go('DIMBLK', 'Oblique'); expect(d.dimOver).toEqual({ blk: '_OBLIQUE' }); r.go('DIMBLK', '.'); expect(d.dimOver).toEqual({});
  r.go('PU'); expect(d.dimStyles.map(s => s.name)).toEqual(['Standard', 'Standard$2', 'Thử']);
});
it('sửa kiểu chữ đổi chữ, kích thước, bảng và khối', () => {
  const r = run('T', '0,0', '5', '0', 'abc', 'DLI', '0,0', '100,0', '0,20', 'B', 'K', 'sel:1', '', '0,0'), d = r.doc, n = { ...STANDARD, font: 'times.ttf', family: 'Times New Roman' }; d.add({ type: 'text', p: pt(0, 0), h: 5, rot: 0, s: 'x', ha: 0, va: 0 } as TextS);
  setTextStyles(d, [n], new Map([[n, STANDARD]])); expect(d.textStyle).toBe(n); const t = d.list().find(e => e.type === 'text') as unknown as TextS; expect(t.st).toBe(n); expect((d.list().find(e => e.type === 'dim') as unknown as DimS).st).toBe(n); d.undo(); expect(d.textStyle.family).toBe(STANDARD.family); expect((d.list().find(e => e.type === 'text') as unknown as TextS).st?.family ?? STANDARD.family).toBe(STANDARD.family);
});
it('đóng băng layer, mô tả đi qua DXF', () => {
  const r = run(), d = r.doc; d.addLayer({ ...mkLayer('Băng', 3), frozen: true, desc: 'Ghi chú' }); d.addLayer({ ...mkLayer('Tắt', 2), visible: false }); r.go('L', '0,0', '9,0', ''); d.add({ type: 'line', a: pt(0, 0), b: pt(5, 5) }, { layer: 'Băng' }); expect(d.visible()).toHaveLength(1);
  const e = readDxf(writeDxf(d)).doc; expect(e.layer('Băng')).toMatchObject({ frozen: true, visible: true, desc: 'Ghi chú' }); expect(e.layer('Tắt')).toMatchObject({ visible: false }); expect(e.layer('Tắt').frozen).toBeUndefined(); r.go('LAYTHW'); expect(d.visible()).toHaveLength(2);
});
it('mọi biến đi qua DXF', () => {
  const d = new Doc(), st = { ...STANDARD, name: 'Chữ nghiêng', big: '' }, o: Record<string, unknown> = {}; d.styles = [...d.styles, st];
  for (const v of VARS) o[v.k] = v.t === 'y' ? st : v.t === 't' ? '_OPEN30' : v.t === 's' ? `<>${v.k}` : v.t === 'b' ? 1 : v.t === 'c' ? 3 : v.t === 'i' ? Math.min(v.max!, Math.max(v.min!, 2)) : 1.5;
  const full = { ...(o as unknown as DimStyle), name: 'Đủ biến', atfit: 2, just: 2 }, base = d.dimCur(); d.dimStyles = [base, full, { ...METRIC, name: 'Đủ biến$2', dec: 5 }]; setCurDim(d, 'Đủ biến'); d.dimOver = { asz: 7, blk: '_DOT' };
  d.add(hor(100) && ({ ...hor(100), ...dressed(full, 'linear', { asz: 9, blk1: '', clrd: 5, post: 'x' }) } as DimS)); d.add({ ...angD(60, 50), ...dressed(d.findDim('Đủ biến$2')!, 'angular') }); d.add({ ...hor(50), ...dressed(base, 'linear'), h: 4, dec: 1 });
  const e = readDxf(writeDxf(d)).doc, back = e.findDim('Đủ biến')!; expect(diff(full, back).map(v => v.v)).toEqual([]); expect(diff(base, e.findDim('Standard')!).map(v => v.v)).toEqual([]); expect(e.dimStyle).toBe('Đủ biến'); expect(e.dimOver).toEqual({ asz: 7, blk: '_DOT' });
  const [a, b, c] = e.list() as unknown as DimS[]; expect(a.ov).toEqual({ asz: 9, blk1: '', clrd: 5, post: 'x' }); expect(a.ds).toBe(back); expect(b.ds!.name).toBe('Đủ biến$2'); expect(b.ov).toBeUndefined(); expect(c).toMatchObject({ dec: 1, ds: { name: 'Standard' } }); expect(c.h).toBeCloseTo(4);
  const head = writeDxf(d).split('ENDSEC')[0].split('\r\n'); for (let i = 4; i < head.length - 1; i += 2) if (head[i].trim() === '9') expect(head[i + 1]).toMatch(/^\$[A-Z0-9]+$/); expect(head.filter(x => /^\$DIM/.test(x)).length).toBeGreaterThan(60);
  expect(diff({ ...ACAD }, METRIC).length).toBeGreaterThan(10);
});
it.runIf(process.env.HERONCAD_DIMS)('bảng mẫu', () => {
  const d = new Doc(); let y = 0, no = 0; const put = (s: DimS) => d.add({ ...s, ds: { ...s.ds!, name: `Kieu ${no}` } });
  const rows: DimOver[] = [{}, { tad: 0 }, { tad: 4 }, { tih: 1, toh: 1, tad: 0 }, { tix: 1 }, { atfit: 1 }, { atfit: 2 }, { tofl: 0 }, { tol: 1, tp: 0.2, tm: 0.1, tfac: 0.7 }, { lim: 1, tp: 0.2, tm: 0.1, tfac: 0.7 }, { gap: -0.8 }, { alt: 1, clrd: 1, clre: 3, clrt: 5 }, { just: 1 }, { just: 2 }, { dle: 2, blk: '_ARCHTICK' }, ...TIPS.map(t => ({ blk: t[0] }))];
  rows.forEach(o => { let x = 0; no++; for (const l of [60, 14, 10, 6, 2]) { put(hor(l, o, x, y)); x += l + 28; } put(angD(60, 28, o, x, y - 8)); put(angD(12, 28, o, x + 45, y)); put(angD(3, 28, o, x + 95, y)); const c = (r: number, at: number, X: number, k: 'radius' | 'diameter') => { const m = pt(X, y + 5), q = Math.PI / 6, on = (t: number) => pt(m.x + t * Math.cos(q), m.y + t * Math.sin(q)); d.add({ type: 'circle', c: m, r }); put({ type: 'dim', kind: k, p1: k === 'radius' ? m : on(-r), p2: on(r), p3: on(at), rot: 0, ...dressed(S(o), k) }); }; c(11, 6, x + 150, 'radius'); c(8, 18, x + 185, 'radius'); c(11, 0, x + 235, 'diameter'); c(6, 16, x + 270, 'diameter'); put({ type: 'dim', kind: 'ordinate', p1: pt(x + 310, y), p2: pt(x + 316, y + 14), p3: pt(x + 310, y), p4: pt(0, 0), rot: 0, ...dressed(S(o), 'ordinate') }); y -= 34; });
  writeFileSync(process.env.HERONCAD_DIMS + '.dxf', writeDxf(d)); const b = d.list().map(e => bbox(e)); expect(b.every(x => Number.isFinite(x.x0 + x.y1))).toBe(true);
  writeFileSync(process.env.HERONCAD_DIMS + '.svg', plot(d, { paper: 'A3', landscape: false, scale: null, window: null, mono: false, margin: 5 })!.svg);
});
