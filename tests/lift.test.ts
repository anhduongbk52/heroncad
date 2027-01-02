/** Cao độ Z, độ dày, đa tuyến 3D, hình nghiêng. Số liệu các lệnh đo bằng AutoCAD 2027. */
import { describe, expect, it } from 'vitest';
import { COMMANDS } from '../src/core/commands';
import { expand } from '../src/core/blocks';
import { Doc } from '../src/core/doc';
import { bbox, type CircleS, type LineS, type PolyS, type Shape } from '../src/core/entities';
import { grips, moveGrip, subCurve } from '../src/core/ops';
import { mkSpline, type SplineS } from '../src/core/spline';
import { type Lift, axes, flatOf, withLift, xf3 } from '../src/core/lift';
import { readDxf, writeDxf } from '../src/core/dxf';
import { type Pt, pt } from '../src/core/geom';
import { Runner } from '../src/core/runner';
import { Scr } from '../src/core/scr';
import { openBlock, saveBlock } from '../src/core/clip';

type G = [number, string][];
const E: Record<string, string> = {
  L: 'LINE|10|0|20|0|30|5|11|10|21|0|31|8|39|2', C: 'CIRCLE|39|2|10|5|20|5|30|6|40|3', A: 'ARC|39|2|10|5|20|5|30|6|40|3|50|0|51|114.591559',
  P: 'LWPOLYLINE|90|3|70|0|38|4|39|2|10|0|20|0|10|10|20|0|10|10|20|10', T: 'TEXT|39|2|10|1|20|1|30|7|40|1|1|ab', M: 'MTEXT|10|1|20|1|30|7|40|1|71|7|1|ab', O: 'POINT|10|1|20|1|30|7|39|2', I: 'INSERT|2|KB|10|1|20|1|30|9|41|2|42|2|43|3',
  N: 'CIRCLE|39|2|10|5|20|5|30|6|40|3|210|0|220|0|230|-1', X: 'CIRCLE|39|2|10|5|20|5|30|6|40|3|210|0.6|220|0|230|0.8', XT: 'TEXT|10|1|20|1|30|7|40|1|1|ab|210|0.6|220|0|230|0.8', XI: 'INSERT|2|KB|10|1|20|1|30|9|210|0.6|220|0|230|0.8',
  X1: 'LINE|39|2|10|0|20|0|30|5|11|10|21|0|31|8|210|0.6|220|0|230|0.8', E: 'ELLIPSE|10|1|20|1|30|7|11|4|21|0|31|3|210|-0.6|220|0|230|0.8|40|0.5|41|0|42|6.283185307179586',
  D: 'POLYLINE|66|1|10|0|20|0|30|0|70|8|0|VERTEX|10|0|20|0|30|1|70|32|0|VERTEX|10|10|20|0|30|5|70|32|0|VERTEX|10|10|20|10|30|9|70|32|0|SEQEND',
};
const pairs = (s: string) => { const a = s.split('|'), o: string[] = []; for (let i = 1; i < a.length; i += 2) o.push(a[i], a[i + 1]); return `0\n${a[0]}\n8\n0\n${o.join('\n')}\n`; };
const KB = `0\nBLOCK\n2\nKB\n70\n0\n10\n0\n20\n0\n30\n1\n${pairs('LINE|39|1|10|0|20|0|30|2|11|1|21|0|31|3')}${pairs('CIRCLE|10|0|20|0|30|4|40|1')}0\nENDBLK\n`;
const load = (...k: string[]) => readDxf(`0\nSECTION\n2\nBLOCKS\n${KB}0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${k.map(x => pairs(E[x] ?? x)).join('')}0\nENDSEC\n0\nEOF\n`);
/** Các bản ghi trong phần ENTITIES của file ghi ra. */
const recs = (d: Doc): { t: string; g: G }[] => { const l = writeDxf(d).split(/\r?\n/), out: { t: string; g: G }[] = []; let on = false; for (let i = 0; i + 1 < l.length; i += 2) { if (l[i].trim() === '2' && l[i + 1] === 'ENTITIES') on = true; else if (on && l[i].trim() === '0') { if (l[i + 1] === 'ENDSEC') break; out.push({ t: l[i + 1], g: [] }); } else if (on) out.at(-1)!.g.push([+l[i], l[i + 1]]); } return out; };
const run = (d: Doc, ...ls: string[]) => { const h = new Runner(d), log: string[] = []; h.log = s => { log.push(s); }; h.register(COMMANDS); h.view.box = () => ({ x0: -60, y0: -60, x1: 60, y1: 60 }); for (const l of ls) { const s = new Scr(h, l.split('|').join('\n') + '\n'); s.begin(); for (;;) { const r = s.step(); if (r.at === 'end') break; if (r.at === 'stop') throw new Error(r.why); } } return log; };
/** want: các cặp "mã=giá trị" phải có trong bản ghi thứ i. */
const has = (r: { t: string; g: G } | undefined, type: string, want: string) => { expect(r?.t).toBe(type); for (const w of want.split(' ')) { const [c, v] = w.split('='), all = r!.g.filter(g => g[0] === +c).map(g => +g[1]); expect(all.some(x => Math.abs(x - +v) < 2e-3), `${type} ${w}: ${all}`).toBe(true); } };

describe('cao độ, độ dày, hình nghiêng', () => {
  it('mở rồi lưu còn nguyên, không báo mất', () => {
    const r = load(...Object.keys(E)), s = recs(readDxf(writeDxf(r.doc)).doc).filter(x => x.t !== 'VERTEX' && x.t !== 'SEQEND'); expect(r.converted).toEqual({});
    const want = ['30=5 31=8 39=2', '30=6 39=2', '30=6 39=2', '38=4 39=2', '30=7 39=2', '30=7', '30=7 39=2', '30=9 43=3', '10=-5 30=-6 39=-2', '10=5 30=6 39=2 210=0.6 230=0.8', '10=1 20=1 30=7 210=0.6', '10=1 20=1 30=9 210=0.6', '30=5 31=8 39=2 210=0.6', '10=1 30=7 11=4 31=3 210=-0.6 40=0.5', '70=8'];
    want.forEach((w, i) => has(s[i], E[Object.keys(E)[i]].split('|')[0], w));
    expect(recs(r.doc).filter(x => x.t === 'VERTEX').map(x => x.g.find(g => g[0] === 30)![1])).toEqual(['1.0', '5.0', '9.0']);
  });
  it('khối: cao độ điểm chèn và hình bên trong', () => { const s = writeDxf(load('I').doc).replace(/\r/g, ''), b = s.slice(s.indexOf('AcDbBlockBegin\n2\nKB\n')); expect(b).toMatch(/^AcDbBlockBegin\n2\nKB\n70\n0\n10\n0.0\n20\n0.0\n30\n1.0\n/); expect(b).toMatch(/AcDbLine\n39\n1.0\n10\n0.0\n20\n0.0\n30\n2.0\n11\n1.0\n21\n0.0\n31\n3.0\n/); });
  const cmd = (name: string, line: string, want: Record<string, string>) => it(name + ' như AutoCAD', () => { for (const [k, w] of Object.entries(want)) { const d = load(k).doc; run(d, line); const v = recs(d); w.split(' / ').forEach((x, i) => has(v[i], i ? 'VERTEX' : E[k].split('|')[0], x)); } });
  cmd('MOVE', 'MOVE|ALL||0,0|3,4', { L: '10=3 20=4 30=5 11=13 31=8 39=2', C: '10=8 30=6 39=2', P: '38=4 39=2', X: '10=9 20=2.6 30=7.8 39=2', XT: '10=5 20=-1.4 30=8.8', XI: '10=5 20=-1.4 30=10.8', E: '10=4 20=5 30=7 11=4 31=3 210=-0.6', D: '70=8 / 10=3 30=1 / 10=13 30=5 / 20=14 30=9' });
  cmd('ROTATE', 'ROTATE|ALL||0,0|30', { L: '11=8.66 21=5 30=5 31=8', X: '10=5 20=5 30=6 210=0.5196 220=0.3 230=0.8', XT: '10=1 20=1 30=7 50=0 210=0.5196', XI: '10=1 20=1 30=9 50=0 210=0.5196', X1: '11=8.66 31=8 39=2 210=0.5196', E: '10=0.366 30=7 11=3.464 21=2 31=3 210=-0.5196', I: '30=9 43=3 50=30' });
  cmd('SCALE', 'SCALE|ALL||1,0|2', { L: '10=-1 30=10 11=19 31=16 39=4', C: '10=9 20=10 30=12 40=6 39=4', A: '30=12 39=4', P: '38=8 39=4', T: '30=14 39=4', M: '30=14', O: '30=14 39=4', I: '20=2 30=18 41=4 43=6', X: '10=10 20=10.8 30=11.4 39=4', XT: '10=2 20=2.8 30=13.4 40=2', XI: '10=2 20=2.8 30=17.4 41=2', E: '30=14 11=8 31=6', D: '70=8 / 10=-1 30=2 / 10=19 30=10 / 20=20 30=18' });
  cmd('MIRROR', 'MIRROR|ALL||0,0|3,4|Y', { L: '11=-2.8 21=9.6 30=5 31=8 39=2', I: '30=9 43=3', X: '10=-5 20=5 30=6 210=-0.168 220=0.576 230=0.8', XT: '20=1 30=7 50=0 210=-0.168', X1: '31=8 210=-0.168', D: '70=8 / 30=1 / 10=-2.8 30=5 / 10=6.8 30=9' });
  it('BREAK, LENGTHEN, STRETCH tính cao độ theo độ dốc', () => {
    let d = load('L').doc; run(d, 'BREAK|8,0|F|2,0|4,0'); let s = recs(d); has(s[0], 'LINE', '30=5 11=2 31=5.6 39=2'); has(s[1], 'LINE', '10=4 30=6.2 31=8 39=2');
    d = load('C').doc; run(d, 'BREAK|8,5|F|8,5|5,8'); has(recs(d)[0], 'ARC', '30=6 39=2');
    d = load('D').doc; run(d, 'BREAK|8,0|F|2,0|4,0'); s = recs(d).filter(x => x.t === 'VERTEX'); [[0, 1], [2, 1.8], [4, 2.6], [10, 5], [10, 9]].forEach(([x, z], i) => has(s[i], 'VERTEX', `10=${x} 30=${z}`));
    d = load('D').doc; run(d, 'STRETCH|C|9,-1|11,1||0,0|3,4'); has(recs(d)[2], 'VERTEX', '10=13 20=4 30=5');
  });
  it('OFFSET, EXPLODE mang cao độ và độ dày', () => {
    let d = load('P').doc; run(d, 'OFFSET|1|2,0|2,5|'); has(recs(d)[1], 'LWPOLYLINE', '38=4 39=2'); d = load('C').doc; run(d, 'OFFSET|1|8,5|20,5|'); const o = recs(d)[1]; has(o, 'CIRCLE', '30=6 40=4'); expect(o.g.some(g => g[0] === 39)).toBe(false);
    d = load('P').doc; run(d, 'EXPLODE|ALL|'); has(recs(d)[1], 'LINE', '30=4 31=4 39=2'); d = load('D').doc; run(d, 'EXPLODE|ALL|'); has(recs(d)[1], 'LINE', '30=5 31=9');
    d = load('XI').doc; run(d, 'EXPLODE|ALL|'); has(recs(d)[0], 'LINE', '10=5.2 20=1 30=8.6 11=5.8 21=2 31=9.4 39=1 210=0.6'); has(recs(d)[1], 'CIRCLE', '10=1 20=1 30=12 40=1 210=0.6');
    d = load('I').doc; run(d, 'EXPLODE|ALL|'); has(recs(d)[0], 'LINE', '30=12 31=15 39=3');
  });
  it('không nối hình khác cao độ, không làm trơn đa tuyến 3D', () => {
    const d = load('LINE|10|0|20|0|30|5|11|8|21|0|31|5', 'LINE|10|8|20|0|30|0|11|8|21|9|31|0').doc; expect(() => run(d, 'JOIN|ALL|')).toThrow(/cao độ Z/); expect(d.list()).toHaveLength(2);
    const e = load('D').doc; expect(() => run(e, 'PEDIT|5,0|F|')).toThrow(/3D/); expect(recs(e).filter(x => x.t === 'VERTEX')).toHaveLength(3);
  });
  it('bo góc, kéo dài, đổi thành đa tuyến giữ cao độ', () => {
    let d = load('LINE|39|2|10|0|20|0|30|5|11|8|21|0|31|5', 'LINE|39|2|10|10|20|2|30|5|11|10|21|10|31|5').doc; run(d, 'FILLET|R|2', 'FILLET|5,0|10,8'); let s = recs(d); has(s[0], 'LINE', '30=5 31=5 11=8 39=2'); has(s[2], 'ARC', '30=5 39=2 40=2');
    d = load('L', 'LINE|10|15|20|-3|11|15|21|3').doc; run(d, 'EXTEND|15,2||9,0|'); has(recs(d)[0], 'LINE', '30=5 11=15 31=9.5');
    d = load('LINE|39|2|10|0|20|0|30|5|11|8|21|0|31|5').doc; run(d, 'PEDIT|5,0|Y|'); s = recs(d); has(s[0], 'LWPOLYLINE', '38=5 39=2');
  });
  it('kích thước giữ cao độ từng điểm gốc', () => { const r = load('DIMENSION|10|10|20|-3|30|1|11|5|21|-1|31|1|70|0|1|x|13|0|23|0|33|5|14|10|24|0|34|6'); expect(r.converted).toEqual({}); run(r.doc, 'MOVE|ALL||0,0|3,4'); has(recs(r.doc)[0], 'DIMENSION', '10=13 30=1 33=5 34=6'); });
  it('khối nghiêng: hình nhìn thấy là hình chiếu đúng chỗ', () => { const d = load('XI').doc, e = expand(d.list()[0] as never)[0] as unknown as { a: Pt; b: Pt }; expect([e.a.x, e.a.y, e.b.x, e.b.y].map(v => +v.toFixed(3))).toEqual([5.2, 1, 5.8, 2]); });
  it('lệnh làm hỏng hình nghiêng thì báo; hoàn tác trả lại', () => { const d = load('X').doc, e = d.list()[0]; d.replace(e.id, { type: 'circle', c: { x: 0, y: 0 }, r: 2 }); expect(d.flattened).toBe(1); d.undo(); has(recs(d)[0], 'CIRCLE', '210=0.6 30=6'); });
});
describe('cao độ Z, đợt kiểm thứ hai', () => {
  const zs = (d: Doc, t: string) => recs(d).filter(r => r.t === t).map(r => +r.g.find(g => g[0] === 30)![1]), LN = 'LINE|10|0|20|0|30|5|11|10|21|0|31|8';
  const cir = (s: string) => { const d = load(s).doc; run(d, 'EXPLODE|ALL|'); return recs(d).find(r => r.t === 'CIRCLE' || r.t === 'ELLIPSE')!; };
  it('OVERKILL giữ các đường khác cao độ, vẫn xóa đường trùng hẳn', () => { const at = (a: number, b = a) => `LINE|10|0|20|0|30|${a}|11|10|21|0|31|${b}`, left = (...k: string[]) => { const d = load(...k).doc; run(d, '-OVERKILL|ALL||'); return d.list().length; }; expect(left(at(5), at(9))).toBe(2); expect(left(at(5), at(5))).toBe(1); expect(left(at(5, 8), at(5))).toBe(2); expect(left(at(0), at(5))).toBe(2); });
  it('INSERT thiếu mã 43: tỷ lệ Z là 1, không phải tỷ lệ X', () => { const k = 'INSERT|2|KB|10|0|20|0|30|10|41|0.5|42|'; has(cir(k + '0.5'), 'CIRCLE', '30=13'); has(cir(k + '1.5'), 'ELLIPSE', '30=13'); has(recs(load(k + '1.5').doc)[0], 'INSERT', '43=1'); });
  it('INSERT lật xuống, thiếu mã 43: hình bên trong nằm phía dưới', () => has(cir('INSERT|2|KB|10|0|20|0|30|10|210|0|220|0|230|-1'), 'CIRCLE', '30=-13'));
  it('mở khối ra sửa rồi lưu: hình giữ cao độ', () => { const d = load('INSERT|2|KB|10|0|20|0|30|10').doc, z = () => (expand(d.list()[0] as never) as any[]).map(e => e.lift?.z), was = z(), b = d.block('KB')!; expect(saveBlock(d, openBlock(d, b), 'KB')).toBeNull(); expect(z()).toEqual(was); });
  it('MEASURE spline 3D khi bấm đúng đầu đường', () => {
    const d = new Doc(); d.add(withLift(mkSpline(3, [0, 0, 0, 0, 1, 1, 1, 1], [pt(0, 0), pt(10, 10), pt(20, -5), pt(30, 0)])!, { zs: [0, 5, 10, 5] })); run(d, 'MEASURE|0,0|9'); const p = recs(d).filter(r => r.t === 'POINT'); expect(p.length).toBe(3); expect(p.every(r => r.g.some(([c, v]) => c === 30 && +v > 0))).toBe(true);
  });
  it('DIVIDE, MEASURE theo chiều dài thật, điểm nằm trên đường', () => {
    const a = load(LN).doc; run(a, 'DIVIDE|5,0|4'); expect(zs(a, 'POINT')).toEqual([5.75, 6.5, 7.25]);
    const b = load(LN).doc; run(b, 'MEASURE|1,0|3'); const p = recs(b).filter(r => r.t === 'POINT'); [[2.873479, 5.862044], [5.746958, 6.724087], [8.620437, 7.58613]].forEach(([x, z], i) => has(p[i], 'POINT', `10=${x} 30=${z}`));
    const c = load('CIRCLE|10|0|20|0|30|6|40|3').doc; run(c, 'DIVIDE|3,0|4'); expect(zs(c, 'POINT')).toEqual([6, 6, 6, 6]); });
  it('REGION giữ cao độ; cạnh lệch cao độ thì từ chối', () => {
    const d = load('CIRCLE|10|5|20|5|30|6|40|3').doc; run(d, 'REGION|ALL||'); const r = recs(d)[0]; has(r, 'LWPOLYLINE', '38=6');
    const e = (x: number, y: number, a: number, b: number, z: number) => `LINE|10|${x}|20|${y}|30|${z}|11|${a}|21|${b}|31|${z}`, m = load(e(0, 0, 9, 0, 1), e(9, 0, 9, 9, 1), e(9, 9, 0, 0, 2)).doc; try { run(m, 'REGION|ALL||'); } catch { /* lệnh báo lỗi */ } expect(m.list().map(x => x.type)).toEqual(['line', 'line', 'line']); });
  it('OFFSET từ chối đa tuyến 3D', () => { const d = load(E['3P'] ?? 'POLYLINE|66|1|70|8').doc, n = d.list().length; d.add({ type: 'poly', closed: false, v: [{ x: 0, y: 0, b: 0, z: 1 }, { x: 10, y: 0, b: 0, z: 5 }, { x: 10, y: 10, b: 0, z: 9 }], lift: { d3: true } } as never); try { run(d, 'OFFSET|1|5,0|5,5|'); } catch { /* lệnh báo lỗi */ } expect(d.list().length).toBe(n + 1); });
  it('MTEXT nghiêng hay lật úp không ghi hướng: chữ chạy theo trục X của bản vẽ', () => {
    const mt = (n: string) => load('MTEXT|100|AcDbEntity|100|AcDbMText|10|45|20|7|30|3|40|3|71|1|1|ABCD|' + n).doc, box = (n: string) => bbox(mt(n).list()[0] as never);
    for (const n of ['210|0|220|0|230|-1', '210|0|220|0.5|230|0.8660254', '210|0|220|-0.5|230|0.8660254', '210|0|220|-0.5|230|-0.8660254']) { const b = box(n); expect(Math.abs(b.x0 - 45)).toBeLessThan(1); expect(b.x1).toBeGreaterThan(48); }
    has(recs(mt('210|0|220|0.5|230|0.8660254'))[0], 'MTEXT', '10=45 20=7 30=3 11=1'); });
  const L = (...v: number[]) => 'LINE|' + [10, 20, 30, 11, 21, 31].map((c, i) => c + '|' + v[i]).join('|'), go = (k: string[], ...c: string[]) => { const d = load(...k).doc; run(d, ...c); return recs(d); };
  it('LENGTHEN đường dốc, đa tuyến 3D theo chiều dài thật', () => {
    const l = L(0, 0, 5, 10, 0, 8); has(go([l], 'LENGTHEN|DE|5|9,0|')[0], 'LINE', '30=5 11=14.789131 31=9.436739'); has(go([l], 'LENGTHEN|T|20|9,0|')[0], 'LINE', '11=19.156526 31=10.746958'); has(go([l], 'LENGTHEN|DY|9,0|20,3|')[0], 'LINE', '11=20 21=0 31=11');
    const d = new Doc(); d.add({ type: 'poly', closed: false, v: [[0, 0, 0], [10, 0, 3], [10, 10, 8]].map(([x, y, z]) => ({ x, y, z, b: 0 })), lift: { d3: true } } as never); run(d, 'LENGTHEN|DE|5|10,9|'); const e = d.list()[0] as any; expect(e.v[2].y).toBeCloseTo(14.472136, 5); expect(e.v[2].z).toBeCloseTo(10.236068, 5); run(d, 'LENGTHEN|T|5|10,14|'); expect((d.list()[0] as any).v).toHaveLength(2); });
  it('FILLET, CHAMFER: hai đường dốc làm trong mặt phẳng chung, khác cao độ thì từ chối', () => {
    const P = [L(0, 0, 0, 10, 0, 3), L(10.6, 2, 3.4, 13, 10, 5)], f = go(P, 'FILLET|R|2', 'FILLET|5,0|12.1,7'), c = go(P, 'CHAMFER|D|2|3', 'CHAMFER|5,0|12.1,7');
    has(f[0], 'LINE', '11=8.631717 31=2.589527'); has(f[1], 'LINE', '10=10.403142 20=1.343807 30=3.268761'); has(f[2], 'ARC', '40=2 210=-0.28576 220=-0.10478 230=0.952553'); has(c[2], 'LINE', '10=8.084347 30=2.425304 11=10.846649 21=2.822162 31=3.564432');
    has(go([L(0, 0, 0, 10, 0, 0), L(0, 5, 4, 10, 5, 4)], 'FILLET|8,0|8,5')[2], 'ARC', '40=3.201562 220=-0.624695 230=0.780869');
    const k = [L(0, 0, 5, 8, 0, 5), L(10, 2, 9, 10, 10, 9)]; for (const [o, s] of [['FILLET|R|0', 'FILLET|5,0|10,8'], ['FILLET|R|2', 'FILLET|5,0|10,8'], ['CHAMFER|D|2|3', 'CHAMFER|5,0|10,8']]) { const d = load(...k).doc, was = JSON.stringify(d.list()); try { run(d, o, s); } catch { /* lệnh báo lỗi */ } expect(JSON.stringify(d.list())).toBe(was); } });
  it('REVERSE giữ nguyên hình, chỉ đổi chiều; đảo hai lần về như cũ', () => {
    has(go([L(0, 0, 2, 40, 0, 10)], 'REVERSE|ALL|')[0], 'LINE', '10=40 30=10 11=0 31=2');
    for (const closed of [false, true]) { const d = new Doc(); d.add({ type: 'poly', closed, v: [[0, 0, 1], [20, 0, 4], [40, 10, 9]].map(([x, y, z]) => ({ x, y, z, b: 0 })), lift: { d3: true } } as never); const v = () => (d.list()[0] as any).v.map((q: any) => [q.x, q.y, q.z].join()); run(d, 'REVERSE|ALL|'); expect([...v()].sort()).toEqual(['0,0,1', '20,0,4', '40,10,9']); expect(v()[0]).not.toBe('0,0,1'); run(d, 'PEDIT|20,0|R|'); run(d, 'REVERSE|ALL|'); expect([...v()].sort()).toEqual(['0,0,1', '20,0,4', '40,10,9']); }
    const s = new Doc(); s.add({ type: 'spline', deg: 3, closed: false, knots: [0, 0, 0, 0, 1, 1, 1, 1], c: [[0, 0], [20, 10], [40, 0], [60, 20]].map(([x, y]) => ({ x, y })), lift: { zs: [0, 8, 3, 10] } } as never); run(s, 'REVERSE|ALL|'); const e = s.list()[0] as any; expect(e.c[0].x).toBe(60); expect(e.lift.zs).toEqual([10, 3, 8, 0]);
    const t = load('LWPOLYLINE|90|3|70|0|38|4|10|0|20|0|42|0.5|10|10|20|0|10|10|20|-10|210|0.6|220|0|230|0.8').doc; run(t, 'REVERSE|ALL|'); has(recs(t)[0], 'LWPOLYLINE', '38=4 210=0.6 230=0.8 42=-0.5'); });
  it('MOVE, COPY, STRETCH theo độ dời Z, số đo AutoCAD', () => {
    const l = L(0, 0, 2, 10, 0, 5), z = (...m: string[]) => go([l], 'MOVE|ALL||' + m.join('|'))[0].g.filter(g => g[0] === 30 || g[0] === 31).map(g => +g[1]);
    expect(z('0,0,5', '1,2')).toEqual([-3, 0]); expect(z('0,0,5', '@1,2')).toEqual([2, 5]); expect(z('0,0,5', '@1,2,3')).toEqual([5, 8]); expect(z('0,0', '1,2,3')).toEqual([5, 8]); expect(z('D', '1,2,3')).toEqual([5, 8]); expect(z('1,2,3', '')).toEqual([5, 8]); expect(z('0,0', '@5<90,7')).toEqual([9, 12]);
    has(go([l], 'COPY|ALL||0,0|1,2,3')[1], 'LINE', '10=1 30=5 31=8'); has(go([L(0, 0, 1, 10, 0, 4)], 'STRETCH|C|5,-5|15,5||0,0,0|1,2,3')[0], 'LINE', '10=0 30=1 11=11 21=2 31=7');
    const d = load(E.I).doc; run(d, 'MOVE|ALL||0,0|0,0,4'); const was = load(E.I).doc.list()[0] as any; expect((d.list()[0] as any).lift.z).toBeCloseTo((was.lift?.z ?? 0) + 4); d.undo(); });
  it('STRETCH spline 3D giữ cao độ từng điểm và có báo', () => { const s = new Doc(); s.add({ type: 'spline', deg: 3, closed: false, knots: [0, 0, 0, 0, 1, 1, 1, 1], c: [[0, 0], [20, 10], [40, 0], [60, 20]].map(([x, y]) => ({ x, y })), lift: { zs: [0, 8, 3, 10] } } as never); expect(() => run(s, 'STRETCH|C|55,15|65,25||0,0,0|3,4,5')).toThrow(/điểm điều khiển/); const e = s.list()[0] as any; expect(e.c[3]).toMatchObject({ x: 63, y: 24 }); expect(e.lift.zs).toEqual([0, 8, 3, 15]); });
  it('thuộc tính của khối nghiêng đi theo khối khi MOVE, ROTATE, SCALE', () => {
    const go3 = (...c: string[]) => { const d = load('INSERT|66|1|2|KB|10|5|20|5|30|4|210|0|220|0.5|230|0.8660254').doc, e = d.list()[0] as any, t = (load('TEXT|10|6|20|6|30|5|40|2|1|X1|210|0|220|0.5|230|0.8660254').doc.list()[0]) as any, { id, layer, ...x } = t; d.replace(e.id, { ...e, att: [{ ...x, layer: '0', tag: 'MA' }] }); run(d, ...c); return recs(d).find(r => r.t === 'ATTRIB'); };
    has(go3('MOVE|ALL||0,0|3,4'), 'ATTRIB', '10=3 20=2.535898 30=7 40=2 220=0.5 230=0.866025'); has(go3('SCALE|ALL||0,0|2'), 'ATTRIB', '10=12 20=12 30=10 40=4 220=0.5'); has(go3('ROTATE|ALL||0,0|40'), 'ATTRIB', '10=6 20=6 30=5 40=2 210=-0.321394 220=0.383022'); });
  it('STRETCH theo Z: điểm, kích thước, đa tuyến phẳng hở và kín', () => {
    const all = 'STRETCH|C|-50,-50|50,50||0,0,0|2,3,7', P = (k: number) => `LWPOLYLINE|90|3|70|${k}|38|5|10|0|20|0|10|20|20|0|10|40|20|10`, quiet = (k: string, c = all) => { const d = load(k).doc; try { run(d, c); } catch { /* câu báo làm dừng file lệnh */ } return recs(d)[0]; };
    has(quiet('POINT|10|3|20|4|30|5'), 'POINT', '10=5 20=7 30=12'); has(quiet(P(0)), 'LWPOLYLINE', '38=12'); has(quiet(P(1)), 'LWPOLYLINE', '38=5'); has(quiet(P(0), 'STRETCH|C|15,-5|25,5||0,0,0|2,3,7'), 'LWPOLYLINE', '38=5');
    const D = 'DIMENSION|10|30|20|20|30|0|11|15|21|22|31|0|70|32|1||13|0|23|0|33|3|14|30|24|5|34|3'; has(quiet(D), 'DIMENSION', '30=7 31=7 33=10 34=10'); has(quiet(D, 'STRETCH|C|25,-5|35,10||0,0,0|4,5,6'), 'DIMENSION', '30=0 33=3 34=9'); });
  it('STRETCH theo Z: kích thước góc, bán kính, tọa độ nằm một phần hay trọn trong khung', () => {
    const z = (k: string, c: string) => { const d = load(k).doc; try { run(d, `STRETCH|C|${c}||0,0,0|2,3,7`); } catch { /* câu báo làm dừng file lệnh */ } return recs(d).find(r => r.t === 'DIMENSION')!.g.filter(g => [30, 31, 33, 34, 35].includes(g[0])).map(g => +(+g[1]).toFixed(3)); };
    const G = 'DIMENSION|10|18.3711|20|10.6066|30|0|11|16.3445|21|16.3445|31|0|70|37|1||13|30|23|0|33|2|14|0|24|30|34|2|15|0|25|0|35|2', O = 'DIMENSION|10|0|20|0|30|0|11|18.1|21|27.3|31|0|70|102|1||13|10|23|5|33|3|14|20|24|25|34|0', R = 'DIMENSION|10|10|20|10|30|4|11|25|21|15|31|0|70|164|1||15|15.692|25|11.8973|35|4|40|0';
    expect(z(G, '25,-5|35,5')).toEqual([0, 0, 9, 2, 2]); expect(z(G, '-5,25|5,35')).toEqual([0, 0, 2, 9, 2]); expect(z(G, '-5,-5|35,5')).toEqual([0, 0, 9, 2, 9]); expect(z(G, '-5,-5|40,40')).toEqual([9, 9, 9, 9, 9]);
    expect(z(O, '8,3|12,7')).toEqual([0, 0, 10, 0]); expect(z(O, '5,0|30,40')).toEqual([0, 0, 10, 0]); expect(z(O, '-5,-5|40,45')).toEqual([7, 10, 10, 7]); expect(z(R, '3,3|17,12')).toEqual([11, 11, 11]); expect(z(R, '20,12|35,20')).toEqual([4, 0, 4]);
    const d = load(O).doc; run(d, 'STRETCH|C|-5,-5|40,45||0,0|2,3'); has(recs(d)[0], 'DIMENSION', '10=2 20=3 13=12 23=8 14=22 24=28'); });
  it('JOIN trong không gian: đoạn thẳng thành đa tuyến 3D, có cung thành spline, thẳng hàng thành một đoạn', () => {
    const LN = (a: string, b: string) => { const [x, y, z] = a.split(','), [u, v, w] = b.split(','); return `LINE|10|${x}|20|${y}|30|${z}|11|${u}|21|${v}|31|${w}`; }, go = (...l: string[]) => { const d = load(...l).doc; run(d, 'JOIN|ALL|'); return { d, e: d.list(0) as unknown as (PolyS & SplineS & LineS & { lift: Lift })[] }; }, A = LN('0,0,0', '30,0,5'), arc = 'ARC|10|30|20|5|30|5|40|5|50|270|51|90';
    const v = (e: PolyS) => e.v.map(q => [q.x, q.y, q.z]); let r = go(A, LN('30,0,5', '40,9,0')).e; expect(r).toHaveLength(1); expect(v(r[0])).toEqual([[0, 0, 0], [30, 0, 5], [40, 9, 0]]);
    r = go(A, LN('30,0,5', '20,20,9'), LN('20,20,9', '0,0,0')).e; expect(r[0].closed).toBe(true); expect(r[0].v).toHaveLength(3); r = go(LN('0,0,0', '10,0,5'), LN('20,0,10', '30,0,15')).e; expect(r[0]).toMatchObject({ type: 'line', b: { x: 30, y: 0 }, lift: { z1: 15 } });
    r = go(arc, A).e; expect(r).toHaveLength(1); expect(r[0].c.map((p, i) => [p.x, p.y, r[0].lift.zs![i]].map(x => +x.toFixed(4) + 0))).toEqual([[0, 0, 0], [15, 0, 2.5], [30, 0, 5], [35, 0, 5], [35, 5, 5], [35, 10, 5], [30, 10, 5]]);
    const d = load(A, LN('30,0,0', '40,9,0')).doc; expect(() => run(d, 'JOIN|ALL|')).toThrow(); expect(d.list(0)).toHaveLength(2);
  });
  it('cắt và chia spline 3D đúng cao độ; kéo nút hình nghiêng và spline 3D không làm phẳng', () => {
    const d = new Doc(), zs = [0, 5, 10, 5], id = d.add(withLift(mkSpline(3, [0, 0, 0, 0, 1, 1, 1, 1], [pt(0, 0), pt(10, 10), pt(20, -5), pt(30, 0)])!, { zs })), at = (t: number) => zs.reduce((s, z, i) => s + z * [1, 3, 3, 1][i] * t ** i * (1 - t) ** (3 - i), 0);
    const e = d.get(id) as unknown as SplineS & { lift: Lift }, q = subCurve(e, 0.25, 0.75) as typeof e; expect(q.lift.zs![0]).toBeCloseTo(at(0.25)); expect(q.lift.zs![3]).toBeCloseTo(at(0.75)); expect(d.add(q)).toBeTruthy(); expect(d.flattened).toBe(0);
    run(d, 'DIVIDE|0,0|3'); const ps = d.list(0).filter(x => x.type === 'point') as unknown as { p: Pt; lift: Lift }[]; expect(ps).toHaveLength(2);
    const P = (t: number) => [[0, 10, 20, 30], [0, 10, -5, 0], zs].map(c => c.reduce((s, z, i) => s + z * [1, 3, 3, 1][i] * t ** i * (1 - t) ** (3 - i), 0)), len = (a: number, b: number) => { let L = 0, o = P(a); for (let i = 1; i <= 5000; i++) { const n = P(a + ((b - a) * i) / 5000); L += Math.hypot(n[0] - o[0], n[1] - o[1], n[2] - o[2]); o = n; } return L; };
    const t = ps[0].p.x / 30; expect(ps[0].p.y).toBeCloseTo(P(t)[1], 3); expect(ps[0].lift.z).toBeCloseTo(P(t)[2], 3); expect(len(0, t)).toBeCloseTo(len(0, 1) / 3, 2);
    const m = moveGrip(e, 1, pt(12, 14)) as typeof e; expect(m.c[1]).toMatchObject({ x: 12, y: 14 }); expect(m.lift.zs).toEqual(zs);
    const c = xf3({ type: 'circle', c: pt(5, 6), r: 4 } as Shape, axes([0, 0.6, 0.8])) as Shape & { lift: Lift }, g = grips(c); expect(g).toHaveLength(5);
    const mv = moveGrip(c, 0, pt(g[0].x + 3, g[0].y)) as typeof c; expect(mv.lift.s).toMatchObject({ type: 'circle', r: 4 }); expect(grips(mv)[0].x).toBeCloseTo(g[0].x + 3);
    const o = flatOf(c) as CircleS, k = moveGrip(c, 1, pt(g[0].x + (g[1].x - g[0].x) * 2, g[0].y + (g[1].y - g[0].y) * 2)) as typeof c; expect(k.lift.s).toMatchObject({ type: 'circle' }); expect((k.lift.s as CircleS).r).toBeCloseTo(8); expect((k.lift.s as CircleS).c.x).toBeCloseTo(o.c.x); expect((k.lift.s as CircleS).c.y).toBeCloseTo(o.c.y);
    const D = new Doc(), i = D.add(c); D.replace(i, k); expect(D.flattened).toBe(0);
  });
  it('STRETCH hình nghiêng: trọn trong khung thì dời, một phần thì để yên', () => {
    const t = '|210|0.6|220|0|230|0.8', c = 'CIRCLE|10|5|20|-5|30|6|40|3' + t, p = 'LWPOLYLINE|90|4|70|1|38|4|10|0|20|0|10|10|20|0|10|10|20|-10|10|0|20|-10' + t; has(go([c], 'STRETCH|C|1,1|12,9||0,0|3,4')[0], 'CIRCLE', '10=9 20=-7.4 30=7.8 40=3 210=0.6');
    const d = load(p).doc, was = JSON.stringify(d.list()); try { run(d, 'STRETCH|C|9,-1|12,11||0,0|3,4'); } catch { /* câu báo làm dừng file lệnh */ } expect(JSON.stringify(d.list())).toBe(was); });
});
