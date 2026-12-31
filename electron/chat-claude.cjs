/** Claude Code nguyên bản mà người dùng đã tự cài và tự đăng nhập, chỉ cho dùng công cụ của HeronCAD. */
const { tr } = require('./lang.cjs');
const { spawn } = require('node:child_process');
const path = require('node:path'), readline = require('node:readline');
const { win, find: findIn, bridge, stateNote, system } = require('./chat-common.cjs');
const history = require('./history.cjs');

/** Bản cài bằng npm có sẵn claude.exe bên trong. */
const find = () => findIn(win ? ['claude.exe', 'node_modules/@anthropic-ai/claude-code/bin/claude.exe'] : ['claude']);
/** HeronCAD có thể được mở từ trong một phiên Claude Code; dấu vết của phiên đó không được truyền tiếp. Cấu hình của người dùng (khóa API, Bedrock...) thì giữ. */
const DROP = ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_EXECPATH', 'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN', 'ELECTRON_RUN_AS_NODE'];
const env = () => { const e = { ...process.env, CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1' }; for (const k of DROP) delete e[k]; return e; };

const args = (window, session) => ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
  '--tools', '', '--strict-mcp-config', '--mcp-config', JSON.stringify({ mcpServers: { heroncad: { type: 'stdio', ...bridge(window) } } }),
  '--allowedTools', 'mcp__heroncad', '--permission-mode', 'dontAsk', '--setting-sources', 'user', '--settings', '{"disableAllHooks":true}', '--disable-slash-commands', '--system-prompt', system(), ...(session ? ['--resume', session] : [])];


/** Đổi dòng sự kiện của Claude Code thành vài loại mà khung chat cần. */
function read(m) {
  if (m.type === 'system' && m.subtype === 'init') { const s = m.mcp_servers?.find(x => x.name === 'heroncad'); return s && s.status === 'failed' ? [{ t: 'note', text: tr('Không nối được công cụ vẽ.') }] : []; }
  if (m.type === 'system' && m.subtype === 'api_retry') return [{ t: 'note', text: tr`Máy chủ đang bận, thử lại lần ${m.attempt}...` }];
  if (m.parent_tool_use_id) return [];
  if (m.type === 'stream_event') { const e = m.event; if (e.type === 'content_block_start' && e.content_block.type === 'text') return [{ t: 'begin' }]; return e.type === 'content_block_delta' && e.delta.type === 'text_delta' ? [{ t: 'text', text: e.delta.text }] : []; }
  if (m.type === 'assistant' && !m.error) return (m.message.content ?? []).filter(b => b.type === 'tool_use').map(b => ({ t: 'tool', id: b.id, name: b.name.replace(/^mcp__heroncad__/, ''), input: b.input }));
  if (m.type === 'user' && Array.isArray(m.message?.content)) return m.message.content.filter(b => b.type === 'tool_result').map(b => ({ t: 'tool-end', id: b.tool_use_id, error: b.is_error ? String(Array.isArray(b.content) ? b.content.map(c => c.text ?? '').join(' ') : b.content).slice(0, 300) : null }));
  if (m.type === 'result') return [{ t: 'end', error: m.is_error || m.subtype !== 'success' ? String(m.result || m.errors?.join('; ') || m.subtype).slice(0, 600) : null }];
  return [];
}

module.exports = function claude({ cwd }) {
  function status() {
    const exe = find();
    if (!exe) return Promise.resolve({ found: false, loggedIn: false });
    return new Promise(res => {
      let out = ''; const p = spawn(exe, ['auth', 'status'], { env: env(), cwd: cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }), t = setTimeout(() => p.kill(), 20000);
      p.stdout.on('data', d => (out += d)); p.on('error', () => res({ found: false, loggedIn: false }));
      p.on('close', () => { clearTimeout(t); let r = {}; try { r = JSON.parse(out); } catch { /* bản cũ hoặc lỗi */ } res({ found: true, loggedIn: r.loggedIn === true }); });
    });
  }
  /** Mở cửa sổ dòng lệnh với bước đăng nhập của chính Claude Code. */
  function login() {
    const exe = find(); if (!exe) return;
    // Đường dẫn đầy đủ: chỉ ghi tên thì Windows tìm cả trong thư mục đang chạy, nơi có thể bị đặt file giả
    if (win) spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe'), ['/d', '/s', '/c', `"start "Claude Code" "${exe}" auth login"`], { env: env(), cwd: cwd, windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore' }).on('error', () => {});
    else spawn(exe, ['auth', 'login'], { env: env(), cwd: cwd, stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  }
  /** Mở một cuộc trò chuyện. on nhận sự kiện của khung chat, thêm { t: 'session', id } và { t: 'gone', error } khi tiến trình tắt. */
  function talk({ window, session, on }) {
    const exe = find(); if (!exe) throw new Error(tr('Chưa cài Claude Code.'));
    const p = spawn(exe, args(window, session), { env: env(), cwd, windowsHide: true }); let err = '', over = false, halt;
    const gone = why => { if (over) return; over = true; clearTimeout(halt); on({ t: 'gone', error: why || tr('Claude Code đã dừng đột ngột.') }); };
    p.stderr.on('data', d => { err = (err + d).slice(-2000); }); p.stdin.on('error', () => {});
    readline.createInterface({ input: p.stdout }).on('line', l => {
      let m; try { m = JSON.parse(l); } catch { return; }
      if (over) return;
      if (m.session_id && m.type === 'result' && !m.is_error) on({ t: 'session', id: m.session_id });
      for (const e of read(m)) { if (e.t === 'end') clearTimeout(halt); on(e); }
    });
    p.on('error', e => gone(e.message)); p.on('close', () => gone(err.trim().slice(-400)));
    return {
      send: (text, state, files = []) => p.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: stateNote(state) }, { type: 'text', text }, ...files.map(f => (f.type === 'image' ? { type: 'image', source: { type: 'base64', media_type: f.mime, data: f.data } } : f))] } }) + '\n'),
      stop() {
        p.stdin.write(JSON.stringify({ type: 'control_request', request_id: `stop-${Date.now()}`, request: { subtype: 'interrupt' } }) + '\n');
        halt = setTimeout(() => { if (!over) p.kill(); }, 4000); // không chịu dừng thì tắt; lượt sau nối lại phiên cũ
      },
      end() { over = true; clearTimeout(halt); p.stdin.end(); p.kill(); },
    };
  }
  return { status, login, talk, list: () => history.list(cwd), load: id => history.load(cwd, id), close() {} };
};
