/**
 * Log lỗi trên máy. Chương trình không tự gửi gì đi.
 * Nguyên tắc lọc: không tìm chữ riêng tư để xóa, mà chỉ giữ thứ có sẵn trong phần mềm. Câu báo lỗi phải khớp một mẫu câu đã biết,
 * tên hàm và tên thuộc tính phải có trong mã nguồn, file phải là file của chương trình. Còn lại đều bỏ trước khi ghi.
 */
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const MAX = 100, MAX_BYTES = 200000, FRAMES = 12, KINDS = new Set(['window', 'promise', 'command', 'open', 'save', 'autosave', 'recover', 'block', 'dwg', 'main', 'crash', 'hang', 'process']);
const NAMES = new Set(['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'EvalError', 'URIError', 'AggregateError', 'InvalidStateError', 'DataCloneError', 'QuotaExceededError', 'NotFoundError', 'NotAllowedError', 'NotReadableError', 'NotSupportedError', 'SecurityError', 'EncodingError', 'IndexSizeError', 'OperationError', 'NetworkError', 'TimeoutError', 'UnknownError', 'InvalidCharacterError', 'HierarchyRequestError']);
const JS = new Set([...NAMES].filter(n => n !== 'Error')), CODES = new Set(Object.keys(os.constants.errno));
const CALLS = new Set('access chmod close connect copyfile fsync ftruncate kill link listen lstat mkdir mkdtemp open opendir read readlink realpath rename rmdir rm scandir spawn stat symlink unlink utime watch write'.split(' '));
const BASE = new Set('async new get set Object Array Map Set Promise Generator Function Number String Math JSON RegExp Date WeakMap Uint8Array Float32Array Float64Array ArrayBuffer Node Element HTMLElement Window next map forEach filter reduce flatMap some every find findIndex sort from all then catch finally apply call bind toFixed parse stringify slice push splice length undefined null anonymous'.split(' '));
/** Câu lỗi cố định của V8 và trình duyệt. */
const FIXED = ['Maximum call stack size exceeded', 'Assignment to constant variable.', 'Invalid array length', 'Invalid string length', 'Array buffer allocation failed', 'Invalid time value', 'Reduce of empty array with no initial value', 'Unexpected end of JSON input', 'Cannot convert undefined or null to object', 'Generator is already running', 'Invalid array buffer length', 'Invalid typed array length', 'Script error.', 'Invalid count value', 'Cannot mix BigInt and other types, use explicit conversions'];
const HIDDEN = '(message removed)';

/** Mọi tên trong mã nguồn: sau dấu chấm hoặc sau "function", "class", hoặc đứng trước dấu ngoặc mở. */
function wordsOf(src, out = new Set()) { for (const m of src.matchAll(/(?:\.|\b(?:function\*?|class|const|let)\s+)([A-Za-z_$][\w$]*)|([A-Za-z_$][\w$]*)(?=\()/g)) out.add(m[1] ?? m[2]); return out; }

/** words: tên có trong mã; files: tên file của chương trình; templates: [câu mẫu, câu tiếng Anh]. */
function makeFilter({ words, files, templates = [] }) {
  const known = w => BASE.has(w) || words.has(w) || /^\d{1,2}$/.test(w), ident = w => (known(w) ? w : '?');
  const tpl = templates.map(([k, en]) => ({ parts: k.split(/\{\d\}/), en })).map(t => ({ ...t, size: t.parts.join('').replace(/[^\p{L}]/gu, '').length })).filter(t => t.size >= 6).sort((a, b) => b.size - a.size);
  const fits = (s, ps) => { if (ps.length === 1) return s === ps[0]; const last = ps[ps.length - 1]; if (!s.startsWith(ps[0]) || !s.endsWith(last)) return false; let at = ps[0].length; const end = s.length - last.length; if (end < at) return false; for (const p of ps.slice(1, -1)) { const i = s.indexOf(p, at); if (i < 0 || i + p.length > end) return false; at = i + p.length; } return true; };
  /** Tên trong câu báo: tên hai ký tự (id, C1, An) trong mã đã rút gọn dễ trùng tên riêng nên cũng bỏ; một chữ cái hay chữ số thì giữ. */
  const said = w => (w.length === 2 && !/^\d+$/.test(w) ? '?' : ident(w));
  /** a.b(...).c: từng tên phải có trong mã. */
  const expr = s => s.split('.').slice(0, 8).map(x => /^[\w$]+$/.test(x) ? said(x) : '?').join('.');
  function message(raw) {
    const s = String(raw ?? '').slice(0, 4000).replace(/^Uncaught (?:\(in promise\) )?/, '').replace(/^(?:[A-Z]\w*)?Error: /, ''); let m;
    if (!s) return '';
    if (FIXED.includes(s)) return s;
    if ((m = /^Cannot (read|set) properties of (undefined|null) \((reading|setting) '([^']*)'\)$/.exec(s))) return `Cannot ${m[1]} properties of ${m[2]} (${m[3]} '${said(m[4])}')`;
    if ((m = /^(\S{1,200}) is not (a function|iterable|a constructor|defined)(?: or its return value is not iterable)?$/.exec(s))) return `${expr(m[1])} is not ${m[2]}`;
    if ((m = /^Cannot access '([\w$]+)' before initialization$/.exec(s))) return `Cannot access '${said(m[1])}' before initialization`;
    if ((m = /^Failed to execute '(\w+)' on '(\w+)'/.exec(s))) return `Failed to execute '${said(m[1])}' on '${/^(?:Document|Window|Node|Element|Storage|CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D|OffscreenCanvas|HTMLCanvasElement|HTMLDialogElement|WebGL2RenderingContext|WebGLRenderingContext|DOMParser|FileReader|Worker|ResizeObserver)$/.test(m[2]) ? m[2] : '?'}'`;
    if (/^Cannot destructure property /.test(s)) return 'Cannot destructure property';
    if (/could not be cloned\.?$/.test(s)) return 'An object could not be cloned';
    if (/is not valid JSON$|^Unexpected token |in JSON at position \d+/.test(s)) return 'Invalid JSON';
    if ((m = /^([A-Z][A-Z0-9]{1,20}): [^,]*, (\w+)/.exec(s)) && CODES.has(m[1])) return CALLS.has(m[2]) ? `${m[1]}, ${m[2]}` : m[1];
    if ((m = /^spawn .* ([A-Z][A-Z0-9]{1,20})$/s.exec(s)) && CODES.has(m[1])) return `${m[1]}, spawn`;
    const t = tpl.find(t => fits(s, t.parts)); return t ? t.en : HIDDEN; // chỉ câu mẫu, không có phần điền vào
  }
  function frame(line) {
    const l = line.trim(); if (!/^at\s/.test(l) || l.length > 2000) return null;
    const m = /^at (?:(.*?) \()?(.*?)\)?$/s.exec(l); if (!m) return null;
    const fn = m[1] === undefined ? '' : m[1].slice(0, 120).replace(/\[as .*?\]/g, '').trim().split(/([.\s])/).map(x => (/^[.\s]?$/.test(x) ? x : /^[\w$]+$/.test(x) ? ident(x) : '?')).join('');
    const own = /(?:^|[\\/])([\w.-]+\.(?:js|cjs|mjs)):(\d{1,8}):(\d{1,8})$/.exec(m[2]), node = /^(node:[a-z_]+(?:\/[a-z_]+)*):(\d{1,8}):(\d{1,8})$/.exec(m[2]);
    const at = own && files.has(own[1]) ? `${own[1]}:${own[2]}:${own[3]}` : node ? node[0] : /^<anonymous>$/.test(m[2]) ? '<anonymous>' : '(other)';
    return fn ? `${fn} (${at})` : at;
  }
  const stack = raw => String(raw ?? '').slice(0, 20000).split('\n').map(frame).filter(Boolean).slice(0, FRAMES);
  return { message, stack, name: n => (NAMES.has(n) ? n : 'Error'), code: c => (typeof c === 'string' && CODES.has(c) ? c : undefined) };
}

/** Lỗi do mã chương trình, đáng mời người dùng báo; khác với file bị khóa hay file không đúng loại. */
const isBug = e => ['window', 'promise', 'command', 'crash', 'process', 'dwg'].includes(e.kind) ? !e.code : JS.has(e.name) || /DWG/.test(e.msg);
const clean = l => l.filter(e => e && KINDS.has(e.kind) && typeof e.msg === 'string' && Array.isArray(e.stack) && Array.isArray(e.cmds) && typeof e.first === 'string').slice(-MAX);

/** dir: thư mục log; app: {version, electron}; load(): dữ liệu cho bộ lọc, chỉ đọc khi có lỗi đầu tiên. */
function makeLog({ dir, version, electron = '', load }) {
  const file = path.join(dir, 'errors.jsonl'); const seen = new Set(); let list = null, filter = null, src = null, tpls = [], names = new Set(), timer = null, busy = Promise.resolve();
  const all = () => { if (list) return list; try { list = clean(fs.readFileSync(file, 'utf8').split('\n').flatMap(l => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } })); } catch { list = []; } return list; };
  const text = () => { let l = all().map(e => JSON.stringify(e)), n = 0, i = l.length; while (i > 0 && (n += Buffer.byteLength(l[i - 1]) + 1) <= MAX_BYTES) i--; if (i) { list = all().slice(i); l = l.slice(i); } return l.length ? l.join('\n') + '\n' : ''; };
  const now = () => { clearTimeout(timer); timer = null; try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, text()); } catch { /* không ghi được log thì thôi */ } };
  const later = () => { if (timer) return; timer = setTimeout(() => { timer = null; const t = text(); busy = busy.then(async () => { await fs.promises.mkdir(dir, { recursive: true }); await fs.promises.writeFile(file + '.tmp', t); await fs.promises.rename(file + '.tmp', file); }).catch(() => {}); }, 1000); timer.unref?.(); };
  const flt = () => { if (!filter) { src ??= load(); filter = makeFilter({ ...src, templates: [...(src.templates ?? []), ...tpls] }); } return filter; };
  return {
    file, dir,
    /** Câu mẫu và tên lệnh có sẵn của giao diện. */
    init(t, n) { if (Array.isArray(t)) tpls = t.filter(x => Array.isArray(x) && x.every(s => typeof s === 'string')).slice(0, 20000); if (Array.isArray(n)) names = new Set(n.filter(x => /^-?[A-Z][A-Z0-9_]{0,40}$/.test(x))); filter = null; },
    /** Không bao giờ ném lỗi. fresh: lỗi này chưa gặp trong phiên. n: số lần gộp. */
    add({ kind, error, cmds, n = 1, extra, sync }) {
      try {
        if (!KINDS.has(kind)) return null;
        const f = flt(), e = error ?? {}, one = { kind, name: f.name(e.name), msg: extra ? extraOf(extra) : f.message(e.message ?? (typeof error === 'string' ? error : '')), ...(f.code(e.code) && { code: e.code }), stack: f.stack(e.stack) };
        const cm = Array.isArray(cmds) ? cmds.slice(-8).map(c => (names.has(c) ? c : '(user command)')) : [], t = new Date().toISOString(), key = x => JSON.stringify([x.kind, x.name, x.msg, x.stack, x.ver]), k = key({ ...one, ver: version }), l = all(), at = l.findIndex(x => key(x) === k), times = Math.max(1, Math.min(1e6, Math.floor(+n) || 1));
        const old = at >= 0 ? l.splice(at, 1)[0] : null, rec = { first: old?.first ?? t, last: t, n: (old?.n ?? 0) + times, ver: version, os: `${os.type()} ${os.release()} ${os.arch()}`, ...(electron && { electron }), ...one, cmds: cm };
        l.push(rec); if (l.length > MAX) l.splice(0, l.length - MAX); if (sync) now(); else later();
        const fresh = !seen.has(k); seen.add(k); return { fresh, bug: isBug(rec) };
      } catch { return null; }
    },
    report: (count = 5) => all().slice(-count).reverse().map(show).join('\n\n'),
    count: () => all().length,
    flush: async () => { if (timer) now(); await busy; },
    async clear() { clearTimeout(timer); timer = null; list = []; seen.clear(); await busy; for (const x of [file, file + '.tmp']) await fs.promises.rm(x, { force: true }); },
  };
}
/** Số liệu của cửa sổ hoặc tiến trình bị tắt: chỉ nhận từ vựng cố định của Electron. */
const extraOf = x => [['type', /^[A-Za-z ]{1,30}$/], ['reason', /^[a-z-]{1,30}$/], ['exitCode', /^-?\d{1,12}$/]].flatMap(([k, r]) => (r.test(String(x[k] ?? '')) ? [`${k} ${x[k]}`] : [])).join(', ');
const show = e => [`[${e.last}] ${e.kind}${e.n > 1 ? ` x${e.n} (first ${e.first})` : ''}`, `HeronCAD ${e.ver}, ${e.os}${e.electron ? `, Electron ${e.electron}` : ''}`, `${e.name}: ${e.msg}${e.code && !e.msg.startsWith(e.code) ? ` (${e.code})` : ''}`, ...e.stack.map(s => `  at ${s}`), ...(e.cmds.length ? [`Recent commands: ${e.cmds.join(', ')}`] : [])].join('\n');
module.exports = { makeFilter, makeLog, wordsOf };
