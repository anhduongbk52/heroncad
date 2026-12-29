import { expect, test } from 'vitest';
import { COMMANDS } from '../src/core/commands';
import { Doc, mkLayer } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { line } from '../src/core/entities';
import { pt } from '../src/core/geom';
import { PATTERNS } from '../src/core/hatch';
import { Runner } from '../src/core/runner';

const make = () => {
  const d = new Doc();
  d.addLayer({ ...mkLayer('Tường'), color: 1, lw: 50 }); d.addLayer({ ...mkLayer('Trục'), color: '#123456', ltype: 'CENTER', locked: true }); d.addLayer({ ...mkLayer('Phụ'), visible: false, noPlot: true });
  return d;
};
const run = (h: Runner, ...a: string[]) => { if (!h.commands.size) h.register(COMMANDS); a.forEach(s => h.submit(s)); };

test('lưu và khôi phục bộ thiết lập layer', () => {
  const d = make(), h = new Runner(d); d.setCurrent('Tường');
  run(h, '-LAYERSTATE', 'S', 'Bản in', 'đủ nét'); expect(d.states.map(s => [s.name, s.desc, s.layers.length])).toEqual([['Bản in', 'đủ nét', 4]]);
  const before = structuredClone(d.layers);
  d.updateLayer('Tường', { color: 5, visible: false, lw: 13 }); d.updateLayer('Trục', { locked: false }); d.setCurrent('0'); d.addLayer(mkLayer('Mới'));
  run(h, '-LAYERSTATE', 'R', 'bản in');
  expect(d.layers.slice(0, 4)).toEqual(before); expect(d.current).toBe('Tường'); expect(d.layers[4].name).toBe('Mới');
  d.undo(); expect(d.layer('Tường').color).toBe(5);
});
test('đổi tên layer thì bộ thiết lập đi theo; layer đã xóa được báo', () => {
  const d = make(), h = new Runner(d); d.saveLayers('A'); d.updateLayer('Tường', { name: 'Wall' });
  expect(d.states[0].layers.some(l => l.name === 'Wall')).toBe(true);
  d.removeLayer('Phụ'); expect(d.restoreLayers('A')).toEqual({ n: 3, gone: ['Phụ'] });
  run(h, '-LAYERSTATE', 'N', 'A', 'B'); expect(d.states[0].name).toBe('B');
  run(h, '-LAYERSTATE', 'D', 'B'); expect(d.states).toEqual([]);
});
test('bộ thiết lập và layer mặc định qua DXF không đổi', () => {
  const d = make(); d.setCurrent('Tường'); d.saveLayers('Bản in', 'mô tả'); d.updateLayer('Tường', { frozen: true }); d.setCurrent('0'); d.saveLayers('B'); d.setLayerFor('dim', 'Trục'); d.setLayerFor('hatch', 'Tường');
  const s = writeDxf(d), r = readDxf(s).doc;
  expect(r.states).toEqual(d.states); expect(r.layerFor).toEqual({ dim: 'Trục', hatch: 'Tường' });
  expect(writeDxf(r)).toBe(s);
});
test('kích thước và mặt cắt mới vào layer mặc định', () => {
  const d = make(), h = new Runner(d); run(h, 'DIMLAYER', 'Trục', 'HPLAYER', 'tường');
  const dim = { type: 'dim' as const, kind: 'linear' as const, p1: pt(0, 0), p2: pt(10, 0), p3: pt(0, 5), h: 2.5, dec: 2, rot: 0 };
  const hat = { type: 'hatch' as const, pattern: 'SOLID', angle: 0, scale: 1, lines: PATTERNS.SOLID ?? [], loops: [[pt(0, 0), pt(9, 0), pt(9, 9)].map(p => ({ ...p, b: 0 }))] };
  expect([d.add(dim), d.add(hat), d.add(line(pt(0, 0), pt(1, 1))), d.add(dim, { layer: 'Phụ' })].map(i => d.get(i)!.layer)).toEqual(['Trục', 'Tường', '0', 'Phụ']);
  d.updateLayer('Trục', { name: 'Axis' }); expect(d.layerFor.dim).toBe('Axis');
  run(h, 'DIMLAYER', '.'); expect(d.get(d.add(dim))!.layer).toBe('0');
});
