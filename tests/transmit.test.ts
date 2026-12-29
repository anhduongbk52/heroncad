import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync, crc32 } from 'node:zlib';
import { expect, test } from 'vitest';
import { Doc } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { gather, packDoc, packNote, repath } from '../src/core/transmit';
import { baseOf, dirOf, isAbs, joinPath } from '../src/core/refs';
import type { RefIO } from '../src/core/xref';

const zip = createRequire(import.meta.url)('../electron/zip.cjs') as (f: string, i: { name: string; data: () => Promise<Buffer> }[]) => Promise<number>;
/** Bản vẽ DXF trỏ tới các bản vẽ và ảnh khác. */
function dwg(xs: string[], is: string[] = [], font = 'arial.ttf') {
  const recs = (n: number, x: string) => `0\nBLOCK\n8\n0\n2\nX${n}\n70\n4\n10\n0\n20\n0\n3\nX${n}\n1\n${x}\n0\nENDBLK\n`;
  return `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nSTYLE\n0\nSTYLE\n2\nChữ\n70\n0\n40\n0\n41\n1\n3\n${font}\n4\n\n0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nBLOCKS\n${xs.map((x, i) => recs(i, x)).join('')}0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLINE\n8\n0\n10\n0\n20\n0\n11\n9\n21\n9\n${xs.map((_, i) => `0\nINSERT\n8\n0\n2\nX${i}\n10\n0\n20\n0\n`).join('')}${is.map((_, i) => `0\nIMAGE\n8\n0\n10\n0\n20\n0\n11\n1\n21\n0\n12\n0\n22\n1\n13\n10\n23\n10\n340\nA${i}\n70\n7\n`).join('')}0\nENDSEC\n0\nSECTION\n2\nOBJECTS\n${is.map((x, i) => `0\nIMAGEDEF\n5\nA${i}\n1\n${x}\n10\n10\n20\n10\n280\n1\n`).join('')}0\nENDSEC\n0\nEOF\n`;
}
const disk = (files: Record<string, string>) => {
  const has = new Map(Object.keys(files).map(k => [k.toLowerCase(), k]));
  return { find: async (host: string, ps: string[]) => ps.map(p => has.get((isAbs(p) ? p : joinPath(dirOf(host), p)).toLowerCase()) ?? null), dxf: async (f: string) => { if (files[f] === 'hỏng') throw new Error('x'); return files[f]; } } as unknown as RefIO;
};
const main = 'C:\\ct\\chinh.dxf';

test('gom cả tham chiếu lồng nhau, vòng, trùng tên; báo file thiếu', async () => {
  const files = { [main]: '', 'C:\\ct\\a.dxf': dwg(['tang\\b.dxf', 'chinh.dxf', 'mat.dxf'], ['anh.png'], 'romans.shx'), 'C:\\ct\\tang\\b.dxf': dwg(['..\\a.dxf'], ['anh.png'], 'txt'), 'C:\\ct\\anh.png': 'p', 'C:\\ct\\tang\\anh.png': 'q', 'D:\\khac\\a.dxf': dwg([]), 'C:\\ct\\loi.dxf': 'hỏng' };
  const d = readDxf(dwg(['a.dxf', 'D:\\khac\\a.dxf', 'loi.dxf'], ['anh.png', 'C:\\xa\\mat.jpg'])).doc, l = await gather(d, main, 'chinh.dwg', disk(files));
  expect(l.items.map(i => i.name).sort()).toEqual(['a.dxf', 'a_2.dxf', 'anh.png', 'anh_2.png', 'b.dxf', 'loi.dxf']);
  expect(l.missing.map(m => [baseOf(m.path), m.by, m.img])).toEqual(expect.arrayContaining([['mat.jpg', 'chinh.dwg', true], ['mat.dxf', 'a.dxf', false]])); expect(l.missing.length).toBe(2);
  expect(l.fonts).toEqual(['arial.ttf', 'romans.shx', 'txt.shx']); expect(l.warn.length).toBe(2); expect(l.warn[0]).toMatch(/AutoCAD.*DWG: a\.dxf, a_2\.dxf, loi\.dxf, b\.dxf\./);
  const a = l.items.find(i => i.from === 'C:\\ct\\a.dxf')!; expect(a.inner.get('x|chinh.dxf')).toBe('chinh.dwg'); expect(a.inner.get('x|tang\\b.dxf')).toBe('b.dxf');
  const before = writeDxf(d), t = readDxf(packDoc(d, l)).doc; expect(writeDxf(d)).toBe(before);
  expect(t.blocks.flatMap(b => (b.xref ? [b.xref.path] : [])).sort()).toEqual(['.\\a.dxf', '.\\a_2.dxf', '.\\loi.dxf']); expect(t.images().map(i => i.path).sort()).toEqual(['.\\anh.png', 'C:\\xa\\mat.jpg']);
  const n = packNote('chinh.dwg', l, { got: ['arial.ttf'], lost: ['romans.shx'] }); expect(n).toContain('mat.jpg'); expect(n).toContain(l.warn[0]); expect(n).toContain('romans.shx');
});
test('sửa đường dẫn trong DXF: chỉ đổi đúng các dòng đó', () => {
  const s = dwg(['tầng\\b.dxf'], ['ảnh\\x.png']).replace(/\n/g, '\r\n'), raw = Buffer.from(s, 'utf8').toString('latin1'), to = new Map([['x|tầng\\b.dxf', 'bé.dxf'], ['i|ảnh\\x.png', 'x.png']]), t = repath(s, raw, to)!;
  const a = raw.split('\r\n'), b = t.split('\r\n'); expect(b.length).toBe(a.length); expect(b.filter((x, i) => x !== a[i])).toEqual(['.\\b\\U+00E9.dxf', '.\\x.png']);
  const d = readDxf(Buffer.from(t, 'latin1').toString('utf8')).doc; expect(d.blocks.find(x => x.xref)!.xref!.path).toBe('.\\bé.dxf'); expect(d.images()[0].path).toBe('.\\x.png');
  expect(repath(s, raw, new Map())).toBe(raw); expect(repath(s, raw + '\n\n', to)).toBeNull();
});
test('bản vẽ là DWG tham chiếu file bị đổi tên thì cảnh báo', async () => {
  const files = { 'C:\\ct\\a.dwg': dwg(['tang\\k.dxf']), 'C:\\ct\\k.dxf': dwg([]), 'C:\\ct\\tang\\k.dxf': dwg([]) }, l = await gather(readDxf(dwg(['k.dxf', 'a.dwg'])).doc, main, 'chinh.dwg', disk(files));
  expect(l.warn.length).toBe(2); expect(l.warn[1]).toContain('k_2.dxf'); expect((await gather(readDxf(dwg(['m.dwg'], ['x.png'])).doc, main, 'chinh.dwg', disk({ 'C:\\ct\\m.dwg': dwg([]), 'C:\\ct\\x.png': 'p' }))).warn).toEqual([]); expect((await gather(new Doc(), '', 'x.dwg', disk({}))).items).toEqual([]);
});
test('ZIP đọc lại đúng từng byte', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hc-zip-')), f = join(dir, 'x.zip');
  try {
    const src: Record<string, Buffer> = { 'bản vẽ.dxf': Buffer.from('0\nLINE\n'.repeat(5000)), 'a.png': Buffer.from([1, 2, 3, 250]), 'Fonts/rong.ttf': Buffer.alloc(0) }; await zip(f, Object.entries(src).map(([name, b]) => ({ name, data: async () => b })));
    const z = await readFile(f), e = z.length - 22; expect(z.readUInt32LE(e)).toBe(0x06054b50); expect(z.readUInt16LE(e + 10)).toBe(3); let p = z.readUInt32LE(e + 16); expect(p + z.readUInt32LE(e + 12)).toBe(e);
    for (const [name, b] of Object.entries(src)) {
      expect(z.readUInt32LE(p)).toBe(0x02014b50); const m = z.readUInt16LE(p + 10), size = z.readUInt32LE(p + 20), nl = z.readUInt16LE(p + 28), at = z.readUInt32LE(p + 42); expect(z.toString('utf8', p + 46, p + 46 + nl)).toBe(name); expect(z.readUInt32LE(p + 16)).toBe(crc32(b)); expect(z.readUInt32LE(p + 24)).toBe(b.length);
      const q = at + 30 + nl, body = z.subarray(q, q + size); expect(z.toString('utf8', at + 30, q)).toBe(name); expect((m ? inflateRawSync(body) : body).equals(b)).toBe(true); p += 46 + nl;
    }
  } finally { await rm(dir, { recursive: true }); }
});
