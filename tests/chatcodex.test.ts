import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, expect, it } from 'vitest';

type Ev = { t: string; [k: string]: unknown };
interface Talk { send(text: string, state: unknown, files?: object[]): void; stop(): void; end(): void }
interface Codex { status(): Promise<unknown>; login(): Promise<void>; list(): Promise<{ id: string; title: string }[]>; load(id: unknown): Promise<unknown>; talk(o: { window: number; session: string | null; on(e: Ev): void }): Talk; close(): Promise<void> }
const make = createRequire(import.meta.url)('../electron/chat-codex.cjs') as (o: object) => Codex;
const ID = '11111111-2222-4333-8444-555555555555', root = mkdtempSync(join(tmpdir(), 'heroncad-x-')), cwd = join(root, 'chat'), log = join(root, 'log'), fake = join(root, 'fake.cjs');
mkdirSync(cwd);
/** app-server giả: nói cùng giao thức, ghi lại mọi dòng nhận được. */
writeFileSync(fake, `const fs = require('fs'), [mode, log, cwd] = process.argv.slice(2), ID = '${ID}', out = o => console.log(JSON.stringify(o)), say = (method, params) => out({ method, params: { threadId: ID, ...params } });
const tool = (id, x) => ({ type: 'mcpToolCall', id, server: 'heroncad', tool: 'heroncad_draw', arguments: { entities: [1] }, status: 'completed', result: { content: [] }, error: null, ...x }), bad = { status: 'failed', result: { content: [{ type: 'text', text: 'sai lớp' }] } };
require('readline').createInterface({ input: process.stdin }).on('line', l => {
  fs.appendFileSync(log, l + '\\n'); const m = JSON.parse(l), ok = result => out({ id: m.id, result }); if (!m.method || m.id === undefined) return;
  const th = { id: ID, cwd: mode === 'other' ? cwd + '-khac' : cwd, preview: '<heroncad_state>{}</heroncad_state>Vẽ lỗ<heroncad_file>{}</heroncad_file>', name: null, updatedAt: 5, environments: mode === 'old' ? undefined : mode === 'open' ? [{}] : [] };
  switch (m.method) {
    case 'account/read': return ok({ account: null, requiresOpenaiAuth: true });
    case 'account/login/start': return ok({ type: 'chatgpt', authUrl: mode === 'phish' ? 'https://openai.com.evil.example/x' : 'https://auth.openai.com/x' });
    case 'config/read': return ok({ config: { mcp_servers: { la: {}, heroncad: {} } } });
    case 'thread/start': if (mode === 'foreign') say('mcpServer/startupStatus/updated', { name: 'la', status: 'starting' }); return ok({ thread: th });
    case 'thread/resume': return ok({ thread: th });
    case 'thread/list': return ok({ data: [th, { ...th, preview: '<heroncad_state>' }], nextCursor: null });
    case 'thread/read': return ok({ thread: { ...th, turns: [{ status: 'failed', error: { message: 'hết lượt' }, items: [{ type: 'userMessage', content: [{ type: 'text', text: '<heroncad_state>{}</heroncad_state>' }, { type: 'text', text: 'Vẽ lỗ' }, { type: 'text', text: '<heroncad_file>{"name":"attached/a.png"}</heroncad_file>' }, { type: 'image', url: 'data:' }] }, tool('a', bad), { type: 'reasoning' }, { type: 'mcpToolCall', server: 'codex', tool: 'x' }, { type: 'agentMessage', text: 'Xong' }] }] } });
    case 'turn/start': ok({ turn: { id: 'T' } }); if (mode === 'die') return process.exit(3); if (mode === 'hang') return;
      out({ id: 900, method: 'item/commandExecution/requestApproval', params: { threadId: ID } }); out({ id: 901, method: 'item/permissions/requestApproval', params: { threadId: ID } }); out({ id: 902, method: 'la/lam', params: {} });
      say('error', { willRetry: true, error: {} }); say('error', { willRetry: true, error: {} });
      say('item/started', { item: tool('a', { status: 'inProgress' }) }); say('item/completed', { item: tool('a', bad) }); say('item/started', { item: { type: 'commandExecution', id: 'c' } });
      say('item/agentMessage/delta', { itemId: 'm', delta: 'Xo' }); say('item/agentMessage/delta', { itemId: 'm', delta: 'ng' }); return say('turn/completed', { turn: { id: 'T', status: 'completed', error: null } });
    case 'turn/interrupt': ok({}); return say('turn/completed', { turn: { id: 'T', status: 'interrupted', error: null } });
    default: ok({});
  }
});`);
let c: Codex | undefined, url = '';
const boot = (mode: string) => { writeFileSync(log, ''); url = ''; return (c = make({ cwd, version: '0', exe: [process.execPath, fake, mode, log, cwd], browse: (u: string) => { url = u; } })); };
const sent = () => readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l)), of = (method: string) => sent().find(m => m.method === method)?.params;
const run = (x: Codex, session: string | null = null, then?: (t: Talk) => void) => new Promise<Ev[]>(res => { const all: Ev[] = [], t = x.talk({ window: 7, session, on: e => { all.push(e); if (e.t === 'end' || e.t === 'gone') res(all); } }); t.send('Vẽ lỗ', { drawing: 'A</heroncad_state>' }); then?.(t); });
afterEach(async () => { await c?.close(); c = undefined; });
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

it('khóa Codex: không môi trường chạy lệnh, tắt công cụ có sẵn và máy chủ MCP khác', async () => {
  await run(boot('ok')); const p = of('thread/start');
  expect(p).toMatchObject({ environments: [], approvalPolicy: 'never', sandbox: 'read-only', cwd });
  expect(p.config).toMatchObject({ 'features.shell_tool': false, 'features.apps': false, 'features.plugins': false, 'features.hooks': false, 'agents.enabled': false, web_search: 'disabled', notify: [], 'mcp_servers.la.enabled': false, 'mcp_servers.heroncad': { required: true, env: { HERONCAD_WINDOW: '7' } } });
  expect(p.config).not.toHaveProperty(['mcp_servers.heroncad.enabled']); expect(of('turn/start')).toMatchObject({ environments: [], approvalPolicy: 'never' });
});
it('nối lại phiên cũ vẫn khóa', async () => { const e = await run(boot('ok'), ID); expect(e[0]).toEqual({ t: 'session', id: ID }); expect(of('thread/start')).toBeUndefined(); expect(of('thread/resume')).toMatchObject({ threadId: ID, sandbox: 'read-only', config: { 'features.shell_tool': false } }); expect(of('turn/start').environments).toEqual([]); });
it('không gửi gì cho AI khi khóa chưa kín', async () => { for (const m of ['old', 'open', 'foreign']) { const e = await run(boot(m)); expect(e.at(-1)!.t, m).toBe('gone'); expect(e.at(-1)!.error, m).toBeTruthy(); expect(of('turn/start'), m).toBeUndefined(); await c!.close(); } });
it('chuyển sự kiện sang khung chat và từ chối mọi yêu cầu xin quyền', async () => {
  expect(await run(boot('ok'))).toEqual([{ t: 'session', id: ID }, { t: 'note', text: expect.any(String) }, { t: 'tool', id: 'a', name: 'heroncad_draw', input: { entities: [1] } }, { t: 'tool-end', id: 'a', error: 'sai lớp' }, { t: 'begin' }, { t: 'text', text: 'Xo' }, { t: 'text', text: 'ng' }, { t: 'end', error: null }]);
  await expect.poll(() => sent().filter(m => m.id >= 900)).toEqual([{ id: 900, result: { decision: 'decline' } }, { id: 901, result: { permissions: {}, scope: 'turn' } }, { id: 902, error: expect.anything() }]);
  const note = of('turn/start').input[0].text; expect(note.indexOf('</heroncad_state>')).toBe(note.length - 17);
});
it('gửi file đính kèm sau chữ, ảnh thành data URL', async () => { await new Promise<void>(res => boot('ok').talk({ window: 7, session: null, on: e => { if (e.t === 'end' || e.t === 'gone') res(); } }).send('Xem', {}, [{ type: 'text', text: 'F' }, { type: 'image', mime: 'image/png', data: 'QQ==' }])); expect(of('turn/start').input.slice(1)).toEqual([{ type: 'text', text: 'Xem' }, { type: 'text', text: 'F' }, { type: 'image', url: 'data:image/png;base64,QQ==' }]); });
it('dừng được, kể cả bấm khi chưa kịp bắt đầu', async () => { expect((await run(boot('hang'), null, t => setTimeout(() => t.stop(), 600))).at(-1)).toEqual({ t: 'end', error: null }); await c!.close(); expect((await run(boot('hang'), null, t => t.stop())).at(-1)!.t).toBe('end'); });
it('Codex tắt giữa chừng thì báo, lần sau chạy lại được', async () => { const x = boot('die'); expect((await run(x)).at(-1)!.t).toBe('gone'); expect((await run(x)).at(-1)!.t).toBe('gone'); });
it('liệt kê và đọc lại cuộc cũ, chỉ của khung chat này', async () => {
  const x = boot('ok'); expect((await x.list()).map(t => [t.id, t.title])).toEqual([[ID, 'Vẽ lỗ']]); expect(of('thread/list').cwd).toBe(cwd);
  expect(await x.load(ID)).toEqual([{ k: 'me', s: 'Vẽ lỗ', files: ['attached/a.png'] }, { k: 'step', name: 'heroncad_draw', input: { entities: [1] }, done: true, error: 'sai lớp' }, { k: 'ai', s: 'Xong' }, { k: 'bad', s: 'hết lượt' }]);
  for (const id of ['../x', '', null, {}, ID + '\n']) expect(await x.load(id)).toBeNull();
  await x.close(); expect(await boot('other').load(ID)).toBeNull();
});
it('đăng nhập chỉ mở trang của OpenAI', async () => { const x = boot('ok'); expect(await x.status()).toEqual({ found: true, loggedIn: false }); await x.login(); expect(url).toBe('https://auth.openai.com/x'); await x.close(); await expect(boot('phish').login()).rejects.toThrow(); expect(url).toBe(''); });
it.runIf(process.platform === 'win32')('thấy Codex vừa cài bằng lệnh của OpenAI dù PATH còn cũ', () => {
  const { find } = createRequire(import.meta.url)('../electron/chat-common.cjs') as { find(n: string[]): string | null }, keep = { ...process.env }, bin = join(root, 'Programs', 'OpenAI', 'Codex', 'bin');
  try {
    Object.assign(process.env, { PATH: '', LOCALAPPDATA: root, APPDATA: root, USERPROFILE: root });
    expect(find(['codex.exe'])).toBeNull();
    mkdirSync(bin, { recursive: true }); writeFileSync(join(bin, 'codex.exe'), '');
    expect(find(['codex.exe'])).toBe(join(bin, 'codex.exe'));
  } finally { for (const k of ['PATH', 'LOCALAPPDATA', 'APPDATA', 'USERPROFILE']) if (keep[k] === undefined) delete process.env[k]; else process.env[k] = keep[k]; }
});
