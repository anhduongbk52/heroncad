/** Bắt lỗi của cửa sổ, và hộp thoại "Báo lỗi". Việc lọc và ghi log nằm ở electron/errlog.cjs; không có gì tự gửi đi. */
import { EN } from '../core/en';
import { issueUrl } from '../core/issue';
import { lang, tr } from '../core/lang';
import { OpError } from '../core/ops';
import { autosave as desk } from './files';
import { ask, el } from './dom';

export type Where = 'window' | 'promise' | 'command' | 'open' | 'save' | 'autosave' | 'recover' | 'block';
const recent: string[] = [];
let builtin: string[] = [], ready = false;
/** names: các lệnh có sẵn; tên lệnh người dùng tự đặt không bao giờ được ghi. */
export const setBuiltin = (names: Iterable<string>) => { builtin = [...names]; };
export const ran = (name: string) => { recent.push(name); if (recent.length > 8) recent.shift(); };

/** Lỗi lặp liên tục (như vẽ lại màn hình) được đếm rồi gửi gộp. */
const held = new Map<string, number>();
export function caught(kind: Where, e: unknown) {
  try {
    if (!desk || e instanceof OpError) return;
    const x = (e ?? {}) as Partial<Error> & { code?: unknown }, message = String(x.message ?? e ?? '');
    if (x.name === 'AbortError' || /^ResizeObserver loop/.test(message)) return;
    if (!ready) { ready = true; const bare = (k: string) => k.replace(/^[^|\s]{1,20}\|(?=\S)/, ''); desk.errInit({ commands: builtin, templates: Object.entries(EN).flatMap(([k, v]): [string, string][] => [[bare(k), v], [v, v]]) }); }
    const error = { name: x.name, message: message.slice(0, 4000), stack: String(x.stack ?? '').slice(0, 20000), code: x.code }, key = kind + error.message + error.stack;
    if (held.has(key)) { held.set(key, held.get(key)! + 1); return; }
    held.set(key, 0); const cmds = [...recent], send = (n: number) => desk!.errAdd({ kind, error, cmds, n });
    setTimeout(() => { const n = held.get(key)!; held.delete(key); if (n) void send(n).catch(() => {}); }, 3000);
    void send(1).then(r => { if (r?.fresh && r.bug) notice(tr('HeronCAD vừa gặp lỗi. Bản vẽ vẫn đang mở.')); }).catch(() => {});
  } catch { /* ghi log không được làm hỏng việc đang làm */ }
}
export function watchErrors() {
  window.addEventListener('error', e => caught('window', e.error ?? e.message)); window.addEventListener('unhandledrejection', e => caught('promise', e.reason));
}
/** Lần trước cửa sổ dừng đột ngột thì mời báo lỗi sau khi nạp lại. */
export async function afterCrash() { try { if ((await desk?.errReport())?.crash) notice(tr('Lần trước cửa sổ HeronCAD dừng đột ngột.')); } catch { /* không có log */ } }

let bar: HTMLElement | null = null, hide = 0;
/** Thông báo ngắn ở góc, không lấy tiêu điểm khỏi bản vẽ. */
function notice(s: string) {
  bar?.remove(); clearTimeout(hide); const off = () => { bar?.remove(); bar = null; };
  bar = el('div', { id: 'oops', role: 'status' }, el('span', {}, s), el('button', { type: 'button', className: 'main', onclick: () => { off(); void reportDialog(); } }, tr('Báo lỗi')), el('button', { type: 'button', ariaLabel: tr('Đóng'), title: tr('Đóng'), onclick: off }, '×'));
  bar.onmousedown = e => e.preventDefault(); document.body.append(bar); hide = window.setTimeout(off, 30000);
}

export async function reportDialog(done: () => void = () => {}) {
  if (document.querySelector('dialog.report')) return;
  const r = await desk?.errReport().catch(() => null), none = tr('(Log không có lỗi nào.)');
  const what = el('textarea', { rows: 4, placeholder: tr('Bạn đang làm gì, điều gì xảy ra, bạn mong đợi điều gì?') }), text = el('textarea', { rows: 12, className: 'mono', spellcheck: false, value: r?.text || `${r ? `HeronCAD ${r.version}\n` : ''}${none}` }), info = el('p', { className: 'hint', role: 'status' });
  const all = () => [what.value.trim(), text.value.trim()].filter(Boolean).join('\n\n'), copy = async () => { if (desk) await desk.errCopy(all()); else await navigator.clipboard.writeText(all()); };
  const say = (s: string, bad = false) => { info.textContent = s; info.className = bad ? 'hint warn' : 'hint'; }, run = (f: () => Promise<void>) => () => { say(''); f().catch(() => say(tr('Không làm được. Hãy chọn và chép nội dung bằng tay.'), true)); };
  const web = run(async () => {
    const { url, cut } = issueUrl({ lang, what: what.value, log: text.value, more: tr('(Đã rút gọn, hãy dán phần đầy đủ vào đây)') }); if (cut) await copy();
    if (desk) { if (!(await desk.errIssue(url))) throw new Error('url'); } else window.open(url, '_blank', 'noopener');
    say(cut ? tr('Đã mở trang GitHub. Nội dung dài nên trang chỉ có một phần; bản đầy đủ đã chép vào bộ nhớ tạm, hãy dán vào đó rồi bấm gửi.') : tr('Đã mở trang GitHub. Hãy xem lại rồi tự bấm gửi ở đó.'));
  });
  const btn = (l: string, f: () => void, c = '') => el('button', { type: 'button', className: c, onclick: f }, l);
  const d = el('dialog', { className: 'report' }, el('h2', {}, tr('Báo lỗi')),
    el('p', { className: 'hint' }, tr('HeronCAD không tự gửi gì. Dưới đây là toàn bộ nội dung sẽ gửi, bạn có thể sửa hoặc xóa bớt. Trang GitHub ai cũng xem được, nên đừng ghi thông tin riêng.')),
    el('label', {}, tr('Mô tả'), what), el('label', {}, tr('Thông tin lỗi'), text), info,
    el('div', { className: 'report-row' }, ...(desk ? [btn(tr('Mở thư mục log'), run(async () => { await desk!.errFolder(); })), btn(tr('Xóa log'), run(async () => { if ((await ask(tr('Xóa log?'), tr('Mọi lỗi đã ghi trên máy này sẽ bị xóa, không lấy lại được.'), [['', tr('Quay lại')], ['yes', tr('Xóa log')]])) !== 'yes') return; await desk!.errClear(); text.value = none; say(tr('Đã xóa log.')); }))] : []), el('span', { className: 'gap' }),
      btn(tr('Đóng'), () => d.close()), btn(tr('Chép nội dung'), run(async () => { await copy(); say(tr('Đã chép vào bộ nhớ tạm.')); })), btn(tr('Mở trang GitHub'), web, 'main')));
  d.onclose = () => { d.remove(); done(); }; document.body.append(d); d.showModal(); what.focus();
}
