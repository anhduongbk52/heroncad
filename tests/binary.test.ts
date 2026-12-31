import { expect, it } from 'vitest';
import { decodeDxf, readDxf, writeDxf } from '../src/core/dxf';
import type { TextS } from '../src/core/entities';

type V = [number, 's' | 'd' | 'h' | 'i' | 'b' | 'x', string | number];
function enc(vs: V[], wide: boolean): ArrayBuffer {
  const o: number[] = [...new TextEncoder().encode('AutoCAD Binary DXF\r\n\x1a\0')];
  const num = (n: number, f: (d: DataView) => void) => { const d = new DataView(new ArrayBuffer(n)); f(d); o.push(...new Uint8Array(d.buffer)); };
  for (const [c, k, v] of vs) {
    if (wide) num(2, d => d.setUint16(0, c, true)); else if (c > 254) { o.push(255); num(2, d => d.setUint16(0, c, true)); } else o.push(c);
    if (k === 's') o.push(...new TextEncoder().encode(String(v)), 0); else if (k === 'x') o.push(3, 0, 10, 0);
    else if (k === 'd') num(8, d => d.setFloat64(0, +v, true)); else if (k === 'h') num(2, d => d.setInt16(0, +v, true)); else if (k === 'i') num(4, d => d.setInt32(0, +v, true)); else o.push(+v);
  }
  return new Uint8Array(o).buffer;
}
const file = (ver: string): V[] => [[0, 's', 'SECTION'], [2, 's', 'HEADER'], [9, 's', '$ACADVER'], [1, 's', ver], [0, 's', 'ENDSEC'], [0, 's', 'SECTION'], [2, 's', 'ENTITIES'],
  [0, 's', 'CIRCLE'], [8, 's', '0'], [62, 'h', 3], [420, 'i', 255], [290, 'b', 1], [310, 'x', ''], [10, 'd', 1.5], [20, 'd', -2], [40, 'd', 7.25],
  [0, 's', 'TEXT'], [8, 's', '0'], [10, 'd', 0], [20, 'd', 0], [40, 'd', 5], [1, 's', ver > 'AC1020' ? 'Mặt đứng' : 'MAT DUNG'], [1070, 'h', 5], [0, 's', 'ENDSEC'], [0, 's', 'EOF']];
it('đọc DXF nhị phân, mã nhóm 2 byte và 1 byte', () => {
  for (const [ver, wide, s] of [['AC1032', true, 'Mặt đứng'], ['AC1009', false, 'MAT DUNG']] as const) {
    const r = readDxf(decodeDxf(enc(file(ver), wide))), [c, t] = r.doc.list();
    expect(r.skipped).toEqual({}); expect(c).toMatchObject({ type: 'circle', c: { x: 1.5, y: -2 }, r: 7.25 }); expect((t as unknown as TextS).s).toBe(s);
  }
  expect(() => decodeDxf(enc(file('AC1032'), true).slice(0, 150))).toThrow(/cụt hoặc hỏng/);
});

/** Chữ đã mã hóa sẵn theo từng bảng mã, vì trình duyệt chỉ có bộ giải mã. */
const PAGES = [
  ['ANSI_949', '한국어 도면', 'c7d1b1b9beee20b5b5b8e9'],
  ['KSC5601', '한국어', 'c7d1b1b9beee'],
  ['ANSI_950', '繁體中文 許功蓋', 'c163c5e9a4a4a4e520b35ca55cbb5c'],
  ['ANSI_932', '日本語 表示ソ', '93fa967b8cea20955c8ea6835c'],
  ['ANSI_936', '简体中文', 'bcf2cce5d6d0cec4'],
  ['ANSI_874', 'ภาษาไทย', 'c0d2c9d2e4b7c2'],
  ['ANSI_1258', 'Đuong Ø', 'd0756f6e6720d8'],
  ['ANSI_1251', 'Чертёж', 'd7e5f0f2b8e6'],
  ['ANSI_1252', 'Ø25 ±0.1', 'd8323520b1302e31'],
  ['LA_LUNG', 'Ø25', 'd83235'],
];
it('đọc chữ của DXF đời cũ theo bảng mã khai báo, cả dạng chữ lẫn nhị phân', () => {
  for (const [cp, s, hex] of PAGES) {
    const raw = String.fromCharCode(...Buffer.from(hex, 'hex')), v = file('AC1015').map(([c, k, x]): V => [c, k, x === 'MAT DUNG' ? '@@' : x]); v.splice(4, 0, [9, 's', '$DWGCODEPAGE'], [3, 's', cp]);
    const put = (b: Buffer) => { const i = b.indexOf('@@'), r = Buffer.concat([b.subarray(0, i), Buffer.from(raw, 'latin1'), b.subarray(i + 2)]); return r.buffer.slice(r.byteOffset, r.byteOffset + r.length) as ArrayBuffer; };
    const text = v.filter(([, k]) => k !== 'x').map(([c, , x]) => `${c}\n${x}\n`).join('');
    for (const b of [put(Buffer.from(enc(v, true))), put(Buffer.from(text))]) { const t = readDxf(decodeDxf(b)).doc.list()[1]; expect((t as unknown as TextS).s, cp).toBe(s); }
  }
});

it('dịch mã \\M+nXXXX của chữ Á Đông như AutoCAD, mã sai thì giữ nguyên', () => {
  // Cột sau là kết quả AutoCAD 2027 đọc ra
  const T = [['\\M+2A4A4', '中'], ['\\M+3B0A1', '가'], ['\\M+1967B', '本'], ['\\M+5D6D0', '中'], ['\\M+182A0x', 'あx'], ['\\M+1B1', '\\M+1B1'], ['\\m+2a4a4', '中'], ['\\M+9A4A4', '\\M+9A4A4'], ['\\M+10041', 'A'], ['\\M+2A4A4\\U+4E2D', '中中']];
  const ents = T.map(([t]) => `0\nTEXT\n8\nL\\M+2A4A4\n10\n0\n20\n0\n40\n2\n1\n${t}\n0\nMTEXT\n8\n0\n10\n0\n20\n0\n40\n2\n1\na${t}{\\C1;b}\n`).join('');
  const { doc } = readDxf(`0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1015\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${ents}0\nENDSEC\n0\nEOF\n`);
  const s = (d: typeof doc) => d.list().map(e => (e as unknown as TextS).s), want = T.flatMap(([, w]) => [w, `a${w}b`]);
  const ok = want.filter(w => !/\\M/.test(w)), of = (d: typeof doc) => s(d).filter((_, i) => !/\\M/.test(want[i]));
  expect(of(doc)).toEqual(ok); expect(doc.list()[0].layer).toBe('L中'); expect(s(doc)[10]).toBe('\\M+1B1'); expect(s(doc)[14]).toBe('\\M+9A4A4');
  expect(of(readDxf(writeDxf(doc)).doc)).toEqual(ok);
});
