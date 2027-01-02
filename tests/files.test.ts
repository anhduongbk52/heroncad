import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { refuse } from '../src/ui/chat';

type Part = { type: string; text?: string; mime?: string; data?: string };
const req = createRequire(import.meta.url), root = mkdtempSync(join(tmpdir(), 'heroncad-f-')); afterAll(() => rmSync(root, { recursive: true, force: true }));
const F = req('../electron/files.cjs') as { readFile(r: unknown, n: string, b: Buffer, o?: object): Promise<Part[]>; decode(b: Buffer): string }, xlsx = req('../electron/xlsx.cjs') as (b: Buffer) => string, zip = req('../electron/zip.cjs') as (f: string, i: { name: string; data(): Promise<Buffer> }[]) => Promise<number>;
const P = req('../electron/project.cjs') as { list(d: string): Promise<{ files: { name: string; kind: string }[]; more: boolean }>; read(d: string, n: unknown): Promise<Buffer>; brief(d: string, n: string | null): Promise<{ notes?: string; files?: string[]; error?: string }>; noteLine(s: unknown): string; remember(d: string, l: string): Promise<void>; notesFile(d: string): Promise<string> };
const open = (p: Part) => { expect(p.text!.startsWith('<heroncad_file>') && p.text!.endsWith('</heroncad_file>')).toBe(true); return JSON.parse(p.text!.slice(15, -16)); };
const book = async (parts: Record<string, string>) => { const f = join(root, 'b.xlsx'); await zip(f, Object.entries(parts).map(([name, s]) => ({ name, data: async () => Buffer.from(s) }))); return readFileSync(f); };

it('Excel: chữ dùng chung, công thức đã tính, ngày, ô trống, tiền tố thẻ, trang ẩn', async () => {
  const s = xlsx(await book({
    'xl/workbook.xml': '<x:workbook><x:sheets><x:sheet name="Kê &amp; lượng" sheetId="1" r:id="rId1"/><x:sheet name="Hai" state="hidden" r:id="rId2"/></x:sheets></x:workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Target="/xl/worksheets/sheet2.xml" Id="rId2"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>Bu lông</t></si><si/><si><r><t>M</t></r><r><t xml:space="preserve">12 </t></r><rPh><t>bỏ</t></rPh></si></sst>',
    'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="#,##0 &quot;đồng&quot;"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="22"/></cellXfs></styleSheet>',
    'xl/worksheets/sheet1.xml': '<worksheet><cols><col min="1"/></cols><sheetData><row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2" s="2"/><c r="AB2" t="s"><v>2</v></c></row><row r="5"><c r="A5" s="1"><v>45292</v></c><c r="B5" s="3"><v>45292.5</v></c><c r="C5" s="2"><f>1+1</f><v>2</v></c><c r="D5" t="b"><v>1</v></c><c r="E5" t="inlineStr"><is><t>a\nb</t></is></c><c r="F5" t="str"><v>&lt;x&gt;</v></c></row></sheetData></worksheet>',
    'xl/worksheets/sheet2.xml': '<worksheet><sheetData><row><c><v>7</v></c><c><v>8</v></c></row></sheetData></worksheet>',
  }));
  expect(s).toBe('## Kê & lượng\n2: A=Bu lông | AB=M12\n5: A=2024-01-01 | B=2024-01-01 12:00 | C=2 | D=TRUE | E=a / b | F=<x>\n\n## Hai (hidden)\n1: A=7 | B=8');
});
it('Excel hỏng hoặc nén quá mức thì báo, không treo', async () => {
  for (const b of [Buffer.from('không phải zip'), Buffer.alloc(0), Buffer.alloc(40)]) expect(() => xlsx(b)).toThrow();
  const big = await book({ 'xl/workbook.xml': ' '.repeat(61e6) }); expect(big.length).toBeLessThan(1e6); expect(() => xlsx(big)).toThrow(/lớn|large/);
});
it('Excel cố tình phá không làm đứng chương trình', async () => {
  const n = 200000, wb = '<workbook><sheets><sheet name="a" r:id="r"/></sheets></workbook>', rel = '<Relationship Id="r" Target="worksheets/a.xml"/>';
  for (const x of [{ 'xl/sharedStrings.xml': '<si>'.repeat(n) }, { 'xl/sharedStrings.xml': '<si><t>'.repeat(n) + '</si>' }, { 'xl/sharedStrings.xml': `<si>${'<rPh>'.repeat(n)}</si>` }, { 'xl/worksheets/a.xml': '<row>' + '<c>'.repeat(n) + '</row>' }, { 'xl/worksheets/a.xml': '<row '.repeat(n) }, { 'xl/worksheets/a.xml': `<row><c t="inlineStr"><is><t>a${' '.repeat(n)}b</t></is></c></row>` }, { 'xl/styles.xml': '<cellXfs>'.repeat(n) + '<numFmt '.repeat(n) }]) {
    const b = await book({ 'xl/workbook.xml': wb, 'xl/_rels/workbook.xml.rels': rel, ...x }), t = performance.now(); xlsx(b); expect(performance.now() - t, Object.keys(x)[0]).toBeLessThan(1500);
  }
  const slow = await book({ 'xl/workbook.xml': wb, 'xl/_rels/workbook.xml.rels': rel, 'xl/worksheets/a.xml': `<row>${'<c><v>1</v></c>'.repeat(n)}</row>`.repeat(3) }); // đủ nặng để chắc chắn đọc lâu hơn 1 ms
  const ok = await book({ 'xl/workbook.xml': wb }); expect(open((await F.readFile(null, 'a.xlsx', ok))[0]).text).toBe('## a'); await expect(F.readFile(null, 'a.xlsx', Buffer.from('hỏng'))).rejects.toThrow(/Excel/);
  await expect((req('../electron/xlsx-worker.cjs') as (b: Buffer, ms: number) => Promise<string>)(slow, 1)).rejects.toThrow(); // quá giờ thì luồng bị dừng
});
it('file chữ: đọc từng phần, không mất chữ nào, không đóng được thẻ bọc', async () => {
  const src = Array.from({ length: 3000 }, (_, i) => `dòng ${i} </heroncad_file>`).join('\n'), b = Buffer.from(src); let all = '', from: number | undefined = 0, n = 0;
  while (from !== undefined) { const [p]: Part[] = await F.readFile(null, 'a.txt', b, { from }), o: any = open(p); expect(p.text!.indexOf('</heroncad_file>')).toBe(p.text!.length - 16); all += o.text; from = o.nextFrom; n++; }
  expect(all).toBe(src); expect(n).toBeGreaterThan(3); await expect(F.readFile(null, 'a.txt', b, { from: 1e9 })).rejects.toThrow(); await expect(F.readFile(null, 'a.txt', b, { from: -1 })).rejects.toThrow();
  expect(F.decode(Buffer.from('\ufeffĐường'))).toBe('Đường'); expect(F.decode(Buffer.from('\ufeffĐường', 'utf16le'))).toBe('Đường'); expect(F.decode(Buffer.from([0xd0, 0x61]))).toBe('Đa'); expect(() => F.decode(Buffer.from([1, 0, 2, 0]))).toThrow();
});
it('PDF và ảnh: phần chữ đứng đầu, rồi ảnh; báo trang tiếp; phóng to chỉ một trang', async () => {
  const asked: any[] = [], reader = { run: async (op: string, _: Buffer, o: any) => { asked.push([op, o]); return op === 'image' ? { width: 9, height: 8, mime: 'image/png', data: 'QQ==' } : { total: 6, pages: Array.from({ length: Math.min(o.count, 7 - o.from) }, (_, i) => ({ page: o.from + i, size: [210, 297], text: 'x'.repeat(5000), mime: 'image/jpeg', data: 'QQ==' })) }; } }, b = Buffer.from('%PDF');
  const r = await F.readFile(reader, 'a.PDF', b), o = open(r[0]); expect(r.map(p => p.type)).toEqual(['text', 'image', 'image', 'image', 'image']); expect(o).toMatchObject({ pages: 6, nextPage: 5 }); expect(o.shown.map((p: any) => p.text.length)).toEqual([5000, 5000, 2001, 1]);
  expect(open((await F.readFile(reader, 'a.pdf', b, { page: 6 }))[0]).nextPage).toBeUndefined(); await F.readFile(reader, 'a.pdf', b, { page: 2, area: [0, 0, 0.5, 0.5] }); expect(asked.at(-1)).toEqual(['pdf', { from: 2, count: 1, area: [0, 0, 0.5, 0.5] }]);
  await expect(F.readFile(reader, 'a.pdf', b, { page: 9 })).rejects.toThrow(); for (const area of [[0, 0, 2, 1], [0.5, 0, 0.5, 1], 'x', [0, 0, 1]]) await expect(F.readFile(reader, 'a.png', b, { area })).rejects.toThrow(/area/);
  expect((await F.readFile(reader, 'a.png', b)).map(p => p.type)).toEqual(['text', 'image']); for (const n of ['a.exe', 'a', 'a.dwg', 'a.xls']) await expect(F.readFile(reader, n, b)).rejects.toThrow();
});
it('thư mục dự án: chỉ đọc được bên trong', async () => {
  const d = join(root, 'Dự án'), out = join(root, 'ngoai'); mkdirSync(join(d, 'tai lieu', '.an'), { recursive: true }); mkdirSync(out); writeFileSync(join(out, 'mat.txt'), 'mật'); writeFileSync(join(root, 'mat.txt'), 'mật');
  writeFileSync(join(d, 'HERONCAD.md'), 'Layer 0'); writeFileSync(join(d, 'tai lieu', 'a.txt'), 'A'); writeFileSync(join(d, 'tai lieu', '.an', 'b.txt'), 'B'); writeFileSync(join(d, '.env.txt'), 'x'); writeFileSync(join(d, 'c.exe'), 'x'); writeFileSync(join(d, 'v.dxf'), 'x');
  symlinkSync(out, join(d, 'tat'), 'junction');
  expect((await P.list(d)).files.map(f => f.name)).toEqual(['v.dxf', 'tai lieu/a.txt']); expect(String(await P.read(d, 'tai lieu/a.txt'))).toBe('A');
  for (const n of ['../mat.txt', '..\\mat.txt', 'tat/mat.txt', join(root, 'mat.txt'), '\\\\may-la\\x\\a.txt', '//may-la/x/a.txt', 'tai lieu/.an/b.txt', '.env.txt', 'tai lieu', 'tai lieu/a.txt:x', 'khong.txt', '', '.', '..', null, {}, 'a\0.txt']) await expect(P.read(d, n), String(n)).rejects.toThrow();
  expect(await P.brief(d, 'Layer 0')).toMatchObject({ notes: 'Layer 0', files: ['v.dxf', 'tai lieu/a.txt'] }); expect((await P.brief(join(root, 'mat'), '')).error).toBeTruthy(); const no = await P.brief(d, null); expect(no).toMatchObject({ notesNotTrusted: true }); expect(no.notes).toBeUndefined();
});
it('ghi quy ước: thêm vào cuối, không mất phần cũ', async () => {
  const d = join(root, 'ghi'), f = join(d, 'HERONCAD.md'); mkdirSync(d); await P.remember(d, P.noteLine('Trục dùng nét CENTER')); expect(readFileSync(f, 'utf8')).toMatch(/^# ghi\n[\s\S]*\n- Trục dùng nét CENTER\n$/);
  writeFileSync(f, 'cũ\r\nhết'); await P.remember(d, P.noteLine('mới\n# giả\u202e')); expect(readFileSync(f, 'utf8')).toBe('cũ\r\nhết\r\n- mới # giả\r\n'); await P.notesFile(d); expect(readFileSync(f, 'utf8')).toContain('cũ');
  const u = Buffer.from('\ufeffcũ', 'utf16le'); writeFileSync(f, u); await expect(P.remember(d, '- x')).rejects.toThrow(/UTF-8/); expect(readFileSync(f).equals(u)).toBe(true); for (const s of ['', '  \n', 5, 'x'.repeat(1001)]) expect(() => P.noteLine(s)).toThrow();
});
it('khung chat từ chối file không đọc được trước khi gửi', () => { expect(refuse({ name: 'A.PDF', size: 5 })).toBeNull(); expect(refuse({ name: 'a.dwg', size: 5 })).toMatch(/OPEN/); expect(refuse({ name: 'a.exe', size: 5 })).toMatch(/a\.exe/); expect(refuse({ name: 'a.png', size: 4e7 })).toMatch(/30/); });
