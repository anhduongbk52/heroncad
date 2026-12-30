/** Các bảng CTB dùng được: bảng dựng sẵn và bảng người dùng đã nạp (nhớ trên máy này). */
import { tr } from '../core/lang';
import type { Doc } from '../core/doc';
import type { Layout } from '../core/vport';
import { BUILTIN, Ctb, Ink, readCtb, sameInk, sameName } from '../core/ctb';
import { el } from './dom';
import { autosave } from './files';

// Số ở cuối đổi khi cách đọc file đổi: bảng đã nhớ là kết quả đọc cũ nên phải nạp lại
const KEY = 'heroncad.ctb2', CAD = 'heroncad.ctb.cad2';
const recall = (k: string): Ctb[] => { try { const v = JSON.parse(localStorage.getItem(k) ?? '[]'); return Array.isArray(v) ? v.filter(t => typeof t?.name === 'string' && t.pens && typeof t.pens === 'object') : []; } catch { return []; } };
let own: Ctb[] | null = null, cad: Ctb[] | null = null;
const mine = () => (own ??= recall(KEY));
/** Bảng của AutoCAD trên máy, khác với bảng dựng sẵn; nhớ lại để vẫn dùng được khi AutoCAD bị gỡ. */
const fromCad = () => (cad ??= recall(CAD));
/** Đọc thư mục Plot Styles của AutoCAD (chỉ đọc). Bản vẽ ghi "acad.ctb" thì in theo đúng file đó như AutoCAD, không theo bảng dựng sẵn cùng tên. */
export async function scanCad() {
  if (!autosave) return; const l: Ctb[] = [];
  try { for (const f of await autosave.ctbFind()) try { const b = new Uint8Array(f.data); l.push(await readCtb(f.name, b.buffer)); } catch { /* file hỏng: bỏ qua, người dùng nạp tay sẽ thấy lý do */ } } catch { return; }
  if (!l.length) return; cad = l.filter(t => !BUILTIN.some(b => sameName(b.name, t.name) && sameInk(b, t))); try { localStorage.setItem(CAD, JSON.stringify(cad)); } catch { /* hết chỗ nhớ */ }
}
/** Bảng trùng tên: ưu tiên bảng người dùng nạp, rồi bảng của AutoCAD trên máy, rồi bảng dựng sẵn. */
export const tables = (): Ctb[] => [...mine(), ...fromCad(), ...BUILTIN].filter((t, i, l) => l.findIndex(x => sameName(x.name, t.name)) === i).sort((a, b) => a.name.localeCompare(b.name));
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
export const inkOptions = (extra: string[] = []): [InkKey, string][] => [[MONO, tr('Đen trắng')], [NONE, tr('Giữ màu (None)')], ...tables().map((t): [string, string] => [t.name, fromCad().includes(t) ? `${t.name} (AutoCAD)` : t.name]), ...extra.filter(n => !n.startsWith('*') && !findCtb(n)).map((n): [string, string] => [n, tr`${n} (chưa có)`])];
