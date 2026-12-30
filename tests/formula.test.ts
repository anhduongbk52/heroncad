import { describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { pt } from '../src/core/geom';
import { DimS, Entity, InsertS } from '../src/core/entities';
import { readDxf, writeDxf } from '../src/core/dxf';
import { Tab, blank, calcTab, resize, setCell, stdStyle, tabIns, updateFields } from '../src/core/table';
import { calc, evalTpl, fmtNum, formula, shiftRefs, toFormula } from '../src/core/field';

/** Bảng số bịa; ô bắt đầu bằng = là công thức, kèm chữ đang hiện sau dấu |. */
const mk = (rows: string[][], fmt = ''): Tab => {
  let t: Tab = { ...blank(stdStyle(), rows[0].length, 1, 30), noTitle: true, noHead: true }; t = { ...t, rows: rows.map(() => 10), cells: rows.map(r => r.map(() => ({ s: '' }))) };
  rows.forEach((r, i) => r.forEach((s, j) => { const [f, v = ''] = s.split('|'); t = setCell(t, i, j, f[0] === '=' ? { s: v, fld: { t: fmt ? formula(f, fmt) : `%<\\AcExpr (${f.slice(1)})>%`, v } } : { s }); })); return t;
};
const S = (d: Doc, id: number) => (d.get(id) as InsertS).def.tab!.cells.map(r => r.map(c => c.s));
const other = (id: number) => `Table(%<\\_ObjId ${id}>%)`;

describe('công thức của AutoCAD', () => {
  it('địa chỉ có dấu $, vùng có dấu $; dời hàng vẫn giữ $', () => {
    const d = new Doc(), id = d.add(tabIns(mk([['2', '3'], ['4', '5'], ['=sum($A$1:B2)', '=$A1*B$2']]), pt(0, 0))); updateFields(d, true); expect(S(d, id)[2]).toEqual(['14', '10']);
    const t = resize((d.get(id) as InsertS).def.tab!, true, 1, 1); expect(t.cells[3].map(c => toFormula(c.fld!.t))).toEqual(['=sum($A$1:B3)', '=$A1*B$3']);
  });
  it('dời hàng không đụng ô của bảng khác và mã định dạng lồng bên trong', () => {
    const t = `%<\\AcExpr (${other(7)}.$A$5+A5+${other(7)}.B2:B9+%<\\AcObjProp Object(%<\\_ObjId 3>%).Area \\f "%lu2%pr4">%)>%`;
    expect(shiftRefs(t, true, 0, 2)).toBe(t.replace('+A5', '+A7'));
  });
  it('tham chiếu ô và vùng của bảng khác, theo giá trị mới và số chưa làm tròn; vòng giữa hai bảng giữ chữ cũ', () => {
    const d = new Doc(), a = d.add(tabIns(mk([['7', '=A1/3|cũ']], '%lu2%pr1'), pt(0, 0)));
    const b = d.add(tabIns(mk([[`=${other(a)}.B1*3`, `=Sum(${other(a)}.$A$1:$B$1)`, `=${other(a)}.A1-30`]], '%lu2%pr2'), pt(200, 0)));
    const t0 = (d.get(a) as InsertS).def.tab!; updateFields(d, true); expect(S(d, a)).toEqual([['7', '2.3']]); expect(S(d, b)).toEqual([['7.00', '9.33', '-23.00']]);
    d.replace(a, tabIns(setCell(t0, 0, 1, { s: '55', fld: { t: `%<\\AcExpr (${other(b)}.A1)>%`, v: '55' } }), pt(0, 0))); updateFields(d, true); expect(S(d, a)[0][1]).toBe('55'); expect(S(d, b)[0][0]).toBe('7.00');
    updateFields(d); expect([S(d, a)[0][1], S(d, b)[0][0]]).toEqual(['####', '####']);
  });
  it('mã không hiểu thì giữ chữ, kể cả các ô trỏ tới nó; tính ngầm không thay số bằng ####', () => {
    const rows = [['=LA_GI(3)|12', '=A1+1|13', '=5 @ 2|7', `=${other(999)}.A1|8`, '=1/0|9', '=Z99|10', '=%<\\AcObjProp Object(%<\\_ObjId 999>%).Area>%|11', '=A2|x']];
    const d = new Doc(), id = d.add(tabIns(mk(rows), pt(0, 0))); updateFields(d, true); expect(S(d, id)[0]).toEqual(['12', '13', '7', '8', '9', '10', '11', 'x']);
    updateFields(d); expect(S(d, id)[0]).toEqual(['12', '13', '7', '8', '####', '####', '####', '####']); // gọi lệnh UPDATEFIELD: chỉ công thức chắc chắn sai
    expect(calc('A1 ? 2', d.env())).toBeNull(); expect(calc('Table(3).A1', d.env())).toBeNull();
  });
  it('không có định dạng: số nguyên hiện trơn, có phép chia hoặc số lẻ thì 6 số lẻ', () => {
    const d = new Doc(), id = d.add(tabIns(mk([['12', '2.5', '=A1*2', '=A1/4', '=A1+B1', '=round(B1)+1', '=C1+1', '=Average(A1:A1)', '=D1*2']]), pt(0, 0))); updateFields(d, true);
    expect(S(d, id)[0].slice(2)).toEqual(['24', '3.000000', '14.500000', '4', '25', '12.000000', '6.000000']);
  });
  it('hai bảng trỏ nhau đi qua DXF, tính lại vẫn đúng; định dạng ghi ở giá trị trường được dùng thay \\f', () => {
    const d = new Doc(), a = d.add(tabIns(mk([['330', '12']]), pt(0, 0))); d.add(tabIns(mk([[`=${other(a)}.$A$1-30|300`, `=${other(a)}.A1/2|165.000000`]]), pt(200, 0)));
    const s = writeDxf(d), r = readDxf(s); expect(r.converted).toEqual({}); updateFields(r.doc, true); expect(S(r.doc, r.doc.list()[1].id)).toEqual([['300', '165.000000']]);
    const q = readDxf(s.replace(/(ACFD_FIELD_VALUE\r?\n(?:.*\r?\n)*? *300\r?\n)(?=\r?\n)/g, (m, k) => (/AcExpr/.test(m) ? m : k + '%lu2%pr1'))).doc; updateFields(q, true); expect(S(q, q.list()[1].id)).toEqual([['300.0', '165.0']]);
    r.doc.replace(r.doc.list()[0].id, tabIns(mk([['400', '12']]), pt(0, 0))); updateFields(r.doc, true); expect(S(r.doc, r.doc.list()[1].id)[0][0]).toBe('370');
  });
  it('ô không ghi chữ mà hình bảng có chữ thì lấy chữ trong hình', () => {
    const t = mk([['1', '=LA_GI(1)|45,5'], ['=LA_GI(2)|67', '8']]), e = tabIns(t, pt(5, 5)), d = new Doc(), empty = { ...t, cells: t.cells.map(r => r.map(c => (c.fld ? { ...c, s: '', fld: { ...c.fld, v: '' } } : c))) };
    const id = d.add({ ...e, def: { ...e.def, tab: empty, asis: true } }); expect(S(d, id)).toEqual([['1', ''], ['', '8']]);
    const r = readDxf(writeDxf(d)).doc; updateFields(r, true); expect(S(r, r.list()[0].id)).toEqual([['1', '45,5'], ['67', '8']]); expect(updateFields(r).found).toBe(2);
    const lech = { ...e, def: { ...e.def, tab: { ...empty, cells: empty.cells.map(l => l.map(c => (c.s ? { s: c.s + '9' } : c))) }, asis: true } }, q = new Doc(); q.add(lech); expect(S(readDxf(writeDxf(q)).doc, 1)).toEqual([['19', ''], ['', '89']]); // hình không phải của bảng này
  });
  it('trường trong chữ kích thước giữ qua DXF, tính lại được, sửa tay thì thôi là trường', () => {
    const d = new Doc(), a = d.add(tabIns(mk([['120', '4']]), pt(0, 0))), dim: DimS = { type: 'dim', kind: 'linear', p1: pt(0, 100), p2: pt(50, 100), p3: pt(25, 120), rot: 0, h: 2.5, dec: 2, text: 'L=120', fld: { t: `L=%<\\AcExpr (${other(a)}.A1)>%`, v: 'L=120' } }; d.add(dim);
    const s = writeDxf(d), r = readDxf(s); expect(r.converted).toEqual({}); const [t, e] = r.doc.list() as [Entity, DimS & Entity]; expect(e.fld?.v).toBe('L=120');
    r.doc.replace(t.id, tabIns(mk([['95', '4']]), pt(0, 0))); updateFields(r.doc, true); expect((r.doc.get(e.id) as DimS).text).toBe('L=95');
    r.doc.replace(e.id, { ...(r.doc.get(e.id) as DimS), text: 'tay' }); updateFields(r.doc, true); expect((r.doc.get(e.id) as DimS).text).toBe('tay'); expect(writeDxf(r.doc)).not.toContain('\\AcExpr');
  });
  it('số đúng giữa làm tròn lên; viết hoa chữ đầu không hạ các chữ khác', () => {
    expect([fmtNum(235.35, '%lu2%pr1'), fmtNum(1.005, '%lu2%pr2'), fmtNum(-2.675, '%lu2%pr2'), fmtNum(235.3499, '%lu2%pr1'), fmtNum(7, '%lu2%pr0')]).toEqual(['235.4', '1.01', '-2.68', '235.3', '7']);
    const d = new Doc(), id = d.add({ type: 'text', p: pt(0, 0), h: 2, rot: 0, s: 'mẫu AB-cd', ha: 0, va: 0 }), t = (k: number) => evalTpl(`%<\\AcObjProp Object(%<\\_ObjId ${id}>%).TextString \\f "%tc${k}">%`, d.env()); expect([t(1), t(2), t(3), t(4)]).toEqual(['MẪU AB-CD', 'mẫu ab-cd', 'Mẫu AB-cd', 'Mẫu AB-Cd']);
  });
  it('chuỗi công thức dài không làm hỏng số', () => {
    const n = 3000, t = mk([['1'], ...Array.from({ length: n }, (_, i) => [`=A${i + 1}+1|${i + 2}`])]), c = calcTab(t, new Doc().env(), true); expect(c.cells[n][0].s).toBe(String(n + 1)); expect(c.cells.some(r => r[0].s === '####')).toBe(false);
  });
});
