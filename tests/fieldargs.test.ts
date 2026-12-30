import { describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { pt } from '../src/core/geom';
import { TextS, line } from '../src/core/entities';
import { readDxf, writeDxf } from '../src/core/dxf';
import { blank, calcTab, stdStyle, tabIns } from '../src/core/table';

type P = [string, string];
const records = (dxf: string) => { const l = dxf.split(/\r?\n/), recs: P[][] = []; for (let i = 0; i + 1 < l.length; i += 2) { const p: P = [l[i].trim(), l[i + 1]]; if (p[0] === '0') recs.push([p]); else recs.at(-1)!.push(p); } return recs; };
/** Các bản ghi FIELD: tên bộ tính, tham chiếu và dữ liệu con theo tên. */
const fields = (dxf: string) => {
  return records(dxf).filter(r => r[0][1] === 'FIELD').map(r => {
    const a = r.findIndex(p => p[0] === '93'), z = r.findIndex(p => p[0] === '7' && p[1] === 'ACFD_FIELD_VALUE'), sub: Record<string, P[]> = {}; let at: P[] = [];
    for (const p of r.slice(a + 1, z)) if (p[0] === '6') sub[p[1]] = at = []; else at.push(p);
    for (const s of Object.values(sub)) expect(s.at(-1)).toEqual(['304', 'ACVALUE_END']); expect(+r[a][1]).toBe(Object.keys(sub).length);
    return { ev: r.find(p => p[0] === '1')![1], obj: r.find(p => p[0] === '331')?.[1], sub, rec: r };
  });
};
const text = (t: string, v: string): TextS => ({ type: 'text', p: pt(0, 0), h: 2, rot: 0, s: v, ha: 0, va: 0, fld: { t, v } });
const setup = () => {
  const d = new Doc(), id = d.add(line(pt(0, 0), pt(180, 0))), len = `%<\\AcObjProp Object(%<\\_ObjId ${id}>%).Length \\f "%lu2%pr2">%`;
  d.add(text(len, '180.00')); d.add(text('%<\\AcVar CustomDP.Công suất>%', '400')); d.add(text('%<\\AcVar Date \\f "yyyy">%', '2020')); d.add(text(`%<\\AcExpr (${len}*2) \\f "%lu2%pr0">%`, '360')); d.add(text('%<\\AcVar CustomDP.Không có>%', '----'));
  const t = { ...blank(stdStyle(), 1, 1, 30), noTitle: true, noHead: true, rows: [10], cells: [[{ s: '180.00', fld: { t: len, v: '180.00' } }]] }; d.add(tabIns(calcTab(t, d.env()), pt(0, 50), 1)); return { d, id };
};
describe('dữ liệu con của trường trong DXF: AutoCAD tính lại theo đây', () => {
  const check = (dxf: string) => {
    const fs = fields(dxf), v = fs.filter(f => f.ev === 'AcVar'), o = fs.filter(f => f.ev === 'AcObjProp'), h = records(dxf).find(r => r[0][1] === 'LINE' && r.some(p => p[0] === '11' && +p[1] === 180))!.find(p => p[0] === '5')![1];
    expect(v).toHaveLength(3); for (const n of ['Date', 'CustomDP.']) expect(v.some(f => f.sub.Variable.find(p => p[0] === '1')![1].startsWith(n))).toBe(true); for (const f of v) expect(f.sub.Variable.slice(0, 2)).toEqual([['93', '2'], ['90', '4']]);
    expect(o).toHaveLength(3); for (const f of o) { expect(f.obj).toBe(h); expect(f.sub.ObjectPropertyId.slice(0, 3)).toEqual([['93', '2'], ['90', '64'], ['330', h]]); expect(f.sub.ObjectPropertyName.slice(0, 3)).toEqual([['93', '2'], ['90', '4'], ['1', 'Length']]); }
    for (const f of fs) if (f.ev === 'AcExpr' || f.ev === '_text') expect(f.sub.Variable ?? f.sub.ObjectPropertyId).toBeUndefined(); return fs;
  };
  it('biến và thuộc tính đối tượng mang đủ tên, handle; ghi lại nhiều lần không nhân đôi', () => {
    const { d } = setup(); let s = writeDxf(d); check(s); for (let i = 0; i < 2; i++) { const b = readDxf(s).doc; expect(b.list().filter(e => e.type === 'text' && e.fld)).toHaveLength(5); s = writeDxf(b); check(s); }
  });
  it('mục riêng của file gốc còn nguyên, kể cả khi giá trị đã đổi; file đời trước thiếu mục thì được bù', () => {
    const { d } = setup(), opt = '6\nACAD_ROUNDTRIP_2008_FIELD_EVALOPTION\n93\n2\n90\n1\n91\n63\n94\n0\n300\n\n302\n\n304\nACVALUE_END\n', s = writeDxf(d).replace(/\r/g, '').replace(/(\n\s*93\n)\s*2\n(\s*6\nObjectPropertyId\n)/g, (_, a, b) => `${a}3\n${opt}${b}`), b = readDxf(s).doc; expect(s).toContain('EVALOPTION');
    const has = (x: string) => check(x).filter(f => f.ev === 'AcObjProp').every(f => f.sub.ACAD_ROUNDTRIP_2008_FIELD_EVALOPTION?.some(p => p[0] === '91' && p[1] === '63')); expect(has(writeDxf(b))).toBe(true);
    const e = b.list().find(e => e.type === 'text')! as TextS & { id: number }; b.replace(e.id, { ...e, s: '170.00', fld: { ...e.fld!, v: '170.00' } }); expect(has(writeDxf(b))).toBe(true);
    const old = s.replace(/(\n\s*93\n)\s*\d\n(?:\s*6\n(?:.*\n)*?\s*304\nACVALUE_END\n)+?(\s*7\nACFD_FIELD_VALUE)/g, '$10\n$2'); expect(old).not.toContain('ObjectPropertyName'); check(writeDxf(readDxf(old).doc));
  });
  it('đối tượng nguồn đã mất: tham chiếu 0 ở cả hai chỗ', () => {
    const { d, id } = setup(), L = (n: number) => `%<\\AcObjProp Object(%<\\_ObjId ${n}>%).Length>%`; d.add(text(`${L(0)} / ${L(id)}`, '#### / 180')); const f = fields(writeDxf(d)).filter(f => f.ev === 'AcObjProp' && f.obj === '0'); expect(f).toHaveLength(1); expect(f[0].sub.ObjectPropertyId).toContainEqual(['330', '0']);
  });
  it('trường trong định nghĩa khối trỏ tới đối tượng ngoài khối không sinh bộ tính lạ', () => {
    const d = new Doc(); d.defineBlock({ name: 'K', base: pt(0, 0), ents: [{ ...text('%<\\AcExpr (Table(%<\\_ObjId #0>%).B2)>%', '7'), id: 1, layer: '0' }] as never }); d.add({ type: 'insert', def: d.block('K')!, p: pt(0, 0), sx: 1, sy: 1, rot: 0 }); expect(fields(writeDxf(d)).map(f => f.ev).sort()).toEqual(['AcExpr', '_text']);
  });
});
