/** Ngôn ngữ của tiến trình chính và cầu MCP. Giao diện báo lựa chọn sang, ghi ở file "lang" trong thư mục dữ liệu để cầu MCP cũng đọc được. */
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const EN = require('./en.json');
const base = process.platform === 'win32' ? process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming') : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support') : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
const ok = l => l === 'vi' || l === 'en';
const read = dir => { try { const l = fs.readFileSync(path.join(dir, 'lang'), 'utf8').trim(); return ok(l) ? l : null; } catch { return null; } };
let lang = ok(process.env.VICAD_LANG) ? process.env.VICAD_LANG : read(path.join(base, 'vicad')) ?? 'en';
/** Như tr() của giao diện: tr('câu') hoặc tr`câu có ${giá trị}`. */
function tr(s, ...v) {
  const k = typeof s === 'string' ? s : s.reduce((a, b, i) => `${a}{${i - 1}}${b}`), t = lang === 'vi' ? k : EN[k] ?? k;
  return typeof s === 'string' ? t : t.replace(/\{(\d)\}/g, (_, i) => String(v[+i]));
}
module.exports = { tr, setLang(l, dir) { if (!ok(l) || (l === lang && read(dir) === l)) return; lang = l; fs.promises.mkdir(dir, { recursive: true }).then(() => fs.promises.writeFile(path.join(dir, 'lang'), l)).catch(() => {}); } };
