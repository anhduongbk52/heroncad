import { Worker } from 'node:worker_threads';
import { expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { pt } from '../src/core/geom';
import { NAMES, Script, lineOf, workerSource } from '../src/core/script';

/** Chạy mã trong luồng thật như ứng dụng, chỉ thay khung sandbox bằng worker_threads. */
function go(d: Doc, code: string, dry = false, during?: () => void) {
  const s = new Script(d, undefined), logs: string[] = [];
  const src = 'const{parentPort:__p}=require("worker_threads");const self=globalThis;self.postMessage=m=>__p.postMessage(m);__p.on("message",m=>self.onmessage({data:m}));' + workerSource(code);
  return new Promise<any>((res, rej) => {
    const w = new Worker(src, { eval: true }), end = (f: () => void) => { void w.terminate(); f(); };
    w.on('error', e => end(() => rej(e)));
    w.on('message', m => {
      if (m.k === 'call') { try { w.postMessage({ id: m.id, value: s.call(m.name, m.args) }); } catch (e) { w.postMessage({ id: m.id, error: (e as Error).message }); } during?.(); }
      else if (m.k === 'log') logs.push(m.s);
      else if (m.k === 'fail') end(() => rej(new Error(m.s)));
      else end(() => { try { let result = m.s; try { result = JSON.parse(m.s); } catch { /* chuỗi */ } res({ result, logs, ...s.finish(dry) }); } catch (e) { rej(e); } });
    });
  });
}
const base = () => { const d = new Doc(); for (let i = 0; i < 3; i++) d.add({ type: 'circle', c: pt(10 * i, 0), r: 2 }); return d; };

it('ví dụ trong mô tả công cụ: đánh số lỗ, lập bảng, là một bước hoàn tác', async () => {
  const { TOOLS } = await import('../electron/mcp-tools.cjs' as string), code = TOOLS.find((t: any) => t.name === 'heroncad_code').description.split(/tabulate them:\n|tọa độ:\n/)[1];
  const d = base(), n = d.depth, r = await go(d, code);
  expect(r).toMatchObject({ result: 3, applied: true, changed: [], deleted: [] }); expect(r.added).toHaveLength(4); expect(d.list()).toHaveLength(7); expect(d.depth).toBe(n + 1);
  d.undo(); expect(d.list()).toHaveLength(3); d.redo(); expect(d.list()).toHaveLength(7);
  const id = d.add({ type: 'point', p: pt(0, 0) }); expect(r.added).not.toContain(id);
});
it('đọc, sửa, xóa, chạy lệnh, tạo layer trong một lượt', async () => {
  const d = base(), r = await go(d, `const c = await cad.query({types:['circle']});
await cad.layer({name:'Lỗ', color:1}); await cad.update(c.slice(1).map(x => ({id:x.id, radius:3, layer:'Lỗ'}))); await cad.delete(c[0].id);
const o = await cad.run('OFFSET', '1', {pick:c[1].id, at:[13,0]}, {point:[20,0]}, ''); console.log('xong', {a:1}); return [o.added.length, (await cad.summary()).total];`);
  expect(r.result).toEqual([1, 3]); expect(r.logs).toEqual(['xong {"a":1}']); expect(r.deleted).toEqual([1]); expect(d.layers.map(l => l.name)).toContain('Lỗ'); d.undo(); expect(d.list().map(e => e.id)).toEqual([1, 2, 3]); expect(d.layers).toHaveLength(1);
});
it('mã lỗi thì bản vẽ nguyên vẹn, kể cả lời gọi quên await', async () => {
  const d = base(), v = d.version, ok = (c: string, m: RegExp) => expect(go(d, c)).rejects.toThrow(m);
  await ok(`await cad.delete([1,2,3]); throw new Error('hỏng')`, /hỏng/); await ok(`cad.draw({type:'circle', center:[0,0], radius:-1})`, /radius/); await ok(`return cad.khongco()`, /not a function/); await ok(`await cad.draw([{type:'line'}])`, /from/);
  expect(d.version).toBe(v); expect(d.list()).toHaveLength(3);
  expect((await go(d, `cad.draw({type:'point', at:[1,1]})`)).added).toHaveLength(1);
  expect((await go(d, `try { await cad.delete([999]) } catch (e) { return 'bắt được' }`)).result).toBe('bắt được');
});
it('chạy thử không đổi gì; người dùng sửa giữa chừng thì từ chối', async () => {
  const d = base(), v = d.version; expect(await go(d, `await cad.delete([1])`, true)).toMatchObject({ applied: false, deleted: [1] }); expect(d.version).toBe(v);
  let once = false; await expect(go(d, `await cad.delete([1]); await cad.info()`, false, () => { if (!once) { once = true; d.add({ type: 'point', p: pt(9, 9) }); } })).rejects.toThrow(/vừa sửa/); expect(d.list()).toHaveLength(4);
});
it('chỉ gọi được các hàm cho phép', () => {
  const s = new Script(base(), undefined); for (const n of ['save', 'constructor', '__proto__', 'undo', 3, null]) expect(() => s.call(n, '[]')).toThrow(/cad\./); expect(NAMES).toContain('query'); expect(JSON.parse(s.call('query', '[]'))).toHaveLength(3);
});
it('số dòng báo lỗi tính theo mã của trợ lý', () => { expect(lineOf('Error: x\n at call (blob:null/ab-1:1:300)\n at blob:null/ab-1:3:7', 'a\nb\nc')).toBe(2); expect(lineOf('Error', 'a')).toBeNull(); });
