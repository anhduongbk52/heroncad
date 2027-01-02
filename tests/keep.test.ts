/** Những gì file AutoCAD có mà HeronCAD không hiện: phải giữ nguyên khi lưu lại, hoặc báo là đã bỏ. Kết quả của các lệnh đo từ AutoCAD 2027. */
import { describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { Scr } from '../src/core/scr';
import { readDxf, writeDxf } from '../src/core/dxf';
import { type DimS, type EllipseS, type InsertS, type PolyS } from '../src/core/entities';

type L = (string | number)[];
const file = ({ tables = [], blocks = [], ents = [], objs = [] }: { tables?: L; blocks?: L; ents?: L; objs?: L }) => [0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1032', 0, 'ENDSEC', 0, 'SECTION', 2, 'TABLES', ...tables, 0, 'ENDSEC', 0, 'SECTION', 2, 'BLOCKS', ...blocks, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', ...ents, 0, 'ENDSEC', 0, 'SECTION', 2, 'OBJECTS', ...objs, 0, 'ENDSEC', 0, 'EOF', ''].join('\n');
const again = (s: string) => { const r = readDxf(s), out = writeDxf(r.doc); return { r, out, b: readDxf(out) }; };
const block: L = [0, 'BLOCK', 2, 'KHUNG', 70, 2, 10, 0, 20, 0, 0, 'LINE', 8, '0', 10, 0, 20, 0, 11, 9, 21, 0, 0, 'ENDBLK'];
const body: L = [10, 105, 20, 20, 40, 3, 41, 50, 71, 1, 72, 5, 1, 'Máy biến áp\\P400 kVA\\PDyn11', 73, 1, 44, 1];
const att = (d: Doc) => (d.list().find(e => e.type === 'insert') as InsertS).att!;

describe('giữ dữ liệu khi lưu lại', () => {
  it('thuộc tính nhiều dòng của bản 2018 còn đủ các dòng', () => {
    const { r, out, b } = again(file({ blocks: block, ents: [0, 'INSERT', 8, '0', 66, 1, 2, 'KHUNG', 10, 100, 20, 0, 0, 'ATTRIB', 8, '0', 10, 105, 20, 17, 40, 3, 1, 'Máy biến áp', 11, 105, 21, 20, 2, 'GHICHU', 70, 0, 74, 3, 71, 2, 72, 0, 101, 'Embedded Object', ...body, 0, 'SEQEND'] }));
    for (const d of [r.doc, b.doc]) { const [a] = att(d); expect([a.tag, a.s, a.p, a.ha, a.va]).toEqual(['GHICHU', 'Máy biến áp\n400 kVA\nDyn11', { x: 105, y: 20 }, 0, 3]); }
    expect(out).toContain('Embedded Object'); expect(out).toContain('AC1032');
  });
  it('bản 2013 tách mỗi dòng một thuộc tính: ghép lại thành một', () => {
    const one = (h: string, t: string, s: string, x?: string): L => [0, 'ATTRIB', 5, h, ...(x ? [102, '{ACAD_XDICTIONARY', 360, x, 102, '}'] : []), 8, '0', 10, 105, 20, 17, 40, 3, 1, s, 2, t, 70, 0];
    const { r } = again(file({ blocks: block, ents: [0, 'INSERT', 8, '0', 66, 1, 2, 'KHUNG', 10, 100, 20, 0, ...one('93', 'GHICHU_001', 'Máy biến áp', 'D1'), ...one('94', 'GHICHU_002', '400 kVA'), ...one('95', 'GHICHU_003', 'Dyn11'), ...one('96', 'SO', '07'), 0, 'SEQEND'],
      objs: [0, 'DICTIONARY', 5, 'D1', 100, 'AcDbDictionary', 3, 'ACAD_MLATT', 360, 'D2', 0, 'XRECORD', 5, 'D2', 100, 'AcDbXrecord', 70, 2, 340, '94', 340, '95', 2, 'GHICHU', 1, 'Embedded Object', ...body] }));
    expect(att(r.doc).map(a => [a.tag, a.s])).toEqual([['GHICHU', 'Máy biến áp\n400 kVA\nDyn11'], ['SO', '07']]); expect(r.converted).toEqual({});
  });
  it('độ trong suốt của layer, liên kết web và thiết lập trang có tên', () => {
    const { r, b } = again(file({ tables: [0, 'TABLE', 2, 'LAYER', 0, 'LAYER', 2, 'MO', 70, 0, 62, 1, 6, 'Continuous', 1001, 'AcCmTransparency', 1071, 33554559, 0, 'ENDTAB'],
      ents: [0, 'LINE', 8, 'MO', 10, 0, 20, 0, 11, 9, 21, 0, 1001, 'PE_URL', 1000, 'https://example.com/a.pdf', 1002, '{', 1000, 'Mở', 1002, '}'],
      objs: [0, 'PLOTSETTINGS', 5, 'A8', 330, 'A7', 100, 'AcDbPlotSettings', 1, 'In A3', 4, 'ISO_A3', 44, 297, 75, 16] }));
    expect(r.converted).toEqual({});
    for (const d of [r.doc, b.doc]) {
      expect(d.layers.find(l => l.name === 'MO')!.tra).toBe(33554559);
      expect(d.list()[0].xd).toEqual([[1001, 'PE_URL'], [1000, 'https://example.com/a.pdf'], [1002, '{'], [1000, 'Mở'], [1002, '}']]);
      expect(d.setups).toEqual([{ name: 'In A3', c: [[100, 'AcDbPlotSettings'], [1, 'In A3'], [4, 'ISO_A3'], [44, '297'], [75, '16']] }]);
    }
  });
  it('XDATA theo đối tượng khi sửa, và đứng trước thuộc tính của khối', () => {
    const { r, out } = again(file({ blocks: block, ents: [0, 'INSERT', 8, '0', 66, 1, 2, 'KHUNG', 10, 100, 20, 0, 1001, 'CTY', 1000, 'MA-01', 0, 'ATTRIB', 8, '0', 10, 1, 20, 1, 40, 3, 1, 'x', 2, 'A', 70, 0, 0, 'SEQEND'] }));
    expect(out.indexOf('MA-01')).toBeLessThan(out.indexOf('\r\nATTRIB\r\n')); expect(out.match(/MA-01/g)!.length).toBe(1);
    const e = r.doc.list()[0]; r.doc.replace(e.id, { ...(e as InsertS), p: { x: 5, y: 5 } }); expect(r.doc.list()[0].xd).toHaveLength(2);
  });
  it('nền chữ, kiểu nét và góc gãy đặt riêng của kích thước', () => {
    const { r, b } = again(file({ tables: [0, 'TABLE', 2, 'DIMSTYLE', 0, 'DIMSTYLE', 105, '27', 2, 'Standard', 70, 0, 140, 2.5, 1001, 'AcadAnnotative', 1000, 'AnnotativeData', 1002, '{', 1070, 1, 1070, 1, 1002, '}', 0, 'ENDTAB'],
      ents: [0, 'DIMENSION', 8, '0', 100, 'AcDbDimension', 10, 40, 20, 20, 11, 20, 21, 20, 70, 32, 3, 'Standard', 100, 'AcDbAlignedDimension', 13, 0, 23, 0, 14, 40, 24, 0, 50, 0, 100, 'AcDbRotatedDimension', 1001, 'ACAD', 1000, 'DSTYLE', 1002, '{', 1070, 69, 1070, 2, 1070, 70, 1070, 3, 1070, 50, 1040, 0.5, 1002, '}'] }));
    for (const d of [r.doc, b.doc]) { expect((d.list()[0] as DimS).ov).toMatchObject({ jog: expect.closeTo(28.6479, 3), keep: [[69, '2'], [70, '3']] }); expect(d.dimStyles[0].anno).toBe(true); }
  });
  it('$XCLIPFRAME của bản 2004, 2007 ghi lại bằng mã của bản mới, không thì AutoCAD từ chối file', () => { const out = writeDxf(readDxf(file({}).replace('AC1032', 'AC1021\n9\n$XCLIPFRAME\n290\n1')).doc); expect(out).toMatch(/\$XCLIPFRAME\r\n280\r\n1\r\n/); });
  it('chữ có dấu: bản 2007 trở lên ghi chữ thật, bản cũ ghi mã', () => {
    const text = (...x: L): string => file({ ents: [0, 'TEXT', 8, '0', 10, 0, 20, 0, 40, 3, 1, 'Chữ Ấ 😀', ...x] }), old = writeDxf(readDxf(text()).doc); expect(old).toContain('AC1018'); expect(old).toContain('Ch\\U+1EEF \\U+1EA4 \\U+D83D\\U+DE00');
    const d = readDxf(text(0, 'MTEXT', 8, '0', 10, 0, 20, 9, 40, 3, 71, 1, 1, 'Khung', 90, 16, 45, 1.5)).doc, now = writeDxf(d); expect(now).toContain('AC1032'); expect(now).toContain('Chữ Ấ 😀'); expect(now).not.toMatch(/\\U\+/); expect(readDxf(now).doc.list()[0]).toMatchObject({ s: 'Chữ Ấ 😀' });
  });
  it('thuộc tính khóa vị trí', () => { const { r, b } = again(file({ blocks: block, ents: [0, 'INSERT', 8, '0', 66, 1, 2, 'KHUNG', 10, 100, 20, 0, 0, 'ATTRIB', 8, '0', 10, 1, 20, 1, 40, 3, 1, 'x', 100, 'AcDbAttribute', 280, 0, 2, 'A', 70, 0, 280, 1, 0, 'SEQEND'] })); for (const d of [r.doc, b.doc]) expect(att(d)[0].fix).toBe(true); });
  it('không giữ được thì báo', () => {
    const { r } = again(file({ ents: [0, 'LINE', 8, '0', 10, 0, 20, 0, 30, 5, 11, 9, 21, 0, 31, 5, 0, 'CIRCLE', 8, '0', 39, 2, 10, 0, 20, 0, 30, 0, 40, 3, 0, 'POLYLINE', 8, '0', 70, 8, 0, 'VERTEX', 8, '0', 10, 0, 20, 0, 30, 1, 70, 32, 0, 'VERTEX', 8, '0', 10, 5, 20, 0, 30, 2, 70, 32, 0, 'SEQEND',
      0, 'LINE', 8, '0', 10, 0, 20, 0, 11, 9, 21, 0, 1001, 'CTY', 1005, '2F', 0, 'TEXT', 8, '0', 10, 0, 20, 0, 40, 3, 1, 'a', 1001, 'AcadAnnotative', 1000, 'AnnotativeData', 1002, '{', 1070, 1, 1070, 1, 1002, '}'] }));
    expect(Object.values(r.converted)).toEqual([1, 1]); // cao độ, độ dày, đa tuyến 3D đã giữ được: xem lift.test.ts
  });
});

/** Chạy các dòng lệnh, mỗi chỗ | là một lần Enter. */
const run = (...ls: string[]) => { const d = new Doc(), h = new Runner(d); h.register(COMMANDS); h.view.box = () => ({ x0: -60, y0: -60, x1: 160, y1: 120 }); for (const l of ls) { const s = new Scr(h, l.split('|').join('\n') + '\n'); s.begin(); for (;;) { const r = s.step(); if (r.at === 'end') break; if (r.at === 'stop') throw new Error(r.why); } } return d.list(); };
const has = (e: unknown, ps: number[][]) => { const v = (e as PolyS).v.map(p => [p.x, p.y, p.b]), n = v.length; expect(n).toBe(ps.length); const rev = v.map((_, i) => [...v[n - 1 - i].slice(0, 2), -v[(2 * n - 2 - i) % n][2]]), ok = [v, rev].some(w => w.some((_, k) => ps.every((p, i) => p.every((x, j) => Math.abs(x - w[(i + k) % n][j]) < 0.006)))); expect(ok, JSON.stringify(v)).toBe(true); };

describe('so với AutoCAD', () => {
  it('PEDIT Reverse trên đa tuyến kín giữ cung của cạnh khép', () => has(run('PLINE|81.28,67.2|A|S|56.3078,84.4982|26.04,81.91|L|25.25,30.17|64.26,17.04|A|CL', 'PEDIT|25.812146,66.986979|R|')[0], [[25.25, 30.17, 0], [26.04, 81.91, -0.36], [81.28, 67.2, -0.998], [64.26, 17.04, 0]]));
  it('PEDIT Close nối tiếp cung cuối', () => has(run('PLINE|1.19,58.84|A|S|5.2128,30.7866|33.55,31.21|S|36.1156,48.5596|52.03,55.93|S|72.067,59.1432|76.99,78.83|', 'PEDIT|25.273973,26.544945|C|')[0], [[1.19, 58.84, -0.923], [76.99, 78.83, -0.66], [52.03, 55.93, 0.54], [33.55, 31.21, -0.88]]));
  it('BREAK elip kín không bỏ đoạn chứa điểm đầu, bấm thứ tự nào cũng vậy', () => { for (const p of ['61.631243,56.606776|62.146966,22.673594', '62.146966,22.673594|61.631243,56.606776']) { const e = run('ELLIPSE|C|50,50|56.4309,16.125|12.76', `BREAK|46.106374,23.677049|F|${p}`)[0] as EllipseS, g = (x: number) => (x * 180) / Math.PI; expect([g(e.a0), g(e.a1)].map(x => Math.round(((x % 360) + 360) % 360))).toEqual([97, 32]); } });
  it('CHAMFER cả đa tuyến làm từ đỉnh đầu tới', () => has(run('PLINE|5.6,79.71|20.51,59.72|29.61,50.83|50.45,49.66|61.73,65.32|73.36,40.88|90.89,80.31|', 'CHAMFER|D|6.71|7.49', 'CHAMFER|P|13.055,69.715')[0], [[5.6, 79.71], [16.498, 65.099], [25.868, 54.486], [29.61, 50.83], [43.751, 50.036], [54.828, 55.738], [57.808, 59.875], [64.948, 58.557], [70.477, 46.939], [76.403, 47.724], [90.89, 80.31]]));
  it('MEASURE đo từ cuối khi bấm quá nửa chiều dài, kể cả hình kín', () => { const p = run('PLINE|69.03,52.16|41.19,74.96|8,45.76|31.5,25.84|72.89,23.02|C', 'MEASURE|70.224186,43.144821|28.3').flatMap(e => (e.type === 'point' ? [e.p] : [])); const w = [[72.746, 24.105], [45.747, 24.869], [20.806, 34.905], [16.644, 53.365], [37.891, 72.058], [59.685, 59.813]]; expect(p.length).toBe(6); w.forEach(([x, y]) => expect(p.some(q => Math.hypot(q.x - x, q.y - y) < 0.002)).toBe(true)); });
  it('LENGTHEN cung elip', () => { const e = run('ELLIPSE|A|C|50,50|64.3742,80.4696|15.5|339.470228|136.103737', 'LENGTHEN|DE|5.81|32.515366,47.810254|')[0] as EllipseS; expect((e.a0 * 180) / Math.PI).toBeCloseTo(320.856, 2); expect((e.a1 * 180) / Math.PI).toBeCloseTo(126.688, 2); });
  it('PLINE nhận CL khi đang vẽ đoạn thẳng', () => { const e = run('PLINE|0,0|10,0|10,10|CL')[0] as PolyS; expect([e.closed, e.v.length]).toEqual([true, 3]); });
});
