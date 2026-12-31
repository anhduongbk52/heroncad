import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { plotHtml } from '../src/core/plot';

type Item = { k: string; s?: string; name?: string; done?: boolean; error?: string | null };
const H = createRequire(import.meta.url)('../electron/history.cjs') as { list(c: string): Promise<{ id: string; title: string }[]>; load(c: string, id: unknown): Promise<Item[] | null>; dirOf(c: string): string };
const root = mkdtempSync(join(tmpdir(), 'heroncad-h-')), old = process.env.CLAUDE_CONFIG_DIR, cwd = join(root, 'chat'), A = '11111111-2222-4333-8444-555555555555', B = 'a1111111-2222-4333-8444-555555555555';
const user = (...t: string[]) => ({ type: 'user', message: { content: t.map(text => ({ type: 'text', text })) } }), ai = (...content: object[]) => ({ type: 'assistant', message: { content } });
beforeAll(() => {
  process.env.CLAUDE_CONFIG_DIR = root; const d = H.dirOf(cwd); mkdirSync(d, { recursive: true });
  const put = (id: string, l: unknown[]) => writeFileSync(join(d, id + '.jsonl'), l.map(x => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n'));
  put(A, [user('<heroncad_state>{}</heroncad_state>', 'Vẽ <b>lỗ</b>'), 'dòng hỏng {', ai({ type: 'thinking', thinking: 'kín' }), ai({ type: 'tool_use', id: 't1', name: 'mcp__heroncad__heroncad_draw', input: { entities: [1] } }, { type: 'tool_use', id: 't2', name: 'Bash', input: {} }),
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: [{ type: 'text', text: 'sai' }] }] } }, 'x'.repeat(90000), ai({ type: 'text', text: 'Xong' }), user('[Request interrupted by user]'), { type: 'ai-title', aiTitle: 'Vẽ lỗ' }]);
  put(B, [{ type: 'queue-operation' }]); writeFileSync(join(d, 'la.jsonl'), JSON.stringify(user('không phải mã phiên'))); writeFileSync(join(root, 'bi-mat.jsonl'), JSON.stringify(user('bí mật')));
});
it('tin nhắn đầu có ảnh lớn vẫn hiện trong danh sách, tên file đính kèm đọc lại được', async () => {
  const c = join(root, 'chat2'), d = H.dirOf(c); mkdirSync(d, { recursive: true });
  const m = { parentUuid: null, isSidechain: false, type: 'user', message: { role: 'user', content: [{ type: 'text', text: '<heroncad_state>{"a":"\\"x"}</heroncad_state>' }, { type: 'text', text: 'Vẽ "theo" ảnh' }, { type: 'text', text: '<heroncad_file>{"name":"attached/a.png"}</heroncad_file>' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'A'.repeat(300000) } }] } };
  writeFileSync(join(d, A + '.jsonl'), JSON.stringify(m) + '\n' + JSON.stringify(ai({ type: 'text', text: 'Xong' })));
  expect((await H.list(c)).map(x => x.title)).toEqual(['Vẽ "theo" ảnh']); expect(await H.load(c, A)).toEqual([{ k: 'me', s: 'Vẽ "theo" ảnh', files: ['attached/a.png'] }, { k: 'ai', s: 'Xong' }]);
});
afterAll(() => { if (old === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = old; rmSync(root, { recursive: true, force: true }); });

it('liệt kê cuộc cũ, bỏ file lạ và file không có tin nhắn', async () => { expect((await H.list(cwd)).map(x => [x.id, x.title])).toEqual([[A, 'Vẽ lỗ']]); expect(await H.list(join(root, 'chua-co'))).toEqual([]); });
it('đọc lại nội dung, không kèm suy nghĩ, ghi chú hay công cụ lạ', async () => {
  expect(await H.load(cwd, A)).toEqual([{ k: 'me', s: 'Vẽ <b>lỗ</b>' }, { k: 'step', name: 'heroncad_draw', input: { entities: [1] }, done: true, error: 'sai' }, { k: 'ai', s: 'Xong' }]);
});
it('mã phiên giả không đọc được file khác', async () => { for (const id of ['../../bi-mat', '..\\..\\bi-mat', 'la', '--dangerously-skip-permissions', A + '/../la', A + '\n', '', null, {}, [A]]) expect(await H.load(cwd, id)).toBeNull(); });
it('trang in không tải được gì từ ngoài và chữ trong bản vẽ không thành HTML', () => { const h = plotHtml({ svg: '<svg/>', w: 1, h: 1, scale: 1, clipped: false }, '<script>x</script>'); expect(h).toContain("default-src 'none'"); expect(h).not.toContain('<script>'); });
