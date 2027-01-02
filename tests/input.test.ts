import { describe, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { Scr } from '../src/core/scr';
import { parseAngle } from '../src/core/runner';
import { applied } from '../src/core/ask';
import { rotation } from '../src/core/ops';

/** Chạy file lệnh, mỗi dấu | là một Enter. Số đo lấy từ AutoCAD 2027. */
const run = (...ls: string[]) => { const d = new Doc(), h = new Runner(d), log: string[] = []; h.register(COMMANDS); h.log = m => { log.push(m); }; h.view.box = () => ({ x0: -60, y0: -60, x1: 160, y1: 120 }); let why = '';
  for (const l of ls) { const s = new Scr(h, l.split('|').join('\n') + '\n'); s.begin(); for (;;) { const r = s.step(); if (r.at === 'end') break; if (r.at === 'stop') { why = r.why; break; } if (r.at === 'act') r.go(); } s.finish(); }
  return { d, h, log, why, es: d.list() as any[], last: d.list()[d.list().length - 1] as any }; };
const near = (p: { x: number; y: number }, x: number, y: number) => { expect(p.x).toBeCloseTo(x, 2); expect(p.y).toBeCloseTo(y, 2); };

describe('cách gõ điểm', () => {
  it.each<[string, number, number]>([['40,50,0', 40, 50], ['40,50,7', 40, 50], ['@10,20,0', 20, 30], ['#50,40', 50, 40], ['from|20,20|@5,5', 25, 25], ['m2p|20,20|40,60', 30, 40], ['mtp|0,0|10,30', 5, 15], ['.x|30,5|7,40', 30, 40], ['.y|5,33|44,1', 44, 33],
    ['@30<0.5r', 36.327, 24.383], ['@30<50g', 31.213, 31.213], ["@30<45d30'", 31.027, 31.398], ["@30<N45d0'E", 31.213, 31.213], ['1/2,3-1/2', 0.5, 3.5], ['<30|25', 31.651, 22.5], ['<30|-25', -11.651, -2.5]])('LINE 10,10 rồi %s', (s, x, y) => { const r = run(`LINE|10,10|${s}|`); expect(r.why).toBe(''); near(r.last.b, x, y); });
  it('bỏ cao độ khác 0 thì báo, bằng 0 thì thôi', () => { expect(run('LINE|10,10|40,50,7|').log.some(m => m.includes('Z = 7'))).toBe(true); expect(run('LINE|10,10|40,50,0|').log.some(m => m.includes('Z ='))).toBe(false); });
  it('tọa độ hỏng vẫn bị từ chối', () => { expect(run('LINE|10,10|40,50,a|').why).not.toBe(''); expect(run('LINE|10,10|1,2,3,4|').why).not.toBe(''); });
  it('FROM rồi kéo hướng và gõ số: tính từ điểm gốc', () => { const { h, d } = run(); h.start('LINE'); for (const s of ['10,10', 'from', '20,20']) h.submit(s); h.cursor = { x: 50, y: 20 }; h.submit('5'); h.cancel(); near((d.list()[0] as any).b, 25, 20); });
  it('lệnh gọi giữa chừng không làm mất FROM', () => { const { h, d } = run(); h.start('LINE'); for (const s of ['10,10', 'm2p', '20,20']) h.submit(s); h.submit("'CAL"); expect(h.nested).toBe(true); h.esc(); h.submit('40,60'); h.cancel(); near((d.list()[0] as any).b, 30, 40); });
  it('Esc bỏ cách nhập dở', () => { const { h, d } = run(); h.start('LINE'); h.submit('10,10'); h.submit('m2p'); h.cancel(); h.start('LINE'); h.submit('1,1'); h.submit('2,2'); h.cancel(); near((d.list()[0] as any).b, 2, 2); });
  it('góc', () => { expect(parseAngle('S30E')).toBe(300); expect(parseAngle('S30W')).toBe(240); expect(parseAngle('N30W')).toBe(120); expect(parseAngle('-12d30\'')).toBe(-12.5); expect(parseAngle('abc')).toBeNull(); });
});
describe('từ bắt điểm rồi tọa độ', () => {
  it.each<[string, number, number]>([['mid|40,32', 45, 35], ['end|65,47', 70, 50], ['endp|25,23', 20, 20], ['per|45,35', 30.294, 26.176]])('%s', (s, x, y) => { const r = run('LINE|20,20|70,50|', `LINE|10,60|${s}|`); expect(r.why).toBe(''); near(r.last.b, x, y); });
  it.each<[string, number, number]>([['cen|70,70', 60, 70], ['tan|69,74', 66, 62], ['per|69,74', 67.071, 77.071]])('đường tròn %s', (s, x, y) => { const r = run('CIRCLE|60,70|10', `LINE|10,20|${s}|`); expect(r.why).toBe(''); near(r.last.b, x, y); });
  it('đa tuyến: chỉ xét cạnh được chỉ', () => near(run('PLINE|0,0|50,0|50,40|', 'LINE|10,60|mid|50,8|').last.b, 50, 20));
  it('bắt trượt thì bỏ kiểu bắt, điểm gõ tiếp vẫn nhận', () => { const { h, d, log } = run(); h.start('LINE'); for (const s of ['0,0', 'mid', '60,60']) h.submit(s); expect(h.snapOnce).toBeNull(); expect(log.at(-1)).toContain('Không tìm thấy'); h.submit('10,30'); h.cancel(); near((d.list()[0] as any).b, 10, 30); });
  it('xong lệnh thì hết chọn, P lấy lại; SELECT thì vẫn giữ', () => { const { h, d } = run('LINE|0,0|10,0|'); for (const s of ['MOVE', 'ALL', '', '0,0', '0,5']) (s === 'MOVE' ? h.start(s) : h.submit(s)); expect(h.sel.size).toBe(0); h.start('ERASE'); expect(h.req?.kind).toBe('select'); expect(d.list()).toHaveLength(1); h.submit('P'); h.submit(''); expect(d.list()).toHaveLength(0); h.undo(); h.start('SELECT'); h.submit('ALL'); h.submit(''); expect(h.sel.size).toBe(1); });
  it('không có gì để bắt thì dừng, không vẽ', () => { const r = run('LINE|20,20|70,50|', 'LINE|10,60|int|45,35|'); expect(r.why).not.toBe(''); expect(r.es.length).toBe(1); });
});
describe('kết quả lệnh vẽ', () => {
  it('PLINE bán kính luôn ngược chiều kim đồng hồ', () => expect(run('PLINE|50.59,45.33|A|R|10.38|55.8,38.42|').last.v[0].b).toBeCloseTo(0.218, 3));
  it('RECTANG theo diện tích: L là cạnh theo X, W là cạnh theo Y', () => { const a = run('RECTANG|10,10|A|200|L|20').last.v, b = run('RECTANG|10,10|A|200|W|20').last.v; near(a[2], 30, 20); near(b[2], 20, 30); });
  it('RECTANG xoay, kích thước: phía đặt xét theo trục bản vẽ', () => { const v = run('RECTANG|67.12,30.61|R|171.44|D|55.35|52.93|97.72,-8.15').last.v; for (const [x, y] of [[12.387, 38.849], [20.265, 91.189], [74.998, 82.95]]) expect(v.some((p: any) => Math.hypot(p.x - x, p.y - y) < 0.01)).toBe(true); });
  it('DIMBASELINE dời ra xa gốc gióng mới', () => { const r = run('DIMLINEAR|15.15,75.58|4.26,90.76|8.19,63.5', 'DIMBASELINE|33.17,41.41|31.83,5.25||'); expect(r.es.map(e => +e.p3.y.toFixed(2))).toEqual([63.5, 71, 78.5]); });
  it('xoay vùng chuyển màu giữ nguyên hướng', () => { const e = { type: 'hatch', pattern: 'SOLID', scale: 1, angle: 0, loops: [[{ x: 0, y: 0, b: 0 }, { x: 9, y: 0, b: 0 }, { x: 9, y: 9, b: 0 }]], lines: [], grad: { ang: 0.3 } } as any; expect((applied(e, rotation({ x: 0, y: 0 }, 1)) as any).grad.ang).toBe(0.3); });
});

describe('chọn bằng hàng rào và đa giác', () => {
  const base = ['LINE|20,20|70,50|', 'CIRCLE|60,70|10'];
  it.each<[string, string[]]>([['F|40,20|40,45||', ['circle']], ['WP|45,55|80,55|80,90|45,90||', ['line']], ['CP|65,45|75,45|75,60||', ['circle']], ['WP|65,45|75,45|75,60||', ['line', 'circle']], ['F|0,0|5,0||', ['line', 'circle']], ['CP|55,65|65,65|60,72||', ['line', 'circle']]])('ERASE %s', (s, left) => expect(run(...base, `ERASE|${s}|`).es.map(e => e.type)).toEqual(left));
  it('STRETCH theo đa giác: chỉ đỉnh nằm trong đa giác đi theo', () => { const r = run('LINE|0,0|50,0|', 'STRETCH|CP|40,-5|60,-5|50,20|||0,0|0,7'); near(r.last.a, 0, 0); near(r.last.b, 50, 7); });
  it('hàng rào thiếu điểm thì báo', () => expect(run(...base, 'ERASE|F|1,1||').why).not.toBe(''));
});
describe('OVERKILL', () => {
  const ok = (...ls: string[]) => run(...ls, '-OVERKILL|ALL||').es;
  it.each<[string, string[], number[]]>([['chồng một phần', ['LINE|5,37|29,55|', 'LINE|13,43|45,67|'], [5, 37, 45, 67]], ['nối đuôi', ['LINE|29,50|29,56|', 'LINE|29,56|29,61|'], [29, 50, 29, 61]], ['nằm trong', ['LINE|16,15|48,39|', 'LINE|24,21|32,27|', 'LINE|16,15|48,39|'], [16, 15, 48, 39]], ['vẽ ngược chiều', ['LINE|30,0|10,0|', 'LINE|0,0|15,0|'], [30, 0, 0, 0]]])('đường thẳng %s', (_, ls, [a, b, c, d]) => { const r = ok(...ls); expect(r.length).toBe(1); near(r[0].a, a, b); near(r[0].b, c, d); });
  it('không gộp nét cách nhau, song song hoặc khác layer', () => { expect(ok('LINE|0,0|10,0|', 'LINE|10.01,0|20,0|').length).toBe(2); expect(ok('LINE|0,0|10,0|', 'LINE|5,0.01|20,0.01|').length).toBe(2); expect(ok('LINE|0,0|10,0|', 'COLOR|1', 'LINE|5,0|20,0|').length).toBe(2); });
  it('đoạn làm tròn 6 số lẻ, lệch nhau một chút thì không gộp, như AutoCAD', () => expect(ok('LINE|65.3,87.47|78.099794,114.602366|', 'LINE|71.439635,100.484491|87.917236,135.41289|').length).toBe(2));
  it('chung đầu nhưng lệch hướng chút ít cũng không gộp', () => expect(ok('LINE|34.51,1.81|60.035658,-13.952004|', 'LINE|60.035658,-13.952004|81.30704,-27.087007|').length).toBe(2));
  it('đa tuyến: bỏ đỉnh thẳng hàng, nuốt nét nằm trong cạnh', () => { const r = ok('PLINE|24,35|34,35|44,35|44,65|', 'LINE|29,35|36,35|'); expect(r.length).toBe(1); expect(r[0].v.map((p: any) => [p.x, p.y])).toEqual([[24, 35], [44, 35], [44, 65]]); });
  it('đa tuyến quay đầu thì giữ đỉnh', () => expect(ok('PLINE|0,0|20,0|10,0|')[0].v.length).toBe(3));
  it('cung: vòng tròn nuốt cung, cung nối nhau thành một', () => { expect(ok('CIRCLE|11,21|12', 'ARC|C|11,21|@12<30|A|90').map(e => e.type)).toEqual(['circle']); const r = ok('ARC|C|47,35|@12<30|A|90', 'ARC|C|47,35|@12<90|A|90'); expect(r.length).toBe(1); expect(r[0].a0 * 180 / Math.PI).toBeCloseTo(30); expect(r[0].a1 * 180 / Math.PI).toBeCloseTo(180); });
  it('đường có kích thước bám vào thì giữ, xóa đường trùng vẽ trước nó', () => {
    const { h, d } = run('LINE|0,0|10,0|', 'LINE|0,0|10,0|', 'LINE|3,0|7,0|', 'LINE|8,0|20,0|', 'DIMLINEAR||1,0|5,5'), ids = () => [...new Set<number>((d.list().find(e => e.type === 'dim') as any).bond.map((p: any) => p.id))], was = ids(); expect(was).toHaveLength(1);
    h.start('OVERKILL'); h.submit('ALL'); h.submit(''); const left = d.list().filter(e => e.type === 'line').map(e => e.id); expect(left).toContain(was[0]); expect(left).toHaveLength(2); expect(ids()).toEqual(was); });
  it('hai nửa vòng thành đường tròn; hai cung rời nhau giữ nguyên', () => { expect(ok('ARC|C|0,0|10,0|A|180', 'ARC|C|0,0|-10,0|A|180').map(e => e.type)).toEqual(['circle']); expect(ok('ARC|C|0,0|10,0|A|30', 'ARC|C|0,0|-10,0|A|30').length).toBe(2); });
});
describe('nối tiếp', () => {
  it('LINE sau cung đi theo tiếp tuyến', () => near(run('ARC|87.72,92.21|19.74,2.99|63.77,54.75', 'LINE||23.83|').last.b, 77.667, 74.108));
  it('DIMCONTINUE, DIMBASELINE sau kích thước góc', () => {
    const a = run('DIMANGULAR||98.95,93.33|34.8,30.3|99.27,66.16|58.66,23.32', 'DIMCONTINUE|22.95,72.52||').last; near(a.p1, 22.95, 72.52); near(a.p2, 34.8, 30.3); expect(Math.hypot(a.p3.x - 98.95, a.p3.y - 93.33)).toBeCloseTo(80.76, 1);
    const b = run('DIMANGULAR||79.62,37.85|8.56,1.39|53.91,60.74|30.06,80.02', 'DIMBASELINE|61.98,33.69||').last; near(b.p1, 8.56, 1.39); near(b.p2, 61.98, 33.69); expect(Math.hypot(b.p3.x - 79.62, b.p3.y - 37.85)).toBeCloseTo(72.57, 1); });
  it.each<[string, number, number, number]>([['CE|20.12,31.13|A|177.14', 30.14, 1.013, 0.975], ['R|9.64|A|187.98|96.65', 6.383, 79.814, 1.072], ['CE|20.12,31.13|L|10', 0, 0, 0], ['A|-6.41|CE|81,85.45', 0, 0, -0.028]])('PLINE cung %s', (s, x, y, b) => { const v = run(`PLINE|8.61,60.71|A|${s}|`).last.v; if (b) expect(v[0].b).toBeCloseTo(b, 3); if (x) near(v[1], x, y); if (s.endsWith('L|10')) expect(Math.hypot(v[1].x - 8.61, v[1].y - 60.71)).toBeCloseTo(10); });
});
