/** Ngôn ngữ của tiến trình chính và cầu MCP. Giao diện báo lựa chọn sang, ghi ở file "lang" trong thư mục dữ liệu để cầu MCP cũng đọc được. */
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const EN = require('./en.json');
const base = process.platform === 'win32' ? process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming') : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support') : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
const ok = l => l === 'vi' || l === 'en';
const read = dir => { try { const l = fs.readFileSync(path.join(dir, 'lang'), 'utf8').trim(); return ok(l) ? l : null; } catch { return null; } };
let lang = ok(process.env.HERONCAD_LANG) ? process.env.HERONCAD_LANG : read(path.join(base, 'heroncad')) ?? read(path.join(base, 'vicad')) ?? 'en';
/** Như tr() của giao diện: tr('câu') hoặc tr`câu có ${giá trị}`. */
function tr(s, ...v) {
  const k = typeof s === 'string' ? s : s.reduce((a, b, i) => `${a}{${i - 1}}${b}`), t = lang === 'vi' ? k : EN[k] ?? k;
  return typeof s === 'string' ? t : t.replace(/\{(\d)\}/g, (_, i) => String(v[+i]));
}
/** Phần mềm từng tên là VICAD: lần chạy đầu chép thiết lập, bản tự lưu từ thư mục cũ sang, thư mục cũ để nguyên. Chép qua tên tạm để không bao giờ có bản dở. */
function moveIn(dir, old = path.join(path.dirname(dir), 'vicad')) {
  try {
    if (!fs.existsSync(path.join(old, 'Local Storage')) || fs.existsSync(path.join(dir, 'Local Storage'))) return false;
    fs.mkdirSync(dir, { recursive: true });
    for (const n of ['lang', 'autosave', 'Local Storage']) {
      const from = path.join(old, n), to = path.join(dir, n), tmp = to + '.tmp'; if (!fs.existsSync(from) || fs.existsSync(to)) continue;
      fs.rmSync(tmp, { recursive: true, force: true }); fs.cpSync(from, tmp, { recursive: true, filter: f => path.basename(f) !== 'LOCK' }); fs.renameSync(tmp, to);
    }
    return true;
  } catch (e) { console.error('VICAD → HeronCAD:', e.message); return false; }
}
module.exports = { moveIn, tr, getLang: () => lang, setLang(l, dir) { if (!ok(l) || (l === lang && read(dir) === l)) return; lang = l; fs.promises.mkdir(dir, { recursive: true }).then(() => fs.promises.writeFile(path.join(dir, 'lang'), l)).catch(() => {}); } };
