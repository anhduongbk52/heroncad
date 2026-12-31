#!/usr/bin/env node
/** Cầu MCP: nhận JSON-RPC từ trợ lý AI qua stdin/stdout, chuyển vào HeronCAD đang mở qua đường ống nội bộ. */
const { tr } = require('./lang.cjs');
const net = require('node:net'), readline = require('node:readline');
const { PIPE, TOOLS: ALL, PANEL, INSTRUCTIONS } = require('./mcp-tools.cjs');
const TOOLS = Number(process.env.HERONCAD_WINDOW) ? [...ALL, ...PANEL] : ALL;
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const send = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');

/** Gửi một yêu cầu tới HeronCAD, mỗi lần một kết nối. */
const call = (name, args) => new Promise((res, rej) => {
  const s = net.connect(PIPE); let buf = '', done = false;
  const end = (f, v) => { if (done) return; done = true; s.destroy(); f(v); };
  s.setEncoding('utf8'); s.setTimeout(330000, () => end(rej, new Error(tr('HeronCAD không trả lời.'))));
  s.on('connect', () => s.write(JSON.stringify({ name, args, window: Number(process.env.HERONCAD_WINDOW) || undefined }) + '\n'));
  s.on('data', d => { buf += d; const i = buf.indexOf('\n'); if (i >= 0) { try { end(res, JSON.parse(buf.slice(0, i))); } catch (e) { end(rej, e); } } });
  s.on('error', e => end(rej, new Error(['ENOENT', 'ECONNREFUSED'].includes(e.code) ? tr('HeronCAD chưa mở. Hãy nhờ người dùng mở HeronCAD rồi thử lại.') : tr`Không nối được với HeronCAD: ${e.message}`)));
  s.on('close', () => end(rej, new Error(tr('HeronCAD đã đóng giữa chừng.'))));
});
async function handle(m) {
  if (m === null || typeof m !== 'object' || Array.isArray(m)) return send({ id: null, error: { code: -32600, message: 'Invalid Request' } });
  if (m.id === undefined || typeof m.method !== 'string') return; // thông báo hoặc câu trả lời: không cần đáp
  const ok = result => send({ id: m.id, result });
  switch (m.method) {
    case 'initialize': return ok({ protocolVersion: VERSIONS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: 'heroncad', title: 'HeronCAD', version: require('../package.json').version }, instructions: INSTRUCTIONS });
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS });
    case 'tools/call': {
      const name = m.params?.name;
      if (!TOOLS.some(t => t.name === name)) return send({ id: m.id, error: { code: -32602, message: `Unknown tool: ${name}` } });
      try {
        const r = await call(name, m.params.arguments ?? {});
        if (r.error) return ok({ isError: true, content: [{ type: 'text', text: r.error }] });
        if (Array.isArray(r.result?.parts)) return ok({ content: r.result.parts.map(p => (p.type === 'image' ? { type: 'image', data: p.data, mimeType: p.mime } : p)) });
        const { image, ...rest } = r.result ?? {};
        return ok({ content: [...(image ? [{ type: 'image', data: image, mimeType: 'image/png' }] : []), { type: 'text', text: JSON.stringify(Array.isArray(r.result) ? r.result : rest) }] });
      } catch (e) { return ok({ isError: true, content: [{ type: 'text', text: e.message }] }); }
    }
    default: return send({ id: m.id, error: { code: -32601, message: `Method not found: ${m.method}` } });
  }
}
let open = 0, closed = false;
const quit = () => { if (closed && !open) process.exit(0); };
readline.createInterface({ input: process.stdin }).on('line', async l => {
  if (!l.trim()) return;
  let m; try { m = JSON.parse(l); } catch { return send({ id: null, error: { code: -32700, message: 'Parse error' } }); }
  open++; try { await handle(m); } finally { open--; quit(); }
}).on('close', () => { closed = true; quit(); });
