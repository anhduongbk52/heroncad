import { describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { pt } from '../src/core/geom';
import { DimS, InsertS } from '../src/core/entities';
import { readDxf, writeDxf } from '../src/core/dxf';
import { evalTpl, fldOf, formula, fromAcad, toAcad } from '../src/core/field';
import { Easy } from '../src/core/easy';
import { Runner } from '../src/core/runner';
import { Cell, Tab, blank, calcTab, dimTxt, easyOf, fieldCmd, setCell, stdStyle, tabIns, tabNames, typed } from '../src/core/table';
import { noteFrames, notesOf } from '../src/core/tabpick';

const mk = (rows: string[][]): Tab => ({ ...blank(stdStyle(), rows[0].length, 1, 30), noTitle: true, noHead: true, rows: rows.map(() => 10), cells: rows.map(r => r.map(s => typed({ s: '' }, s))) });
const far = (id: number, a: string) => `Table(%<\\_ObjId ${id}>%).${a}`, ex = (b: string, f = '') => `%<\\AcExpr (${b})${f && ` \\f "${f}"`}>%`, cell = (t: string, v: string): Cell => ({ s: v, fld: { t, v } });
/** Hai bảng, giữa chúng có một đường tròn để id khác số thứ tự. */
const two = () => { const d = new Doc(), a = d.add(tabIns(mk([['10', '20', '30'], ['1', '2', '3']]), pt(0, 0))); d.add({ type: 'circle', c: pt(0, 90), r: 3 }); const b = d.add(tabIns(mk([['5', '6']]), pt(200, 0))); return { d, a, b, N: tabNames(d, a) }; };

describe('công thức viết cho người đọc', () => {
  it('bảng khác hiện là Table2!A1, ô của chính bảng viết gọn, công thức lồng được trải ra', () => {
    const { a, b, N } = two(), S = (t: string) => new Easy(N).show(t);
    expect(S(ex(`${far(b, 'A1')}+2*${far(b, '$B$1')}+A2`, '%lu2%pr0'))).toBe('=Table2!A1+2*Table2!$B$1+A2'); expect(S(ex(`Sum(${far(b, 'A1:B1')})+${far(a, 'C1')}`))).toBe('=Sum(Table2!A1:B1)+C1');
    expect(S(ex(ex(`Round(${far(b, 'A1')}+B1*2)`, '%lu2%pr0'), '%zs8'))).toBe('=Round(Table2!A1+B1*2)'); expect(S(ex(`2*${ex('A1+B1')}*${ex('A2')}`))).toBe('=2*(A1+B1)*A2'); expect(S(ex(`${ex('A1')}*${ex('(A1+1)*(B1+2)')}`))).toBe('=A1*((A1+1)*(B1+2))');
  });
  it('sửa rồi đọc lại thành mã đúng, giữ định dạng số; không sửa thì ô không đổi', () => {
    const { b, N } = two(), c = cell(ex(`${far(b, 'A1')}+2*C1`, '%lu2%pr0'), '65'); expect(typed(c, '=Table2!A1+2*C1', N)).toBe(c);
    expect(typed(c, '=table2.a1 + 3*C1', N).fld!.t).toBe(ex(`${far(b, 'a1')} + 3*C1`.replace(' + ', '+').replace('+', ' + '), '%lu2%pr0')); expect(typed({ s: '' }, '=Sum(Table2!A1:B1)', N).fld!.t).toBe(formula(`Sum(${far(b, 'A1:B1')})`));
    expect(typed(c, `=${far(b, 'B1')}`, N).fld!.t).toBe(ex(far(b, 'B1'), '%lu2%pr0'));
  });
  it('bảng đã mất và bảng không có', () => {
    const { N } = two(), z = new Easy(N), t = ex(`${far(0, 'D3')}+1`); expect(z.show(t)).toBe('=Table#0!D3+1'); expect(z.read('=Table#0!D3+1')).toBe(t); expect(z.miss).toEqual([]);
    expect(z.read('=Table9!A1')).toBe(ex(far(0, 'A1'))); expect(z.miss).toEqual(['Table9']);
  });
  it('ô có chữ xen công thức: sửa một chỗ, chỗ khác giữ nguyên mã', () => {
    const { b, N } = two(), p = ex(far(b, 'A1'), '%zs8'), q = ex(`${far(b, 'B1')}-5`, '%lu2%pr0'), v = `%<\\AcVar CustomDP.Công suất>%`, c = cell(`d${p}x8x${q} ${v}`, 'd5x8x1 400');
    expect(easyOf(c, N).s).toBe('d{=Table2!A1}x8x{=Table2!B1-5} {Công suất}');
    expect(typed(c, 'd{=Table2!A1}x9x{=Table2!B1-4} {Công suất}', N).fld!.t).toBe(`d${p}x9x${ex(`${far(b, 'B1')}-4`, '%lu2%pr0')} ${v}`);
    expect(typed(c, 'x{=Table2!B1-5}', N).fld!.t).toBe(`x${q}`); const o = typed(c, 'chữ thường', N); expect(o.fld).toBeUndefined(); expect(o.s).toBe('chữ thường');
    expect(typed({ s: 'cũ' }, 'a{=A1}', N).fld!.t).toBe(`a${formula('A1')}`); expect(typed({ s: 'cũ' }, 'a{=A1}').fld).toBeUndefined(); expect(typed({ s: 'cũ' }, 'a{=} {b}', N).fld).toBeUndefined();
  });
  it('trường không phải công thức nằm trong công thức hiện bằng tên và giữ nguyên mã', () => {
    const { N } = two(), o = '%<\\AcObjProp Object(%<\\_ObjId 2>%).Radius \\f "%lu2%pr2">%', o2 = o.replace('2>', '1>'), c = cell(ex(`${o}*2+${o2}`), '6'); expect(easyOf(c, N).s).toBe('={Radius}*2+{Radius 2}'); expect(typed(c, '={Radius}*3', N).fld!.t).toBe(ex(`${o}*3`));
    const k = ex('A1', '%ct8[0.001]'); expect(new Easy(N).show(ex(`${k}+1`))).toBe('={Field}+1');
  });
  it('chữ có ngoặc nhọn hoặc mã lạ thì để như cũ', () => { expect(new Easy().show(`{a} ${ex('A1')}`)).toBeNull(); expect(new Easy().show(`=${ex('A1')}`)).toBeNull(); expect(easyOf(cell(ex('Table(5).A1!'), '3')).s).toBe('=Table(5).A1!'); });
  it('tính đúng sau khi sửa, giữ định dạng chữ của ô, đi qua DXF', () => {
    const { d, a, b } = two(), N = tabNames(d, a), t0 = (d.get(a) as InsertS).def.tab!, c: Cell = { s: 'd5', fld: { t: `d${ex(far(b, 'A1'))}`, v: 'd5', m: ['{\\C1;d', '}'] }, mt: { t: '{\\C1;d5}', v: 'd5' } };
    const t = calcTab(setCell({ ...t0, cells: t0.cells.map((r, i) => r.map((x, j) => (i === 1 && j === 2 ? typed(c, 'd{=Table2!B1*2+A1}', N) : x))) }, 1, 1, typed({ s: '' }, '=Table2!A1*2', N)), d.env(), false, a);
    expect(t.cells[1].map(x => x.s)).toEqual(['1', '10', 'd22']); expect(t.cells[1][2].mt).toEqual({ t: '{\\C1;d22}', v: 'd22' }); d.replace(a, { ...(d.get(a) as InsertS), ...tabIns(t, pt(0, 0)) } as never);
    const r = readDxf(writeDxf(d)).doc, e = r.list()[0] as InsertS; expect(e.def.tab!.cells[1].map(x => easyOf(x, tabNames(r, r.list()[0].id)).s)).toEqual(['1', '=Table2!A1*2', 'd{=Table2!B1*2+A1}']);
  });
  it('kích thước có công thức sửa được bằng FIELD', () => {
    const { d, b } = two(), id = d.add({ type: 'dim', kind: 'linear', p1: pt(0, 0), p2: pt(50, 0), p3: pt(25, 20), rot: 0, h: 2.5, dec: 2, text: '5', fld: { t: ex(far(b, 'A1')), v: '5' } } as DimS), h = new Runner(d), t = ex(`${far(b, 'A1')}*2`);
    h.exec({ name: 'X', label: '', aliases: [], group: '' }, fieldCmd(h, t, '10', id)); const e = d.get(id) as DimS; expect(e.text).toBe('10'); expect(fldOf(dimTxt(e))!.t).toBe(t);
  });
  it('kể các bảng được trỏ tới và ô được lấy', () => {
    const { d, b, N } = two(), l = notesOf(d, ex(`${far(b, 'B1')}+${far(b, '$B$1')}+Sum(${far(b, 'A1:B1')})+${far(0, 'A1')}+A1`), N); expect(l.map(n => [n.label, n.title, n.cells.map(c => [c.ref, c.s])])).toEqual([['Table2', '5 | 6', [['B1', '6'], ['A1:B1', undefined]]], ['Table#0', '', [['A1', undefined]]]]);
    expect(noteFrames(l[0])).toHaveLength(3); expect(noteFrames(l[1])).toEqual([]);
  });
  it('giá trị không đổi khi trải công thức lồng', () => {
    const { d } = two(), t = ex(`${ex('7/2')}*${ex('1+1', '%lu2%pr0')}-${ex('Round(2.6)', '%zs8')}^2`, '%lu2%pr3'), z = new Easy(), s = z.show(t)!; expect(s).toBe('=(7/2)*(1+1)-Round(2.6)^2'); expect(evalTpl(z.read(s)!, d.env())).toBe(evalTpl(t, d.env()));
  });
  it('hàm trên vùng của bảng khác ghi ra theo cách AutoCAD hiểu, đọc vào đổi lại', () => {
    const A = 'Table(%<\\_ObjId 7>%).', B = 'Table(%<\\_ObjId 9>%).';
    for (const [me, ac] of [[`Sum(${A}A3:B4)`, `${A}Sum(A3:B4)`], [`2*Average(${A}$A$1:B2)+${A}C1`, `2*${A}Average($A$1:B2)+${A}C1`], [`Sum(${A}A1,${A}B2:B3)`, `${A}Sum(A1,B2:B3)`], ['Sum(A1:B2)', 'Sum(A1:B2)'], [`Round(${A}A1)`, `Round(${A}A1)`]]) { expect(toAcad(ex(me))).toBe(ex(ac)); expect(fromAcad(ex(ac))).toBe(ex(me)); }
    expect(toAcad(ex(`Sum(A1,${A}B1,${B}C1:C2)*2`))).toBe(ex(`(Sum(A1)+${A}Sum(B1)+${B}Sum(C1:C2))*2`)); expect(toAcad(ex(`Average(A1,${A}B1)`))).toBe(ex(`Average(A1,${A}B1)`));
  });
  it('chữ trong hình bảng mang công thức của ô, vì AutoCAD lấy công thức từ đó khi lưu thành DWG', () => {
    const { d, a } = two(), N = tabNames(d, a), e = d.get(a) as InsertS & { def: { tab: Tab } }; let t = e.def.tab;
    for (const [i, j, s] of [[0, 0, '=Table2!A1'], [1, 1, '=Sum(Table2!A1:B1)'], [1, 2, 'd{=Table2!A1}x']] as [number, number, string][]) t = setCell(t, i, j, typed({ s: '' }, s, N));
    t = calcTab(t, d.env(), false, a); const put = (rot: number, up: boolean, sx = 1) => d.replace(a, { ...(d.get(a) as InsertS), ...tabIns({ ...t, ...(up && { up }) }, pt(3, 4), rot), sx, sy: sx } as never);
    /** Handle trường ở ô và ở chữ trong hình bảng, cùng nội dung ô của bảng đầu khi đọc lại. */
    const drawn = (s: string) => {
      const l = s.split(/\r?\n/), recs: [string, string][][] = []; for (let i = 0; i + 1 < l.length; i += 2) if (l[i].trim() === '0') recs.push([['0', l[i + 1]]]); else recs.at(-1)!.push([l[i].trim(), l[i + 1].trim()]);
      const kind = (n: string) => recs.filter(r => r[0][1] === n), dict = (h: string) => kind('DICTIONARY').find(r => r.some(p => p[0] === '5' && p[1] === h))!.find(p => p[0] === '360')![1];
      const cells = kind('ACAD_TABLE').flatMap(r => r.filter(p => p[0] === '344').map(p => p[1])), pic = kind('MTEXT').flatMap(r => { const i = r.findIndex(p => p[1] === '{ACAD_XDICTIONARY'); return i < 0 ? [] : [dict(dict(r[i + 1][1]))]; });
      const d = readDxf(s).doc, x = d.list()[0] as InsertS & { id: number }; return { cells, pic, all: kind('FIELD').filter(r => r.some(p => p[0] === '1' && p[1] === '_text')).length, got: x.def.tab!.cells.flat().flatMap(c => (fldOf(c) ? [[c.s, easyOf(c, tabNames(d, x.id)).s]] : [])) };
    };
    const good = (s: string) => { const r = drawn(s); expect(r.cells).toHaveLength(3); expect(r.pic).toEqual(r.cells); expect(r.all).toBe(3); expect(r.got).toEqual(want); };
    const want = [['5', '=Table2!A1'], ['11', '=Sum(Table2!A1:B1)'], ['d5x', 'd{=Table2!A1}x']];
    for (const [rot, up, k] of [[0, false, 1], [1, false, 1], [0, true, 1], [0, false, 2]] as [number, boolean, number][]) { put(rot, up, k); good(writeDxf(d)); }
    // File HeronCAD đời trước chỉ có trường ở ô: mở rồi lưu lại là đủ
    put(0, false); const s = writeDxf(d), old = s.replace(/102\r?\n\{ACAD_XDICTIONARY\r?\n *360\r?\n[^\n]*\n *102\r?\n\}\r?\n/g, ''); expect(drawn(old).pic).toEqual([]); good(writeDxf(readDxf(old).doc));
    // Hai bảng dùng chung nội dung (vừa COPY): mỗi bảng một bộ trường riêng
    d.add({ ...(d.get(a) as InsertS), p: pt(0, 300) }); const two2 = drawn(writeDxf(d)); expect(two2.pic).toEqual(two2.cells); expect(new Set(two2.cells).size).toBe(6);
  });
});
