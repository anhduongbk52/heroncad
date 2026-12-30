import { expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { pt } from '../src/core/geom';
import type { ImageS } from '../src/core/image';
import { bitmapOf } from '../src/core/ole';
import { rotation, transform, translate } from '../src/core/ops';

/** Tệp ghép nhỏ: một bảng FAT, một thư mục, luồng \x01Ole10Native chứa ảnh BMP 40 × 30. */
function compound() {
  const S = 512, bmp = new Uint8Array(54 + 40 * 3 * 30 + 1000), b = new DataView(bmp.buffer); bmp.set([0x42, 0x4d]); b.setUint32(2, bmp.length, true); b.setUint32(10, 54, true); b.setUint32(14, 40, true); b.setInt32(18, 40, true); b.setInt32(22, 30, true); b.setUint16(26, 1, true); b.setUint16(28, 24, true);
  const len = bmp.length + 4, n = Math.ceil(len / S), f = new Uint8Array((3 + n) * S), d = new DataView(f.buffer);
  f.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]); d.setUint16(26, 3, true); d.setUint16(30, 9, true); d.setUint16(32, 6, true); d.setUint32(44, 1, true); d.setUint32(48, 1, true); d.setUint32(56, 4096, true); d.setUint32(60, 0xfffffffe, true); d.setUint32(68, 0xfffffffe, true); for (let i = 0; i < 109; i++) d.setUint32(76 + i * 4, i ? 0xffffffff : 0, true);
  for (let i = 0; i < 128; i++) d.setUint32(S + i * 4, i === 0 ? 0xfffffffd : i === 1 ? 0xfffffffe : i < 2 + n - 1 ? i + 1 : i === 2 + n - 1 ? 0xfffffffe : 0xffffffff, true);
  const name = '\x01Ole10Native', at = 2 * S; for (let i = 0; i < name.length; i++) d.setUint16(at + i * 2, name.charCodeAt(i), true); d.setUint16(at + 64, (name.length + 1) * 2, true); f[at + 66] = 2; d.setUint32(at + 116, 2, true); d.setUint32(at + 120, len, true);
  d.setUint32(3 * S, bmp.length, true); f.set(bmp, 3 * S + 4); return { f, bmp };
}
const { f, bmp } = compound(), data = new Uint8Array(128 + f.length); data.set([0x80, 0x55]); data.set(f, 128);
{ const d = new DataView(data.buffer); [[10, 50], [30, 50], [30, 35], [10, 35]].forEach(([x, y], i) => { d.setFloat64(2 + i * 24, x, true); d.setFloat64(10 + i * 24, y, true); }); }
const hex = [...data].map(x => x.toString(16).toUpperCase().padStart(2, '0')).join('');
const ole = (h: string) => `0\nOLE2FRAME\n5\n${h}\n100\nAcDbEntity\n8\nPIC\n100\nAcDbOle2Frame\n70\n2\n3\nPaint\n10\n10.0\n20\n50.0\n30\n0.0\n11\n30.0\n21\n35.0\n31\n0.0\n71\n2\n72\n0\n73\n2\n90\n${data.length}\n${hex.match(/.{1,254}/g)!.map(x => `310\n${x}\n`).join('')}1\nOLE\n1001\nACAD\n1000\nOLEBEGIN\n1070\n70\n1000\nOLEEND\n`;
const file = `0\nSECTION\n2\nBLOCKS\n0\nBLOCK\n8\n0\n2\nB\n70\n0\n10\n0\n20\n0\n${ole('A1')}0\nENDBLK\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${ole('A2')}0\nINSERT\n8\n0\n2\nB\n10\n100\n20\n0\n0\nENDSEC\n0\nEOF\n`;
const recs = (s: string) => s.replace(/\r/g, '').split(/\n\s*0\nOLE2FRAME\n/).slice(1).map(r => r.split(/\n\s*0\n[A-Z]/)[0].split('\n').map(l => l.trim())).map(l => { const at = l.indexOf('AcDbOle2Frame') + 1, p: [number, string][] = []; for (let i = at; i + 1 < l.length; i += 2) p.push([Number(l[i]), l[i + 1]]); return p; });
const bytes = (p: [number, string][]) => p.filter(x => x[0] === 310).map(x => x[1]).join(''), val = (p: [number, string][], c: number) => p.find(x => x[0] === c)?.[1];
const pic = (d: Doc) => d.list().find(e => e.type === 'image') as ImageS & { id: number };

it('finds the bitmap inside a pasted Paint picture', () => { expect(bitmapOf(data)).toEqual(bmp); expect(bitmapOf(data.slice(0, 700))).toBeUndefined(); expect(bitmapOf(new Uint8Array(20))).toBeUndefined(); });
it('keeps pasted OLE objects byte for byte, also inside blocks', () => {
  const r = readDxf(file); expect(r.skipped).toEqual({}); const e = pic(r.doc); expect([e.o, e.u, e.v]).toEqual([pt(10, 35), pt(20, 0), pt(0, 15)]); expect([e.def.w, e.def.h]).toEqual([40, 30]); expect(r.doc.images()).toEqual([]); expect(r.doc.images(true)).toHaveLength(1);
  const o = writeDxf(r.doc), w = recs(o); expect(w).toHaveLength(2); expect(o).not.toContain('IMAGEDEF\n'); for (const p of w) { expect(bytes(p)).toBe(hex); expect([3, 10, 21, 73, 1, 1070].map(c => val(p, c))).toEqual(['Paint', '10.0', '35.0', '2', 'OLE', '70']); }
  expect(recs(writeDxf(readDxf(o).doc)).map(bytes)).toEqual([hex, hex]);
});
it('moves, scales and deletes a pasted object', () => {
  const d = readDxf(file).doc, e = pic(d); d.replace(e.id, transform(e, translate(pt(5, -5)))); const p = recs(writeDxf(d)).find(x => val(x, 10) !== '10.0')!; expect([10, 20, 11, 21].map(c => Number(val(p, c)))).toEqual([15, 45, 35, 30]);
  const b = Uint8Array.from(bytes(p).match(/../g)!, x => parseInt(x, 16)), v = new DataView(b.buffer); expect([2, 10, 26, 58].map(i => v.getFloat64(i, true))).toEqual([15, 45, 35, 30]); expect(b.slice(98)).toEqual(data.slice(98)); expect(pic(readDxf(writeDxf(d)).doc).o).toEqual(pt(15, 30));
  const t = transform(e, rotation(pt(10, 35), Math.PI / 2)) as ImageS; expect(t.o.x).toBeCloseTo(-5); expect(t.u.x).toBeCloseTo(15); expect(t.u.y).toBe(0); expect(t.v.y).toBeCloseTo(20);
  d.remove(pic(d).id); expect(recs(writeDxf(d))).toHaveLength(1);
});
