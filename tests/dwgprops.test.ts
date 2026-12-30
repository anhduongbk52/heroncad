import { describe, expect, it } from 'vitest';
import { Doc, mkLayer } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { lackProps } from '../src/core/dwgprops';
import { expand, explodeInsert } from '../src/core/blocks';
import { evalTpl } from '../src/core/field';
import { updateFields } from '../src/core/table';
import { COMMANDS } from '../src/core/commands';
import { CMDLINE } from '../src/core/cmdline';
import { Runner } from '../src/core/runner';
import { pt } from '../src/core/geom';
import type { Entity, InsertS, TextS } from '../src/core/entities';

const F = (n: string, f = '') => `%<\\AcVar CustomDP.${n}${f && ` \\f "${f}"`}>%`, T = (t: string, v: string, y = 0): TextS => ({ type: 'text', p: pt(0, y), h: 2, rot: 0, s: v, ha: 0, va: 0, fld: { t, v } });
const S = (d: Doc, i: number) => (d.list()[i] as TextS).s, seg = (y: number) => ({ type: 'line' as const, a: pt(0, y), b: pt(9, y) });
const info = { title: 'Bản vẽ ^ mẫu', comments: 'dòng 1\ndòng 2', custom: [['Số hiệu', 'A 01'], ['Tên có dấu cách', ' có cách '], ['Rỗng', ''], ['a', 'x^y']] as [string, string][] };

describe('thuộc tính bản vẽ', () => {
  it('ghi rồi đọc lại đủ, đúng thứ tự, có dấu, rỗng, dấu cách, nhiều dòng', () => {
    const d = new Doc(); d.setInfo(info); const s = writeDxf(d); expect(readDxf(s).doc.info).toEqual(info); expect(s).toContain('$CUSTOMPROPERTYTAG\r\n1\r\nS\\U+1ED1 hi\\U+1EC7u\r\n9\r\n$CUSTOMPROPERTY\r\n1\r\nA 01'); d.undo(); expect(d.info.custom).toEqual([]);
  });
  it('tính trường: tên riêng, mục có sẵn, chữ hoa, rỗng, không tồn tại', () => {
    const d = new Doc(); d.setInfo(info); const e = (t: string) => evalTpl(t, d.env());
    expect([e(F('Số hiệu')), e(F('số HIỆU')), e(F('Rỗng')), e(F('không có')), e('%<\\AcVar Title \\f "%tc1">%'), e('%<\\AcVar Author>%'), e(F('Tên có dấu cách', '%tc1'))]).toEqual(['A 01', 'A 01', '', '####', 'BẢN VẼ ^ MẪU', '', ' CÓ CÁCH ']);
  });
  it('mở file: không thay chữ đang có bằng ####, kê thuộc tính thiếu; thêm vào thì trường đổi theo, kể cả trong khối', () => {
    const d = new Doc(); d.add(T(`Máy ${F('Máy')} - ${F('Lạ')}`, 'Máy cũ - giữ')); d.add(T(F('Lạ'), 'giữ', 5));
    d.defineBlock({ name: 'KHUNG', base: pt(0, 0), ents: [{ ...T(F('Máy'), 'cũ'), layer: '0', id: 1 } as Entity] }); d.add({ type: 'insert', def: d.block('KHUNG')!, p: pt(9, 9), sx: 1, sy: 1, rot: 0 });
    const r = readDxf(writeDxf(d)).doc; updateFields(r, true); expect([S(r, 0), S(r, 1)]).toEqual(['Máy cũ - giữ', 'giữ']); expect(lackProps(r)).toEqual([{ name: 'Máy', n: 2 }, { name: 'Lạ', n: 2 }]);
    const h = new Runner(r); h.register([...COMMANDS, ...CMDLINE]); h.start('-DWGPROPS'); h.submit('Máy'); h.submit('mới'); expect((expand(r.list()[2] as InsertS)[0] as TextS).s).toBe('mới');
    h.start('-DWGPROPS'); h.submit('Lạ'); h.submit('có'); expect([S(r, 0), S(r, 1)]).toEqual(['Máy mới - có', 'có']); expect(lackProps(r)).toEqual([]);
  });
  it('chữ chỉ có dấu cách vẫn giữ trường; một tham chiếu mất từ trước không làm mất các trường khác', () => {
    const d = new Doc(); d.setInfo({ custom: [['a', ' '], ['b', '5']] }); d.add(T(F('a'), ' ')); const dead = '%<\\AcExpr (Table(%<\\_ObjId 0>%).A1)>%'; d.add(T(`${F('b')} x ${dead} y`, '5 x #### y', 5));
    const r = readDxf(writeDxf(d)); expect(r.converted).toEqual({}); expect(r.doc.list().map(e => (e as TextS).fld?.t)).toEqual([F('a'), `${F('b')} x ${dead} y`]);
    r.doc.setInfo({ custom: [['a', 'có'], ['b', '7']] }); updateFields(r.doc, true); expect([S(r.doc, 0), S(r.doc, 1)]).toEqual(['có', '7 x #### y']);
  });
  it('biến HEADER không dùng tới được ghi lại nguyên', () => {
    const s = writeDxf(new Doc()).replace('$MEASUREMENT\r\n70\r\n1', '$MEASUREMENT\r\n70\r\n0\r\n9\r\n$LIMMAX\r\n10\r\n420.0\r\n20\r\n297.0\r\n9\r\n$USERR1\r\n40\r\n2.5').replace('$CECOLOR\r\n62\r\n256', '$CECOLOR\r\n62\r\n0').replace('$CELTYPE\r\n6\r\nByLayer', '$CELTYPE\r\n6\r\nByBlock');
    const r = readDxf(s).doc, o = writeDxf(r); for (const x of ['$MEASUREMENT\r\n70\r\n0', '$LIMMAX\r\n10\r\n420.0\r\n20\r\n297.0', '$USERR1\r\n40\r\n2.5', '$CECOLOR\r\n62\r\n0', '$CELTYPE\r\n6\r\nByBlock']) expect(o).toContain(x);
    expect(o.match(/\$MEASUREMENT/g)).toHaveLength(1); const id = r.add(seg(0)); expect(r.get(id)).toMatchObject({ color: 0, ltype: 'BYBLOCK' }); expect(r.fork().vars).toBe(r.vars);
  });
});
describe('ByBlock ngoài khối', () => {
  const by = { color: 0, ltype: 'BYBLOCK', lw: -2 }, make = () => { const d = new Doc(); d.addLayer(mkLayer('Đứt', 1, 'DASHED')); d.updateLayer('Đứt', { lw: 50 }); return d; };
  it('giữ nguyên khi lưu, vẽ thành nét liền màu 7 bề dày mặc định', () => {
    const d = make(); d.add(seg(0), { layer: 'Đứt', ...by }); d.add(seg(1), { layer: 'Đứt' }); const r = readDxf(writeDxf(d)).doc, [a, b] = r.list();
    expect(a).toMatchObject({ layer: 'Đứt', ...by }); expect([r.colorOf(a), r.ltypeOf(a), r.lwOf(a)]).toEqual([7, 'CONTINUOUS', -3]); expect([r.colorOf(b), r.ltypeOf(b), r.lwOf(b)]).toEqual([1, 'DASHED', 50]);
  });
  it('trong khối thì theo lần chèn; EXPLODE trả về ByBlock và layer gốc, BURST giữ hình đang thấy', () => {
    const d = make(); d.addLayer(mkLayer('Khác', 3)); const ents = [{ ...seg(0), layer: 'Khác', ...by, id: 1 }, { ...seg(1), layer: '0', id: 2 }] as Entity[]; d.defineBlock({ name: 'K', base: pt(0, 0), ents });
    const at = (p: object) => d.get(d.add({ type: 'insert', def: d.block('K')!, p: pt(0, 0), sx: 1, sy: 1, rot: 0 }, { layer: 'Đứt', ...p }))! as Entity & InsertS, look = (e: Entity) => [d.colorOf(e), d.ltypeOf(e), d.lwOf(e)];
    expect(look(expand(at({}))[0])).toEqual([1, 'DASHED', 50]); expect(look(expand(at({ color: 5, ltype: 'CENTER', lw: 35 }))[0])).toEqual([5, 'CENTER', 35]); expect(look(expand(at(by))[0])).toEqual([7, 'CONTINUOUS', -3]);
    expect(look(d.fixed(explodeInsert(at({}))[0]))).toEqual([1, 'DASHED', 50]);
    const h = new Runner(d); h.register(COMMANDS); const n = d.list().length; h.sel.add(at({ color: 5 }).id); h.start('EXPLODE'); const l = d.list().slice(n); expect(l[0]).toMatchObject({ layer: 'Khác', ...by }); expect(l[1].layer).toBe('0'); expect(l[1].color).toBeUndefined();
  });
});
