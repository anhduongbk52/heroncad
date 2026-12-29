/** Các cuộc chat cũ: đọc bản ghi mà Claude Code tự lưu cho thư mục chat của HeronCAD. HeronCAD chỉ đọc, không sửa, không chép đi nơi khác. */
const fs = require('node:fs/promises'), fsSync = require('node:fs'), path = require('node:path'), os = require('node:os'), readline = require('node:readline');

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, STATE = '<heroncad_state>', END = 65536, MAX = 500;
/** Claude Code đặt tên thư mục theo nơi chạy, ký tự lạ đổi thành gạch ngang. */
const dirOf = cwd => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
/** Mã phiên đến từ giao diện nên chỉ nhận đúng dạng UUID, không bao giờ thành đường dẫn khác hay tham số dòng lệnh. */
const fileOf = (cwd, id) => (typeof id === 'string' && ID.test(id) ? path.join(dirOf(cwd), `${id}.jsonl`) : null);
const parse = l => { try { const m = JSON.parse(l); return m && typeof m === 'object' ? m : null; } catch { return null; } };
/** Chữ người dùng đã gõ; null nếu là kết quả công cụ hoặc ghi chú của chương trình. */
function typed(m) {
  if (m?.type !== 'user' || m.isMeta || m.isSidechain || m.isCompactSummary) return null;
  const c = m.message?.content, l = typeof c === 'string' ? [c] : Array.isArray(c) ? c.filter(b => b?.type === 'text').map(b => String(b.text)) : [];
  return l.filter(s => !s.startsWith(STATE) && !s.startsWith('[Request interrupted')).join('\n').trim() || null;
}
/** Danh sách mới nhất trước. Chỉ đọc đầu và cuối file vì ảnh bản vẽ làm file rất dài. */
async function list(cwd, max = 50) {
  const dir = dirOf(cwd), all = [];
  for (const n of await fs.readdir(dir).catch(() => [])) { const id = n.slice(0, -6); if (!n.endsWith('.jsonl') || !ID.test(id)) continue; const s = await fs.stat(path.join(dir, n)).catch(() => null); if (s?.isFile()) all.push({ id, time: s.mtimeMs, size: s.size }); }
  all.sort((a, b) => b.time - a.time);
  const out = [];
  for (const { id, time, size } of all) {
    if (out.length >= max) break;
    const f = await fs.open(path.join(dir, `${id}.jsonl`)).catch(() => null); if (!f) continue;
    try {
      const part = async at => { const b = Buffer.alloc(Math.min(END, size - at)), r = await f.read(b, 0, b.length, at); return b.toString('utf8', 0, r.bytesRead).split('\n').map(parse).filter(Boolean); };
      const head = await part(0), tail = size > END ? await part(size - END) : [], first = head.map(typed).find(Boolean), name = [...head, ...tail].filter(m => m.type === 'ai-title' && typeof m.aiTitle === 'string').at(-1)?.aiTitle;
      if (first || name) out.push({ id, time, title: String(name || first).replace(/\s+/g, ' ').slice(0, 120) });
    } catch { /* file hỏng: bỏ qua */ } finally { await f.close(); }
  }
  return out;
}
/** Nội dung một cuộc để hiện lại; null nếu không có. */
async function load(cwd, id) {
  const p = fileOf(cwd, id); if (!p || !(await fs.stat(p).catch(() => null))?.isFile()) return null;
  const out = [], steps = new Map();
  for await (const l of readline.createInterface({ input: fsSync.createReadStream(p, 'utf8'), crlfDelay: Infinity })) {
    if (!/"type":\s*"(user|assistant)"/.test(l)) continue;
    const m = parse(l); if (!m || m.isSidechain || m.isMeta) continue;
    const c = Array.isArray(m.message?.content) ? m.message.content : [], me = typed(m);
    if (me) out.push({ k: 'me', s: me });
    else if (m.type === 'user') { for (const b of c) if (b?.type === 'tool_result' && steps.has(b.tool_use_id)) { const s = steps.get(b.tool_use_id); s.done = true; if (b.is_error) s.error = String(Array.isArray(b.content) ? b.content.map(x => x?.text ?? '').join(' ') : b.content).slice(0, 300); } }
    else if (m.type === 'assistant') for (const b of c) {
      if (b?.type === 'text' && String(b.text).trim()) out.push({ k: m.isApiErrorMessage ? 'bad' : 'ai', s: String(b.text) });
      else if (b?.type === 'tool_use' && String(b.name).startsWith('mcp__heroncad__')) { const s = { k: 'step', name: b.name.slice(15), input: b.input && typeof b.input === 'object' ? b.input : {}, done: false, error: null }; steps.set(b.id, s); out.push(s); }
    }
  }
  return out.slice(-MAX);
}
module.exports = { list, load, dirOf };
