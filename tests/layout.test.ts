import { describe, expect, it } from 'vitest';
import { COMMANDS } from '../src/core/commands';
import { makeClip, pasteCmd } from '../src/core/clip';
import { Doc, mkLayer } from '../src/core/doc';
import { countDxf, readDxf, writeDxf } from '../src/core/dxf';
import { DimS, dimValue } from '../src/core/entities';
import { pt } from '../src/core/geom';
import { CORE } from '../src/core/mcp';
import { plotHtml, plotLayout } from '../src/core/plot';
import { Runner } from '../src/core/runner';
import { ViewportS, mapVp, moveVpGrip, toModel, toPaper } from '../src/core/vport';

function rig() {
  const h = new Runner(new Doc()), errs: string[] = []; h.register(COMMANDS); h.log = (s, e) => { if (e) errs.push(s); };
  const T = (...s: string[]) => s.forEach(x => h.submit(x));
  T('REC', '0,0', '2000,1000');
  return { h, d: h.doc, T, errs, vps: () => h.doc.viewports() };
}
describe('layout', () => {
  it('mở layout lần đầu có sẵn một khung nhìn tỷ lệ chuẩn thấy trọn hình', () => {
    const { h, d, T, vps } = rig();
    T('LAYOUT', 'S', 'layout1');
    expect(d.layout?.name).toBe('Layout1'); expect(vps()).toHaveLength(1); expect(vps()[0]).toMatchObject({ k: 0.1, vc: { x: 1000, y: 500 }, c: { x: 210, y: 148.5 } });
    d.remove(vps()[0].id); h.go(0); h.go(1); expect(vps()).toHaveLength(0); // chỉ tạo một lần
  });
  it('giấy và mô hình là hai không gian riêng', () => {
    const { h, d, T, vps } = rig();
    h.go(1); T('L', '0,0', '10,0', ''); expect(d.list().map(e => e.type)).toEqual(['viewport', 'line']); expect(d.list(0)).toHaveLength(1); expect(d.every()).toHaveLength(3);
    T('MS'); expect(d.vp).toBe(vps()[0].id); expect(d.space).toBe(0); T('C', '500,500', '50'); T('PS'); expect(d.list(0).map(e => e.type)).toEqual(['poly', 'circle']); expect(d.space).toBe(1);
    h.sel = new Set(d.list().map(e => e.id)); T('M', '0,0', '5,5'); expect(d.list(1)).toHaveLength(2); expect(vps()[0].c).toEqual(pt(215, 153.5));
    d.undo(); d.undo(); expect(d.list(0)).toHaveLength(1);
    expect(d.near({ x0: 0, y0: 0, x1: 1, y1: 1 }, 1).map(e => e.type)).toEqual(['line']); expect(d.near({ x0: 0, y0: 0, x1: 1, y1: 1 }, 1, 0).map(e => e.type)).toEqual(['poly']);
  });
  it('MVIEW: khung chữ nhật, nhiều khung, đa giác, từ đường tròn, khóa và tắt', () => {
    const { h, d, T, errs, vps } = rig();
    h.go(1); d.remove(d.list().map(e => e.id));
    T('MV', '10,10', '110,60'); expect(vps()[0]).toMatchObject({ w: 100, h: 50, k: 0.04 });
    T('MV', '2', 'H', '200,10', '300,110'); expect(vps().slice(1).map(v => [v.c.y, v.h])).toEqual([[85, 50], [35, 50]]);
    T('MV', '4', 'F'); expect(vps()).toHaveLength(7);
    T('MV', 'P', '0,0', '50,0', '25,40', ''); expect(vps()[7].clip).toHaveLength(3);
    T('C', '300,200', '40'); const c = d.list().at(-1)!; T('MV', 'O'); h.pick(c.id, pt(340, 200)); expect(vps()[8]).toMatchObject({ w: 80, h: 80 }); expect(d.get(c.id)).toBeUndefined();
    h.sel = new Set([vps()[0].id]); T('MV', 'L', 'ON'); expect(vps()[0].lock).toBe(true); h.sel = new Set([vps()[0].id]); T('VPSCALE', '1:10'); expect(vps()[0].k).toBe(0.04); expect(errs.splice(0)).toHaveLength(1);
    const again = () => { h.sel = new Set([vps()[0].id]); }; again(); T('MV', 'OFF'); expect(vps()[0].off).toBe(true); again(); T('MV', 'L', 'OFF'); again(); T('VPSCALE', '1:10'); expect(vps()[0].k).toBe(0.1);
    h.go(0); T('MV'); expect(errs).toHaveLength(1);
  });
  it('kích thước trên giấy ghi số đo thật của hình trong khung', () => {
    const { h, d, T } = rig();
    h.go(1); const v = d.viewports()[0], a = toPaper(v, pt(0, 0)), b = toPaper(v, pt(2000, 0));
    T('DLI', `${a.x},${a.y}`, `${b.x},${b.y}`, `${a.x},${a.y - 10}`); const e = d.list().at(-1) as unknown as DimS; expect(dimValue(e)).toBeCloseTo(2000, 6);
    const r = readDxf(writeDxf(d)).doc; expect(dimValue(r.list(1).find(e => e.type === 'dim') as unknown as DimS)).toBeCloseTo(2000, 6);
  });
  it('ZOOM XP, VPLAYER, CHSPACE', () => {
    const { h, d, T, vps } = rig();
    h.go(1); T('MS'); T('Z', '1/50XP'); expect(vps()[0].k).toBe(0.02);
    d.addLayer(mkLayer('An')); T('VPL', 'F', 'an'); expect(vps()[0].frz).toEqual(['An']); d.updateLayer('An', { name: 'Moi' }); expect(vps()[0].frz).toEqual(['Moi']); T('VPL', 'T', '*'); expect(vps()[0].frz).toBeUndefined();
    T('PS', 'C', '210,148.5', '10'); h.sel = new Set([d.list().at(-1)!.id]); T('CHS'); const c = d.list(0).at(-1)!; expect(c.type === 'circle' && c.r).toBeCloseTo(500, 6); expect(c.type === 'circle' && c.c.x).toBeCloseTo(1000, 6); expect(d.list(1)).toHaveLength(1);
  });
  it('thu phóng liên tiếp trong khung nhìn là một bước hoàn tác', () => {
    const { h, d, vps } = rig(); h.go(1); d.settle(); const v = vps()[0];
    for (const k of [0.2, 0.3, 0.4]) d.look(v.id, { ...vps()[0], k }); expect(d.dirty).toBe(true); d.undo(); expect(vps()[0].k).toBe(0.1); expect(d.dirty).toBe(false); d.redo(); expect(vps()[0].k).toBe(0.4);
  });
  it('sao chép, đổi tên, xóa layout; hoàn tác khi đang mở layout vừa tạo', () => {
    const { h, d, T, errs } = rig(); h.go(1);
    T('LAYOUT', 'C', 'Layout1', 'Bản 2'); expect(d.layout?.name).toBe('Bản 2'); expect(d.viewports()).toHaveLength(1);
    T('LAYOUT', 'R', 'Bản 2', 'layout1'); expect(errs).toHaveLength(1); d.undo(); expect(d.tab).toBe(0); expect(d.layouts).toHaveLength(1);
    d.redo(); T('LAYOUT', 'D', 'Bản 2'); expect(d.every()).toHaveLength(2); d.removeLayout(1); expect(d.layouts.map(l => l.name)).toEqual(['Layout1']); expect(d.layouts[0].fresh).toBe(true);
  });
  it('hình học khung nhìn', () => {
    const e: ViewportS = { type: 'viewport', c: pt(100, 100), w: 80, h: 40, vc: pt(5, 6), k: 2 }, p = pt(110, 95), near = (a: { x: number; y: number }, b: { x: number; y: number }) => { expect(a.x).toBeCloseTo(b.x, 9); expect(a.y).toBeCloseTo(b.y, 9); };
    near(toModel(e, p), pt(10, 3.5)); const t = { ...e, tw: 0.7 }; near(toPaper(t, toModel(t, p)), p);
    const g = moveVpGrip(e, 2, pt(160, 140)); expect([g.w, g.h]).toEqual([100, 60]); near(toModel(g, p), toModel(e, p)); // đổi khung thì hình đứng yên
    const r = mapVp(e, pt(0, 0), 2, Math.PI / 2, false); expect([r.w, r.h, r.k]).toEqual([80, 160, 4]); near(toPaper(r, pt(6, 6)), pt(0, 4));
  });
  it('dán khung nhìn chỉ được trên giấy; khối không chứa khung nhìn', () => {
    const { h, d, T, errs } = rig(); h.go(1); const es = d.list(), c = makeClip(d, es, pt(0, 0)); h.go(0); h.exec(COMMANDS[0], pasteCmd(h, c, 'orig')); expect(d.list(0)).toHaveLength(1);
    h.go(1); h.sel = new Set(es.map(e => e.id)); T('B', 'x'); expect(errs).toHaveLength(1);
  });
});
describe('layout trong DXF và bản in', () => {
  const full = () => {
    const x = rig(), { h, d, T } = x; d.addLayer(mkLayer('An', 3)); h.go(1);
    T('LAYOUT', 'N', 'Chi tiết'); d.remove(d.list().map(e => e.id)); T('MV', '10,10', '150,100'); const v = [...h.sel]; T('VPL', 'F', 'An'); h.sel = new Set(v); T('MV', 'L', 'ON'); h.sel.clear(); T('MV', 'P', '200,10', '300,10', '250,90', ''); h.sel.clear(); T('MV', '10,150', '90,190'); T('MV', 'OFF'); h.sel.clear(); T('T', '20,280', '5', '0', 'Ghi chú', '');
    d.updateLayout(d.tab, { w: 594, h: 420 }); return x;
  };
  it('ghi rồi đọc lại giữ nguyên mọi layout', () => {
    const { d } = full(), { doc: r, skipped, converted } = readDxf(writeDxf(d)), bare = (x: Doc, i: number) => x.list(i && x.layouts[i - 1].id).map(({ id: _, sp, ...e }) => e);
    expect([skipped, converted]).toEqual([{}, {}]); expect(r.layouts.map(l => [l.name, l.w, l.h, l.u, l.o])).toEqual([['Layout1', 420, 297, 1, pt(0, 0)], ['Chi tiết', 594, 420, 1, pt(0, 0)]]);
    expect(r.layout?.name).toBe('Chi tiết'); for (const i of [0, 1, 2]) expect(bare(r, i).map(e => ({ ...e, st: undefined }))).toMatchObject(bare(d, i).map(e => ({ ...e, st: undefined })));
    expect(countDxf(d)).toBe(3); const again = readDxf(writeDxf(r)).doc; expect(again.every()).toHaveLength(r.every().length); expect(again.viewports(again.layouts[1].id)[0]).toMatchObject({ lock: true, frz: ['An'] });
  });
  it('bản vẽ chưa dùng layout thì file không có gì thêm', () => { const { d } = rig(), s = writeDxf(d); expect(s).not.toContain('AcDbLayout'); expect(readDxf(s).doc.layouts[0].fresh).toBe(true); });
  it('in đúng khổ giấy, hình cắt theo khung và theo tỷ lệ khung', () => {
    const { d, h } = full(), p = plotLayout(d, d.layouts[1], true); expect([p.w, p.h]).toEqual([594, 420]);
    expect(p.svg.match(/<clipPath id="v/g)).toHaveLength(2); expect(p.svg).toContain('Ghi chú'); // khung tắt không có hình
    const one = plotLayout(d, d.layouts[0], true).svg; expect(one).toContain('M110 198.5L310 198.5L310 98.5L110 98.5L110 198.5'); // 2000 × 1000 ở 1:10
    expect(plotHtml(d.layouts.map(l => plotLayout(d, l, true)), 't')).toContain('@page p1{size:594mm 420mm'); h.go(0); expect(plotLayout(d, d.layouts[1], true).svg).toBe(p.svg);
  });
  it('MCP cho biết layout', () => { const { d } = full(), i = CORE.heroncad_info.run({ doc: d, mem: undefined as never }, {}) as any; expect(i.space).toBe('Chi tiết'); expect(i.layouts[1].viewports).toHaveLength(3); });
});
