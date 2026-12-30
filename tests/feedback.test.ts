import { describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { Runner, rubber } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { pt } from '../src/core/geom';
import type { DimS, TextS } from '../src/core/entities';
import { setDimStyles, setTextStyles, useDim, useText } from '../src/core/dimcmd';
import { ltHint } from '../src/core/ltfit';

const dim = (d: Doc) => d.add({ type: 'dim', kind: 'linear', p1: pt(0, 0), p2: pt(10, 0), p3: pt(5, 5), rot: 0, ...d.dimProps('linear') } as DimS), h = (d: Doc, id: number) => (d.get(id) as DimS).h;
describe('cỡ chữ của kích thước theo kiểu', () => {
  it('chọn kích thước rồi chọn kiểu khác thì đổi cỡ chữ, kiểu hiện hành giữ nguyên', () => {
    const d = new Doc(), a = dim(d), b = dim(d), s = d.dimCur(); d.dimStyles = [...d.dimStyles, { ...s, name: 'To', txt: s.txt * 4 }, { ...s, name: 'To$0', txt: s.txt * 6 }];
    const was = h(d, a); expect(useDim(d, [a], 'To')).toBe(1); expect(h(d, a)).toBeCloseTo(was * 6); expect(h(d, b)).toBe(was); expect(d.dimStyle).toBe(s.name); d.undo(); expect(h(d, a)).toBe(was);
  });
  it('sửa kiểu, sửa chiều cao cố định của kiểu chữ', () => {
    const d = new Doc(), t = { ...d.styles[0], name: 'Cao', h: 3 }; d.styles = [...d.styles, t]; const s = d.dimCur(), n = { ...s, txt: 7 }; let a = dim(d); setDimStyles(d, d.dimStyles.map(x => (x === s ? n : x)), new Map([[n, s]])); expect(h(d, a)).toBeCloseTo(7 * (s.scale || 1));
    const f = { ...n, name: 'CoDinh', st: t }; d.dimStyles = [...d.dimStyles, f]; d.dimStyle = 'CoDinh'; a = dim(d); expect(h(d, a)).toBeCloseTo(3 * (s.scale || 1));
    const t2 = { ...t, h: 9 }; setTextStyles(d, d.styles.map(x => (x === t ? t2 : x)), new Map([[t2, t]])); expect(h(d, a)).toBeCloseTo(9 * (s.scale || 1)); expect((d.get(a) as DimS).st).toBe(t2);
  });
  it('đổi kiểu cho chữ đang chọn', () => {
    const d = new Doc(), t = { ...d.styles[0], name: 'Cao', h: 3, wf: 0.7 }; d.styles = [...d.styles, t]; const a = d.add({ type: 'text', p: pt(0, 0), h: 2, rot: 0, s: 'A', ha: 0, va: 0 }); useText(d, [a], t); expect(d.get(a) as TextS).toMatchObject({ h: 3, wf: 0.7, st: t });
  });
});
describe('đường dóng từ điểm gốc', () => {
  const at = (r: Runner) => rubber(r.req, r.req?.kind === 'point' ? r.req.preview?.(pt(7, 3)) : []);
  it('MOVE và COPY có, LINE đã tự vẽ', () => {
    const r = new Runner(new Doc()); r.register(COMMANDS); r.start('LINE'); r.submit('0,0'); expect(at(r)).toBeNull(); r.submit('10,0'); r.submit('');
    for (const c of ['MOVE', 'COPY']) { r.sel = new Set(r.doc.list().map(e => e.id)); r.start(c); if (r.req?.kind === 'select') r.submit(''); expect(at(r)).toBeNull(); r.submit('0,0'); expect(at(r)).toEqual(pt(0, 0)); r.cancel(true); }
  });
});
describe('nhắc khi kiểu nét trông như nét liền', () => {
  it('quá nhỏ, quá dài, vừa', () => {
    const d = new Doc(), id = d.add({ type: 'line', a: pt(0, 0), b: pt(1000, 0) }); d.setProps([id], { ltype: 'CENTER' }); const e = () => [d.get(id)!];
    expect(ltHint(d, e())).toBeNull(); d.setLtscale(0.02); expect(ltHint(d, e())).toContain('LTSCALE'); d.setLtscale(100); expect(ltHint(d, e())).toContain('LTSCALE'); d.setLtscale(1); d.setProps([id], { ltype: undefined }); expect(ltHint(d, e())).toBeNull();
  });
});
