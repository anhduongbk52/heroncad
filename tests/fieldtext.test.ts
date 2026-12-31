import { describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { pt } from '../src/core/geom';
import { DimS, TextS } from '../src/core/entities';
import { readDxf, writeDxf } from '../src/core/dxf';
import { dimGeo } from '../src/core/dimgeo';
import { fldOf, formula } from '../src/core/field';
import { Easy } from '../src/core/easy';
import { Runner, Typing } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { blank, dimTxt, setCell, stdStyle, tabIns, tabNames, updateFields } from '../src/core/table';

/** Bản vẽ có Table1 (A1 = 30), một đường tròn và một kích thước dài 60. */
const mk = () => {
  const d = new Doc(), t = { ...blank(stdStyle(), 2, 1, 30), noTitle: true, noHead: true }; t.rows = [10]; t.cells = [[{ s: '30' }, { s: '4' }]];
  const tab = d.add(tabIns(t, pt(200, 0))), c = d.add({ type: 'circle', c: pt(0, 90), r: 7 });
  const dim = d.add({ type: 'dim', kind: 'linear', p1: pt(0, 0), p2: pt(60, 0), p3: pt(60, -20), rot: 0, h: 3, dec: 0 } as DimS);
  const h = new Runner(d); h.register(COMMANDS); const errs: string[] = []; h.onError = e => errs.push(String(e));
  const ed = (id: number, ...a: string[]) => { if (h.active) h.cancel(); h.sel = new Set([id]); h.submit('DDEDIT'); a.forEach(s => h.submit(s)); };
  return { d, h, tab, c, dim, errs, ed, D: () => d.get(dim) as unknown as DimS, req: () => (h.req as unknown as { fld: Typing; def?: string; at: TextS & { id: number } }) };
};

describe('chèn trường vào chữ đang sửa', () => {
  it('kích thước: giữ số đo <> cùng với trường, sửa bảng thì chữ đổi theo', () => {
    const { d, dim, tab, ed, D, req, errs } = mk(); ed(dim);
    expect(req().def).toBe('<>'); expect(req().fld).toMatchObject({ s: '<>', empty: '<>' }); expect(req().at.id).toBe(dim); expect(req().at.s).toBe('60');
    ed(dim, '<> (d{=Table1!A1*2}x8)'); expect(D().text).toBe('<> (d60x8)'); expect(dimGeo(D()).text.s).toBe('60 (d60x8)'); expect(fldOf(dimTxt(D()))).toBeTruthy();
    const e = d.get(tab)!; if (e.type !== 'insert') throw 0; d.replace(tab, tabIns(setCell(e.def.tab!, 0, 0, { s: '40' }), e.p) as never); updateFields(d); expect(dimGeo(D()).text.s).toBe('60 (d80x8)');
    ed(dim); expect(req().def).toBe('<> (d{=Table1!A1*2}x8)'); expect(errs).toEqual([]);
  });
  it('gõ lại nguyên chữ thì không đổi gì; bỏ trường thì chữ thường; <> thì trở về số đo', () => {
    const { dim, ed, D } = mk(); ed(dim, 'L{=Table1!A1}'); const a = D(); expect(a.text).toBe('L30');
    ed(dim, 'L{=Table1!A1}'); expect(D()).toBe(a); ed(dim, 'L30'); expect(D().fld).toBeUndefined(); expect(D().text).toBe('L30');
    ed(dim, 'L{=Table1!A1}'); ed(dim, '<>'); expect(D().text).toBeUndefined(); expect(D().fld).toBeUndefined();
  });
  it('chữ thường và chữ mới', () => {
    const { d, h, ed } = mk(); for (const s of ['TEXT', '5,6', '3', '0', '%%c{=Table1!A1}']) h.submit(s);
    const e = d.list().at(-1) as TextS & { id: number }; expect(e.s).toBe('Ø30'); expect(fldOf(e)).toBeTruthy();
    ed(e.id, 'a{=Table1!B1+1}\\Pb'); expect((d.get(e.id) as TextS).s).toBe('a5\nb'); ed(e.id, 'c'); expect((d.get(e.id) as TextS).fld).toBeUndefined();
  });
  it('mở lại ô gõ với chữ đang dở sau khi bấm chọn trên bản vẽ', () => {
    const { h, c, dim, ed, D, req } = mk(); ed(dim); const f = req().fld, cmd = h.active!.cmd, p = f.z.spot('<> R', 4, 4); expect(p.t).toBeUndefined();
    const n = p.put(`%<\\AcObjProp Object(%<\\_ObjId ${c}>%).Radius \\f "%lu2%pr0">%`); expect(n).toEqual({ s: '<> R{Radius}', at: 12 });
    h.exec(cmd, f.redo({ s: n.s, a: n.at, b: n.at, was: f.was, z: f.z })); expect(req().fld).toMatchObject({ s: '<> R{Radius}', a: 12 }); h.submit(`${n.s} t`); expect(D().text).toBe('<> R7 t');
  });
  it('spot: sửa trường con trỏ đang đứng, mỗi trường giữ định dạng số của mình', () => {
    const d = mk().d, A = formula('A1', '%lu2%pr0'), B = formula('A1', '%lu2%pr3'), C = formula('B1', '%lu2%pr1'), z = new Easy(tabNames(d)), s = z.show(`x${A}y${B}z`, true)!; expect(s).toBe('x{=A1}y{=A1}z');
    expect(z.spot(s, 3).t).toBe(A); expect(z.spot(s, 10).t).toBe(B); expect(z.spot(s, 7).t).toBeUndefined(); expect(z.spot(s, 7, 12).t).toBe(B); expect(z.spot(s, 6, 13).t).toBeUndefined(); expect(z.spot(s, 1, 6).t).toBe(A);
    const n = z.spot(s, 10).put(C); expect(n).toEqual({ s: 'x{=A1}y{=B1}z', at: 13 - 1 }); expect(z.read(n.s, true, false)).toBe(`x${A}y${C}z`);
    const m = z.spot(n.s, 0).put(B); expect(m).toEqual({ s: '{=A1}x{=A1}y{=B1}z', at: 5 }); expect(z.read(m.s, true, false)).toBe(`${B}x${A}y${C}z`);
    // bôi đen cắt ngang một trường: thay cả trường
    expect(z.read(z.spot(m.s, 5, 8).put(C).s, true, false)).toBe(`${B}${C}y${C}z`);
  });
  it('ghi DXF rồi đọc lại; chiều dài cung ghi số đo thành chữ', () => {
    const { d, dim, ed } = mk(); ed(dim, '<> ({=Table1!A1})');
    const a = d.add({ type: 'dim', kind: 'angular', arc: true, p1: pt(10, 0), p2: pt(0, 10), p3: pt(15, 15), p4: pt(0, 0), rot: 0, h: 3, dec: 0 } as DimS); ed(a, '<> x{=Table1!B1}');
    const r = readDxf(writeDxf(d)).doc.list().filter(e => e.type === 'dim') as unknown as DimS[]; expect(r.map(e => e.text)).toEqual(['<> (30)', '16 x4']); expect(r.every(e => fldOf(dimTxt(e)))).toBe(true);
  });
});
