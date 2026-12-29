import { expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { pt } from '../src/core/geom';
import { checkArgs, parseCmd, plainCmd, toCommand } from '../src/core/usercmd';

const DEF = { name: 'matbich', aliases: ['mb'], label: 'Mặt bích', description: 'Vẽ mặt bích.', code: 'return 1', params: [
  { key: 'c', type: 'point', prompt: 'Tâm' }, { key: 'q', type: 'point', prompt: 'Hướng', base: 'c' }, { key: 'D', type: 'number', prompt: 'Đường kính', default: 200, min: 1 }, { key: 'n', type: 'number', prompt: 'Số lỗ', default: 8, min: 2, integer: true },
  { key: 'k', type: 'choice', prompt: 'Kiểu', options: { A: 'Có tâm', B: 'Không' }, default: 'A' }, { key: 't', type: 'text', prompt: 'Tên', default: 'MB1' }, { key: 's', type: 'select', prompt: 'Chọn' }, { key: 'e', type: 'pick', prompt: 'Chỉ' }] };
function boot() {
  const d = new Doc(), h = new Runner(d), got: any[] = [], errs: string[] = []; h.register(COMMANDS); d.add({ type: 'circle', c: pt(0, 0), r: 5 });
  h.log = (s, e) => { if (e) errs.push(s); }; h.register([toCommand(parseCmd(DEF, w => !!h.find(w)), (_, a) => got.push([a, d.inTx]))]); return { d, h, got, errs };
}
it('gõ lệnh: hỏi đủ tham số như lệnh có sẵn, kiểm tra giá trị, nhớ lần trước', async () => {
  const { h, got, errs, d } = boot(), n = d.depth; for (const s of ['MB', '10,20', '@5,0', '0', '300', '2.5', '6', 'B', 'Bích 1', 'ALL', '']) h.submit(s); h.pick(1, pt(5, 0)); await Promise.resolve();
  expect(errs).toHaveLength(2); expect(got).toEqual([[{ c: [10, 20], q: [15, 20], D: 300, n: 6, k: 'B', t: 'Bích 1', s: [1], e: 1 }, false]]); expect(h.active).toBeNull(); expect(d.depth).toBe(n);
  h.submit('MATBICH'); h.submit('0,0'); h.submit('1,0'); expect(h.req).toMatchObject({ def: '300' }); h.submit(''); expect(h.req).toMatchObject({ def: '6' }); h.cancel(); await Promise.resolve(); expect(got).toHaveLength(1);
});
it('ghi ra rồi đọc lại giữ nguyên', () => { const c = parseCmd(DEF); expect(parseCmd(JSON.parse(JSON.stringify(plainCmd(c))))).toEqual(c); });
it('từ chối định nghĩa sai và tên đã có', () => {
  const { h } = boot(), no = (p: object, m: RegExp) => expect(() => parseCmd({ ...DEF, ...p }, w => !!h.find(w) && w !== 'MATBICH' && w !== 'MB')).toThrow(m), P = (p: object) => ({ params: [p] });
  no({ name: 'LINE' }, /LINE/); no({ aliases: ['L'] }, /"L"/); no({ name: 'MẶT' }, /không dấu/); no({ name: '' }, /không dấu/); no({ code: ' ' }, /code/); no({ label: 'x'.repeat(61) }, /label/); no(P({ key: '__proto__', type: 'text' }), /__proto__/); no(P({ key: 'a', type: 'file' }), /file/);
  no(P({ key: 'a', type: 'point', base: 'b' }), /base/); no(P({ key: 'a', type: 'number', default: 1, min: 2 }), /mặc định/); no(P({ key: 'a', type: 'choice', options: { A: 'x' } }), /options/); no({ params: [{ key: 'a', type: 'pick' }, { key: 'a', type: 'pick' }] }, /trùng/);
});
it('trợ lý truyền tham số thẳng: lấy mặc định, báo thiếu hoặc sai kiểu', () => {
  const c = parseCmd(DEF), ok = { c: [0, 0], q: [1, 0], s: [1], e: 1 }; expect(checkArgs(c, ok)).toEqual({ ...ok, D: 200, n: 8, k: 'A', t: 'MB1' });
  for (const [a, m] of [[{ ...ok, D: 0 }, /D:/], [{ ...ok, n: 2.5 }, /n:/], [{ q: [1, 0] }, /c:/], [{ ...ok, k: 'constructor' }, /k:/], [{ ...ok, zz: 1 }, /zz/], [{ ...ok, c: ['a', 1] }, /c:/]] as const) expect(() => checkArgs(c, a)).toThrow(m);
});
