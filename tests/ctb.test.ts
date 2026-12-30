import { deflateSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { BUILTIN, Ctb, inkOf, parseCtb, penDash, readCtb, sameInk } from '../src/core/ctb';
import { Doc, mkLayer } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { line } from '../src/core/entities';
import { pt } from '../src/core/geom';
import { plot, plotHtml } from '../src/core/plot';
import { rawCtb, withCtb } from '../src/core/vport';

const DEF = { color: '-1', color_policy: '1', screen: '100', linetype: '31', lineweight: '0', fill_style: '73', end_style: '4', join_style: '5' };
const text = (pens: Record<number, Partial<typeof DEF> & { mode_color?: string }>, head = '') => `description="\naci_table_available=TRUE\n${head}aci_table{\n 0="Color_1\n}\nplot_style{\n${Object.entries(pens).map(([k, p]) => ` ${+k - 1}{\n  name="Color_${k}\n${Object.entries({ ...DEF, ...p }).map(([a, b]) => `  ${a}=${b}\n`).join('')} }\n`).join('')}}\ncustom_lineweight_table{\n 0=0.0\n 1=0.05\n 2=0.7\n}\n`;
const pack = (t: string | Buffer, head = 'PIAFILEVERSION_2.0,CTBVER1,compress\r\npmzlibcodec') => { const b = Buffer.concat([Buffer.from(head), Buffer.alloc(12), deflateSync(t)]); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const o = { paper: 'A4', landscape: true, margin: 10, window: null, scale: 1, mono: false };
const by = (n: string) => BUILTIN.find(t => t.name === n)!;

it('đọc file CTB: màu, thang xám, độ đậm, bề dày, kiểu nét, đầu nét', async () => {
  const t = await readCtb('Cty.ctb', pack(text({ 1: { color: '-16777216', color_policy: '5', lineweight: '3' }, 2: {}, 3: { color_policy: '3', screen: '50' }, 4: { color: '-1', color_policy: '1' }, 5: { color: '-1', color_policy: '5' }, 6: { color: '-16776961', color_policy: '5', mode_color: '-1023410171', linetype: '1', end_style: '0', join_style: '2' }, 7: { color: '-1039990529', lineweight: '1' }, 8: { fill_style: '66' }, 9: { lineweight: '99', screen: '-5', linetype: 'x' } })));
  expect(t.name).toBe('Cty.ctb'); expect(t.pens[1]).toEqual({ c: '#000000', lw: 0.7 }); expect(t.pens[2]).toBeUndefined(); expect(t.pens[3]).toEqual({ gray: true, scr: 50 }); expect(t.pens[4]).toBeUndefined(); expect(t.pens[5]).toEqual({ c: '#ffffff' }); expect(t.pens[6]).toEqual({ c: '#0000ff', lt: 1, cap: 0, join: 2 }); expect(t.pens[7].lw).toBe(0); expect(t.pens[8]).toEqual({ fill: 66 }); expect(t.pens[9]).toBeUndefined();
  expect((await readCtb('a.ctb', pack(text({}, 'apply_factor=TRUE\nscale_factor=2.0\n')))).lts).toBe(2);
});
it('màu của bảng theo số đo bản in AutoCAD', async () => {
  // [policy, color, mode_color, kết quả]; undefined: theo đối tượng
  const C = (n: number) => String((0xc3000000 + n) | 0), rows: [string, string, string | undefined, string | undefined][] = [
    ['5', C(0), C(0), '#000000'], ['5', C(0), undefined, '#000000'], ['3', C(0), C(0), '#000000'], ['3', C(0), undefined, '#000000'], ['5', C(1), undefined, '#000001'], ['5', C(1), C(1), '#000001'], ['5', C(5), C(5), '#000005'],
    ['1', C(0), undefined, undefined], ['1', C(0), C(0), undefined], ['1', C(5), undefined, undefined], ['1', C(5), C(5), undefined], ['1', '-1', undefined, undefined], ['3', '-1', undefined, undefined]];
  const t = await readCtb('a.ctb', pack(text(Object.fromEntries(rows.map(([color_policy, color, mode_color], i) => [i + 1, { color_policy, color, ...(mode_color && { mode_color }) }]))))); expect(rows.map((_, i) => t.pens[i + 1]?.c)).toEqual(rows.map(r => r[3]));
  expect(inkOf(t, 3).col).toBe('#000000'); expect(inkOf(t, 11).col).toBe(inkOf(false, 11).col); expect(t.pens[13]).toEqual({ gray: true });
  expect(sameInk(by('acad.ctb'), t)).toBe(false); expect(sameInk(by('Grayscale.ctb'), { name: 'x', pens: Object.fromEntries(Array.from({ length: 255 }, (_, i) => [i + 1, { gray: true as const }])) })).toBe(true);
});
it('chỉ ACI 7 đổi trắng thành đen; ACI 255 in trắng', () => { for (const k of [false, by('acad.ctb'), by('Grayscale.ctb')]) { expect(inkOf(k, 7).col).toBe('#000000'); expect(inkOf(k, 255).col).toBe('#ffffff'); } expect(inkOf(true, 255).col).toBe('#000000'); });
it('file lạ, STB, hỏng, cụt hoặc nổ khi giải nén thì báo rõ', async () => {
  const ok = pack(text({ 1: {} })); await expect(readCtb('x.ctb', pack(text({}), 'PIAFILEVERSION_2.0,STBVER1,compress\r\npmzlibcodec'))).rejects.toThrow('STB'); await expect(readCtb('x.ctb', new Uint8Array(200).buffer)).rejects.toThrow('không phải file CTB'); await expect(readCtb('x.ctb', ok.slice(0, ok.byteLength - 30))).rejects.toThrow('hỏng');
  await expect(readCtb('x.ctb', pack('rác'))).rejects.toThrow('hỏng'); await expect(readCtb('x.ctb', pack(Buffer.alloc(40e6)))).rejects.toThrow('giải nén quá lớn'); await expect(readCtb('x.ctb', new ArrayBuffer(0))).rejects.toThrow(); expect(parseCtb('a', 'a{\n'.repeat(50))).toBeNull();
});
it('mực in theo màu: màu 24 bit không qua bảng, màu 7 thành đen trên giấy', () => {
  expect(inkOf(true, 1).col).toBe('#000000'); expect(inkOf(false, 1).col).toBe('#ff0000'); expect(inkOf(false, 7).col).toBe('#000000'); expect(inkOf(false, 7, false).col).toBe('#ffffff');
  const m = by('monochrome.ctb'), g = by('Grayscale.ctb'); expect(inkOf(m, 30).col).toBe('#000000'); expect(inkOf(m, '#ff8800').col).toBe('#ff8800'); expect(inkOf(m, '#ffffff').col).toBe('#ffffff'); expect(inkOf(g, 7).col).toBe('#000000'); expect(inkOf(g, 1).col).toBe('#4c4c4c'); expect(inkOf(by('Screening 50%.ctb'), 7).col).toBe('#808080'); expect(inkOf(by('acad.ctb'), 1).col).toBe('#ff0000');
  expect(penDash({ lt: 0 }, 0.5)).toEqual([]); for (const w of [0.25, 0.5, 1]) { expect(penDash({ lt: 1 }, w)).toEqual([3.81, 2.46]); expect(penDash({ lt: 5 }, w)).toEqual([6.31, 6.2]); } expect(penDash({}, 0.5)).toBeNull();
});
it('trang in dùng bảng: bề dày, nét đứt, layer không in, đen trắng như cũ', () => {
  const d = new Doc(); d.addLayer(mkLayer('Đỏ', 1)); d.addLayer({ ...mkLayer('Ẩn', 3), noPlot: true }); d.add(line(pt(0, 0), pt(50, 0)), { layer: 'Đỏ' }); d.add(line(pt(0, 9), pt(50, 9)), { layer: 'Ẩn' }); d.add(line(pt(0, 5), pt(50, 5)), { color: '#123456', lw: 50 } as never);
  const t: Ctb = { name: 'c', pens: { 1: { c: '#0000ff', lw: 0.7, lt: 1, cap: 1 }, 3: { c: '#00ff00' } } }, s = plot(d, { ...o, ink: t })!.svg;
  expect(s).toMatch(/stroke="#0000ff" stroke-width="0.7" stroke-linecap="square" stroke-dasharray="3.81 2.46"/); expect(s).toMatch(/stroke="#123456" stroke-width="0.5"/); expect(s).not.toContain('#00ff00');
  expect(plot(d, { ...o, mono: true })!.svg).toBe(plot(d, { ...o, ink: true })!.svg); expect(plot(d, { ...o, mono: true })!.svg).not.toContain('#123456');
});
it('tên bảng của layout và Model giữ qua DXF', () => {
  const d = new Doc(); d.updateLayout(1, { ctb: 'Công ty.ctb' }); d.setModelCtb('monochrome.ctb'); const r = readDxf(writeDxf(d)).doc; expect(r.layouts[0].ctb).toBe('Công ty.ctb'); expect(r.modelCtb).toBe('monochrome.ctb'); expect(writeDxf(r)).toContain('Ty.ctb'.replace('Ty', 'ty'));
  r.updateLayout(r.layouts[0].id, { ctb: undefined }); expect(readDxf(writeDxf(r)).doc.layouts[0].ctb).toBeUndefined(); d.undo(); expect(d.modelCtb).toBeUndefined();
  const raw: [number, string][] = [[2, 'x'], [70, '16'], [7, 'cu.ctb'], [75, '0']]; expect(rawCtb(raw)).toBeUndefined(); expect(withCtb(raw)).toBe(raw); expect(withCtb(raw, 'm.ctb')).toEqual([[2, 'x'], [70, 48], [7, 'm.ctb'], [75, '0']]);
  const stb = writeDxf(d).replace('$PSTYLEMODE\r\n290\r\n1', '$PSTYLEMODE\r\n290\r\n0'); expect(Object.keys(readDxf(stb).converted).join()).toContain('STB'); expect(readDxf(writeDxf(d)).converted).toEqual({});
});
it('ghép trang của nhiều bản vẽ: vùng cắt không lẫn nhau', () => {
  const d = new Doc(); d.add({ type: 'text', p: pt(1, 1), h: 3, rot: 0, s: 'url(#p1) id="p1"', ha: 0, va: 0 }); const p = plot(d, o)!, h = plotHtml([p, p], 't'), ids = [...h.matchAll(/<clipPath id="([^"]+)"/g)].map(m => m[1]); expect(new Set(ids).size).toBe(ids.length); for (const i of ids) expect(h).toContain(`"url(#${i})"`); expect(h).toContain('url(#p1)');
});
