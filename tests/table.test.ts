import { beforeAll, describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { pt } from '../src/core/geom';
import { Entity, InsertS, TextS } from '../src/core/entities';
// @ts-ignore: mã CommonJS của Electron
import { countEntities } from '../electron/dxfcount.cjs';
import { countDxf, readDxf, writeDxf } from '../src/core/dxf';
import { Tab, blank, calcTab, cellAt, covers, fromData, heights, isTab, merge, moveTabGrip, resize, restyleTabs, setCell, stdStyle, tabDef, tabGrips, tabIns, typed, unmerge, updateFields, withTab } from '../src/core/table';
import { FldEnv, HOST, calc, evalTpl, fldOf, fmtDate, fmtNum, formula, num, shiftRefs, toFormula } from '../src/core/field';
import { bring, makeClip, pack, unpack } from '../src/core/clip';

beforeAll(() => { HOST.now = () => new Date(2026, 11, 29, 14, 5, 9); HOST.user = 'an'; });
const env = (d = new Doc()): FldEnv => d.env();
const table = (rows: string[][], title = ''): Tab => calcTab(((t: Tab) => ({ ...t, cells: t.cells.map(r => r.map(c => typed({ ...c, s: '' }, c.s))) }))(fromData({ title, h: 2.5, cols: rows[0].map(() => ({ w: 30, al: 0 as const })), rows })), env());
const S = (t: Tab) => t.cells.map(r => r.map(c => c.s));
const tabs = (d: Doc) => d.list().filter(e => isTab(e)) as (Entity & InsertS)[];

describe('công thức ô', () => {
  it('tổng, trung bình, đếm, ô, phép tính, số kiểu Việt', () => {
    const t = table([['Tên', 'SL', 'KL'], ['a', '2', '1,5'], ['b', '3', '2.25'], ['c', '', '1.000,5'], ['', '=Sum(B2:B4)', '=B2*C2+B3*C3'], ['=Count(B2:B4)', '=Average(B2:B4)', '=(B5+1)^2/-2']]);
    expect(S(t).slice(4)).toEqual([['', '5', '9.75'], ['2', '2.5', '-18']]);
    expect(num('1.000,5')).toBe(1000.5); expect(num('1,234,567')).toBe(1234567); expect(num('M16')).toBeNull();
  });
  it('vòng tròn, chữ thay cho số, ô ngoài bảng cho ####, không treo', () => {
    expect(S(table([['x', 'y'], ['=B2', '=A2'], ['=A1*2', '=Z9'], ['=1/0', '=Sum(']])).slice(1)).toEqual([['####', '####'], ['####', '####'], ['####', '####']]);
  });
  it('sửa một ô thì công thức đi theo; gõ đè công thức thành chữ thường', () => {
    let t = table([['a'], ['1'], ['2'], ['=Sum(A2:A3)']]);
    t = calcTab(setCell(t, 1, 0, typed(t.cells[1][0], '10')), env()); expect(t.cells[3][0].s).toBe('12');
    expect(toFormula(t.cells[3][0].fld!.t)).toBe('=Sum(A2:A3)');
    const c = typed(t.cells[3][0], '99'); expect(c.fld).toBeUndefined(); expect(c.s).toBe('99');
    expect(typed(t.cells[3][0], '=Sum(A2:A3)')).toBe(t.cells[3][0]);
  });
  it('thêm, xóa hàng cột: công thức và ô gộp đi theo', () => {
    let t = table([['a', 'b'], ['1', '2'], ['3', '4'], ['=Sum(A2:A3)', '=A2+B3']]);
    t = calcTab(resize(t, true, 2, 2), env()); expect(t.cells).toHaveLength(6); expect(toFormula(t.cells[5][0].fld!.t)).toBe('=Sum(A2:A5)'); expect(toFormula(t.cells[5][1].fld!.t)).toBe('=A2+B5'); expect(t.cells[5][1].s).toBe('5');
    t = calcTab(resize(t, false, 0, 1), env()); expect(toFormula(t.cells[5][1].fld!.t)).toBe('=Sum(B2:B5)');
    t = calcTab(resize(t, true, 1, -1), env()); expect(toFormula(t.cells[4][1].fld!.t)).toBe('=Sum(B2:B4)'); expect(t.cells[4][1].s).toBe('3'); expect(t.cells[4][2].s).toBe('####');
    expect(shiftRefs(formula('=Sum(A1:A9)'), true, 0, 1)).toContain('Sum(A2:A10)');
    const m = merge(blank(stdStyle(), 4, 4, 20), [2, 1], [4, 2]);
    expect(resize(m, true, 3, 1).cells[2][1].span).toEqual([4, 2]); expect(resize(m, true, 2, -1).cells[2][1].span).toEqual([2, 2]); expect(resize(m, false, 1, -1).cells[2][1].span).toEqual([3, 1]); expect(resize(m, true, 2, -3).cells.flat().some(c => c.span && c.span[0] > 1)).toBe(false);
  });
});

describe('bảng', () => {
  it('gộp nới theo ô đã gộp, bỏ gộp, hàng giãn theo chữ', () => {
    let t = merge(blank(stdStyle(3), 4, 3, 20), [2, 0], [2, 1]);
    t = merge(t, [2, 1], [3, 2]); expect(t.cells[2][0].span).toEqual([2, 3]); expect(covers(t).size).toBe(3 + 5);
    expect(covers(unmerge(t, [3, 2], [3, 2])).size).toBe(3);
    const w = setCell(t, 4, 0, { s: 'một câu dài phải xuống nhiều dòng trong ô hẹp' }); expect(heights(w)[4]).toBeGreaterThan(heights(t)[4] * 2);
  });
  it('kéo mép cột, mép dưới; tìm ô theo điểm khi bảng xoay', () => {
    const e = tabIns(blank(stdStyle(3), 3, 2, 20), pt(100, 50), Math.PI / 2), g = tabGrips(e);
    expect(g).toHaveLength(5); expect(g[1].x).toBeCloseTo(100); expect(g[1].y).toBeCloseTo(70);
    const n = moveTabGrip(e, 1, pt(100, 85)); expect(n.def.tab!.cols.map(w => +w.toFixed(6))).toEqual([35, 20, 20]);
    const H = heights(n.def.tab!).reduce((a, b) => a + b); expect(heights(moveTabGrip(n, 4, pt(100 + 2 * H, 50)).def.tab!).reduce((a, b) => a + b)).toBeCloseTo(2 * H);
    expect(cellAt(n as InsertS & { def: { tab: Tab } }, pt(101, 90))).toEqual([0, 0]); expect(cellAt(n as InsertS & { def: { tab: Tab } }, pt(100 + H - 1, 90))).toEqual([3, 1]);
  });
  it('mọi thứ của ô, kiểu, chiều, góc xoay đi qua DXF', () => {
    const d = new Doc(), st = { ...stdStyle(2.5, 'Bảng kê'), up: true, data: { h: 2.5, al: 4 as const, color: 3, bg: 9, bd: [{}, { off: true }, {}, { color: 1, lw: 50 }, {}, {}] } };
    d.defineBlock({ name: 'BU LONG', base: pt(0, 0), ents: [{ type: 'circle', c: pt(0, 0), r: 5, layer: '0', id: 1 } as Entity] }); d.tabStyles = [stdStyle(), st]; d.tabStyle = st.name;
    let t = blank(st, 4, 5, 25); t = merge(t, [2, 0], [3, 1]);
    t = setCell(t, 2, 0, { s: 'Gộp {ngoặc} \\ gạch\ndòng 2', al: 9, h: 3, color: 1, bg: 2 }); t = setCell(t, 2, 2, { s: 'Đ'.repeat(400), bg: null }); t = setCell(t, 4, 0, { s: 'đứng', rot: Math.PI / 2, bd: { l: { off: true }, t: { color: 5, lw: 35 } } });
    t = setCell(t, 4, 1, { blk: { def: d.block('BU LONG')!, k: 0.5 } }); t = setCell(t, 4, 2, { blk: { def: d.block('BU LONG')!, k: 1, auto: true } });
    d.add(tabIns(t, pt(10, 20), 0.5)); d.add({ ...tabIns(t, pt(500, 20)), sx: 2, sy: 2 }); d.add({ ...tabIns(t, pt(900, 20)), sx: -1, sy: 1 });
    const r = readDxf(writeDxf(d)); expect(r.skipped).toEqual({}); expect(r.converted).toEqual({});
    const [a, b, c] = r.doc.list() as (Entity & InsertS)[]; expect(a.rot).toBeCloseTo(0.5); expect(b.sx).toBe(1); expect(c.def.tab).toBeUndefined(); // bảng lật chỉ giữ được hình
    const x = a.def.tab!; expect(x.style).toMatchObject({ name: 'Bảng kê', up: true, data: { color: 3, bg: 9 } }); expect(x.style.data.bd![1].off).toBe(true); expect(x.style.data.bd![3]).toEqual({ color: 1, lw: 50 });
    expect(S(x)).toEqual(S(t)); expect(x.cells[2][0]).toMatchObject({ span: [2, 2], al: 9, h: 3, color: 1, bg: 2 }); expect(x.cells[2][2].bg).toBeNull(); expect(x.cells[4][0]).toMatchObject({ bd: { l: { off: true }, t: { color: 5, lw: 35 } } });
    expect(x.cells[4][1].blk!.k).toBe(0.5); expect(x.cells[4][2].blk!.auto).toBe(true); expect(x.cells[4][1].blk!.def.name).toBe('BU LONG'); expect(b.def.tab!.cols[0]).toBe(50); expect(b.def.tab!.style.data.h).toBe(5);
    expect(r.doc.tabStyles.map(s => s.name)).toEqual(expect.arrayContaining(['Standard', 'Bảng kê']));
    expect(r.doc.blocks.map(b => b.name).sort()).toEqual(['BANG_1', 'BU LONG']); expect(r.doc.removeBlock('BU LONG')).not.toBeNull(); // khối nằm trong ô không xóa được
    const again = readDxf(writeDxf(r.doc)).doc; expect(S(tabs(again)[0].def.tab!)).toEqual(S(t)); expect(tabs(again)[0].def.ents.length).toBe(a.def.ents.length);
  });
  it('đổi kiểu thì bảng dùng kiểu đó đổi theo, hoàn tác được', () => {
    const d = new Doc(), id = d.add(tabIns(blank(d.tabStyles[0], 2, 2, 30), pt(0, 0))), h0 = heights((d.get(id) as InsertS).def.tab!)[2];
    d.begin(); expect(restyleTabs(d, { ...d.tabStyles[0], data: { h: 9, al: 5 } })).toBe(1); d.commit(); expect(heights((d.get(id) as InsertS).def.tab!)[2]).toBeGreaterThan(h0); d.undo(); expect(heights((d.get(id) as InsertS).def.tab!)[2]).toBe(h0);
  });
});

describe('trường', () => {
  it('định dạng số và ngày theo mã AutoCAD', () => {
    expect([fmtNum(1234.5, '%lu2%pr2%th44'), fmtNum(1500, '%lu2%pr3%ct8[0.001]%ps[,m]'), fmtNum(2.5, '%lu2%pr4%zs8'), fmtNum(0.5, '%lu2%pr1%ds44'), fmtNum(-0.0001, '%lu2%pr2'), fmtNum(3, '%lu4')]).toEqual(['1,234.50', '1.500m', '2.5', '0,5', '0.00', null]);
    expect(fmtDate(HOST.now(), 'dd/MM/yyyy h:mm:ss tt')).toBe('29/12/2026 2:05:09 PM'); expect(fmtDate(HOST.now(), "yyyy 'năm' M")).toBe('2026 năm 12');
  });
  it('theo đối tượng, tên file, người dùng; mã lạ giữ chữ cũ', () => {
    const d = new Doc(); d.path = 'C:\\Ban ve\\Vo.May.dxf'; const id = d.add({ type: 'circle', c: pt(1, 2), r: 10 }), E = env(d), ref = `Object(%<\\_ObjId ${id}>%)`;
    expect(evalTpl(`S = %<\\AcObjProp ${ref}.Area \\f "%lu2%pr1">% mm²`, E)).toBe('S = 314.2 mm²'); expect(evalTpl(`%<\\AcExpr (%<\\AcObjProp ${ref}.Radius \\f "%lu2%pr0">%*2.25) \\f "%lu2%pr2">%`, E)).toBe('22.50');
    expect(evalTpl('%<\\AcVar Filename \\f "%fn2">%|%<\\AcVar Filename \\f "%tc1%fn6">%|%<\\AcVar Login>%', E)).toBe('Vo.May|VO.MAY.DXF|an'); expect(evalTpl('%<\\AcVar PlotScale \\f "%fn2">%', E)).toBeNull(); expect(calc('LISP(1)', E)).toBeNull();
  });
  it('cập nhật khi đối tượng đổi; xóa đối tượng thành ####; sửa tay thì thôi là trường; ngày chỉ đổi khi gọi lệnh', () => {
    const d = new Doc(), id = d.add({ type: 'circle', c: pt(0, 0), r: 1 }), t = `R%<\\AcObjProp Object(%<\\_ObjId ${id}>%).Radius \\f "%lu2%pr1">%`, add = (t: string, v: string) => d.add({ type: 'text', p: pt(0, 0), h: 2, rot: 0, s: v, ha: 0, va: 0, fld: { t, v } });
    const a = add(t, 'R1.0'), day = add('%<\\AcVar Date \\f "yyyy">%', '1999'), s = (i: number) => (d.get(i) as TextS).s; d.replace(id, { type: 'circle', c: pt(0, 0), r: 7 });
    expect(updateFields(d, true)).toEqual({ found: 2, changed: 1 }); expect([s(a), s(day)]).toEqual(['R7.0', '1999']); updateFields(d); expect(s(day)).toBe('2026');
    d.remove([id]); updateFields(d); expect(s(a)).toBe('R####'); d.replace(day, { ...(d.get(day) as TextS), s: 'tay' }); expect(fldOf(d.get(day) as TextS)).toBeUndefined();
  });
  it('trường trong chữ, ô bảng, thuộc tính đi qua DXF với tham chiếu đúng đối tượng', () => {
    const d = new Doc(); d.add({ type: 'line', a: pt(0, 0), b: pt(9, 9) }); const id = d.add({ type: 'circle', c: pt(0, 0), r: 2 }), f = (p: string) => `%<\\AcObjProp Object(%<\\_ObjId ${id}>%).${p} \\f "%lu2%pr1">%`;
    d.add({ type: 'text', p: pt(0, 0), h: 2, rot: 0, s: 'Đường kính 4.0\\mm', ha: 0, va: 3, fld: { t: `Đường kính ${f('Diameter')}\\mm`, v: 'Đường kính 4.0\\mm' } }); d.add({ type: 'text', p: pt(0, 5), h: 2, rot: 0, s: 'mất', ha: 0, va: 0, fld: { t: f('Radius').replace(`${id}>`, '999>'), v: 'mất' } });
    let t = table([['a', 'b'], ['1', '2'], ['x', '=A2+B2']]); t = calcTab(setCell(t, 2, 0, { s: '', fld: { t: f('Radius'), v: '' } }), env(d)); d.add(tabIns(t, pt(50, 0)));
    d.defineBlock({ name: 'NHAN', base: pt(0, 0), ents: [{ type: 'text', p: pt(0, 0), h: 2, rot: 0, s: 'x', ha: 0, va: 0, tag: 'N', layer: '0', id: 1 } as Entity] }); d.add({ type: 'insert', def: d.block('NHAN')!, p: pt(5, 5), sx: 1, sy: 1, rot: 0, att: [{ type: 'text', p: pt(5, 5), h: 2, rot: 0, s: '2.0', ha: 0, va: 0, tag: 'N', layer: '0', fld: { t: f('Radius'), v: '2.0' } }] });
    const r = readDxf(writeDxf(d)); expect(r.converted).toEqual({}); const l = r.doc.list(), c = l.find(e => e.type === 'circle')!; r.doc.replace(c.id, { type: 'circle', c: pt(0, 0), r: 3 }); updateFields(r.doc);
    const m = r.doc.list(); expect((m[2] as TextS).s).toBe('Đường kính 6.0\\mm'); expect(m[3]).toMatchObject({ s: '####', fld: { t: expect.stringContaining('_ObjId 0>') } }); // nguồn đã xóa: giữ trường, báo #### expect(S((m[4] as InsertS).def.tab!)[2]).toEqual(['3.0', '3']); expect((m[5] as InsertS).att![0].s).toBe('3.0'); expect(l[2].type).toBe('text');
  });
  it('dán sang bản vẽ khác: đi cùng đối tượng thì nối lại, đi một mình thì thành chữ', () => {
    const d = new Doc(), id = d.add({ type: 'circle', c: pt(0, 0), r: 2 }), t = `%<\\AcObjProp Object(%<\\_ObjId ${id}>%).Radius \\f "%lu2%pr1">%`; d.add({ type: 'text', p: pt(0, 0), h: 2, rot: 0, s: '2.0', ha: 0, va: 0, fld: { t, v: '2.0' } });
    const back = (es: Entity[]) => unpack(pack(d, es, pt(0, 0), 'k'))!.clip.es.at(-1) as TextS; expect(back(d.list()).fld?.t).toContain('AcObjProp'); expect(back(d.list().slice(1)).fld).toBeUndefined(); expect(back(d.list().slice(1)).s).toBe('2.0'); expect(bring(new Doc(), makeClip(d, d.list(), pt(0, 0)))).toHaveLength(2);
  });
  it('tên lấy từ xref được đổi như BIND, nếu không AutoCAD từ chối cả file', () => {
    const d = new Doc(); d.ltypes['NEN|DASHED'] = [1, -1]; d.addLayer({ ...d.layers[0], name: 'NEN|TUONG', ltype: 'NEN|DASHED' }); d.add({ type: 'line', a: pt(0, 0), b: pt(1, 1) }, { layer: 'NEN|TUONG' });
    const s = writeDxf(d); expect(s).not.toContain('NEN|'); expect(readDxf(s).doc.list()[0].layer).toBe('NEN$0$TUONG');
  });
  it('đếm đối tượng trong DXF khớp với bản vẽ, kể cả layout, khối, đa tuyến, thuộc tính', () => {
    const d = new Doc(); d.add({ type: 'line', a: pt(0, 0), b: pt(1, 1) }); d.add(tabIns(blank(stdStyle(), 2, 2, 20), pt(0, 0))); d.defineBlock({ name: 'K', base: pt(0, 0), ents: [{ type: 'line', a: pt(0, 0), b: pt(1, 0), layer: '0', id: 1 } as Entity] }); d.add({ type: 'insert', def: d.block('K')!, p: pt(5, 5), sx: 1, sy: 1, rot: 0 });
    d.go(d.layouts[0].id); d.add({ type: 'circle', c: pt(5, 5), r: 1 }); d.go(0); expect(countEntities(writeDxf(d))).toBe(4); expect(countEntities(writeDxf(d))).toBe(countDxf(d));
  });
  it('bản vẽ không có bảng, trường thì không thêm gì', () => { const d = new Doc(); d.add({ type: 'line', a: pt(0, 0), b: pt(1, 1) }); const s = writeDxf(d); expect(s).toContain('AC1018'); expect(s).not.toMatch(/TABLESTYLE|FIELDLIST/); });
  it('định nghĩa hình của bảng không đổi khi dựng lại', () => { const t = table([['a', 'b'], ['1', '=A2']], 'T'); expect(withTab(tabIns(t, pt(0, 0)), t).def).toEqual(tabDef(t)); });
  it('bảng do AutoCAD vẽ: chữ trong ô ngắt dòng theo bề rộng, mã cỡ chữ \\H được áp dụng, nội dung ô không đổi', () => {
    const d = new Doc(); let t = blank(stdStyle(2), 1, 1, 20); t = setCell(t, 2, 0, { s: 'một hai ba bốn năm sáu' }); d.add(tabIns(t, pt(0, 0)));
    const s = writeDxf(d).replace(/\r\n/g, '\n'), body = /0\nMTEXT\n[\s\S]*?\n(?=0\n[A-Z])/.exec(s)![0], r = readDxf(s.replace(body, body.replace(/\n41\n.*(?=\n)/, '').replace(/\n1\nm.*\n/, '\n41\n17.0\n1\n{\\H0.5x;mot hai ba bon nam sau bay tam chin muoi mot hai ba bon}\n'))), e = r.doc.list()[0] as InsertS, x = e.def.ents.find(e => e.type === 'text') as TextS;
    expect(x.h).toBe(1); expect(x.s.split('\n').length).toBeGreaterThan(1); expect(e.def.tab!.cells[2][0].s).toBe('một hai ba bốn năm sáu');
  });
});
