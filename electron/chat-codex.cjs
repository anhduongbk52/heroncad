/**
 * Codex nguyên bản mà người dùng đã tự cài và tự đăng nhập, nói chuyện qua `codex app-server`.
 * Codex vốn có dòng lệnh và công cụ sửa file, nên ở đây khóa nhiều lớp và thiếu lớp nào thì không chạy:
 * không cấp môi trường chạy lệnh (environments rỗng), tắt các công cụ có sẵn, tắt máy chủ MCP khác, sandbox chỉ đọc, từ chối mọi yêu cầu xin quyền.
 */
const { tr } = require('./lang.cjs');
const { spawn } = require('node:child_process');
const path = require('node:path'), readline = require('node:readline');
const { win, STATE, END, FILE, fileName, find, bridge, stateNote, system } = require('./chat-common.cjs');

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, MAX = 500;
/** Bản cài bằng npm để codex.exe trong gói riêng theo loại máy. */
const EXE = win ? ['codex.exe', ...[['x64', 'x86_64'], ['arm64', 'aarch64']].flatMap(([a, t]) => ['@openai/codex/node_modules/', ''].map(d => `node_modules/${d}@openai/codex-win32-${a}/vendor/${t}-pc-windows-msvc/bin/codex.exe`))] : ['codex'];
const OFF = ['shell_tool', 'view_image', 'image_generation', 'apps', 'plugins', 'hooks', 'multi_agent', 'goals', 'sleep_tool', 'tool_suggest', 'model_catalog_lookup', 'browser_use', 'computer_use', 'memories'];
const LOCK = { web_search: 'disabled', project_doc_max_bytes: 0, notify: [], 'agents.enabled': false, 'skills.bundled.enabled': false, 'skills.include_instructions': false, ...Object.fromEntries(OFF.map(f => [`features.${f}`, false])) };
const DROP = ['ELECTRON_RUN_AS_NODE', 'CODEX_THREAD_ID', 'CODEX_SANDBOX', 'CODEX_SANDBOX_NETWORK_DISABLED', 'CODEX_INTERNAL_ORIGINATOR_OVERRIDE'];
const env = () => { const e = { ...process.env }; for (const k of DROP) delete e[k]; return e; };
/** Trả lời các yêu cầu Codex gửi ngược lại: luôn từ chối. */
const REFUSE = { 'item/commandExecution/requestApproval': { decision: 'decline' }, 'item/fileChange/requestApproval': { decision: 'decline' }, 'item/permissions/requestApproval': { permissions: {}, scope: 'turn' }, 'mcpServer/elicitation/request': { action: 'decline', content: null, _meta: null }, 'item/tool/requestUserInput': { answers: {} }, applyPatchApproval: { decision: 'denied' }, execCommandApproval: { decision: 'denied' } };

const isTool = i => i?.type === 'mcpToolCall' && i.server === 'heroncad';
const failed = i => (i.error ? String(i.error.message ?? i.error) : i.status === 'failed' || i.result?.isError ? (i.result?.content ?? []).map(c => c.text ?? '').join(' ') || tr('Công cụ báo lỗi.') : null)?.slice(0, 300) ?? null;
const input = i => (i.arguments && typeof i.arguments === 'object' ? i.arguments : {});
const odd = n => tr`Codex mở thêm máy chủ công cụ lạ "${n}" nên HeronCAD đã dừng lại.`;
const why = e => String(e?.message || tr('Codex báo lỗi.')).slice(0, 600);
/** Bỏ ghi chú trạng thái bản vẽ, chỉ để lại chữ người dùng đã gõ. */
const typed = s => { const i = s.startsWith(STATE) ? s.indexOf(END) : -1; return (i < 0 ? (s.startsWith(STATE) ? '' : s) : s.slice(i + END.length)).split(FILE)[0].trim(); };

/** exe: [chương trình, tham số đứng trước...]; để trống thì tự tìm trên máy. */
module.exports = function codex({ cwd, version, browse, exe }) {
  const where = () => { if (exe) return exe; const p = find(EXE); return p && [p]; };
  /** Một tiến trình app-server dùng chung cho mọi cửa sổ, mỗi cuộc chat là một thread. */
  let server = null; const live = new Map();
  function connect() {
    if (server) return server.ready;
    const [cmd, ...pre] = where() ?? []; if (!cmd) return Promise.reject(new Error(tr('Chưa cài Codex.')));
    const p = spawn(cmd, [...pre, 'app-server'], { env: env(), cwd, windowsHide: true }), waits = new Map(); let seq = 0, err = '';
    const s = { p, odd: new Map(), put: m => p.stdin.write(JSON.stringify(m) + '\n') };
    s.call = (method, params) => new Promise((res, rej) => { const id = ++seq; waits.set(id, { res, rej }); s.put({ id, method, params }); });
    const gone = m => {
      if (s.dead) return; s.dead = true; if (server === s) server = null;
      const e = new Error(m || tr('Codex đã dừng đột ngột.')); for (const w of waits.values()) w.rej(e); waits.clear();
      for (const [id, f] of [...live]) if (f.server === s) { live.delete(id); f({ method: 'gone', params: { error: e } }); }
    };
    p.stderr.on('data', d => { err = (err + d).slice(-2000); }); p.stdin.on('error', () => {});
    p.on('error', e => gone(e.message)); p.on('close', () => gone(err.trim().slice(-400)));
    readline.createInterface({ input: p.stdout }).on('line', l => {
      let m; try { m = JSON.parse(l); } catch { return; }
      if (m.method && m.id !== undefined) return s.put(Object.hasOwn(REFUSE, m.method) ? { id: m.id, result: REFUSE[m.method] } : { id: m.id, error: { code: -32601, message: 'Not supported' } });
      if (m.id !== undefined) { const w = waits.get(m.id); waits.delete(m.id); return m.error ? w?.rej(new Error(why(m.error))) : w?.res(m.result); }
      if (m.method === 'mcpServer/startupStatus/updated' && m.params.name !== 'heroncad') s.odd.set(m.params.threadId, m.params.name);
      live.get(m.params?.threadId)?.(m);
    });
    server = s;
    s.ready = s.call('initialize', { clientInfo: { name: 'heroncad', title: 'HeronCAD', version }, capabilities: { experimentalApi: true } }).then(() => { s.put({ method: 'initialized', params: {} }); return s; });
    return s.ready;
  }
  async function status() {
    if (!where()) return { found: false, loggedIn: false };
    try { const r = await (await connect()).call('account/read', { refreshToken: false }); return { found: true, loggedIn: !!r.account || r.requiresOpenaiAuth === false }; } catch { return { found: true, loggedIn: false }; }
  }
  /** Codex tự lo việc đăng nhập và nhận kết quả; HeronCAD chỉ mở trang của OpenAI trong trình duyệt. */
  async function login() {
    const r = await (await connect()).call('account/login/start', { type: 'chatgpt' }), u = new URL(r.authUrl);
    if (u.protocol !== 'https:' || !/(^|\.)(openai|chatgpt)\.com$/.test(u.hostname)) throw new Error(tr('Địa chỉ đăng nhập lạ, đã chặn.'));
    await browse(u.href);
  }
  /** Mở hoặc nối lại một thread đã khóa. */
  async function thread(s, window, session) {
    const { config } = await s.call('config/read', { cwd, includeLayers: false }), own = Object.keys(config?.mcp_servers ?? {});
    const opts = { cwd, approvalPolicy: 'never', sandbox: 'read-only', baseInstructions: system(), config: {
      ...LOCK, ...Object.fromEntries(own.filter(n => n !== 'heroncad').map(n => [`mcp_servers.${n}.enabled`, false])),
      // required: phiên chỉ bắt đầu khi công cụ vẽ đã sẵn sàng; heroncad_ask có thể chờ người dùng tới 5 phút
      'mcp_servers.heroncad': { ...bridge(window), enabled: true, required: true, tool_timeout_sec: 330, startup_timeout_sec: 30, default_tools_approval_mode: 'approve' } } };
    const { thread: t } = await s.call(session ? 'thread/resume' : 'thread/start', session ? { ...opts, threadId: session, excludeTurns: true } : { ...opts, environments: [] });
    // Bản Codex cũ lặng lẽ bỏ qua "environments", khi đó AI còn chạy được lệnh trên máy
    if (!Array.isArray(t.environments) || (!session && t.environments.length)) throw new Error(tr('Bản Codex này chưa khóa được dòng lệnh. Hãy cập nhật Codex rồi thử lại.'));
    if (s.odd.has(t.id)) throw new Error(odd(s.odd.get(t.id)));
    return t.id;
  }
  function talk({ window, session, on }) {
    let s = null, id = null, turn = null, over = false, halted = false, said = null, slow = false, halt;
    const finish = e => { clearTimeout(halt); turn = null; halted = false; on(e); };
    const drop = () => { if (id && live.get(id) === hear) live.delete(id); };
    const fail = e => { if (over) return; over = true; drop(); clearTimeout(halt); on({ t: 'gone', error: e.message }); };
    function hear({ method, params: p }) {
      if (over) return;
      const i = p.item;
      if (method === 'gone') fail(p.error);
      else if (method === 'turn/started') turn = p.turn.id;
      else if (method === 'item/agentMessage/delta') { if (said !== p.itemId) { said = p.itemId; on({ t: 'begin' }); } on({ t: 'text', text: p.delta }); }
      else if (method === 'item/started' && isTool(i)) on({ t: 'tool', id: i.id, name: i.tool, input: input(i) });
      else if (method === 'item/completed' && isTool(i)) on({ t: 'tool-end', id: i.id, error: failed(i) });
      else if (method === 'error' && p.willRetry) { if (!slow) on({ t: 'note', text: tr('Máy chủ đang bận, đang thử lại...') }); slow = true; }
      else if (method === 'turn/completed') finish({ t: 'end', error: p.turn.status === 'failed' ? why(p.turn.error) : null });
      // Đã tắt hết máy chủ MCP khác; vẫn có cái lạ thì khóa không kín, dừng luôn
      else if (method === 'mcpServer/startupStatus/updated' && p.name !== 'heroncad') { interrupt(); fail(new Error(odd(p.name))); }
    }
    hear.server = null;
    const interrupt = () => { if (turn) s.call('turn/interrupt', { threadId: id, turnId: turn }).catch(() => {}); };
    async function send(text, state, files) {
      try {
        s = await connect(); if (over) return;
        if (!id) { const n = await thread(s, window, session); if (over) return void s.call('thread/unsubscribe', { threadId: n }).catch(() => {}); id = n; hear.server = s; live.set(id, hear); on({ t: 'session', id }); }
        if (halted) return finish({ t: 'end', error: null });
        const r = await s.call('turn/start', { threadId: id, environments: [], approvalPolicy: 'never', input: [{ type: 'text', text: stateNote(state) }, { type: 'text', text }, ...files.map(f => (f.type === 'image' ? { type: 'image', url: `data:${f.mime};base64,${f.data}` } : f))] });
        turn ??= r.turn.id; if (halted) interrupt();
      } catch (e) { fail(e); }
    }
    return {
      send(text, state, files = []) { said = null; slow = false; void send(text, state, files); },
      stop() { halted = true; interrupt(); halt = setTimeout(() => fail(new Error('')), 6000); },
      end() { if (over) return; over = true; drop(); clearTimeout(halt); if (id && !s.dead) { interrupt(); s.call('thread/unsubscribe', { threadId: id }).catch(() => {}); } },
    };
  }
  /** Các cuộc cũ do chính Codex lưu; chỉ lấy cuộc của khung chat này. */
  async function list(max = 50) {
    const r = await (await connect()).call('thread/list', { cwd, limit: max, sortKey: 'updated_at', modelProviders: [], sourceKinds: ['appServer', 'vscode', 'cli'] });
    return r.data.map(t => ({ id: t.id, time: t.updatedAt * 1000, title: (t.name || typed(t.preview)).replace(/\s+/g, ' ').slice(0, 120) })).filter(t => t.title);
  }
  async function load(id) {
    if (typeof id !== 'string' || !ID.test(id)) return null;
    const r = await (await connect()).call('thread/read', { threadId: id, includeTurns: true }).catch(() => null), t = r?.thread;
    if (!t || path.relative(cwd, t.cwd.replace(/^\\\\\?\\/, '')) !== '') return null;
    const out = [];
    for (const u of t.turns) {
      for (const i of u.items) {
        if (i.type === 'userMessage') { const l = i.content.filter(c => c.type === 'text').map(c => c.text), s = l.map(typed).filter(Boolean).join('\n'), files = l.map(fileName).filter(Boolean); if (s) out.push({ k: 'me', s, ...(files.length && { files }) }); }
        else if (i.type === 'agentMessage' && i.text.trim()) out.push({ k: 'ai', s: i.text });
        else if (isTool(i)) out.push({ k: 'step', name: i.tool, input: input(i), done: i.status !== 'inProgress', error: failed(i) });
      }
      if (u.status === 'failed') out.push({ k: 'bad', s: why(u.error) });
    }
    return out.slice(-MAX);
  }
  return { status, login, talk, list, load, /** Xong khi tiến trình đã tắt hẳn. */ close: () => new Promise(res => { if (!server) return res(); server.p.once('close', () => res()); server.p.kill(); }) };
};
