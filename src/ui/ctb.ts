/** Các bảng CTB dùng được: bảng dựng sẵn và bảng người dùng đã nạp (nhớ trên máy này). */
import { tr } from '../core/lang';
import type { Doc } from '../core/doc';
import type { Layout } from '../core/vport';
import { BUILTIN, Ctb, Ink, readCtb, sameName } from '../core/ctb';
import { el } from './dom';

const KEY = 'heroncad.ctb';
let own: Ctb[] | null = null;
const mine = () => { if (!own) try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); own = Array.isArray(v) ? v.filter(t => typeof t?.name === 'string' && t.pens && typeof t.pens === 'object') : []; } catch { own = []; } return own!; };
/** Bảng người dùng nạp được ưu tiên hơn bảng dựng sẵn cùng tên. */
export const tables = (): Ctb[] => [...mine(), ...BUILTIN.filter(b => !mine().some(t => sameName(t.name, b.name)))].sort((a, b) => a.name.localeCompare(b.name));
export const findCtb = (name?: string) => (name ? tables().find(t => sameName(t.name, name)) : undefined);
function keep(l: Ctb[]) { own = [...mine().filter(t => !l.some(x => sameName(x.name, t.name))), ...l]; try { localStorage.setItem(KEY, JSON.stringify(own)); } catch { /* hết chỗ nhớ: vẫn dùng được tới khi đóng */ } }
/** Cho người dùng chọn file .ctb; báo từng file không đọc được. */
export function loadCtb(done: (l: Ctb[], bad: string[]) => void) {
  const i = el('input', { type: 'file', accept: '.ctb', multiple: true, className: 'ctb-file', hidden: true });
  i.onchange = async () => {
    const good: Ctb[] = [], bad: string[] = []; i.remove();
    for (const f of i.files ?? []) try { if (f.size > 4e6) throw new Error(tr`Không đọc được ${f.name}: ${tr('file quá lớn.')}`); good.push(await readCtb(f.name, await f.arrayBuffer())); } catch (e) { bad.push((e as Error).message); }
    if (good.length) keep(good); done(good, bad);
  };
  i.oncancel = () => i.remove(); (document.querySelector('dialog[open]:last-of-type') ?? document.body).append(i); i.click();
}
/** mono, none, hoặc tên bảng. */
export type InkKey = string;
export const MONO = '*mono', NONE = '*none', PAGE = '*page';
export const inkFor = (k: InkKey): { ink: Ink; missing?: string } => { if (k === MONO) return { ink: true }; if (k === NONE) return { ink: false }; const t = findCtb(k); return t ? { ink: t } : { ink: false, missing: k }; };
/** Bảng ghi trong trang (layout, hoặc Model khi l trống); trang chưa ghi gì thì theo cách in mặc định. */
export const pageKey = (doc: Doc, l: Layout | undefined, rest: InkKey): InkKey => (l ? l.ctb : doc.modelCtb) ?? rest;
/** Các lựa chọn cho ô chọn kiểu nét. extra: tên đang dùng mà chưa có bảng. */
export const inkOptions = (extra: string[] = []): [InkKey, string][] => [[MONO, tr('Đen trắng')], [NONE, tr('Giữ màu (None)')], ...tables().map((t): [string, string] => [t.name, t.name]), ...extra.filter(n => !n.startsWith('*') && !findCtb(n)).map((n): [string, string] => [n, tr`${n} (chưa có)`])];
