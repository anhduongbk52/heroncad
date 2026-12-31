/** Lệnh CAL: bộ tính số và điểm, và 'CAL chạy giữa lệnh khác. */
import { expect, test } from 'vitest';
import { type CalVal, type Cal, feedCal, parseCal, showCal } from '../src/core/cal';
import { circle } from '../src/core/ask';
import { COMMANDS } from '../src/core/commands';
import { Doc } from '../src/core/doc';
import { type Entity, line } from '../src/core/entities';
import { pt } from '../src/core/geom';
import { Runner } from '../src/core/runner';
import { Scr } from '../src/core/scr';

const val = (s: string, got: CalVal[] = [], vars = new Map<string, CalVal>()) => parseCal(s).run({ got, last: pt(10, 20), vars });
const mk = () => { const d = new Doc(), h = new Runner(d), out: string[] = [], bad: string[] = []; h.log = (s, e) => { out.push(s); if (e) bad.push(s); }; h.register(COMMANDS); return { d, h, out, bad, type: (...a: string[]) => a.forEach(x => h.submit(x)) }; };
const lines = (d: Doc) => d.list().flatMap(e => (e.type === 'line' ? [[e.a.x, e.a.y, e.b.x, e.b.y]] : []));

test('số: thứ tự phép tính, hàm, góc theo độ', () => {
  for (const [s, v] of [['1+2*3', 7], ['(1+2)*3', 9], ['2^3^2', 64], ['-2^2', -4], ['2^-1', 0.5], ['10-2-3', 5], ['100/2/5', 10], ['5*-2', -10], ['--3', 3], ['.5e2', 50], ['1e3/4', 250], ['sin(30)', 0.5], ['cos(90)', 0], ['tang(45)', 1], ['tan(135)', -1], ['atan(1)', 45], ['asin(.5)', 30], ['acos(0)', 90],
    ['sqrt(3^2+4^2)', 5], ['sqr(7)', 49], ['ln(exp(2))', 2], ['log(1000)', 3], ['exp10(2)', 100], ['round(2.5)', 3], ['round(-2.5)', -3], ['trunc(-2.7)', -2], ['abs(-4)', 4], ['r2d(pi)', 180], ['d2r(180)/pi', 1], ["45d30'", 45.5], ["1d0'36\"", 1.01], ['sin(100g)', 1], ['cos(0r)', 1], ['PI*2', 2 * Math.PI],
    ['cvunit(1,inch,mm)', 25.4], ['cvunit(2500,mm,m)', 2.5], ['cvunit(180,deg,rad)', Math.PI], ['max(1,5,3)', 5], ['min(4,2)', 2], ['sum(1,2,3)', 6], ['average(1,2,3)', 2]] as [string, number][]) expect(val(s), s).toBeCloseTo(v, 10);
  expect(val('sin(180)')).toBe(0); expect(val('100*sin(30)')).toBe(50);
});
test('điểm và véc tơ', () => {
  const P = (s: string, x: number, y: number) => { const v = val(s) as { x: number; y: number }; expect(v.x, s).toBeCloseTo(x, 9); expect(v.y, s).toBeCloseTo(y, 9); };
  P('[1,2]+[3,4]*2', 7, 10); P('([0,0]+[10,6])/2', 5, 3); P('[10<90]', 0, 10); P('[@5,5]', 15, 25); P('[@10<180]', 0, 20); P('@', 10, 20); P('[@]+[1,1]', 11, 21); P('[,5]', 0, 5); P('[4,5,0]', 4, 5); P('-[1,2]', -1, -2); P('[2*3,sqrt(16)]', 6, 4);
  P('vec([1,1],[4,5])', 3, 4); P('vec1([1,1],[4,5])', 0.6, 0.8); P('nor([5,0])', 0, 1); P('ill([0,0],[10,10],[0,10],[10,0])', 5, 5); P('plt([0,0],[10,20],.25)', 2.5, 5); P('pld([0,0],[30,40],10)', 6, 8); P('rot([10,0],[0,0],90)', 0, 10); P('xof([3,4])', 3, 0);
  for (const [s, v] of [['dist([0,0],[3,4])', 5], ['abs([3,4])', 5], ['[1,2]*[3,4]', 11], ['ang([0,5])', 90], ['ang([0,0],[-5,0])', 180], ['ang([0,0],[1,0],[0,-1])', 270], ['dpl([5,7],[0,0],[10,0])', 7], ['ryof([3,4])', 4]] as [string, number][]) expect(val(s), s).toBeCloseTo(v, 9);
});
test('chỉ trên bản vẽ và biến', () => {
  const e: Cal = parseCal('(mid+cen)/2'); expect(e.asks).toEqual(['mid', 'cen']); expect(val('(mid+cen)/2', [pt(0, 0), pt(10, 4)])).toEqual(pt(5, 2));
  expect(parseCal('dee').asks).toEqual(['end', 'end']); expect(val('dee*2+rad', [pt(0, 0), pt(3, 4), 7])).toBe(17); expect(parseCal('ille').asks.length).toBe(4);
  expect(parseCal('R1 = 5*2').set).toBe('r1'); expect(val('R1+1', [], new Map([['r1', 10]]))).toBe(11);
});
test('viết sai thì báo lý do, không ra số bừa', () => {
  for (const s of ['', '1+', '(1', '1)', '2(3)', '5 5', '1.2.3', '5/0', '5x', '2,5*2', 'foo', 'foo(1)', 'sin', 'sin()', 'sin(1,2)', 'sqrt(-1)', 'ln(0)', 'tan(90)', 'asin(2)', '10^999', '1+[1,2]', 'sin([1,2])', 'dist(1,2)', '[1', '[1]', '[1,2,3]', '1/[1,2]', '[0,0]/0', 'sin=3', 'pi=3', 'cvunit(1,mm,kg)', 'cvunit(1,mm,xyz)', 'ill([0,0],[1,0],[0,1],[1,1])', 'vec1([1,1],[1,1])', 'constructor', 'toString(1)', '__proto__', '('.repeat(5000), '-'.repeat(5000) + '1'])
    expect(() => val(s), s.slice(0, 20)).toThrow();
  expect(() => val('2,5*2')).toThrow(/2\.5/);
});
test('kết quả: gọn để đọc, đủ số để trả lời lệnh', () => {
  expect(showCal(1 / 3)).toBe('0.3333333333'); expect(showCal(1e-6)).toBe('0.000001'); expect(showCal(0.1 + 0.2)).toBe('0.3'); expect(showCal(pt(1.5, -0))).toBe('1.5,0');
  expect(feedCal(0.1 + 0.2)).toBe('0.3'); expect(feedCal(pt(1 / 3, 1234567.123456789))).toBe('0.3333333333333333,1234567.123456789');
});

test('CAL đứng riêng: in kết quả rồi xong, sai thì hỏi lại, biến dùng lại được', () => {
  const { h, out, bad, type } = mk(); type('CAL', 'sin(30) * 10'); expect(out.at(-1)).toBe('sin(30) * 10 = 5'); expect(h.req).toBeNull();
  type('CAL', '5/0'); expect(bad.length).toBe(1); expect(h.req?.kind).toBe('text'); type('w1=5*8'); expect(h.req).toBeNull(); type('CAL', 'W1/4'); expect(out.at(-1)).toBe('W1/4 = 10');
  type('CAL', ''); expect(h.req).toBeNull();
});
test("'CAL giữa lệnh LINE: chiều dài, điểm; bán kính của CIRCLE", () => {
  const { d, h, bad, type } = mk(); type('LINE', '0,0'); h.cursor = pt(5, 0); type("'CAL", '(100-20)/2'); expect(h.active?.cmd.name).toBe('LINE'); expect(h.last).toEqual(pt(40, 0));
  type("'cal", '[@0,5*2]'); type('CAL', '[0,10]'); type(''); expect(lines(d)).toEqual([[0, 0, 40, 0], [40, 0, 40, 10], [40, 10, 0, 10]]); expect(h.lastCmd).toBe('LINE');
  type('CIRCLE', '50,50', "'QC", 'cvunit(1,inch,mm)'); expect(d.list().find((e): e is Entity & { type: 'circle'; r: number } => e.type === 'circle')!.r).toBe(25.4); expect(h.req).toBeNull(); expect(bad).toEqual([]);
  h.undo(); h.undo(); expect(d.list().length).toBe(0); // chạy CAL ở giữa không cắt lệnh thành nhiều bước hoàn tác
});
test("'CAL có bắt điểm: đặt kiểu bắt, trả lại điểm gần nhất, lấy bán kính", () => {
  const { d, h, bad, type } = mk(), c = d.add(circle(pt(100, 0), 12)), l = d.add(line(pt(0, 50), pt(10, 50))), p = d.add({ type: 'poly', closed: false, v: [{ x: 0, y: -50, b: 1 }, { x: 20, y: -50, b: 0 }] }); d.commit();
  type('LINE', '1,1'); h.snapOnce = 'per'; type("'CAL", '(end+cen)/2'); expect(h.snapOnce).toBe('end'); expect(h.req).toMatchObject({ kind: 'point' }); h.point(pt(10, 50)); expect(h.snapOnce).toBe('cen'); h.point(pt(100, 0));
  expect(h.last).toEqual(pt(55, 25)); type(''); expect(lines(d)).toContainEqual([1, 1, 55, 25]);
  type('CIRCLE', '0,0', "'CAL", 'rad*2'); h.pick(l, pt(5, 50)); expect(bad.length).toBe(1); h.pick(c, pt(112, 0)); expect(d.list().filter(e => e.type === 'circle').map(e => e.r).sort()).toEqual([12, 24]);
  type('CIRCLE', '0,0', "'CAL", 'rad+1'); h.pick(p, pt(10, -60)); expect(d.list().some(e => e.type === 'circle' && Math.abs(e.r - 11) < 1e-9)).toBe(true);
  type('LINE', '7,7', "'CAL", 'dist(cur,cur)'); h.point(pt(0, 0)); h.point(pt(3, 4)); expect(h.last).not.toEqual(pt(3, 4));
});
test("Esc trong 'CAL quay về lệnh đang chờ; lệnh mới và hoàn tác bỏ cả hai", () => {
  const { d, h, type } = mk(); type('LINE', '0,0', '10,0', "'CAL"); expect(h.nested).toBe(true); h.esc(); expect(h.nested).toBe(false); expect(h.active?.cmd.name).toBe('LINE'); type('10,10', ''); expect(lines(d).length).toBe(2);
  type('LINE', '0,0', "'CAL", ''); expect(h.active?.cmd.name).toBe('LINE'); type("'CAL"); h.start('CAL'); expect(h.active?.under?.act.cmd.name).toBe('LINE'); h.start('CIRCLE'); expect(h.nested).toBe(false); expect(h.active?.cmd.name).toBe('CIRCLE'); h.cancel(); expect(h.active).toBeNull();
  type('LINE', '0,0', "'CAL"); h.undo(); expect(h.active).toBeNull(); expect(h.nested).toBe(false);
  type('TEXT'); while (h.req && h.req.kind !== 'text') type(h.req.kind === 'point' && !h.req.def ? '0,0' : ''); if (h.req) { type('CAL'); expect(h.nested).toBe(false); }
});
test('CAL trong file lệnh: mỗi lần một biểu thức, cả khi giữa lệnh', () => {
  const { d, h, bad } = mk(), s = new Scr(h, "CAL 2 * 3\nCIRCLE 0,0 'CAL 2 * 3\nLINE 0,0 'CAL [5, 5]\n\n"); s.begin(); let at = ''; for (let i = 0; i < 40 && at !== 'end' && at !== 'stop'; i++) { const r = s.step(); at = r.at; if (r.at === 'stop') bad.push(r.why); } s.finish();
  expect(bad).toEqual([]); expect(at).toBe('end'); expect(d.list().some(e => e.type === 'circle' && e.r === 6)).toBe(true); expect(lines(d)).toEqual([[0, 0, 5, 5]]);
});
