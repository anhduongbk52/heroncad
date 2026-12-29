/** Đối chiếu với công cụ DXF bên ngoài: HERONCAD_SAMPLE = file ghi ra, HERONCAD_IN = file ngoài cần đọc rồi ghi lại. */
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Doc, mkLayer } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { decodeDxf, readDxf, writeDxf } from '../src/core/dxf';

it.runIf(process.env.HERONCAD_SAMPLE)('xuất file mẫu', () => {
  const r = new Runner(new Doc()); r.register(COMMANDS);
  r.doc.addLayer({ ...mkLayer('Tâm', '#ff8800', 'CENTER'), lw: 25 }); r.doc.setCurrent('Tâm');
  for (const s of ['REC', '0,0', '100,60', 'C', '50,30', '15', 'L', '20,30', '80,30', '', 'EL', 'C', '50,30', '30,30', '10', 'PL', '0,0', '10,0', 'A', '10,10', '', 'A', '1,0', '0,1', '-1,0', 'PO', '3,3', '', 'T', '0,70', '5', '15', 'Bản vẽ Ø30', 'T', '0,90', '5', '0', 'Dòng 1\\PDòng {2}', 'DLI', '0,0', '100,60', '50,-15', 'DAL', '0,0', '100,60', '40,40']) r.submit(s);
  r.submit('DRA'); r.pick(2, r.last); r.submit('70,50'); r.submit('DDI'); r.pick(2, r.last); r.submit('30,10');
  for (const s of ['ATT', 'TEN', 'Tên', 'Chưa đặt', '10,10', '3', 'H', '90,50', '', 'B', 'Chi tiết', 'ALL', '', '0,0', 'I', 'Chi tiết', 'R', '30', '300,0', 'Số 2', '', 'REC', '0,-100', '50,-50', 'H', 'P', '8', '5,-95', 'P', '1', '100,-200', '']) r.submit(s);
  writeFileSync(process.env.HERONCAD_SAMPLE!, writeDxf(r.doc));
});
it.runIf(process.env.HERONCAD_IN)('đọc file ngoài rồi ghi lại', () => {
  const b = readFileSync(process.env.HERONCAD_IN!), r = readDxf(decodeDxf(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer));
  console.log('NGOAI', JSON.stringify({ skipped: r.skipped, converted: r.converted, types: r.doc.list().map(e => e.type) }));
  writeFileSync(process.env.HERONCAD_IN + '.out.dxf', writeDxf(r.doc));
});
it.runIf(process.env.HERONCAD_BIN)('DXF nhị phân cho kết quả như bản chữ', () => {
  const load = (p: string) => { const b = readFileSync(p); return readDxf(decodeDxf(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)); };
  const [a, b] = process.env.HERONCAD_BIN!.split('|').map(load), num = (_: string, v: unknown) => (typeof v === 'number' ? +v.toFixed(6) + 0 : v);
  expect(a.doc.list().length).toBeGreaterThan(0); expect(JSON.stringify(a.doc.list(), num)).toBe(JSON.stringify(b.doc.list(), num)); expect(a.doc.layers).toEqual(b.doc.layers);
});
