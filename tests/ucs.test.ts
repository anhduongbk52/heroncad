/** Hệ trục người dùng: nhập tọa độ, góc, lệnh UCS, PLAN, khung nhìn và file DXF. */
import { describe, expect, it } from 'vitest';
import { COMMANDS } from '../src/core/commands';
import { Doc } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { dynApply, dynFields } from '../src/core/dyn';
import { bbox, dimValue, type DimS, type Entity } from '../src/core/entities';
import { type Pt, ang, dist, pt } from '../src/core/geom';
import { Runner } from '../src/core/runner';
import type { Cam } from '../src/core/tiles';
import { openView, storeView } from '../src/core/views';

const R = Math.PI / 180, S3 = Math.sqrt(3) / 2;
function rig(d = new Doc()) {
  const h = new Runner(d), logs: string[] = [], eye: { c: Cam } = { c: { c: pt(0, 0), h: 100, k: 1.5 } }; h.register(COMMANDS); h.log = s => { logs.push(s); };
  h.view = { ...h.view, cam: () => (h.doc.tab ? undefined : eye.c), look: c => { eye.c = c; }, box: () => ({ x0: 0, y0: 0, x1: 150, y1: 100 }) };
  const cmd = (...a: string[]) => { h.sel.clear(); for (const s of a) h.submit(s); if (h.active) h.cancel(); }, last = <T extends Entity['type']>() => h.doc.every().at(-1)! as Extract<Entity, { type: T }>;
  return { h, cmd, logs, eye, last };
}
const near = (p: Pt, x: number, y: number) => { expect(p.x).toBeCloseTo(x, 7); expect(p.y).toBeCloseTo(y, 7); };
/** Gốc (10, 20), xoay 30°. */
const turned30 = () => { const r = rig(); r.cmd('UCS', '10,20', '@10<30', ''); return r; };

describe('hệ trục người dùng', () => {
  it('tọa độ gõ vào theo hệ trục đang dùng', () => {
    const { h, cmd, last } = turned30(); near(h.ucs.o, 10, 20); expect(h.ucs.a).toBeCloseTo(30 * R, 12);
    cmd('L', '0,0', '10,0', ''); let e = last<'line'>(); near(e.a, 10, 20); near(e.b, 10 + 10 * S3, 25);
    cmd('L', '5,0', '@0,10', ''); e = last<'line'>(); expect(ang(pt(e.b.x - e.a.x, e.b.y - e.a.y)) / R).toBeCloseTo(120, 7);
    cmd('L', '0,0', '@10<60', ''); e = last<'line'>(); near(e.b, 10, 30);
    cmd('L', '*0,0', '@*10,0', ''); e = last<'line'>(); near(e.a, 0, 0); near(e.b, 10, 0);
    cmd('L', '*0,0', '*10<90', ''); near(last<'line'>().b, 0, 10);
  });
  it('W, Z, P, đối tượng, ba điểm và tên', () => {
    const { h, cmd, logs } = turned30();
    cmd('UCS', 'Z', ''); expect(h.ucs.a / R).toBeCloseTo(120, 9); near(h.ucs.o, 10, 20);
    cmd('UCS', 'P'); expect(h.ucs.a / R).toBeCloseTo(30, 9); cmd('UCS', 'W'); expect(h.ucs).toEqual({ o: pt(0, 0), a: 0 });
    cmd('L', '0,0', '10,10', ''); cmd('UCS', 'OB', '9,9'); near(h.ucs.o, 10, 10); expect((h.ucs.a / R + 360) % 360).toBeCloseTo(225, 7);
    cmd('UCS', ''); cmd('UCS', '3', '5,5', '5,9', '0,5'); near(h.ucs.o, 5, 5); expect(h.ucs.a / R).toBeCloseTo(90, 9);
    cmd('UCS', 'W'); cmd('UCS', '3', '5,5', '5,9', '9,5'); expect(logs.at(-1)).toContain('lật mặt'); expect(h.ucs.a).toBe(0);
    cmd('UCS', '3,4', ''); cmd('UCS', 'NA', 'S', 'MOT'); cmd('UCS', 'W'); cmd('UCS', 'NA', 'R', 'mot'); near(h.ucs.o, 3, 4); expect(h.doc.vars.UCSNAME).toEqual([[2, 'MOT']]);
    cmd('UCS', 'NA', 'D', 'MOT'); expect(h.doc.ucss).toHaveLength(0); near(h.ucs.o, 3, 4); expect(h.doc.vars.UCSNAME).toEqual([[2, '']]);
    cmd('UCS', 'W'); h.doc.undo(); near(h.ucs.o, 3, 4);
  });
  it('góc của chữ, hình chữ nhật, mảng, kích thước, đường dựng theo trục X mới', () => {
    const { h, cmd, last } = turned30();
    cmd('T', '0,0', '5', '0', 'A'); expect(h.doc.every().find(e => e.type === 'text')!.rot).toBeCloseTo(30 * R, 9);
    cmd('REC', '0,0', '20,10'); const p = last<'poly'>(); near(p.v[1], 10 + 20 * S3, 30); expect(dist(p.v[1], p.v[2])).toBeCloseTo(10, 9);
    cmd('DLI', '0,0', '20,10', '10,-8'); let k = last<'dim'>() as DimS; expect(dimValue(k)).toBeCloseTo(20, 7); expect(k.rot / R).toBeCloseTo(30, 7);
    cmd('DLI', '0,0', '20,10', '30,5'); k = last<'dim'>() as DimS; expect(dimValue(k)).toBeCloseTo(10, 7);
    cmd('DLI', '0,0', '20,10', 'H', '30,5'); expect(dimValue(last<'dim'>() as DimS)).toBeCloseTo(20, 7);
    cmd('DOR', '7,3', '7,20'); expect(dimValue(last<'dim'>() as DimS)).toBeCloseTo(7, 7); cmd('DOR', '7,3', '30,3'); expect(dimValue(last<'dim'>() as DimS)).toBeCloseTo(3, 7);
    cmd('XL', 'V', '1,1'); expect(Math.abs(Math.cos(ang(last<'xline'>().u) - 120 * R))).toBeCloseTo(1, 9);
    cmd('C', '0,0', '1'); cmd('-ARRAY', 'L', '', 'R', '1', '2', '10'); near(last<'circle'>().c, 10 + 10 * S3, 25);
    h.mem.arrAssoc = 1; cmd('C', '0,0', '1'); cmd('-ARRAY', 'L', '', 'R', '2', '2', '10', '10'); const q = readDxf(writeDxf(h.doc)).doc.every().find(e => e.type === 'insert' && e.arr)!, b = bbox(q); expect(b.x1 - b.x0).toBeCloseTo(10 * S3 + 5 + 2, 6);
    cmd('LEADER', '0,0', '10,10', '', 'GHI'); expect(h.doc.every().find(e => e.type === 'leader')!.text!.rot).toBeCloseTo(30 * R, 9);
  });
  it('xoay đối tượng: góc gõ là góc quay, góc chỉ đo từ trục X mới', () => {
    const { h, cmd, last } = turned30(); const at = () => { const e = last<'line'>(); return ang(pt(e.b.x - e.a.x, e.b.y - e.a.y)) / R; };
    cmd('L', '0,0', '10,0', ''); cmd('RO', 'L', '', '0,0', '45'); expect(at()).toBeCloseTo(75, 7); cmd('RO', 'L', '', '0,0', '10,0'); expect(at()).toBeCloseTo(75, 7);
    cmd('RO', 'L', '', '0,0', 'R', '45', '90'); expect(at()).toBeCloseTo(120, 7); cmd('RO', 'L', '', '0,0', 'R', '0,0', '0,5', '0'); expect(at()).toBeCloseTo(30, 7); expect(h.ucs.a).toBeCloseTo(30 * R, 9);
  });
  it('ID, DIST, LIST đọc theo hệ trục; CAL trả điểm đúng chỗ', () => {
    const { h, cmd, logs, last } = turned30();
    cmd('ID', '3,4'); expect(logs.at(-1)).toBe('X = 3, Y = 4'); cmd('DI', '0,0', '3,4'); expect(logs.at(-1)).toContain('ΔX = 3, ΔY = 4');
    cmd('L', '1,2', '5,2', ''); cmd('LI', 'L', ''); expect(logs.at(-1)).toMatch(/\(1, 2\).*\(5, 2\).*góc 0°/);
    h.submit('L'); h.submit("'CAL"); h.submit('[3,4]+[1,0]'); h.submit('0,0'); h.submit(''); const e = last<'line'>(); near(h.inU(e.a), 4, 4);
  });
  it('ô nhập cạnh con trỏ theo hệ trục', () => {
    const { h } = turned30(), u = h.ucs, r = { kind: 'point', msg: '', base: pt(10, 20) } as const, p = pt(10, 30);
    expect(dynFields(r, p, u).map(f => +f.value.toFixed(6))).toEqual([10, 60]); near(dynApply(r, p, [10, 0], u), 10 + 10 * S3, 25);
    near(dynApply({ kind: 'point', msg: '' }, p, [0, 0], u), 10, 20); near(dynApply({ kind: 'point', msg: '', rect: pt(10, 20), rot: u.a }, pt(12, 30), [20, 10], u), 10 + 20 * S3 - 5, 30 + 10 * S3);
  });
  it('PLAN và khung nhìn mang theo hệ trục', () => {
    const { h, cmd, eye } = turned30(); cmd('PLAN', ''); expect(eye.c.tw! / R).toBeCloseTo(330, 7);
    cmd('UCS', 'NA', 'S', 'NGHIENG'); h.doc.run(() => storeView(h, 'V1', eye.c)); cmd('UCS', 'W'); cmd('PLAN', 'W'); expect(eye.c.tw).toBeUndefined();
    h.doc.run(() => storeView(h, 'V0', eye.c)); const q = rig(readDxf(writeDxf(h.doc)).doc); expect(q.h.doc.views.map(v => v.ucs)).toEqual(['NGHIENG', undefined]);
    openView(q.h, q.h.doc.views[0]); near(q.h.ucs.o, 10, 20); expect(q.eye.c.tw! / R).toBeCloseTo(330, 7); openView(q.h, q.h.doc.views[1]); expect(q.h.ucs.a).toBe(0); expect(q.eye.c.tw).toBeUndefined();
  });
  it('mô hình và giấy có hệ trục riêng, giữ qua DXF; hệ trục 3D thì dùng World', () => {
    const { h, cmd } = turned30(); h.go(h.doc.layouts[0].id); expect(h.ucs.a).toBe(0); cmd('UCS', '7,7', ''); h.go(0); near(h.ucs.o, 10, 20);
    const q = rig(readDxf(writeDxf(h.doc)).doc); near(q.h.ucs.o, 10, 20); expect(q.h.ucs.a).toBeCloseTo(30 * R, 9); q.h.go(q.h.doc.layouts[0].id); near(q.h.ucs.o, 7, 7);
    q.h.go(0); q.h.doc.vars = { ...q.h.doc.vars, UCSYDIR: [[10, '0'], [20, '0'], [30, '1']] }; expect(q.h.ucs.a).toBe(0); q.cmd('UCS', 'W'); expect(q.logs.join()).toContain('nghiêng trong không gian 3D');
  });
  it('trợ lý AI luôn dùng tọa độ gốc', () => { const { h, cmd, last } = turned30(); h.wcs = true; cmd('L', '0,0', '10,0', ''); near(last<'line'>().b, 10, 0); });
});
