/** Thư mục dự án cho khung AI: quy ước trong HERONCAD.md và các tài liệu AI được đọc. AI không ra khỏi thư mục này được. */
const { tr } = require('./lang.cjs');
const fs = require('node:fs/promises'), path = require('node:path');
const { kindOf, decode, SIZE } = require('./files.cjs');

const NOTES = 'HERONCAD.md', DEPTH = 5, FILES = 500, NOTE_MAX = 16000;
const inside = (dir, f) => { const r = path.relative(dir, f); return r !== '' && r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r); };
/** Đường dẫn thật của một file trong thư mục; theo lối tắt hay "..\\" ra ngoài đều bị chặn. */
async function locate(dir, name) {
  const no = new Error(tr`Không có file "${name}" trong thư mục dự án.`), f = path.resolve(dir, String(name));
  // Kiểm tra tên trước khi chạm vào đĩa: chỉ cần hỏi tới \\máy-lạ\ là Windows đã gửi thông tin đăng nhập. Dấu hai chấm mở được luồng phụ của NTFS
  if (typeof name !== 'string' || !name || name.includes('\0') || path.isAbsolute(name) || (process.platform === 'win32' && name.includes(':')) || !inside(dir, f) || path.relative(dir, f).split(path.sep).some(s => s.startsWith('.'))) throw no;
  const [root, real] = await Promise.all([fs.realpath(dir), fs.realpath(f)]).catch(() => { throw no; });
  if (!inside(root, real) || !(await fs.stat(real)).isFile()) throw no;
  return real;
}
/** Tài liệu AI dùng được, gần gốc trước. Không theo lối tắt, bỏ thư mục ẩn; ổ mạng chậm thì dừng sau vài giây. */
async function list(dir, ms = 3000) {
  const out = [], stop = Date.now() + ms, todo = [['', 0]]; let more = false;
  for (let i = 0; i < todo.length; i++) {
    if (Date.now() > stop || out.length >= FILES) { more = true; break; }
    const [sub, deep] = todo[i];
    for (const e of (await fs.readdir(path.join(dir, sub), { withFileTypes: true }).catch(() => [])).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))) {
      if (/^[.~]|^node_modules$/.test(e.name)) continue;
      const n = sub ? `${sub}/${e.name}` : e.name;
      if (e.isDirectory()) { if (deep < DEPTH) todo.push([n, deep + 1]); else more = true; }
      else if (e.isFile() && kindOf(e.name) && n.toLowerCase() !== NOTES.toLowerCase()) { if (out.length >= FILES) { more = true; break; } out.push({ name: n, kind: kindOf(e.name) }); }
    }
  }
  return { files: out, more };
}
async function read(dir, name) {
  const f = await locate(dir, name); if ((await fs.stat(f)).size > SIZE) throw new Error(tr`${name} lớn hơn ${SIZE / 1e6} MB.`);
  return fs.readFile(f);
}
const notesOf = dir => read(dir, NOTES).then(decode).catch(() => '');
/** Phần ghi kèm tin nhắn: quy ước và danh sách tài liệu. notes: null khi người dùng chưa đồng ý dùng. */
async function brief(dir, notes) {
  if (!(await fs.stat(dir).catch(() => null))?.isDirectory()) return { folder: dir, error: 'The folder cannot be reached.' };
  const { files, more } = await list(dir), some = files.slice(0, 200);
  return { folder: dir, ...(notes === null ? { notesNotTrusted: true } : { notes: notes.slice(0, NOTE_MAX) }), ...(notes?.length > NOTE_MAX && { notesTruncated: true }), files: some.map(f => f.name), ...((more || some.length < files.length) && { moreFiles: true }) };
}
/** Tạo file quy ước nếu chưa có; không bao giờ ghi đè. */
async function notesFile(dir) {
  await fs.writeFile(path.join(dir, NOTES), `# ${path.basename(dir)}\n\n${tr('Quy ước AI phải theo khi vẽ trong dự án này, ví dụ:')}\n\n- ${tr('Layer, màu và nét:')}\n- ${tr('Kiểu chữ và kích thước:')}\n- ${tr('Vật liệu, tiêu chuẩn:')}\n`, { flag: 'wx' }).catch(e => { if (e.code !== 'EEXIST') throw e; });
  return locate(dir, NOTES);
}
/** Dòng sẽ ghi, để người dùng xem đúng nguyên văn trước khi đồng ý. */
const noteLine = text => { const s = typeof text === 'string' ? text.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').replace(/\s+/g, ' ').trim() : ''; if (!s || s.length > 1000) throw new Error(tr('"text" phải có từ 1 đến 1000 ký tự.')); return `- ${s}`; };
/** Thêm một dòng vào cuối, giữ nguyên phần đã có. */
async function remember(dir, line) {
  const f = await notesFile(dir), old = await fs.readFile(f);
  try { new TextDecoder('utf-8', { fatal: true }).decode(old); if (old.subarray(0, 8000).includes(0)) throw new Error('utf-16'); } catch { throw new Error(tr`${NOTES} không phải UTF-8 nên không ghi thêm được. Hãy lưu lại file bằng mã UTF-8.`); }
  const crlf = old.includes('\r\n') ? '\r\n' : '\n'; await fs.appendFile(f, `${old.length && old.at(-1) !== 10 ? crlf : ''}${line}${crlf}`, 'utf8');
}
module.exports = { NOTES, locate, list, read, notesOf, brief, notesFile, noteLine, remember };
