/** Nơi giữ lệnh người dùng đã cài, hộp thoại xin phép cài và hộp thoại quản lý. */
import { tr } from '../core/lang';
import type { Runner } from '../core/runner';
import { Args, MINE, UserCmd, parseCmd, plainCmd, toCommand } from '../core/usercmd';
import { McpError } from '../core/mcp';
import { ask, el } from './dom';

const KEY = 'heroncad.commands';
export function savedCmds(): UserCmd[] {
  let l: unknown; try { l = JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { l = []; }
  return (Array.isArray(l) ? l : []).flatMap(x => { try { return [parseCmd(x)]; } catch { return []; } });
}
const store = (l: UserCmd[]) => { try { localStorage.setItem(KEY, JSON.stringify(l.map(plainCmd))); } catch { throw new McpError(tr('Không lưu được lệnh: bộ nhớ của ứng dụng đã đầy.')); } };

const kinds: Record<string, string> = { point: tr('điểm'), number: tr('số'), text: tr('chữ'), choice: tr('lựa chọn'), select: tr('nhóm đối tượng'), pick: tr('một đối tượng') };
const facts = (c: UserCmd) => [
  el('p', {}, c.description),
  c.params.length ? el('ul', { className: 'cmd-params' }, ...c.params.map(p => el('li', {}, `${p.prompt} (${kinds[p.type]})`))) : null,
  el('details', {}, el('summary', {}, tr('Xem mã')), el('pre', {}, c.code)),
];
const title = (c: UserCmd) => `${c.label} (${[c.name, ...c.aliases].join(', ')})`;

export class UserCmds {
  list: UserCmd[] = [];
  constructor(private h: Runner, private launch: (c: UserCmd, a: Args) => void, private changed: (l: UserCmd[]) => void) { this.reload(); addEventListener('storage', e => { if (e.key === KEY) this.reload(); }); }
  private isMine = (w: string) => this.h.find(w)?.group === MINE;
  /** Nạp lại từ bộ nhớ; lệnh trùng tên với lệnh có sẵn thì không được cài. */
  reload() {
    for (const [k, c] of this.h.commands) if (c.group === MINE) this.h.commands.delete(k);
    this.list = savedCmds().filter(c => ![c.name, ...c.aliases].some(w => this.h.find(w)));
    this.h.register(this.list.map(c => toCommand(c, this.launch)));
    this.changed(this.list);
  }
  /** Trợ lý đề nghị cài một lệnh: chỉ cài khi người dùng bấm đồng ý. */
  async propose(v: unknown): Promise<{ name: string; installed: boolean; updated: boolean }> {
    this.reload();
    const own = String((v as { name?: unknown })?.name ?? '').trim().toUpperCase(), old = this.list.find(c => c.name === own);
    const c = parseCmd(v, w => !!this.h.find(w) && !(this.isMine(w) && this.h.find(w)!.name === own));
    if (!old && this.list.length >= 100) throw new McpError(tr('Đã có 100 lệnh. Hãy nhờ người dùng xóa bớt trong hộp Lệnh của tôi.'));
    const yes = await new Promise<boolean>(res => {
      const d = el('dialog', { className: 'usercmd' }, el('h2', {}, old ? tr('Trợ lý AI muốn cập nhật một lệnh') : tr('Trợ lý AI muốn cài một lệnh mới')), el('h3', {}, title(c)), ...facts(c).filter(x => x !== null),
        el('p', { className: 'hint' }, tr('Lệnh này đọc và sửa được bản vẽ khi bạn chạy nó, Ctrl+Z để lùi. Nó không dùng được mạng hay file khác. Chỉ cài khi bạn đã nhờ làm.')),
        el('form', { method: 'dialog' }, el('button', { value: '' }, tr('Không cài')), el('button', { value: 'yes', className: 'main' }, old ? tr('Cập nhật') : tr('Cài lệnh'))));
      const t = setTimeout(() => d.close(), 240000); // trước khi trợ lý hết hạn chờ
      d.onclose = () => { clearTimeout(t); d.remove(); res(d.returnValue === 'yes'); };
      document.body.append(d); d.showModal(); d.querySelector<HTMLButtonElement>('form button')!.focus(); // phím Enter lỡ tay không cài gì
    });
    if (yes) { store([...savedCmds().filter(x => x.name !== c.name), c]); this.reload(); }
    return { name: c.name, installed: yes, updated: yes && !!old };
  }
  /** Hộp thoại Lệnh của tôi. */
  manage(run: (name: string) => void) {
    this.reload();
    const d = el('dialog', { className: 'usercmd' }), draw = () => d.replaceChildren(el('h2', {}, MINE),
      ...(this.list.length ? this.list.map(c => el('section', {}, el('h3', {}, title(c)), ...facts(c).filter(x => x !== null), el('div', { className: 'acts' },
        el('button', { onclick: async () => { if (await ask(tr('Xóa lệnh?'), title(c), [['no', tr('Giữ lại')], ['yes', tr('Xóa', 'lệnh')]]) === 'yes') { store(savedCmds().filter(x => x.name !== c.name)); this.reload(); draw(); } } }, tr('Xóa', 'lệnh')),
        el('button', { className: 'main', onclick: () => { d.close(); run(c.name); } }, tr('Chạy')))))
        : [el('p', {}, tr('Chưa có lệnh nào. Hãy nhờ Claude, ví dụ: "Tạo lệnh MATBICH vẽ mặt bích theo đường kính và số lỗ". HeronCAD sẽ hỏi bạn trước khi cài.'))]),
      el('form', { method: 'dialog' }, el('button', {}, tr('Đóng'))));
    d.onclose = () => d.remove(); draw(); document.body.append(d); d.showModal();
  }
}
