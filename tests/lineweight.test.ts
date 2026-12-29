import { expect, test } from 'vitest';
import { Doc, mkLayer } from '../src/core/doc';
import { line, Entity } from '../src/core/entities';
import { expand, explodeInsert } from '../src/core/blocks';
import { readDxf, writeDxf } from '../src/core/dxf';
import { circle } from '../src/core/ask';
import { COMMANDS } from '../src/core/commands';
import { Runner } from '../src/core/runner';
import { pt } from '../src/core/geom';
import { onRibbon } from '../src/ui/ribbon';

const seg = (y: number) => line(pt(0, y), pt(10, y));
test('bề dày nét riêng: theo layer, mặc định, số; ghi đọc DXF giữ nguyên', () => {
  const d = new Doc(); d.addLayer({ ...mkLayer('Day'), lw: 70 });
  const a = d.add(seg(0), { layer: 'Day' }), b = d.add(seg(1), { layer: 'Day', lw: 25 }), c = d.add(seg(2), { layer: 'Day', lw: -3 }), z = d.add(seg(3), { layer: 'Day', lw: 0 });
  expect([a, b, c, z].map(i => d.lwOf(d.get(i)!))).toEqual([70, 25, -3, 0]);
  d.replace(b, seg(5)); expect(d.get(b)!.lw).toBe(25);
  expect(readDxf(writeDxf(d)).doc.list().map(e => e.lw)).toEqual([undefined, 25, -3, 0]);
  d.setProps([b], { lw: undefined }); expect('lw' in d.get(b)!).toBe(false);
});
test('trong khối: ByBlock theo lần chèn, còn lại giữ riêng', () => {
  const d = new Doc(), def = { name: 'K', base: pt(0, 0), ents: [{ ...seg(0), layer: '0', lw: -2, id: 1 }, { ...circle(pt(0, 0), 1), layer: '0', lw: 35, id: 2 }, { ...seg(1), layer: '0', id: 3 }] as Entity[] };
  d.defineBlock(def); const id = d.add({ type: 'insert', def, p: pt(0, 0), sx: 1, sy: 1, rot: 0 }, { layer: '0', lw: 100 }), e = d.get(id) as never;
  for (const f of [expand, explodeInsert]) expect(f(e).map(x => x.lw)).toEqual([100, 35, undefined]);
  const back = readDxf(writeDxf(d)).doc.list()[0] as never; expect(expand(back).map(x => x.lw)).toEqual([100, 35, undefined]);
});
test('số lạ trong DXF được đưa về bề dày hợp lệ', () => {
  const d = new Doc(); d.add(seg(0), { layer: '0', lw: 25 });
  const at = (v: string) => readDxf(writeDxf(d).replace(/(AcDbEntity\r\n +8\r\n0\r\n|AcDbEntity\r\n8\r\n0\r\n)( *370\r\n)25/, `$1$2${v}`)).doc.list()[0].lw;
  expect([at('27'), at('-1'), at('-9')]).toEqual([25, undefined, undefined]);
});
test('LAYCUR và mọi lệnh trên Ribbon đều có thật trong lõi hoặc giao diện', () => {
  const d = new Doc(), h = new Runner(d); h.register(COMMANDS); d.addLayer(mkLayer('X')); const id = d.add(seg(0)); d.setCurrent('X');
  h.sel.add(id); h.start('LAYCUR'); expect(d.get(id)!.layer).toBe('X');
  for (const n of ['LINE', 'LAYMRG', 'DIVIDE', 'PURGE', 'COPYBASE', 'ALIGN', 'AREA', 'LAYCUR', 'QSELECT']) expect(onRibbon().has(n), n).toBe(true);
});
