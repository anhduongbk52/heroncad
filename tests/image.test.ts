import { expect, test } from 'vitest';
import { Doc } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { ImageS, ImgDef, imgAt, imgFrame, imgSize, moveImgGrip, pictures } from '../src/core/image';
import { COMMANDS } from '../src/core/commands';
import { Runner } from '../src/core/runner';
import { bbox } from '../src/core/entities';
import { clipTo } from '../src/core/commands4';
import { imgWidth, mkImage, placeImage } from '../src/core/commands10';
import { rotation, scaling, stretch, transform } from '../src/core/ops';
import { pt } from '../src/core/geom';
import { plot, plotHtml } from '../src/core/plot';
import { CORE } from '../src/core/mcp';
import { findImages, loadRefs } from '../src/core/xref';

const def = (o: Partial<ImgDef> = {}): ImgDef => ({ name: 'anh', path: '.\\anh.png', home: 'C:\\du an', file: 'C:\\du an\\anh.png', w: 200, h: 100, state: 'ok', ...o });
const setup = () => { const h = new Runner(new Doc()); h.register(COMMANDS); return h; };
const img = (d: Doc) => d.list().find(e => e.type === 'image') as ImageS;
const near = (a: { x: number; y: number }, x: number, y: number) => { expect(a.x).toBeCloseTo(x, 6); expect(a.y).toBeCloseTo(y, 6); };

test('đọc cỡ ảnh từ đầu file', () => {
  const png = new Uint8Array(70), v = new DataView(png.buffer); png.set([137, 80, 78, 71, 13, 10, 26, 10]); v.setUint32(8, 13); png.set([73, 72, 68, 82], 12); v.setUint32(16, 640); v.setUint32(20, 480);
  v.setUint32(33, 9); png.set([112, 72, 89, 115], 37); v.setUint32(41, 11811); v.setUint32(45, 11811); png[49] = 1; png.set([73, 68, 65, 84], 58);
  const s = imgSize(png)!; expect([s.w, s.h, Math.round(s.dpi!)]).toEqual([640, 480, 300]);
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, 0, 150, 0, 150, 0, 0, 0xff, 0xc0, 0, 17, 8, 0, 30, 0, 40, 3, 0, 0, 0, 0, 0]);
  expect(imgSize(jpg)).toEqual({ w: 40, h: 30, dpi: 150 }); expect(imgSize(new Uint8Array([1, 2, 3]))).toBeNull(); expect(imgSize(png.subarray(0, 18))).toBeNull();
});
test('ghi rồi đọc lại DXF giữ nguyên ảnh, vùng cắt, độ sáng', () => {
  const d = new Doc(), a = mkImage(def(), pt(5, 6), 40, 0.3); d.path = 'C:\\du an\\ban ve.dxf';
  d.add(a); d.add({ ...a, clip: [pt(0.1, 0.2), pt(0.8, 0.2), pt(0.8, 0.9), pt(0.1, 0.9)], bri: 70, con: 40, fade: 20 }); d.add({ ...a, clip: [pt(0, 0), pt(1, 0), pt(0.5, 1)], uncut: true, clear: true });
  d.add(mkImage(def({ name: 'anh', path: 'D:\\kho\\anh.png', home: undefined, state: 'unloaded' }), pt(0, 0), 1, 0)); d.setImageFrame(0);
  const s = writeDxf(d), r = readDxf(s); expect(r.skipped).toEqual({}); expect(r.converted).toEqual({}); expect(r.doc.imageFrame).toBe(0);
  const [x, y, z, t] = r.doc.list() as ImageS[]; near(x.o, 5, 6); near(imgAt(x, pt(1, 1)), ...(p => [p.x, p.y] as const)(imgAt(a, pt(1, 1)))); expect(x.clip).toBeUndefined(); expect(x.def).toBe(y.def); expect([x.def.path, x.def.w, x.def.h, x.def.state]).toEqual(['.\\anh.png', 200, 100, 'missing']);
  expect([y.bri, y.con, y.fade]).toEqual([70, 40, 20]); near(y.clip![0], 0.1, 0.2); near(y.clip![2], 0.8, 0.9); expect(z.uncut).toBe(true); expect(z.clear).toBe(true); near(z.clip![2], 0.5, 1); expect(t.def.state).toBe('unloaded'); expect(t.def.name).toBe('anh_1');
  // Số đối tượng của mỗi lớp phải đúng, nếu không AutoCAD biến ảnh thành proxy
  const n = (c: string) => +new RegExp(`\\r\\n1\\r\\n${c}\\r\\n[^]*?\\r\\n91\\r\\n(\\d+)`).exec(s)![1]; expect(['IMAGE', 'IMAGEDEF', 'IMAGEDEF_REACTOR', 'RASTERVARIABLES'].map(n)).toEqual([4, 2, 4, 1]);
  const strip = (s: string) => s.replace(/\$HANDSEED[^$]*/, ''); expect(strip(writeDxf(Object.assign(r.doc, { path: d.path })))).toBe(strip(s));
});
test('đường dẫn tương đối tính lại khi bản vẽ chuyển thư mục', () => {
  const d = new Doc(); d.add(mkImage(def(), pt(0, 0), 10, 0)); d.path = 'C:\\du an\\nha 1\\a.dxf'; expect(writeDxf(d)).toContain('\r\n..\\anh.png\r\n');
  d.path = 'E:\\a.dxf'; expect(writeDxf(d)).toContain('\r\nC:\\du an\\anh.png\r\n'); d.path = ''; expect(writeDxf(d)).toContain('\r\nC:\\du an\\anh.png\r\n');
});
test('dời, xoay, phóng, kéo nút, kéo giãn', () => {
  const a = mkImage(def(), pt(0, 0), 20, 0); expect(bbox(a)).toEqual({ x0: 0, y0: 0, x1: 20, y1: 10 });
  const b = transform(a, rotation(pt(0, 0), Math.PI / 2)) as ImageS; near(imgAt(b, pt(1, 1)), -10, 20); near((transform(a, scaling(pt(0, 0), 2)) as ImageS).u, 40, 0);
  const g = moveImgGrip(a, 2, pt(40, 20)); near(g.u, 40, 0); near(g.o, 0, 0); const g0 = moveImgGrip(a, 0, pt(10, 5)); near(g0.o, 10, 5); near(imgAt(g0, pt(1, 1)), 20, 10);
  const c: ImageS = { ...a, clip: [pt(0.2, 0.2), pt(0.8, 0.2), pt(0.8, 0.8), pt(0.2, 0.8)] }, m = moveImgGrip(c, 0, pt(2, 1)); expect(imgFrame(m).map(p => [p.x, p.y].map(v => +v.toFixed(6)))).toEqual([[2, 1], [16, 1], [16, 8], [2, 8]]);
  expect(stretch(a, { x0: 15, y0: -1, x1: 30, y1: 11 }, pt(5, 0))).toBe(a); near((stretch(a, { x0: -1, y0: -1, x1: 30, y1: 11 }, pt(5, 0)) as ImageS).o, 5, 0);
  const cut = clipTo(a, pt(-5, -5), pt(10, 5)) as ImageS[]; expect(cut).toHaveLength(1); const q = bbox(cut[0]); expect([q.x0, q.y0, q.x1, q.y1].map(v => +v.toFixed(6))).toEqual([0, 0, 10, 5]);
});
test('lệnh gắn, cắt chữ nhật, cắt đa giác, bật tắt', () => {
  const h = setup(), cmd = (...a: string[]) => a.forEach(s => h.submit(s)); h.exec({ name: 'X', aliases: [], label: '', group: '' }, placeImage(h, def(), 50)); cmd('10,10', '30,20'); const e = () => img(h.doc);
  near(e().o, 10, 10); near(e().u, 20, 0); near(e().v, 0, 10); h.sel.clear();
  cmd('IMAGECLIP'); h.pick(h.doc.list()[0].id, pt(10, 10)); cmd('N', 'R', '12,12', '20,18'); expect(bbox(e() as ImageS)).toMatchObject({ x0: 12, y0: 12 }); expect(e().clip).toHaveLength(4);
  h.sel = new Set([h.doc.list()[0].id]); cmd('ICL', 'OFF'); expect(e().uncut).toBe(true); near(imgFrame(e())[0], 10, 10);
  h.sel = new Set([h.doc.list()[0].id]); cmd('ICL', 'D'); expect(e().clip).toBeUndefined();
  h.sel = new Set([h.doc.list()[0].id]); cmd('ICL', 'N', 'P', '10,10', '30,10', '20,30', ''); expect(e().clip!.every(p => p.y <= 1 + 1e-9)).toBe(true); expect(h.doc.undo()).toBeTruthy(); expect(e().clip).toBeUndefined();
});
test('khung ẩn thì không bấm trúng; tắt nạp, gỡ cả trong khối', () => {
  const h = setup(), a = mkImage(def(), pt(0, 0), 20, 0); h.doc.add(a); expect(h.hit(pt(0, 5), 1)).toBeTruthy(); h.doc.setImageFrame(0); expect(h.hit(pt(0, 5), 1)).toBeNull();
  h.doc.defineBlock({ name: 'K', base: pt(0, 0), ents: [{ ...a, id: 1, layer: '0' }] }); h.doc.add({ type: 'insert', def: h.doc.block('K')!, p: pt(50, 0), sx: 1, sy: 1, rot: 0 }); expect(h.doc.images()).toHaveLength(1);
  h.submit('-IMAGE'); h.submit('U'); h.submit('*'); expect(h.doc.images()[0].state).toBe('unloaded'); h.submit('-IMAGE'); h.submit('D'); h.submit('anh'); expect(h.doc.images()).toEqual([]); expect(h.doc.list().map(e => e.type)).toEqual(['insert']); h.doc.undo(); expect(h.doc.images()).toHaveLength(1);
});
test('ảnh trong bản vẽ tham chiếu tìm từ thư mục của bản vẽ đó', async () => {
  const sub = new Doc(); sub.path = 'C:\\goc\\con\\con.dxf'; sub.add(mkImage(def({ home: 'C:\\goc\\con', file: 'C:\\goc\\con\\anh.png' }), pt(0, 0), 10, 0)); const text = writeDxf(sub), asked: string[] = [];
  const d = new Doc(); d.defineBlock({ name: 'CON', base: pt(0, 0), ents: [], xref: { path: 'con\\con.dxf', state: 'missing' } }); d.add({ type: 'insert', def: d.block('CON')!, p: pt(0, 0), sx: 1, sy: 1, rot: 0 });
  const io = { find: async (host: string, ps: string[], kind?: 'img') => { asked.push(`${kind ?? 'dwg'} ${host} ${ps}`); return ps.map(p => (kind ? null : 'C:\\goc\\' + p)); }, dxf: async () => text };
  await loadRefs(d, 'C:\\goc\\chu.dxf', io); expect(asked).toEqual(['dwg C:\\goc\\chu.dxf con\\con.dxf', 'img C:\\goc\\con\\con.dxf .\\anh.png']); expect(d.images()).toEqual([]); expect(d.images(true)[0]).toMatchObject({ state: 'missing', home: 'C:\\goc\\con' });
  expect(await findImages(sub, sub.path, io)).toHaveLength(1);
});
test('in ra trang có ảnh, cắt đúng khung; MCP thấy ảnh', () => {
  const d = new Doc(); d.add({ ...mkImage(def(), pt(0, 0), 20, 0), fade: 50, bri: 60 }); pictures.href = f => (f.endsWith('anh.png') ? 'data:image/png;base64,AAAA' : undefined);
  const p = plot(d, { paper: 'A4', landscape: true, margin: 10, window: null, scale: 1, mono: true })!; pictures.href = () => undefined; expect(p.svg).toMatch(/<image [^>]*transform="matrix\(20 0 0 10 [^>]*href="data:image\/png/); expect(p.svg).toContain('opacity="0.5"'); expect(plotHtml(p, 'x')).toContain('img-src data:');
  expect(JSON.stringify(CORE.heroncad_query.run({ doc: d } as never, { types: ['image'] }))).toContain('anh.png');
  const h = setup(); expect(imgWidth(h, 96)).toBeCloseTo(25.4);
});
