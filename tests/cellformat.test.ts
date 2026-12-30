/** Ô bảng có trường: định dạng MTEXT quanh trường phải còn khi lưu và khi tính lại. */
import { expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { pt } from '../src/core/geom';
import { fromData, isTab, setCell, tabIns, typed, updateFields, withTab } from '../src/core/table';
import type { InsertS, Entity } from '../src/core/entities';

const BODY = '1x({\\fSymbol|b0|i0|c2|p18;F\\Fisocp|c0;\\C1;%<\\_FldIdx 0>%}/0.07)', RAW = BODY.replace('%<\\_FldIdx 0>%', '5');
const tab = (d: Doc) => d.list().find(e => isTab(e)) as Entity & InsertS & { def: { tab: ReturnType<typeof fromData> } };
/** File như AutoCAD ghi: ô có trường để trống chữ (keep: có chữ), giá trị nằm ở trường con. */
const make = (keep: boolean) => {
  const d = new Doc(), t = fromData({ title: '', h: 2.5, cols: [{ w: 30, al: 0 }, { w: 60, al: 0 }], rows: [['a', 'b'], ['5', '']] }); d.add(tabIns(setCell(t, 1, 1, typed(t.cells[1][1], '=A2')), pt(0, 0))); updateFields(d);
  const o = writeDxf(d).replace(/\r/g, ''), at = o.indexOf('\n_text\n'), body = o.replace(/(\n_text\n\s*2\n)(.*)\n/, (_, a) => `${a}${BODY}\n`); expect(at).toBeGreaterThan(0);
  const i = body.indexOf('\n344\n', body.indexOf('\n0\nACAD_TABLE\n')), v = body.indexOf('CELL_VALUE', i), z = body.indexOf('ACVALUE_END', v); return body.slice(0, v) + (keep ? `CELL_VALUE\n93\n6\n90\n4\n1\n${RAW}\n94\n0\n300\n\n302\n${RAW}\n304\n` : 'CELL_VALUE\n93\n3\n90\n0\n91\n0\n94\n0\n300\n\n302\n\n304\n') + body.slice(z);
};
const body = (o: string) => /\n_text\n\s*2\n(.*)\n/.exec(o.replace(/\r/g, ''))![1];
it('writes the field text of a cell with its formatting', () => {
  for (const keep of [true, false]) { const d = readDxf(make(keep)).doc, c = tab(d).def.tab.cells[1][1]; expect(c.s).toBe('1x(F5/0.07)'); expect(c.mt?.t).toBe(RAW); const o = writeDxf(d); expect(body(o)).toBe(BODY); expect(o).toContain(RAW); expect(body(writeDxf(readDxf(o).doc))).toBe(BODY); }
});
it('keeps the formatting when the value changes, and drops it when the cell is retyped', () => {
  const d = readDxf(make(false)).doc, e = tab(d), t = e.def.tab; d.replace(e.id, withTab(e, setCell(t, 1, 0, typed(t.cells[1][0], '9')))); updateFields(d); const c = tab(d).def.tab.cells[1][1];
  expect(c.s).toBe('1x(F9/0.07)'); expect(c.mt).toEqual({ t: RAW.replace(';5', ';9'), v: c.s }); expect(body(writeDxf(d))).toBe(BODY); expect(typed(c, 'x')).toEqual(expect.not.objectContaining({ mt: expect.anything(), fld: expect.anything() }));
});
it('takes the formatting from the field when only the picture of the table has the text', () => {
  const o = make(false).replace(/\n302\n5\n304\nACVALUE_END\n301\n5\n98\n1\n/g, '\n302\n\n304\nACVALUE_END\n301\n\n98\n0\n'), end = o.indexOf('\n0\nACAD_TABLE\n'), at = o.lastIndexOf('\n1\n5\n', end); expect(at).toBeGreaterThan(o.indexOf('*T1')); // chữ cuối trong khối hình bảng là của ô có trường
  const c = tab(readDxf(o.slice(0, at) + '\n1\n1x(F5/0.07)\n' + o.slice(at + 5)).doc).def.tab.cells[1][1]; expect(c.s).toBe('1x(F5/0.07)'); expect(c.mt?.t).toBe(RAW);
});
/** Phần giá trị của các trường con, theo thứ tự trong file. */
const tails = (o: string) => o.replace(/\r/g, '').split('\n0\nFIELD\n').slice(1).filter(f => !/\n1\n_text\n/.test(f)).map(f => f.split('\n0\nFIELDLIST\n')[0]).map(f => { const at = (k: string) => new RegExp(`\\n${k}\\n(.*)(?:\\n|$)`).exec(f.slice(f.indexOf('ACFD_FIELD_VALUE')))?.[1]; return { st: /\n94\n(\d+)\n/.exec(f)![1], ty: at('90'), int: at('91'), real: at('140'), str: at('1'), text: at('301'), len: at('98') }; });
it('writes the calculated value of every field, nested ones included', () => {
  const d = new Doc(), t = fromData({ title: '', h: 2.5, cols: [{ w: 30, al: 0 }, { w: 60, al: 0 }], rows: [['a', 'b'], ['5', ''], ['2.5', ''], ['x', '']] }), c = d.add({ type: 'circle', c: pt(0, 0), r: 2 }); let n = t; ['=A2', '=A3*2.1', '=A4+1'].forEach((f, i) => { n = setCell(n, i + 1, 1, typed(n.cells[i + 1][1], f)); }); d.add(tabIns(n, pt(0, 0)));
  const ref = `%<\\AcObjProp Object(%<\\_ObjId ${(Array.isArray(c) ? c[0] : c as { id: number }).id ?? c}>%).Radius \\f "%lu2%pr1">%`; d.add({ type: 'text', p: pt(0, 0), h: 2, rot: 0, s: '', ha: 0, va: 0, fld: { t: `R=%<\\AcExpr (${ref}*3) \\f "%lu2%pr2">%`, v: '' } }); updateFields(d);
  const o = writeDxf(d), l = tails(o); expect(l).toHaveLength(5); const by = (s: string) => l.find(x => x.text === s);
  expect(by('5')).toMatchObject({ st: '59', ty: '1', int: '5' }); expect(by('5.25')).toMatchObject({ st: '59', ty: '2', real: '5.25', len: '4' }); expect(by('####')).toMatchObject({ st: '43', ty: '1', int: '0' }); expect(by('6.00')).toMatchObject({ ty: '2', real: '6.0' }); expect(by('2.0')).toMatchObject({ ty: '2', real: '2.0' });
});
it('keeps the value stored in the file while the field is unchanged', () => {
  const o = make(false).replace(/\n94\n59\n/, '\n94\n27\n').replace(/\n90\n1\n91\n5\n/, '\n90\n2\n140\n5.0004\n'), d = readDxf(o).doc; expect(tails(writeDxf(d))[0]).toMatchObject({ st: '27', real: '5.0004' });
  const e = tab(d), t = e.def.tab; d.replace(e.id, withTab(e, setCell(t, 1, 0, typed(t.cells[1][0], '9')))); updateFields(d); expect(tails(writeDxf(d))[0]).toMatchObject({ st: '59', ty: '1', int: '9', text: '9' });
});
