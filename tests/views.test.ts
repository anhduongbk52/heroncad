import { expect, test, vi } from 'vitest';
import { addDim } from '../src/core/dimbond';
import { countEntities } from '../electron/dxfcount.cjs';
import { COMMANDS } from '../src/core/commands';
import { Doc } from '../src/core/doc';
import { countDxf, readDxf, writeDxf } from '../src/core/dxf';
import { enterVp } from '../src/core/commands7';
import type { Vp } from '../src/core/doc';
import { toPaper } from '../src/core/vport';
import { type DimS, type Entity, dimGeo, dimValue } from '../src/core/entities';
import { type Pt, pt } from '../src/core/geom';
import { line, xline } from '../src/core/entities';
import { frameBox, inFrame } from '../src/core/ops';
import { Runner } from '../src/core/runner';
import { camBox, openView, storeView, tilted, viewCam } from '../src/core/views';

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
  const c = viewCam(d.views[0])!, b = camBox(c); near(c.c, 30 * Math.cos(Math.PI / 6), 15); expect(c.tw).toBeCloseTo((330 * Math.PI) / 180, 9); expect((b.x0 + b.x1) / 2).toBeCloseTo(c.c.x, 9); expect(tilted(d.views[2])).toBe(true); expect(viewCam(d.views[2])).not.toBeNull();
  openView(h, d.views[1]); expect(d.tab).toBe(lay); openView(h, d.views[0]); expect(d.tab).toBe(0); expect(() => openView(h, d.views[2])).not.toThrow();
});
test('khung nhìn có phần kèm theo không giữ được thì báo khi mở', () => {
  const d = new Doc(); d.views = [{ name: 'A', rec: [[70, '0'], [40, '10.0'], [10, '0.0'], [20, '0.0'], [41, '10.0'], [72, '0']] }];
  const r = readDxf(writeDxf(d).replace(/(AcDbViewTableRecord\r\n)/, '$1332\r\nAB\r\n')); expect(Object.values(r.converted)).toEqual([1]); expect(r.doc.views).toHaveLength(1);
});
test('giữ trạng thái layer, danh mục của khung nhìn và tên bộ thiết lập không lẫn vào danh sách chung', () => {
  const d = new Doc(), h = new Runner(d); h.register(COMMANDS); const logs: string[] = []; h.log = s => { logs.push(s); };
  d.addLayer({ ...d.layers[0], name: 'AN' }); d.run(() => { d.updateLayer('AN', { visible: false }); storeView(h, 'V1', { c: pt(5, 5), h: 10, k: 1.5, tw: Math.PI / 6 }, true); }); d.updateLayer('AN', { visible: true }); d.views = [{ ...d.views[0], cat: 'Mặt bằng', mark: true }];
  const o = readDxf(writeDxf(d)), q = o.doc, g = new Runner(q); expect(o.converted).toEqual({}); expect(q.views[0]).toMatchObject({ name: 'V1', snap: 'ACAD_VIEWS_V1', cat: 'Mặt bằng', mark: true });
  expect(q.layers.find(l => l.name === 'AN')!.visible).toBe(true); openView(g, q.views[0]); expect(q.layers.find(l => l.name === 'AN')!.visible).toBe(false);
  h.submit('-LAYERSTATE'); expect(logs.join() + (h.req?.msg ?? '')).not.toContain('ACAD_VIEWS'); if (h.active) h.cancel(); g.register(COMMANDS); for (const s of ['-VIEW', 'D', 'V1']) g.submit(s); expect(q.states).toHaveLength(0); expect(q.views).toHaveLength(0);
});
test('khung chọn trên màn hình xoay theo trục màn hình', () => {
  const d = new Doc(), h = new Runner(d); h.register(COMMANDS); h.view = { ...h.view, cam: () => ({ c: pt(0, 0), h: 100, k: 1, tw: Math.PI / 4 }) }; const id = d.add(line(pt(0, 8), pt(7, 1))), z = h.zone(pt(0, 0), pt(10, 10)); expect(z.x1 - z.x0).toBeLessThan(1e-9);
  const y = h.zone(pt(-1, 1), pt(11, 9)); expect(inFrame(d.get(id)! as never, y, false)).toBe(false); expect(inFrame(d.get(id)! as never, y, true)).toBe(true); const b = frameBox(y); expect(b.x0).toBeLessThan(-0.999); expect(b.x1).toBeGreaterThan(10.999);
});
test('DIMARC đo một phần cung và có đường dẫn', () => {
  const d = new Doc(), h = new Runner(d); h.register(COMMANDS); const cmd = (...a: string[]) => { h.sel.clear(); a.forEach(s => h.submit(s)); if (h.active) h.cancel(); }, on = '35.3553391,35.3553391', dims = (x: Doc) => x.every().filter(e => e.type === 'dim');
  cmd('A', 'C', '0,0', '50,0', '-50,0'); cmd('DIMARC', on, 'P', '0,60', '70,0', '70,70'); cmd('DIMARC', on, 'L', '0,90');
  for (const x of [d, readDxf(writeDxf(d)).doc]) { const [a, b] = dims(x); expect(dimValue(a)).toBeCloseTo(25 * Math.PI, 6); expect(a.x).toMatchObject({ part: true }); expect(dimValue(b)).toBeCloseTo(50 * Math.PI, 6); expect(b.x).toMatchObject({ lead: true }); }
});
test('hướng XLINE và RAY ghi đủ số lẻ để vẫn là vector đơn vị khi qua DWG', () => {
  const d = new Doc(); for (let i = 1; i < 9; i++) d.add(xline(pt(i, 0), pt(Math.cos(i), Math.sin(i)), i % 2 === 0));
  const L = writeDxf(d).split('\r\n'), at = L.flatMap((x, i) => (x === 'AcDbXline' || x === 'AcDbRay' ? [i] : [])); expect(at).toHaveLength(8);
  for (const i of at) { const j = i + 7; expect(L[j].trim()).toBe('11'); expect(Math.abs(Math.hypot(+L[j + 1], +L[j + 3]) - 1)).toBeLessThan(1e-14); }
});
test('khung nhìn nghiêng 3D: mở đúng chỗ, nhìn từ trên xuống, giữ chiều ngang màn hình', () => {
  const v = (dx: number, dy: number, dz: number, cx: number, cy: number, t = 0, z = 0) => viewCam({ name: 'A', rec: [[70, '0'], [40, '100'], [10, String(cx)], [20, String(cy)], [41, '200'], [11, String(dx)], [21, String(dy)], [31, String(dz)], [12, '50'], [22, '60'], [32, String(z)], [50, String(t)], [71, '0']] })!;
  const a = v(-1, -1, 1, 0, 0); near(a.c, 50, 60); expect(a.tw).toBeCloseTo(Math.PI / 4, 9); expect(a.h * a.k).toBeCloseTo(200, 9);
  // Nhích sang phải 10 trên màn hình của góc nhìn tây nam là đi theo hướng (1, -1)
  near(v(-1, -1, 1, 10, 0).c, 50 + 10 / Math.SQRT2, 60 - 10 / Math.SQRT2); near(v(0, -1, 1, 0, 10).c, 50, 60 + 10 * Math.SQRT2); near(v(0, -1, 1, 0, 0, 0, 10).c, 50, 70);
  near(v(0, -1, 0, 5, 7).c, 55, 60); expect(v(0, -1, 0, 5, 7).tw).toBeUndefined(); near(v(0, 0, 1, 5, 7).c, 55, 67); near(v(0, 0, -1, 5, 0).c, 45, 60);
  const d = new Doc(), h = new Runner(d), logs: string[] = []; h.log = s => { logs.push(s); }; let seen: unknown; h.view = { ...h.view, look: c => { seen = c; } }; d.views = [{ name: 'ISO', rec: [[70, '0'], [40, '100'], [10, '0'], [20, '0'], [41, '200'], [11, '-1'], [21, '-1'], [31, '1']] }]; openView(h, d.views[0]); expect(seen).toBeTruthy(); expect(logs.join()).toContain('từ trên xuống');
});
test('chữ rỗng và chữ chỉ có dấu cách được giữ, đúng loại TEXT hay MTEXT', () => {
  const d = new Doc(); d.add({ type: 'text', p: pt(1, 1), h: 2, rot: 0, s: 'AAA', ha: 0, va: 0 }); d.add({ type: 'text', p: pt(5, 5), h: 2, rot: 0, s: 'B\nBB', ha: 0, va: 3 });
  let t = writeDxf(d).replace(/\r\n1\r\nAAA\r\n/, '\r\n1\r\n \r\n').replace(/\r\n1\r\nB\\PBB\r\n/, '\r\n1\r\n\r\n'); expect(t).not.toMatch(/AAA|BB/);
  for (let i = 0; i < 2; i++) { const r = readDxf(t); expect(r.skipped).toEqual({}); expect(r.doc.list()).toHaveLength(2); t = writeDxf(r.doc); expect(t).toMatch(/\r\nTEXT\r\n/); expect(t).toMatch(/\r\nMTEXT\r\n/); }
});
test('nền, mặt trời, mặt phẳng cắt, kiểu hiển thị của khung nhìn đi trọn vòng', () => {
  const d = new Doc(), k = (dxf: string, ent = '0') => ({ dxf, cpp: 'X', app: 'SCENEOE', fl: '1153', ent }), own = (h: string, o: string, c: [number, string][]): [number, string][] => [[5, h], [330, o], ...c], rec: [number, string][] = [[70, '0'], [40, '10'], [10, '0'], [20, '0'], [41, '10'], [11, '0'], [21, '0'], [31, '1']];
  d.held = [
    { t: 'SECTIONOBJECT', h: 'A1', key: 'S', k: k('SECTIONOBJECT', '1'), c: own('A1', '1F', [[100, 'AcDbEntity'], [8, 'KHONG CO'], [100, 'AcDbSection'], [1, 'CAT 1'], [360, 'A2'], [1001, 'IsSlice'], [1070, '0']]) }, { t: 'SECTION_SETTINGS', h: 'A2', key: '', k: k('SECTION_SETTINGS'), c: own('A2', 'A1', [[100, 'AcDbSectionSettings'], [90, '2'], [91, '0']]) },
    { t: 'SKYLIGHT_BACKGROUND', h: 'A3', key: 'TROI', k: k('SKYLIGHT_BACKGROUND'), c: own('A3', 'F0', [[100, 'AcDbSkyBackground'], [340, 'A4']]) }, { t: 'SUN', h: 'A4', key: '', k: k('SUN'), c: own('A4', 'V9', [[100, 'AcDbSun'], [90, '1'], [40, '1.0']]) },
    { t: 'SOLID_BACKGROUND', h: 'A5', key: 'THUA', k: k('SOLID_BACKGROUND'), c: own('A5', 'F0', [[100, 'AcDbSolidBackground'], [90, '-1039526882']]) }, { t: 'VISUALSTYLE', h: 'A6', key: 'Realistic', k: k('VISUALSTYLE'), c: own('A6', 'EF', [[100, 'AcDbVisualStyle'], [2, 'Realistic'], [70, '4']]) }];
  d.views = [{ name: 'V1', rec, link: [[332, 'A3'], [334, 'A1'], [361, 'A4']] }, { name: 'V2', rec, link: [[348, 'A6']] }];
  let r = readDxf(writeDxf(d)); for (let i = 0; i < 2; i++) {
    const q = r.doc, at = (h: string) => q.held.find(o => o.h === h)!, [a, b] = q.views; expect(q.held.map(o => o.t).sort()).toEqual(['SECTIONOBJECT', 'SECTION_SETTINGS', 'SKYLIGHT_BACKGROUND', 'SUN', 'VISUALSTYLE']); // nền không khung nào dùng thì bỏ
    expect(a.link!.map(([c, h]) => [c, at(h).t])).toEqual([[332, 'SKYLIGHT_BACKGROUND'], [334, 'SECTIONOBJECT'], [361, 'SUN']]); expect(at(b.link![0][1])).toMatchObject({ t: 'VISUALSTYLE', key: 'Realistic' }); expect(at(a.link![0][1]).key).toBe('TROI');
    const s = at(a.link![1][1]); expect(s.c.find(p => p[0] === 8)![1]).toBe('0'); expect(at(s.c.find(p => p[0] === 360)![1]).t).toBe('SECTION_SETTINGS'); expect(Object.keys(r.converted)).toHaveLength(1); expect(r.skipped).toEqual({}); r = readDxf(writeDxf(q));
  }
  const t = writeDxf(d); expect(t).toMatch(/AcDbRegAppTableRecord\r\n2\r\nIsSlice/); expect(countEntities(t)).toBe(countDxf(d)); const old = readDxf(t.replace('AC1032', 'AC1024')); expect(old.doc.views[1].link).toBeUndefined(); expect(Object.keys(old.converted).join()).toContain('Khung nhìn có tên');
});
test('làm việc trong khung có hình xoay: hai chiều tọa độ khớp với giấy, thu phóng và khóa', async () => {
  vi.stubGlobal('window', { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), devicePixelRatio: 1 }); vi.stubGlobal('document', { createElement: () => ({ getContext: () => null, style: {} }), addEventListener() {} });
  const { View } = await import('../src/ui/view'), d = new Doc(), v = new View(); v.w = 800; v.h = 600; const l = d.layouts[0].id; d.go(l); const id = d.add({ type: 'viewport', c: pt(200, 150), w: 200, h: 100, vc: pt(50, 20), k: 2, tw: Math.PI / 6 }); v.sync(d);
  const h = new Runner(d); h.log = () => {}; enterVp(h, d.get(id) as Vp); expect(d.port?.id).toBe(id); v.sync(d); expect(v.tw).toBeCloseTo(Math.PI / 6, 12);
  const check = () => { for (const p of [pt(50, 20), pt(63, -4), pt(12, 41)]) { const a = v.toS(p), b = v.sheet.toS(toPaper(d.port!, p)); near(a, b.x, b.y, 6); near(v.toW(a), p.x, p.y, 6); } }; check();
  v.nav(d, r => { v.zoom(pt(420, 280), 1.7); expect(r).toBeTruthy(); }); expect(d.port!.k).toBeCloseTo(3.4, 9); expect(d.port!.tw).toBeCloseTo(Math.PI / 6, 12); check();
  v.nav(d, r => v.look({ c: pt(7, 8), h: 50, k: 2, tw: 1 }, r)); expect(d.port!.tw).toBeCloseTo(1, 12); near(d.port!.vc, 7, 8, 6); expect(d.port!.k).toBeCloseTo(2, 9); check(); v.nav(d, r => v.look({ c: pt(7, 8), h: 50, k: 2 }, r)); expect(d.port!.tw).toBeUndefined(); check();
  d.replace(id, { ...(d.get(id) as Vp), tw: 0.5, lock: true }); v.sync(d); const k = d.port!.k; v.nav(d, () => { v.zoom(pt(100, 100), 2); v.shift(pt(13, -9)); }); expect(d.port!.k).toBe(k); check(); d.go(l); v.sync(d); expect(v.tw).toBe(0);
});
