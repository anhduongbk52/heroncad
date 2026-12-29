import { expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { Entity, InsertS, Shape, bbox } from '../src/core/entities';
import { pt } from '../src/core/geom';
import { rect } from '../src/core/ask';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { FrameOpts, fitFrame, frameCmd, frameDef, frameOf, framesIn, valuesOf } from '../src/core/frame';
import { PAPERS, plot } from '../src/core/plot';
import { readDxf, writeDxf } from '../src/core/dxf';

const cmd = { name: 'KHUNGTEN', aliases: [], label: '', group: '' };
const run = (w = 3000, ht = 1500) => { const h = new Runner(new Doc()), errs: string[] = []; h.log = (s, e) => { if (e) errs.push(s); }; h.doc.add(rect(pt(1000, 500), pt(1000 + w, 500 + ht)));
  return Object.assign(h, { errs, go: (o: Partial<FrameOpts>) => h.exec(cmd, frameCmd(h, { paper: 'A3', landscape: true, scale: null, pick: false, vals: { TEN_BAN_VE: 'Vỏ máy biến áp', SO_BAN_VE: 'MBA-01' }, ...o })) }); };

it('mọi khổ: khung nằm đúng lề, khung tên rộng 180 nằm trong khung', () => {
  for (const p of Object.keys(PAPERS)) for (const l of [true, false]) { const d = frameDef(p, l), [a, b] = PAPERS[p], w = l ? b : a, h = l ? a : b, B = d.ents.map(e => bbox(e as Shape)); expect(B.every(q => q.x0 >= -1e-9 && q.y0 >= -1e-9 && q.x1 <= w + 1e-9 && q.y1 <= h + 1e-9)).toBe(true); expect(B[1]).toEqual({ x0: 20, y0: 10, x1: w - 10, y1: h - 10 }); }
});
it('tự chọn tỷ lệ chuẩn và bao trọn bản vẽ, không đè khung tên', () => {
  for (const [p, l] of [['A3', true], ['A4', false], ['A4', true], ['A1', true]] as const) {
    const h = run(); h.go({ paper: p, landscape: l }); const [{ e, f }] = framesIn(h.doc), c = { x0: 1000, y0: 500, x1: 4000, y1: 2000 }, tbx = f.box.x1 - 190 * f.k, tby = f.box.y0 + 59 * f.k;
    expect(h.errs).toEqual([]); expect(c.x0).toBeGreaterThan(f.box.x0 + 20 * f.k); expect(c.x1).toBeLessThan(f.box.x1 - 10 * f.k); expect(c.y0).toBeGreaterThan(f.box.y0 + 10 * f.k); expect(c.y1).toBeLessThan(f.box.y1 - 10 * f.k); expect(c.y0 > tby || c.x1 < tbx).toBe(true);
    expect(valuesOf(e)).toMatchObject({ TEN_BAN_VE: 'Vỏ máy biến áp', TY_LE: f.scale, KHO_GIAY: p });
  }
  const h = run(); h.go({ paper: 'A3' }); expect(framesIn(h.doc)[0].f.scale).toBe('1:10'); expect(fitFrame(run(5e6, 5e6).doc, 'A4', false, null).fits).toBe(false);
});
it('sửa nội dung, đổi khổ và hoàn tác', () => {
  const h = run(); h.go({ scale: 0.1 }); const [{ e, f }] = framesIn(h.doc);
  h.go({ scale: 0.1, edit: e.id, vals: { ...valuesOf(e), TEN_BAN_VE: 'Tên rất dài '.repeat(12) } }); let n = framesIn(h.doc); expect(n).toHaveLength(1); expect(n[0].f.box).toEqual(f.box); expect(n[0].e.att!.find(a => a.tag === 'TEN_BAN_VE')!.wf).toBeLessThan(1); expect(valuesOf(n[0].e).SO_BAN_VE).toBe('MBA-01');
  h.go({ paper: 'A2', edit: e.id, vals: valuesOf(n[0].e) }); n = framesIn(h.doc); expect(n[0].f.paper).toBe('A2'); expect(h.doc.blocks.map(b => b.name)).toEqual(['KHUNG A2 NGANG']);
  h.undo(); h.undo(); h.undo(); expect(h.doc.list()).toHaveLength(1); expect(h.doc.layers).toHaveLength(1);
});
it('DXF và in theo khung', () => {
  const h = run(); h.go({ vals: { TEN_BAN_VE: 'Vỏ máy biến áp', TEN_BAN_VE_2: '63 MVA', SO_BAN_VE: 'MBA-01', CONG_TY: 'Công ty A', THIET_KE: 'Nguyễn Văn A', TO_SO: '1/3' } }); h.go({ paper: 'A4', landscape: false, scale: 0.05 });
  const t = writeDxf(h.doc); if (process.env.FRAME) writeFileSync(process.env.FRAME, t); const r = readDxf(t); expect(r.skipped).toEqual({}); const fs = framesIn(r.doc); expect(fs.map(x => x.f.scale)).toEqual(['1:10', '1:20']); expect(valuesOf(fs[0].e)).toEqual(valuesOf(framesIn(h.doc)[0].e)); expect(r.doc.layer('KHUNG_GIAY').noPlot).toBe(true); expect(r.doc.layer('KHUNG_TEN').lw).toBe(70);
  const f = fs[0].f, p = plot(r.doc, { paper: f.paper, landscape: f.landscape, margin: 0, window: f.box, scale: 1 / f.k, mono: true })!; expect(p.clipped).toBe(false); expect([p.w, p.h]).toEqual([420, 297]); expect(p.svg).toContain('Vỏ máy biến áp'); expect(p.svg).toMatch(/M20 287L410 287L410 10L20 10/);
  expect(frameOf({ ...(fs[0].e as Entity & InsertS), rot: 1 } as Shape)).toBeNull();
});
