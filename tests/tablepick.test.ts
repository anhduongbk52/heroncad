import { describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { pt } from '../src/core/geom';
import { DimS, InsertS, TextS } from '../src/core/entities';
import { expand } from '../src/core/blocks';
import { readDxf, writeDxf } from '../src/core/dxf';
import { fldMarks, fldParts, tabShown } from '../src/core/fldmark';
import { fldOf, fmtOf, formula, refText, shiftRefs, toFormula } from '../src/core/field';
import { Tab, blank, calcTab, cellAt, cellBox, circleIn, merge, resize, setCell, shiftOthers, stdStyle, tabIns, tableCmd, typed, updateFields } from '../src/core/table';
import { insertMat } from '../src/core/blocks';
import { apply } from '../src/core/ops';
import { build } from '../src/core/mesh';
import { Runner } from '../src/core/runner';
import { pickCells } from '../src/core/tabpick';

const mk = (rows: string[][]): Tab => {
  let t: Tab = { ...blank(stdStyle(), rows[0].length, 1, 30), noTitle: true, noHead: true }; t = { ...t, rows: rows.map(() => 10), cells: rows.map(r => r.map(() => ({ s: '' }))) };
  rows.forEach((r, i) => r.forEach((s, j) => { t = { ...t, cells: t.cells.map((l, a) => l.map((c, b) => (a === i && b === j ? typed(c, s) : c))) }; })); return t;
};
type T = InsertS & { def: InsertS['def'] & { tab: Tab } };
const tab = (d: Doc, id: number) => (d.get(id) as T).def.tab, S = (d: Doc, id: number) => tab(d, id).cells.map(r => r.map(c => c.s)), F = (d: Doc, id: number, i: number, j: number) => toFormula(tab(d, id).cells[i][j].fld!.t);
const far = (id: number, a: string) => `Table(%<\\_ObjId ${id}>%).${a}`;
/** Tâm của ô trên bản vẽ. */
const mid = (d: Doc, id: number, i: number, j: number) => { const e = d.get(id) as T, [a, , b] = cellBox(e.def, [i, j]); return apply(insertMat(e), pt((a.x + b.x) / 2, (a.y + b.y) / 2)); };

describe('nền xám dưới chữ của trường', () => {
  const text = (s: string, t: string): TextS => ({ type: 'text', p: pt(0, 0), h: 5, rot: 0, s, ha: 0, va: 0, fld: { t, v: s } });
  it('chỉ phần do trường sinh ra, chữ thường xen giữa không tô', () => {
    const t = text('Tổng: 12.50 kg', 'Tổng: %<\\AcExpr (5*2.5) \\f "%lu2%pr2">% kg'), m = fldMarks(t, t.fld!); expect(fldParts(t.fld!)).toEqual([[5, 10]]); expect(m).toHaveLength(1);
    const all = text('12.50', '%<\\AcExpr (5*2.5) \\f "%lu2%pr2">%'), a = fldMarks(all, all.fld!); expect(m[0].x1 - m[0].x0).toBeCloseTo(a[0].x1 - a[0].x0, 0); expect(m[0].x0).toBeGreaterThan(5); expect(a[0].x0).toBeCloseTo(0, 6);
  });
  it('nhiều dòng thì mỗi dòng một khung; chữ khác giá trị trường thì lấy cả khối', () => {
    const t: TextS = { ...text('ab cd\nef', '%<\\AcVar Title>%'), mt: true }; expect(fldMarks(t, t.fld!)).toHaveLength(2);
    expect(fldMarks({ ...t, s: 'khác hẳn' }, t.fld!)).toHaveLength(1);
  });
  it('ô bảng có trường mang nền, ô thường thì không; hình bảng gốc không đổi', () => {
    const d = new Doc(), id = d.add(tabIns(calcTab(mk([['3', '4', '=A1+B1']]), d.env()), pt(5, 5), 0.4)), e = d.get(id) as T, on = expand(tabShown(e)).filter(k => k.type === 'text' && fldOf({ s: k.fld?.v ?? '', fld: k.fld })) as TextS[];
    expect(on.map(k => k.s)).toEqual(['7']); expect(fldMarks(on[0], on[0].fld!)).toHaveLength(1); expect(expand(e).some(k => k.type === 'text' && k.fld)).toBe(false); expect(tabShown(e)).toBe(tabShown(e));
    const r = readDxf(writeDxf(d)).doc, q = r.list()[0] as unknown as T; expect(q.def.asis).toBe(true); expect(expand(tabShown(q)).filter(k => k.type === 'text' && k.fld)).toHaveLength(1);
  });
  it('bảng nằm trong khối, và phần chữ giao cho canvas khi card đồ họa vẽ nét, cũng mang nền', () => {
    const d = new Doc(), t = tabIns(calcTab(mk([['3', '=A1+1']]), d.env()), pt(0, 0)), o: InsertS = { type: 'insert', def: { name: 'K', base: pt(0, 0), ents: [{ ...t, layer: '0', id: 1 }] }, p: pt(9, 9), sx: 2, sy: 2, rot: 0 }, one = (es: { type: string; s?: string; fld?: unknown }[]) => es.filter(k => k.type === 'text' && k.fld).map(k => k.s);
    expect(one(expand(tabShown(o)))).toEqual(['4']); d.add(t); d.add(o); expect(one(build(d.list(), 0, 2, () => 0).mesh.rest)).toEqual(['4', '4']);
  });
  it('chữ trong ô bị ngắt dòng vẫn tô đúng phần của trường', () => {
    let t = mk([['x']]); const v = 'Khối lượng tổng cộng của cả lô hàng: 12 kg'; t = setCell(t, 0, 0, { s: v, fld: { t: 'Khối lượng tổng cộng của cả lô hàng: %<\\AcExpr (12)>% kg', v } });
    const d = new Doc(), e = d.get(d.add(tabIns(t, pt(0, 0)))) as T, k = expand(tabShown(e)).find(k => k.type === 'text') as TextS; expect(k.s).toContain('\n'); expect(fldMarks(k, k.fld!)).toHaveLength(1);
  });
});

describe('bấm chọn ô để chèn địa chỉ', () => {
  const pick = (d: Doc, own: number | undefined, area: boolean, ...q: ReturnType<typeof pt>[]) => { const h = new Runner(d); let got: string | null | undefined; h.exec({ name: 'X', label: '', aliases: [], group: '' }, pickCells(h, area, own, r => { got = r; })); for (const p of q) h.point(p); return { got, h }; };
  const two = () => { const d = new Doc(), a = d.add(tabIns(mk([['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']]), pt(0, 0))), b = d.add(tabIns(mk([['10', '20'], ['30', '40']]), pt(300, 50), Math.PI / 6)); return { d, a, b }; };
  it('vùng hai góc theo thứ tự nào cũng được, một ô, ô của bảng khác đang xoay', () => {
    const { d, a, b } = two();
    expect(pick(d, a, true, mid(d, a, 2, 1), mid(d, a, 0, 0)).got).toBe('A1:B3'); expect(pick(d, a, false, mid(d, a, 2, 2)).got).toBe('C3'); expect(pick(d, a, true, mid(d, a, 1, 1), mid(d, a, 1, 1)).got).toBe('B2');
    for (const [i, j, s] of [[0, 0, 'A1'], [0, 1, 'B1'], [1, 0, 'A2'], [1, 1, 'B2']] as const) expect(pick(d, a, false, mid(d, b, i, j)).got).toBe(far(b, s));
    expect(pick(d, a, true, mid(d, b, 0, 0), mid(d, b, 1, 1)).got).toBe(far(b, 'A1:B2')); expect(pick(d, undefined, false, mid(d, a, 0, 0)).got).toBe(far(a, 'A1'));
  });
  it('bấm ra ngoài hoặc sang bảng thứ hai thì hỏi lại, Esc trả null', () => {
    const { d, a, b } = two(), r = pick(d, a, true, pt(-50, -50), mid(d, a, 0, 0), mid(d, b, 0, 0)); expect(r.got).toBeUndefined(); r.h.point(mid(d, a, 1, 0)); 
    const q = pick(d, a, true, mid(d, a, 0, 0)); q.h.cancel(true); expect(q.got).toBeUndefined();
    let v: string | null | undefined; const h = new Runner(d); h.exec({ name: 'X', label: '', aliases: [], group: '' }, pickCells(h, false, a, x => { v = x; })); h.cancel(true); expect(v).toBeNull();
  });
  it('ô gộp lấy ô trên cùng bên trái', () => {
    const d = new Doc(), t = merge(mk([['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']]), [1, 1], [2, 2]), id = d.add(tabIns(t, pt(0, 0))), [a, , c] = cellBox((d.get(id) as T).def, [1, 1]);
    expect(c.x - a.x).toBeCloseTo(60, 6); expect(cellAt(d.get(id) as T, pt(c.x - 1, c.y + 1))).toEqual([1, 1]); expect(pick(d, id, true, mid(d, id, 0, 0), pt(c.x - 1, c.y + 1)).got).toBe('A1:B2');
  });
  it('địa chỉ viết ra tính được và giữ qua DXF', () => {
    const { d, a, b } = two(), t = calcTab({ ...tab(d, a), cells: tab(d, a).cells.map((r, i) => r.map((c, j) => (i === 2 && j === 2 ? typed(c, `=Sum(${refText([0, 0], [1, 1])})+${refText([1, 1], undefined, b)}*2`) : c))) }, d.env(), false, a);
    expect(t.cells[2][2].s).toBe('92'); d.replace(a, { ...(d.get(a) as T), ...tabIns(t, pt(0, 0)) }); const r = readDxf(writeDxf(d)); expect(r.converted).toEqual({}); const [x, y] = r.doc.list().map(e => e.id); expect(F(r.doc, x, 2, 2)).toBe(`=Sum(A1:B2)+${far(y, 'B2')}*2`);
    r.doc.replace(y, { ...(r.doc.get(y) as T), ...tabIns(setCell(tab(r.doc, y), 1, 1, { s: '50' }), pt(300, 50)) }); updateFields(r.doc, true); expect(S(r.doc, x)[2][2]).toBe('112');
  });
});

describe('sửa công thức', () => {
  it('sửa công thức giữ định dạng số đang có', () => {
    const c = typed({ s: '1.50 kg', fld: { t: formula('A1/2', '%lu2%pr2%ps[, kg]'), v: '1.50 kg' } }, '=A1/3'); expect(fmtOf(c.fld!.t)).toBe('%lu2%pr2%ps[, kg]'); expect(toFormula(c.fld!.t)).toBe('=A1/3');
    const n = typed({ s: '3', fld: { t: '%<\\AcExpr (A1)>%', v: '3' } }, '=A2'); expect(n.fld!.t).toBe('%<\\AcExpr (A2)>%'); expect(fmtOf(typed({ s: '' }, '=A1').fld!.t)).toBe('%lu2%pr4%zs8');
  });
  it('báo vòng tròn trong một bảng và qua hai bảng, theo nội dung chưa ghi', () => {
    const d = new Doc(), a = d.add(tabIns(mk([['1', '2']]), pt(0, 0))), b = d.add(tabIns(mk([[`=${far(a, 'A1')}+1`]]), pt(100, 0)));
    expect(circleIn(mk([['=B1', '=A1']]), d.env())).toEqual(['A1', 'B1', 'A1']); expect(circleIn(tab(d, a), d.env(), a)).toBeNull();
    const t = mk([[`=${far(b, 'A1')}`, '2']]); expect(circleIn(t, d.env(), a)).toEqual(['A1', 'A1*', 'A1']); expect(calcTab(t, d.env(), false, a).cells[0].map(c => c.s)).toEqual(['####', '2']);
    expect(circleIn(mk([['5', `=${far(b, 'A1')}*2`]]), d.env(), a)).toBeNull(); expect(calcTab(mk([['5', `=${far(b, 'A1')}*2`]]), d.env(), false, a).cells[0][1].s).toBe('12');
  });
});

describe('thêm, xóa hàng cột dời địa chỉ cả ở nơi khác', () => {
  const X = (s: string, row: boolean, at: number, n: number, id?: number) => toFormula(shiftRefs(formula(s), row, at, n, id));
  it('chỉ dời ô của đúng bảng', () => {
    const s = `${far(7, 'A5')}+A5+${far(8, 'A5')}+Sum(${far(7, '$B$2:B9')})`; expect(X(s, true, 2, 1, 7)).toBe(`=${far(7, 'A6')}+A5+${far(8, 'A5')}+Sum(${far(7, '$B$2:B10')})`); expect(X(s, true, 2, 1)).toBe(`=${far(7, 'A5')}+A6+${far(8, 'A5')}+Sum(${far(7, '$B$2:B9')})`);
    expect(X(s, false, 0, 1, 8)).toBe(`=${far(7, 'A5')}+A5+${far(8, 'B5')}+Sum(${far(7, '$B$2:B9')})`); const t = formula(s); expect(shiftRefs(t, true, 50, 1, 7)).toBe(t);
  });
  it('xóa: vùng co lại, vùng bị xóa hết hoặc ô bị xóa thành ????', () => {
    expect(X('Sum(A2:A6)', true, 1, -2)).toBe('=Sum(A2:A4)'); expect(X('Sum(A2:A6)', true, 4, -3)).toBe('=Sum(A2:A4)'); expect(X('Sum(A6:A2)', true, 1, -2)).toBe('=Sum(A4:A2)'); expect(X('Sum(A2:A3)+B9', true, 1, -2)).toBe('=Sum(????)+B7'); expect(X(far(7, 'C2'), true, 1, -1, 7)).toBe(`=Table(%<\\_ObjId 7>%).????`);
  });
  it('sửa bảng nguồn qua lệnh: bảng, chữ, kích thước và chữ trong khối khác đổi theo, lùi một bước, đọc lại vẫn đúng', () => {
    const d = new Doc(), a = d.add(tabIns(mk([['1'], ['2'], ['3']]), pt(0, 0))), b = d.add(tabIns(calcTab(mk([[`=${far(a, 'A3')}*10`, `=Sum(${far(a, 'A1:A3')})`]]), d.env()), pt(200, 0)));
    const fld = (v: string, r: string) => ({ t: `v=%<\\AcExpr (${far(a, r)})>%`, v }), c = d.add({ type: 'text', p: pt(0, 50), h: 3, rot: 0, s: 'v=3', ha: 0, va: 0, fld: fld('v=3', 'A3') }), m = d.add({ type: 'dim', kind: 'linear', p1: pt(0, 100), p2: pt(50, 100), p3: pt(25, 120), rot: 0, h: 2.5, dec: 2, text: 'v=2', fld: fld('v=2', 'A2') } as DimS);
    expect(S(d, b)).toEqual([['30', '6']]); const h = new Runner(d), t = typedAt(resize(tab(d, a), true, 1, 1, a), 1, 0, '100'), n = d.version;
    h.exec({ name: 'TABLE', label: '', aliases: [], group: '' }, tableCmd(h, t, a, [{ row: true, at: 1, n: 1 }])); expect(d.version).not.toBe(n); expect(S(d, b)).toEqual([['30', '6']]); expect([F(d, b, 0, 0), F(d, b, 0, 1)]).toEqual([`=${far(a, 'A4')}*10`, `=Sum(${far(a, 'A1:A4')})`]);
    updateFields(d); expect(S(d, b)).toEqual([['30', '106']]); expect((d.get(c) as TextS).s).toBe('v=3'); expect((d.get(m) as DimS).text).toBe('v=2');
    const r = readDxf(writeDxf(d)).doc, l = r.list().map(e => e.id); updateFields(r); expect(S(r, l[1])).toEqual([['30', '106']]); expect(F(r, l[1], 0, 0)).toBe(`=${far(l[0], 'A4')}*10`);
    d.undo(); d.undo(); expect(tab(d, a).rows).toHaveLength(3); expect(F(d, b, 0, 0)).toBe(`=${far(a, 'A3')}*10`);
  });
  it('xóa ô đang được trỏ tới: tính ngầm giữ số cũ, UPDATEFIELD cho ####', () => {
    const d = new Doc(), a = d.add(tabIns(mk([['1'], ['2']]), pt(0, 0))), b = d.add(tabIns(calcTab(mk([[`=${far(a, 'A2')}`]]), d.env()), pt(200, 0)));
    d.replace(a, { ...(d.get(a) as T), ...tabIns(resize(tab(d, a), true, 1, -1, a), pt(0, 0)) }); expect(shiftOthers(d, a, [{ row: true, at: 1, n: -1 }])).toBe(1); updateFields(d, true); expect(S(d, b)).toEqual([['2']]); updateFields(d); expect(S(d, b)).toEqual([['####']]);
  });
});
function typedAt(t: Tab, i: number, j: number, s: string): Tab { return { ...t, cells: t.cells.map((r, a) => r.map((c, b) => (a === i && b === j ? typed(c, s) : c))) }; }
