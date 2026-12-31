/** Khung chat với trợ lý AI. Phần nối với Claude Code và Codex nằm ở electron/chat*.cjs. */
import { lang, tr } from '../core/lang';
import { aiOn, mcpOn, saveCfg, type Cfg } from './config';
import { el } from './dom';

export type ChatEvent = { t: 'begin' } | { t: 'text'; text: string } | { t: 'tool'; id: string; name: string; input: Record<string, unknown> } | { t: 'tool-end'; id: string; error: string | null } | { t: 'note'; text: string } | { t: 'end'; error: string | null; stopped?: boolean };
type Old = { k: 'me' | 'ai' | 'bad'; s: string; files?: string[] } | { k: 'step'; name: string; input: Record<string, unknown>; done: boolean; error: string | null };
type Folder = { path: string; name: string };
interface Api { chatStatus(ai: Cfg['ai']): Promise<{ found: boolean; loggedIn: boolean }>; chatLogin(): Promise<void>; chatNew(): Promise<void>; chatSend(a: { text: string; state: unknown; files: { name: string; data: ArrayBuffer }[] }): Promise<void>; chatFolder(what: 'get' | 'pick' | 'drop' | 'show' | 'notes'): Promise<Folder | null>; chatStop(): Promise<void>; errCopy(s: string): Promise<void>; chatList(): Promise<{ id: string; time: number; title: string }[]>; chatOpen(id: string): Promise<Old[]>; onChat(f: (e: ChatEvent) => void): void }
const api = (globalThis as { desktop?: Partial<Api> }).desktop as Api | undefined;

/** File đính kèm được, trùng với electron/files.cjs. */
const TAKES = '.png,.jpg,.jpeg,.webp,.gif,.bmp,.pdf,.xlsx,.xlsm,.txt,.md,.csv,.tsv,.json,.xml,.ini,.log'.split(','), MAX_FILES = 10, MAX_MB = 30, WHO = { claude: 'Anthropic', codex: 'OpenAI' };
/** Vì sao không đính kèm được file này; null là được. */
export function refuse(f: { name: string; size: number }): string | null {
  if (/\.(dxf|dwg)$/i.test(f.name)) return tr`${f.name} là bản vẽ: hãy mở nó bằng lệnh OPEN, AI sẽ đọc được trong bản vẽ đang mở.`;
  if (!TAKES.some(x => f.name.toLowerCase().endsWith(x))) return tr`Không đính kèm được ${f.name}. Dùng được: ảnh, PDF, Excel (.xlsx), TXT, CSV.`;
  return f.size > MAX_MB * 1e6 ? tr`${f.name} lớn hơn ${MAX_MB} MB.` : null;
}
const NAME = { claude: 'Claude Code', codex: 'Codex' }, SITE = { claude: 'claude.com/claude-code', codex: 'developers.openai.com/codex' };
/** Lệnh cài Codex chính thức của OpenAI, xem README của openai/codex. */
const WIN = /Windows/.test(globalThis.navigator?.userAgent ?? ''), SETUP = WIN ? 'powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"' : 'curl -fsSL https://chatgpt.com/codex/install.sh | sh';
const n = (v: unknown) => (Array.isArray(v) ? v.length : 0);
/** Một dòng nói AI đang làm gì, thay cho tên công cụ. */
export function doing(name: string, a: Record<string, unknown>): string {
  switch (name) {
    case 'heroncad_draw': return tr`Vẽ ${n(a.entities)} đối tượng`;
    case 'heroncad_update': return tr('Sửa đối tượng');
    case 'heroncad_delete': return tr`Xóa ${n(a.ids)} đối tượng`;
    case 'heroncad_run': return tr`Chạy lệnh ${String((a.steps as unknown[] | undefined)?.[0] ?? '')}`;
    case 'heroncad_code': return typeof a.title === 'string' && a.title ? a.title.slice(0, 80) : tr('Chạy mã vẽ');
    case 'heroncad_view': return tr('Xem lại hình');
    case 'heroncad_ask': return tr('Chờ bạn trả lời trên bản vẽ');
    case 'heroncad_show': return tr('Chỉ chỗ trên bản vẽ');
    case 'heroncad_layer': return tr`Sửa layer ${String(a.name ?? '')}`;
    case 'heroncad_undo': return tr('Hoàn tác');
    case 'heroncad_new': return tr('Mở bản vẽ mới');
    case 'heroncad_open': return tr('Mở file');
    case 'heroncad_save': return tr('Lưu file');
    case 'heroncad_pdf': return tr('Xuất PDF');
    case 'heroncad_files': return tr('Xem danh sách tài liệu');
    case 'heroncad_file': return tr`Đọc ${String(a.name ?? '').replace(/^attached\//, '').slice(-80)}`;
    case 'heroncad_remember': return tr('Đề nghị ghi nhớ quy ước');
    case 'heroncad_command_save': return tr('Đề nghị cài lệnh mới');
    default: return tr('Đọc bản vẽ');
  }
}
/** Chữ của AI: chỉ nhận **đậm**, `mã` và khối mã; mọi thứ khác là chữ thường, không bao giờ thành HTML. */
export function parts(s: string): { k: 'text' | 'b' | 'code' | 'pre'; s: string }[] {
  const out: { k: 'text' | 'b' | 'code' | 'pre'; s: string }[] = [], re = /```[^\n`]*\n([\s\S]*?)(?:```|$)|\*\*([^*\n]+)\*\*|`([^`\n]+)`/g;
  let at = 0;
  for (let m; (m = re.exec(s)); at = re.lastIndex) { if (m.index > at) out.push({ k: 'text', s: s.slice(at, m.index) }); out.push(m[1] !== undefined ? { k: 'pre', s: m[1] } : m[2] !== undefined ? { k: 'b', s: m[2] } : { k: 'code', s: m[3] }); }
  if (at < s.length) out.push({ k: 'text', s: s.slice(at) });
  return out;
}
const fill = (box: HTMLElement, s: string) => box.replaceChildren(...parts(s).map(p => (p.k === 'text' ? document.createTextNode(p.s) : el(p.k, {}, p.s))));

export class Chat {
  private list = el('div', { id: 'chat-list', role: 'log', ariaLive: 'polite' });
  private box = el('textarea', { rows: 3, spellcheck: false, placeholder: tr('Nhờ AI vẽ hoặc sửa. Enter để gửi, Shift+Enter xuống dòng.'), ariaLabel: tr('Tin nhắn cho AI') });
  private go = el('button', { className: 'main', type: 'button' }, tr('Gửi'));
  private sees = el('div', { id: 'chat-sees' });
  private files: { name: string; data: ArrayBuffer }[] = [];
  private chips = el('div', { id: 'chat-files', hidden: true });
  private pick = el('input', { type: 'file', multiple: true, accept: TAKES.join(), hidden: true, onchange: () => { void this.attach([...(this.pick.files ?? [])]); this.pick.value = ''; } });
  private folder = el('button', { type: 'button', ariaExpanded: 'false', onclick: () => void this.folderBox() });
  private about = el('div', { id: 'chat-about', hidden: true });
  private tools = new Map<string, HTMLElement>();
  private said: HTMLElement | null = null;
  private words = '';
  private busy = false;
  private ready = false;
  /** Trợ lý mà cuộc đang hiện dùng; đổi trong Tùy chọn thì sang cuộc mới. */
  private ai = aiOn();
  private poll = 0;
  /** Phần đang hiện trước khi mở Lịch sử; null khi không ở trong Lịch sử. */
  private kept: Node[] | null = null;
  private past = el('button', { type: 'button', onclick: () => void this.history() }, tr('Lịch sử'));
  constructor(root: HTMLElement, private state: () => { drawing: string; selected: number[] }, private back: () => void, close: () => void) {
    root.append(el('div', { id: 'split-c', className: 'split', role: 'separator', tabIndex: 0, ariaLabel: tr('Đổi bề rộng khung chat') }),
      el('header', {}, el('span', {}, tr('Trợ lý AI')), el('span', {}, this.past, el('button', { type: 'button', onclick: () => void this.fresh() }, tr('Cuộc mới')), el('button', { type: 'button', ariaLabel: tr('Đóng'), title: tr('Đóng'), onclick: close }, '×'))),
      this.list, this.about, this.chips, this.sees, el('div', { id: 'chat-line' }, this.box, this.go),
      el('div', { id: 'chat-tools' }, el('button', { type: 'button', title: tr('Ảnh, PDF, Excel, TXT, CSV. Kéo thả vào khung hoặc Ctrl+V để dán ảnh cũng được.'), onclick: () => this.pick.click() }, tr('Đính kèm')), this.folder, this.pick));
    this.showFolder(null); void api?.chatFolder?.('get').then(f => this.showFolder(f)).catch(() => {});
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    root.addEventListener('dragover', e => { if (has(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = 'copy'; root.classList.add('drop'); } });
    root.addEventListener('dragleave', e => { if (!root.contains(e.relatedTarget as Node | null)) root.classList.remove('drop'); });
    root.addEventListener('drop', e => { root.classList.remove('drop'); if (has(e)) { e.preventDefault(); void this.attach([...e.dataTransfer!.files]); } });
    this.box.addEventListener('paste', e => { const l = [...(e.clipboardData?.files ?? [])]; if (l.length) { e.preventDefault(); void this.attach(l); } });
    this.go.onclick = () => (this.busy ? void api?.chatStop() : void this.send());
    this.box.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!this.busy) void this.send(); }
      if (e.key === 'Escape') { e.preventDefault(); this.back(); }
    };
    api?.onChat?.(e => this.hear(e));
    void api?.chatNew?.(); // trang vừa nạp lại thì cuộc cũ không còn hiện
  }
  /** Gọi khi khung được mở. */
  async open() { this.box.focus(); this.look(); if (!this.sync() && !this.ready) await this.check(); }
  /** Theo lựa chọn trợ lý mới nhất, có thể vừa đổi ở cửa sổ khác. Đang trả lời thì để xong đã. */
  sync() { if (this.busy || this.ai === aiOn()) return false; this.ai = aiOn(); this.ready = false; void this.fresh(); return true; }
  /** Cho thấy AI sẽ hiểu "cái này" là gì. */
  look() { const k = this.state().selected.length; this.sees.textContent = k ? tr`AI thấy ${k} đối tượng đang chọn` : ''; }
  private async attach(l: File[]) {
    if (!this.ready) return;
    for (const f of l) {
      const no = this.files.length >= MAX_FILES ? tr`Mỗi tin nhắn đính kèm tối đa ${MAX_FILES} file.` : refuse(f); if (no) { this.note(no, 'bad'); continue; }
      try { this.files.push({ name: f.name, data: await f.arrayBuffer() }); } catch { this.note(tr`Không đọc được ${f.name}.`, 'bad'); }
    }
    this.showFiles(); this.box.focus();
  }
  private showFiles() {
    this.chips.hidden = !this.files.length;
    this.chips.replaceChildren(...this.files.map(f => el('span', { className: 'chip', title: f.name }, el('span', {}, f.name), el('button', { type: 'button', ariaLabel: tr`Bỏ ${f.name}`, onclick: () => { this.files = this.files.filter(x => x !== f); this.showFiles(); this.box.focus(); } }, '×'))), el('small', {}, tr`Nội dung file sẽ được gửi tới ${WHO[this.ai]}.`));
  }
  private showFolder(f: Folder | null) { this.folder.textContent = f ? tr`Thư mục: ${f.name}` : tr('Thư mục dự án'); this.folder.title = f ? f.path : tr('Chọn thư mục chứa quy ước và tài liệu của dự án cho AI đọc'); this.folder.classList.toggle('on', !!f); if (!f) this.closeAbout(); }
  private closeAbout() { this.about.hidden = true; this.folder.ariaExpanded = 'false'; }
  private async folderBox() {
    if (!api?.chatFolder) return this.note(tr('Khung chat chỉ có ở bản desktop của HeronCAD.'));
    if (!this.about.hidden) return this.closeAbout();
    const act = async (what: 'get' | 'pick' | 'drop' | 'show' | 'notes') => { try { const f = await api!.chatFolder(what); this.showFolder(f); return f; } catch (e) { this.note(this.why(e), 'bad'); return null; } };
    const f = (await act('get')) ?? (await act('pick')); if (!f) return;
    const b = (s: string, what: 'pick' | 'drop' | 'show' | 'notes') => el('button', { type: 'button', onclick: async () => { const n = await act(what); if (what === 'pick' && n) { this.closeAbout(); void this.folderBox(); } } }, s);
    this.about.replaceChildren(el('div', { className: 'path' }, f.path), el('p', {}, tr`AI làm theo quy ước trong HERONCAD.md và đọc tài liệu trong thư mục này khi cần; phần đã đọc được gửi tới ${WHO[this.ai]}. AI không đọc ngoài thư mục, và chỉ ghi thêm vào HERONCAD.md khi bạn đồng ý.`),
      el('div', { className: 'acts' }, b(tr('Sửa quy ước'), 'notes'), b(tr('Mở thư mục'), 'show'), b(tr('Đổi'), 'pick'), b(tr('Bỏ', 'thư mục'), 'drop')));
    this.about.hidden = false; this.folder.ariaExpanded = 'true';
  }
  private mine(s: string, files: string[] = []) { const d = this.note(s, 'me'); if (files.length) d.append(...files.map(f => el('small', {}, f.replace(/^attached\//, '')))); this.down(); }
  private note(s: string, cls = 'note') { this.list.querySelector('.hello')?.remove(); const d = el('div', { className: cls }, s); this.list.append(d); this.down(); return d; }
  private down() { this.list.scrollTop = this.list.scrollHeight; }
  private async check(quiet = false) {
    clearTimeout(this.poll);
    if (!api?.chatSend) return this.hello(tr('Khung chat chỉ có ở bản desktop của HeronCAD.'));
    if (!mcpOn()) return this.hello(tr('Kết nối AI đang tắt. Bật lại ở OP, trang AI.'));
    if (!quiet) this.hello(tr('Đang kiểm tra...'));
    const ai = this.ai, s = await api.chatStatus(ai); if (ai !== this.ai) return;
    this.ready = s.found && s.loggedIn; this.box.disabled = !this.ready; this.go.disabled = !this.ready;
    const name = NAME[ai], to = ai === 'claude' ? 'codex' : 'claude', other = el('button', { type: 'button', onclick: () => { saveCfg({ ai: to }); this.sync(); } }, tr`Dùng ${NAME[to]}`);
    const again = el('button', { type: 'button', onclick: () => void this.check() }, tr('Kiểm tra lại'));
    if (!s.found && ai === 'codex') {
      const copy = el('button', { type: 'button', className: 'main', onclick: () => { api.errCopy(SETUP).then(() => { copy.textContent = tr('Đã chép'); }, () => { copy.textContent = tr('Không chép được'); }); } }, tr('Chép lệnh cài'));
      this.hello(tr`Khung này chạy bằng Codex bản dòng lệnh, chưa thấy trên máy bạn. Chép lệnh cài của OpenAI dưới đây, dán vào ${WIN ? 'PowerShell' : 'Terminal'} rồi bấm Enter. Cài xong thì bấm Kiểm tra lại. Xem thêm: ${SITE.codex}`, copy, again, other);
      this.list.querySelector('.hello p')!.after(el('pre', {}, SETUP)); return;
    }
    if (!s.found) return this.hello(tr`Khung này chạy bằng ${name} trên máy bạn. Hãy cài ${name} (${SITE[ai]}) rồi kiểm tra lại, hoặc dùng trợ lý khác.`, again, other);
    if (!s.loggedIn) {
      this.hello(tr`${name} trên máy chưa đăng nhập. Bấm Đăng nhập, làm theo cửa sổ vừa mở; HeronCAD không thấy mật khẩu của bạn. Lượng dùng tính vào tài khoản của bạn.`, el('button', { type: 'button', className: 'main', onclick: () => { api.chatLogin().catch(e => this.note(this.why(e), 'bad')); this.wait(60); } }, tr('Đăng nhập')), again, other);
      return;
    }
    this.hello(tr('Nói việc cần làm, ví dụ: "Vẽ mặt bích D200, 8 lỗ D18 trên vòng chia 160 và ghi kích thước". Chọn đối tượng trước rồi nói "cái này" cũng được. Ctrl+Z để lùi việc AI làm.'));
    this.box.focus();
  }
  /** Chờ người dùng đăng nhập xong ở cửa sổ kia. */
  private wait(left: number) { clearTimeout(this.poll); if (left) this.poll = window.setTimeout(async () => { if ((await api!.chatStatus(this.ai)).loggedIn) void this.check(true); else this.wait(left - 1); }, 5000); }
  private hello(s: string, ...b: HTMLElement[]) { this.list.replaceChildren(el('div', { className: 'hello' }, el('p', {}, s), ...(b.length ? [el('div', { className: 'acts' }, ...b)] : []))); }
  private leave() { if (this.kept) { this.list.replaceChildren(...this.kept); this.kept = null; this.down(); } }
  private why(e: unknown) { return (e as Error).message.replace(/^Error invoking remote method '[\w-]+': (Error: )?/, ''); }
  /** Danh sách cuộc cũ; bấm lần nữa để quay lại cuộc đang mở. */
  private async history() {
    if (this.sync()) return;
    if (this.kept) return this.leave();
    if (!this.ready) return this.check();
    if (this.busy) return;
    let all; try { all = await api!.chatList(); } catch (e) { this.note(this.why(e), 'bad'); return; } if (this.kept || this.busy) return;
    this.kept = [...this.list.childNodes];
    this.list.replaceChildren(all.length ? el('div', { className: 'past' }, ...all.map(c => el('button', { type: 'button', title: c.title, onclick: () => void this.reopen(c.id) }, el('span', {}, c.title), el('small', {}, new Date(c.time).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })))))
      : el('div', { className: 'note' }, tr('Chưa có cuộc chat nào.')));
    this.list.scrollTop = 0;
  }
  private async reopen(id: string) {
    let old: Old[]; try { old = await api!.chatOpen(id); } catch (e) { this.leave(); this.note(this.why(e), 'bad'); return; }
    this.kept = null; this.tools.clear(); this.said = null; this.set(false); this.list.replaceChildren();
    for (const o of old) {
      if (o.k === 'step') { const d = this.note(doing(o.name, o.input), `step ${o.error || !o.done ? 'failed' : 'done'}`); if (o.error) d.title = o.error; }
      else if (o.k === 'ai') fill(this.note('', 'ai'), o.s); else if (o.k === 'me') this.mine(o.s, o.files); else this.note(o.s, o.k);
    }
    this.note(tr('Đã mở lại cuộc chat. Bản vẽ có thể đã khác lúc đó.')); this.box.focus();
  }
  private async fresh() { this.kept = null; this.closeAbout(); this.files = []; this.showFiles(); this.set(false); this.tools.clear(); this.said = null; await api?.chatNew?.(); await this.check(true); }
  private set(on: boolean) { this.busy = on; this.past.disabled = on; this.go.textContent = on ? tr('Dừng') : tr('Gửi'); this.list.classList.toggle('busy', on); }
  private async send() {
    const files = this.files, text = this.box.value.trim() || (files.length ? tr('Xem file đính kèm.') : ''); if (!text || !this.ready || this.sync()) return;
    this.leave();
    if (!mcpOn()) { this.note(tr('Kết nối AI đang tắt. Bật lại ở OP, trang AI.'), 'bad'); return; }
    this.mine(text, files.map(f => f.name)); this.box.value = ''; this.files = []; this.showFiles(); this.closeAbout(); this.said = null; this.set(true);
    const s = this.state();
    try { await api!.chatSend({ text, state: { drawing: s.drawing, selectedCount: s.selected.length, selectedIds: s.selected.slice(0, 100), ui: lang }, files }); }
    catch (e) { this.set(false); this.note(this.why(e), 'bad'); if (!this.box.value) this.box.value = text; if (!this.files.length) { this.files = files; this.showFiles(); } }
  }
  private hear(e: ChatEvent) {
    if (!this.busy) return;
    if (e.t === 'begin') this.said = null;
    else if (e.t === 'text') { if (!this.said) { this.said = this.note('', 'ai'); this.words = ''; } this.words += e.text; fill(this.said, this.words); this.down(); }
    else if (e.t === 'tool') { this.said = null; this.tools.set(e.id, this.note(doing(e.name, e.input), 'step')); }
    else if (e.t === 'tool-end') { const d = this.tools.get(e.id); d?.classList.add(e.error ? 'failed' : 'done'); if (d && e.error) d.title = e.error; }
    else if (e.t === 'note') this.note(e.text);
    else { this.set(false); this.list.querySelectorAll('.step:not(.done, .failed)').forEach(d => d.classList.add('failed')); if (e.stopped) this.note(tr('Đã dừng.')); else if (e.error) { this.note(e.error, 'bad'); if (/log ?in|authenticat|401|API key/i.test(e.error)) this.ready = false; } }
  }
}
