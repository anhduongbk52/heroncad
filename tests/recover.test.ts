import { expect, test } from 'vitest';
import { Doc, mkLayer } from '../src/core/doc';
import { decodeDxf, readDxf, writeDxf } from '../src/core/dxf';
import { mend, recoverDxf } from '../src/core/recover';
import { audit } from '../src/core/audit';
import { COMMANDS } from '../src/core/commands';
import { Runner } from '../src/core/runner';
import { Entity, line, poly } from '../src/core/entities';
import { pt } from '../src/core/geom';

function sample(n = 60) {
  const d = new Doc(); d.addLayer(mkLayer('Tường', 1)); d.defineBlock({ name: 'CUA', base: pt(0, 0), ents: [{ ...line(pt(0, 0), pt(5, 5)), id: 1, layer: '0' }, { type: 'circle', c: pt(0, 0), r: 2, id: 2, layer: '0' }] });
  for (let i = 0; i < n; i++) d.add(line(pt(i, 0), pt(i, 100)), { layer: 'Tường' }); d.add({ type: 'text', p: pt(1, 1), h: 3, rot: 0, s: 'Phòng khách', ha: 0, va: 0 }); d.add(poly([pt(0, 0), pt(9, 0), pt(9, 9)], true)); d.add({ type: 'insert', def: d.block('CUA')!, p: pt(20, 20), sx: 1, sy: 1, rot: 0 });
  return d;
}
const kinds = (d: Doc) => d.every().reduce<Record<string, number>>((m, e) => ({ ...m, [e.type]: (m[e.type] ?? 0) + 1 }), {});
const strip = (s: string) => s.replace(/\$HANDSEED[^$]*/, '');

test('file lành: cứu ra đúng như mở thường, không báo lỗi', () => {
  const s = writeDxf(sample()), r = recoverDxf(s); expect(r.lost).toEqual({}); expect(r.clean).toBe(true); expect(strip(writeDxf(r.doc))).toBe(strip(writeDxf(readDxf(s).doc)));
});
test('file cụt ở mọi chỗ: không bao giờ sập, giữ được các đối tượng nằm trước chỗ đứt', () => {
  const s = writeDxf(sample()), a = s.indexOf('ENTITIES'), z = s.indexOf('OBJECTS'); let before = 0;
  for (let k = 0; k <= 40; k++) { const at = Math.floor(a + ((z - a) * k) / 40), t = s.slice(0, at), whole = (t.slice(a).match(/\r\n0\r\n[A-Z]+/g) ?? []).length - 1, r = recoverDxf(t); expect(r.doc.every().length).toBeGreaterThanOrEqual(Math.min(63, Math.max(0, whole))); expect(r.doc.every().length).toBeGreaterThanOrEqual(before); before = r.doc.every().length; expect(Object.keys(r.lost).length).toBeGreaterThan(0); }
  for (let k = 1; k < 60; k++) try { recoverDxf(s.slice(0, Math.floor((s.length * k) / 60))); } catch (e) { expect((e as Error).message).toMatch(/DXF/); }
});
test('một bản ghi hỏng chỉ mất đúng nó', () => {
  const s = writeDxf(sample()), hit = (f: (r: string) => string) => { const i = s.indexOf('\r\n0\r\nLINE\r\n', s.indexOf('ENTITIES') + 900) + 5, j = s.indexOf('\r\n0\r\n', i); return s.slice(0, i) + f(s.slice(i, j)) + s.slice(j); };
  for (const f of [(r: string) => r.replace('AcDbLine\r\n', ''), (r: string) => r.replace(/\r\n10\r\n[^\r]*/, '\r\n10\r\nkhông phải số'), (r: string) => r.slice(0, 40) + '\0'.repeat(300) + r.slice(60), (r: string) => r.replace('\r\n8\r\n', '\r\n8x\r\n')]) {
    const t = hit(f), r = recoverDxf(t); expect(kinds(r.doc)).toEqual({ line: 59, text: 1, poly: 1, insert: 1 }); expect(Object.values(r.lost)).toEqual([1]);
  }
});
test('mất dòng mở đầu phần, mất đoạn kết khối, hỏng một biến', () => {
  const s = writeDxf(sample()), no = (a: string, b = '') => { expect(s).toContain(a); return recoverDxf(s.replace(a, b)); };
  expect(kinds(no('0\r\nSECTION\r\n2\r\nENTITIES\r\n').doc).line).toBe(60); expect(kinds(no('SECTION\r\n2\r\nENTITIES', 'SECTION\r\n2\r\nENT@@').doc).line).toBe(60);
  const r = no('$LTSCALE\r\n40\r\n1.0', '$LTSCALE\r\n40\r\nhỏng'); expect(kinds(r.doc)).toEqual({ line: 60, text: 1, poly: 1, insert: 1 }); expect(Object.values(r.lost)).toEqual([1]); expect(r.doc.layers.map(l => l.name)).toContain('Tường');
  const i = s.indexOf('CUA', s.indexOf('BLOCKS')), e = s.indexOf('0\r\nENDBLK', i), b = recoverDxf(s.slice(0, e) + s.slice(s.indexOf('0\r\nENDSEC', e))); expect(b.doc.block('CUA')!.ents.length).toBe(2); expect(kinds(b.doc).line).toBe(60);
});
test('phá ngẫu nhiên 300 lần: luôn ra bản vẽ ghi lại được', () => {
  const s = writeDxf(sample(20)); let x = 7; const rnd = (n: number) => (x = (x * 1103515245 + 12345) & 0x7fffffff) % n;
  for (let k = 0; k < 300; k++) { let t = s; for (let j = 0; j < 4; j++) { const i = rnd(t.length), n = 1 + rnd(120); t = t.slice(0, i) + ['', '\0'.repeat(n), 'x\r\ny', '\r\n'][rnd(4)] + t.slice(i + n); } const r = recoverDxf(t), again = readDxf(writeDxf(r.doc)); expect(again.doc.every().length).toBe(r.doc.every().length); }
});
test('không phải DXF thì báo; mở thường file cụt có nhắc RECOVER', () => {
  expect(mend('xin chào\nđây là chữ')).toBeNull(); expect(() => recoverDxf('')).toThrow(); const s = writeDxf(sample()), t = s.slice(0, s.indexOf('\r\n0\r\nLINE', s.indexOf('ENTITIES') + 3000) + 2); expect(Object.keys(readDxf(t).converted).join()).toContain('RECOVER'); expect(readDxf(s).converted).toEqual({});
  const bin = new TextEncoder().encode('AutoCAD Binary DXF\r\n\x1a\0'); expect(() => decodeDxf(new Uint8Array([...bin, 0, 0, 83]).buffer)).toThrow();
});
test('AUDIT tìm và sửa, một lần hoàn tác', () => {
  const d = sample(2), h = new Runner(d); h.register(COMMANDS); expect(audit(d, false).issues).toEqual([]);
  d.loading = true; const id = d.add({ type: 'circle', c: pt(0, 0), r: 0 }); d.add(line(pt(0, NaN), pt(1, 1))); const c = d.add(line(pt(0, 0), pt(7, 7)), { layer: 'MẤT', ltype: 'LẠ', color: 999, lw: 33 } as Partial<Entity> as never); d.add(line(pt(0, 0), pt(1e20, 0))); d.settle();
  const n = d.every().length, a = audit(d, false); expect(a.issues.reduce((s, i) => s + i.n, 0)).toBe(7); expect(d.every().length).toBe(n);
  const said: string[] = []; h.log = s => { said.push(s); }; h.submit('AUDIT'); h.submit('Y'); expect(said.join('\n')).toMatch(/7 lỗi, đã sửa 7/);
  expect(d.get(id)).toBeUndefined(); expect(d.get(c)).toMatchObject({ layer: 'MẤT', lw: 30 + 5 - 0 }); expect(d.get(c)!.color).toBeUndefined(); expect(d.layers.map(l => l.name)).toContain('MẤT'); expect(audit(d, false).issues).toEqual([]);
  d.undo(); expect(d.every().length).toBe(n); expect(d.get(id)).toBeTruthy();
});
