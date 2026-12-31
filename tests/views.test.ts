import { expect, test } from 'vitest';
import { addDim } from '../src/core/dimbond';
import { COMMANDS } from '../src/core/commands';
import { Doc } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { type DimS, type Entity, dimGeo, dimValue } from '../src/core/entities';
import { type Pt, pt } from '../src/core/geom';
import { Runner } from '../src/core/runner';
import { openView, viewBox } from '../src/core/views';

const recs = (s: string, type: string) => { const l = s.split('\r\n'), out: [string, string][][] = []; let cur: [string, string][] | null = null; for (let i = 0; i + 1 < l.length; i += 2) if (l[i] === '0') { cur = l[i + 1] === type ? [] : null; if (cur) out.push(cur); } else cur?.push([l[i], l[i + 1]]); return out; };
const get = (r: [string, string][], k: number) => r.find(p => p[0] === String(k))?.[1], num = (r: [string, string][], k: number) => Number(get(r, k));
const dims = (d: Doc) => d.every().filter((e): e is Entity & DimS => e.type === 'dim'), base = { type: 'dim', kind: 'angular', arc: true, rot: 0, h: 2.5, dec: 2 } as const, near = (p: Pt, x: number, y: number) => { expect(p.x).toBeCloseTo(x, 3); expect(p.y).toBeCloseTo(y, 3); };
const arc = (to: number, over: Partial<DimS> = {}) => { const d = new Doc(); d.add({ type: 'arc', c: pt(0, 0), r: 50, a0: 0, a1: to }); const id = addDim(d, { ...base, p1: pt(50, 0), p2: pt(50 * Math.cos(to), 50 * Math.sin(to)), p4: pt(0, 0), p3: pt(62 * Math.cos(to / 2), 62 * Math.sin(to / 2)), ...over } as DimS); return { d, id }; };

test('chiều dài cung: đường gióng song song khi cung dưới 90 độ, số so với AutoCAD', () => {
  const { d, id } = arc(1), e = d.get(id) as Entity & DimS, g = dimGeo(e); expect(dimValue(e)).toBeCloseTo(50, 9); expect(g.text.s).toBe('50');
  near(g.segs[0][0], 50.548, 0.3); near(g.segs[0][1], 62.768, 6.975); near(g.segs[1][1], 39.783, 49.049);
  const wide = dimGeo(arc(4).d.list()[1] as DimS); near(wide.segs[0][1], 63.25, 0);
  expect(dimGeo({ ...e, ov: { arcsym: 2 } }).deco).toHaveLength(0); expect(dimGeo({ ...e, x: { lead: true } }).segs.length).toBe(g.segs.length + 1);
});
test('chiều dài cung: ghi và đọc ARC_DIMENSION, giữ chữ, dấu, phần cung, đường dẫn và liên kết', () => {
  for (const over of [{}, { text: 'L=<>' }, { ov: { arcsym: 1 } }, { x: { part: true } }, { x: { lead: true } }] as Partial<DimS>[]) {
    const { d } = arc(4, over), s = writeDxf(d), r = recs(s, 'ARC_DIMENSION'); expect(r).toHaveLength(1); expect(recs(s, 'DIMENSION')).toHaveLength(0);
    expect(num(r[0], 42)).toBeCloseTo(200, 6); expect(num(r[0], 40)).toBeCloseTo(0, 9); expect(num(r[0], 41)).toBeCloseTo(4, 9); expect(Math.atan2(num(r[0], 20), num(r[0], 10))).toBeCloseTo(4 / 3, 6); // AutoCAD đặt điểm 10 ở một phần ba, để giữa thì cung trên 180 độ bị đo sang phía kia expect(get(r[0], 1)).toBe(over.text); expect(s).toContain('AcDbArcDimension');
    // ODA ghi loại 8 (40) thay cho 5 (37) khi chuyển từ DWG
    for (const x of [s, s.replace('\r\n70\r\n37\r\n', '\r\n70\r\n40\r\n')]) { const q = readDxf(x); expect(q.converted).toEqual({}); expect(q.skipped).toEqual({}); const e = dims(q.doc)[0]; expect(e.arc).toBe(true); expect(e.text).toBe(over.text); expect(e.x ?? {}).toEqual(over.x ?? {}); expect(e.ov?.arcsym).toBe(over.ov?.arcsym); expect(e.bond).toHaveLength(3); expect(dimValue(e)).toBeCloseTo(200, 6); }
  }
});
test('chiều dài cung: file AutoCAD để điểm 10 lệch, đo theo góc 40 và 41', () => {
  const s = writeDxf(arc(1).d), q = dims(readDxf(s.replace(/(100\r\nAcDbDimension\r\n[\s\S]*?\r\n10\r\n)[^\r]*(\r\n20\r\n)[^\r]*/, '$1-62.0$20.0')).doc)[0]; expect(dimValue(q)).toBeCloseTo(50, 6);
});
test('chiều dài cung của bản HeronCAD cũ vẫn đọc được', () => {
  const s = writeDxf(arc(1).d), at = s.indexOf('\r\nARC_DIMENSION\r\n', s.indexOf('\r\nENTITIES\r\n')), k = s.indexOf('\r\n0\r\n', s.indexOf('\r\n17\r\n', at)), old = s.slice(at, k).replace('ARC_DIMENSION', 'DIMENSION').replace(/\r\n100\r\nAcDbArcDimension([\s\S]*?)\r\n70\r\n[\s\S]*$/, '\r\n100\r\nAcDb3PointAngularDimension$1').replace('\r\n100\r\nAcDbDimension', '\r\n100\r\nAcDbDimension\r\n1\r\n\\U+231250');
  const e = dims(readDxf(s.slice(0, at) + old + s.slice(k)).doc)[0]; expect(e.arc).toBe(true); expect(e.text).toBeUndefined(); expect(dimValue(e)).toBeCloseTo(50, 6);
});

const mk = (d = new Doc()) => { const got: Pt[][] = [], h = new Runner(d); h.register(COMMANDS); h.view = { extents() {}, previous() {}, pan() {}, window: (a, b) => { got.push([a, b]); }, box: () => ({ x0: 0, y0: 0, x1: 200, y1: 100 }) }; return { h, got }; };
const put = (h: Runner, ...a: string[]) => a.forEach(s => h.submit(s));
test('lệnh -VIEW: lưu, mở, đổi tên, xóa, hoàn tác', () => {
  const { h, got } = mk(), d = h.doc; put(h, '-VIEW', 'S', 'TOAN'); put(h, '-VIEW', 'W', 'GOC', '10,20', '50,40'); expect(d.views.map(v => v.name)).toEqual(['TOAN', 'GOC']);
  put(h, '-VIEW', 'R', 'goc'); near(got[0][0], 10, 20); near(got[0][1], 50, 40);
  put(h, '-VIEW', 'N', 'GOC', 'TOAN'); expect(d.views.map(v => v.name)).toEqual(['TOAN', 'GOC']); h.cancel(); put(h, '-VIEW', 'N', 'GOC', 'KHAC'); expect(d.views[1].name).toBe('KHAC');
  put(h, '-VIEW', 'S', 'TOAN', 'N'); put(h, '-VIEW', 'D', 'TOAN'); expect(d.views.map(v => v.name)).toEqual(['KHAC']); h.undo(); expect(d.views).toHaveLength(2); h.start('-VIEW'); put(h, 'S', 'a|b'); expect(d.views).toHaveLength(2);
});
test('khung nhìn và UCS của AutoCAD đi trọn vòng, kể cả layout và hệ trục kèm theo', () => {
  const { h } = mk(), d = h.doc; d.updateLayout(d.layouts[0].id, { w: 420, h: 297, raw: undefined, fresh: undefined }); d.addLayout('To 2', { w: 420, h: 297 }); const lay = d.layouts[1].id;
  const U: [number, string][] = [[70, '0'], [10, '10.0'], [20, '20.0'], [30, '0.0'], [11, '0.866'], [21, '0.5'], [31, '0.0'], [12, '-0.5'], [22, '0.866'], [32, '0.0'], [79, '0'], [146, '0.0']];
  d.ucss = [{ name: 'XOAY', rec: U }]; const V = (x: [number, string][]): [number, string][] => [[70, '0'], [40, '100.0'], [10, '30.0'], [20, '0.0'], [41, '200.0'], [11, '0.0'], [21, '0.0'], [31, '1.0'], [12, '0.0'], [22, '0.0'], [32, '0.0'], [42, '50.0'], [50, '330.0'], [71, '0'], ...x];
  d.views = [{ name: 'NGHIENG', ucs: 'XOAY', rec: V([[72, '1'], [110, '10.0'], [79, '0'], [146, '0.0']]) }, { name: 'GIAY', tab: lay, rec: V([]).map(p => (p[0] === 70 ? [70, '1'] : p) as [number, string]) }, { name: '3D', rec: V([]).map(p => (p[0] === 11 ? [11, '1.0'] : p) as [number, string]) }]; d.vars = { ...d.vars, UCSNAME: [[2, 'XOAY']] };
  const s = writeDxf(d), q = readDxf(s); expect(q.converted).toEqual({}); expect(q.doc.ucss).toEqual(d.ucss); expect(q.doc.views.map(v => [v.name, v.rec, v.ucs])).toEqual(d.views.map(v => [v.name, v.rec, v.ucs])); expect(q.doc.layouts.find(l => l.id === q.doc.views[1].tab)?.name).toBe('To 2'); expect(q.doc.vars.UCSNAME).toEqual([[2, 'XOAY']]);
  const b = viewBox(d.views[0])!; expect((b.box.x0 + b.box.x1) / 2).toBeCloseTo(30 * Math.cos(Math.PI / 6), 9); expect((b.box.y0 + b.box.y1) / 2).toBeCloseTo(15, 9); expect(b.turn).toBe(330); expect(viewBox(d.views[2])).toBeNull();
  openView(h, d.views[1]); expect(d.tab).toBe(lay); openView(h, d.views[0]); expect(d.tab).toBe(0); expect(() => openView(h, d.views[2])).toThrow();
});
test('khung nhìn có phần kèm theo không giữ được thì báo khi mở', () => {
  const d = new Doc(); d.views = [{ name: 'A', rec: [[70, '0'], [40, '10.0'], [10, '0.0'], [20, '0.0'], [41, '10.0'], [72, '0']] }];
  const r = readDxf(writeDxf(d).replace(/(AcDbViewTableRecord\r\n)/, '$1332\r\nAB\r\n')); expect(Object.values(r.converted)).toEqual([1]); expect(r.doc.views).toHaveLength(1);
});
