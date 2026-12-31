import { spawn } from 'node:child_process';
import net from 'node:net';
import { afterAll, expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { CORE } from '../src/core/mcp';
import { readDxf, writeDxf } from '../src/core/dxf';

const call = (doc: Doc, n: string, a: object = {}) => CORE[n].run({ doc }, a as Record<string, unknown>) as any;
const ALL = [
  { type: 'line', from: [0, 0], to: [10, 0], layer: 'Trục', color: 1, ltype: 'center' }, { type: 'circle', center: [5, 5], radius: 2 }, { type: 'arc', center: [0, 0], radius: 5, start: 0, end: 90 }, { type: 'ellipse', center: [0, 0], major: [10, 0], ratio: 0.5 },
  { type: 'polyline', points: [[0, 0], [10, 0, 1], [10, 10]], closed: true }, { type: 'rect', from: [0, 0], to: [20, 10] }, { type: 'spline', points: [[0, 0], [5, 5], [10, 0]] }, { type: 'point', at: [1, 1] }, { type: 'text', at: [0, 20], text: 'Máy biến áp', height: 3, align: 'center', valign: 'middle', rotation: 90 },
  { type: 'dim', p1: [0, 0], p2: [30, 40], at: [0, 30] }, { type: 'dim', kind: 'linear', p1: [0, 0], p2: [30, 40], at: [0, 30], rotation: 90 }, { type: 'hatch', loops: [[[0, 0], [10, 0], [10, 10], [0, 10]]], pattern: 'solid' }, { type: 'table', at: [0, 100], title: 'KÊ', rows: [['STT', 'Tên'], [1, 'Bu lông']] }, { type: 'wipeout', points: [[0, 0], [9, 0], [9, 9]] },
];
it('vẽ mọi loại, đọc lại, một bước hoàn tác', () => {
  const d = new Doc(), r = call(d, 'heroncad_draw', { entities: ALL }); expect(r.ids).toHaveLength(14); expect(r.newLayers).toEqual(['Trục']);
  const q = call(d, 'heroncad_query', {}); expect(q.total).toBe(14); expect(q.entities[0]).toMatchObject({ type: 'line', layer: 'Trục', color: 1, ltype: 'CENTER', length: 10 }); expect(q.entities[9].value).toBe(50); expect(q.entities[10].value).toBe(40); expect(q.entities[12].table.rows).toEqual([['STT', 'Tên'], ['1', 'Bu lông']]);
  expect(readDxf(writeDxf(d)).doc.list()).toHaveLength(14); expect(d.depth).toBe(1); d.undo(); expect(d.list()).toHaveLength(0); expect(d.layers).toHaveLength(1); d.redo(); expect(d.list()).toHaveLength(14);
  // JSON đọc ra vẽ lại được y hệt
  const e = new Doc(); call(e, 'heroncad_draw', { entities: q.entities.filter((x: any) => x.type !== 'insert').map(({ id, ...x }: any) => x) }); const clean = (l: any[]) => l.map(({ id, ...x }) => x); expect(clean(call(e, 'heroncad_query').entities)).toEqual(clean(q.entities.filter((x: any) => x.type !== 'insert')));
});
it('sai một phần tử thì không vẽ gì', () => {
  const d = new Doc(); call(d, 'heroncad_draw', { entities: [ALL[1]] });
  for (const [e, m] of [[{ type: 'circle', center: [0, 0], radius: -1 }, /entities\[1\].*radius/], [{ type: 'line', from: [0, 0], to: ['a', 1] }, /"to"/], [{ type: 'khối' }, /một trong/], [{ type: 'insert', block: 'X', at: [0, 0] }, /Không có khối/], [{ ...ALL[0], ltype: 'ZZ' }, /kiểu nét/], [null, /JSON/]] as const) expect(() => call(d, 'heroncad_draw', { entities: [{ ...ALL[0], layer: 'Mới' }, e] })).toThrow(m);
  expect(d.list()).toHaveLength(1); expect(d.layers).toHaveLength(1); expect(d.depth).toBe(1);
});
it('sửa, xóa, layer khóa', () => {
  const d = new Doc(); call(d, 'heroncad_draw', { entities: ALL }); call(d, 'heroncad_update', { changes: [{ id: 2, radius: 9, color: '#FF0000' }, { id: 9, text: 'Mới', layer: 'Chữ' }, { id: 1, color: 'bylayer' }, { id: 6, points: [[0, 0], [1, 0], [1, 1]] }] });
  const l = call(d, 'heroncad_query', { ids: [1, 2, 6, 9] }).entities; expect(l[0].color).toBeUndefined(); expect(l[1]).toMatchObject({ radius: 9, center: [5, 5], color: '#ff0000' }); expect(l[2]).toMatchObject({ closed: true, area: 0.5 }); expect(l[3]).toMatchObject({ text: 'Mới', height: 3, layer: 'Chữ', align: 'center' });
  expect(() => call(d, 'heroncad_update', { changes: [{ id: 2, radius: 1 }, { id: 2, banKinh: 3 }] })).toThrow(/banKinh/); expect(call(d, 'heroncad_query', { ids: [2] }).entities[0].radius).toBe(9);
  call(d, 'heroncad_layer', { name: 'chữ', locked: true, color: 3, lineweight: 0.3 }); expect(d.layer('Chữ')).toMatchObject({ locked: true, color: 3, lw: 30 }); expect(() => call(d, 'heroncad_delete', { ids: [2, 9] })).toThrow(/khóa/); expect(() => call(d, 'heroncad_draw', { entities: [{ ...ALL[1], layer: 'Chữ' }] })).toThrow(/khóa/); expect(call(d, 'heroncad_delete', { ids: [2, 3] })).toEqual({ deleted: 2 }); expect(call(d, 'heroncad_undo')).toEqual({ undone: 1 }); expect(d.list()).toHaveLength(14);
});
it('lọc và phân trang', () => {
  const d = new Doc(); call(d, 'heroncad_draw', { entities: [...ALL, ...Array.from({ length: 150 }, (_, i) => ({ type: 'circle', center: [1000 + i, 0], radius: 0.2 }))] }); const q = (a: object) => call(d, 'heroncad_query', a);
  expect(q({ summary: true })).toMatchObject({ total: 164, byType: { circle: 151 } }); expect(q({ types: ['circle'] })).toMatchObject({ nextOffset: 100 }); expect(q({ types: ['circle'], offset: 100 }).entities).toHaveLength(51); expect(q({ text: 'BIẾN' }).total).toBe(1); expect(q({ text: 'bu lông' }).total).toBe(1); expect(q({ window: [999.5, -1, 1002.5, 1], crossing: false }).total).toBe(3); expect(q({ layer: 'trục' }).total).toBe(1); expect(call(d, 'heroncad_info')).toMatchObject({ entities: 164 });
});
it('chạy lệnh: vẽ, bo góc, hợp hình, lỗi thì trả lại', () => {
  const d = new Doc(), run = (...steps: unknown[]) => call(d, 'heroncad_run', { steps });
  expect(run('REC', '0,0', '100,50').added).toEqual([1]); expect(run('C', [1].length && '100,25', 10).added).toEqual([2]); const u = run('UNI', { select: [1, 2] }); expect(u.added).toHaveLength(1); expect(u.deleted).toEqual([1, 2]); expect(d.depth).toBe(3);
  const n = d.list().length; expect(() => run('L', '0,0', '50,0', '', 'C', '5,5', 'xx')).toThrow(/steps\[6\]/); expect(d.list()).toHaveLength(n); expect(d.depth).toBe(3); expect(() => run('KHONGCO')).toThrow(/heroncad_commands/); expect(() => run('M', { pick: 3, at: [0, 0] })).toThrow(/không hỏi chỉ/); expect(() => run('E', { select: [99] })).toThrow(/99/);
  const l = run('L', '0,0', '10,0'); expect(l.added).toHaveLength(1); expect(l.note).toMatch(/kết thúc/); run('L', '200,0', '300,0', ''); run('L', '200,0', '200,80', ''); const [a, b] = d.list().slice(-2).map(e => e.id); expect(run('F', 'R', '5', { pick: a, at: [250, 0] }, { pick: b, at: [200, 40] }).changed).toEqual([a, b]); expect(call(d, 'heroncad_query', { types: ['arc'] }).entities[0].radius).toBe(5);
  expect(call(d, 'heroncad_commands', { search: 'hợp hình' })).toMatchObject([{ name: 'UNION', aliases: ['UNI'] }]); expect(run('SUMLENGTH', { select: [a] }).log.at(-1)).toMatch(/= 95/);
});
it('gộp hoàn tác giữ đúng bước của người dùng', () => { const d = new Doc(); call(d, 'heroncad_draw', { entities: [ALL[1]] }); call(d, 'heroncad_run', { steps: ['L', '0,0', '1,0', '', 'E', { select: [2] }, 'L', '0,0', '5,0', ''] }); expect(d.depth).toBe(2); d.undo(); expect(d.list().map(e => e.id)).toEqual([1]); d.redo(); expect(d.list().map(e => e.id)).toEqual([1, 3]); });

// ---------- Cầu MCP ----------
const kill: (() => void)[] = []; afterAll(() => kill.forEach(f => f()));
it('cầu stdio nói đúng giao thức', async () => {
  const pipe = process.platform === 'win32' ? `\\\\.\\pipe\\heroncad-test-${process.pid}` : `/tmp/heroncad-test-${process.pid}.sock`;
  const p = spawn(process.execPath, ['electron/mcp.cjs'], { env: { ...process.env, HERONCAD_PIPE: pipe, HERONCAD_LANG: 'vi' } }), got = new Map<unknown, any>(), wait: Record<string, (v: any) => void> = {}; let buf = ''; kill.push(() => p.kill());
  p.stdout.on('data', x => { buf += x; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); got.set(m.id, m); wait[m.id]?.(m); } });
  const ask = (id: number, method: string, params?: object) => new Promise<any>(r => { wait[id] = r; p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
  const i = await ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } }); expect(i.result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'heroncad' }, capabilities: { tools: {} } }); p.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const t = (await ask(2, 'tools/list')).result.tools; expect(t.length).toBeGreaterThan(14); expect(t.map((x: any) => x.name)).not.toContain('heroncad_file'); /* chỉ khung chat có */ for (const x of t) expect(x.inputSchema.type).toBe('object'); for (const n of Object.keys(CORE)) expect(t.map((x: any) => x.name)).toContain(n);
  expect((await ask(3, 'tools/call', { name: 'heroncad_info' })).result).toMatchObject({ isError: true, content: [{ text: expect.stringMatching(/chưa mở/) }] }); expect((await ask(4, 'tools/call', { name: 'rm' })).error.code).toBe(-32602); expect((await ask(5, 'abc')).error.code).toBe(-32601);
  const s = net.createServer(c => { c.on('data', x => { const m = JSON.parse(String(x)); c.end(JSON.stringify({ result: { image: 'QUJD', got: m.args, chữ: 'Đường' } }) + '\n'); }); }); await new Promise<void>(r => s.listen(pipe, r)); kill.push(() => s.close());
  expect((await ask(6, 'tools/call', { name: 'heroncad_view', arguments: { width: 300 } })).result.content).toEqual([{ type: 'image', data: 'QUJD', mimeType: 'image/png' }, { type: 'text', text: '{"got":{"width":300},"chữ":"Đường"}' }]);
  expect(got.size).toBe(6); p.stdin.end(); await new Promise(r => p.on('exit', r));
});
