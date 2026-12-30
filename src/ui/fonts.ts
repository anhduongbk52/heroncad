/** Phông chữ bổ sung: nạp phông bản vẽ cần, thay phông thiếu, bảng quản lý (lệnh FONTS). */
import { tr } from '../core/lang';
import type { Doc } from '../core/doc';
import { type FontUse, fontUse, fontsIn } from '../core/fontuse';
import { FONTS, fontsChanged, isTtf, shxKey } from '../core/style';
import { isFont, parseShx } from '../core/shx';
import { ask, el } from './dom';
import { autosave } from './files';

export interface FontFile { name: string; path: string; from: 'added' | 'near' | 'acad' | 'win'; face?: { families: string[]; bold: boolean; italic: boolean }; data?: Uint8Array }
export interface FontPlace { path: string; dir: boolean; /** Số file phông đọc được ở đó. */ n: number }

// ---------- Máy có họ phông nào ----------
const seen = new Map<string, boolean>(), loaded = new Map<string, FontFace[]>(), cx = document.createElement('canvas').getContext('2d')!;
/** Họ phông có cài trên máy không: thử so bề rộng với hai phông nền khác nhau. */
FONTS.have = family => {
  const k = family.toLowerCase(); if (loaded.has(k)) return true; let ok = seen.get(k); if (ok !== undefined) return ok;
  const f = family.replace(/['"\\;<>&]/g, ''), w = (l: string) => { cx.font = `72px ${l}`; return ['mmmwwwiiilll0123', 'ABCxyz &@Qg'].map(s => cx.measureText(s).width).join(); };
  ok = ['monospace', 'serif', 'cursive'].some(b => w(`'${f}', ${b}`) !== w(b)); seen.set(k, ok); return ok;
};

// ---------- Phông thay thế, nhớ trên máy ----------
const KEY = 'heron.fontmap';
try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(KEY) ?? '{}'))) if (typeof v === 'string') FONTS.swap.set(k, v); } catch { /* chưa có */ }
const saveSwap = () => { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(FONTS.swap))); } catch { /* máy không cho lưu */ } };

// ---------- Nạp ----------
/** Tên đã hỏi mà không có, theo từng thư mục bản vẽ, để không tìm lại mỗi lần. */
const tried = new Set<string>(), bad = new Map<string, string>(), from = new Map<string, FontFile['from']>();
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
async function take(f: FontFile): Promise<boolean> {
  const k = f.name.toLowerCase(); from.set(k, f.from);
  if (!isTtf(f.name)) {
    if (!f.data) return false;
    try { const s = parseShx(new Uint8Array(f.data)); if (!isFont(s)) throw new Error(tr('đây là file hình, không phải phông chữ')); FONTS.shx.set(k, s); bad.delete(k); return true; } catch (e) { bad.set(k, e instanceof Error ? e.message : String(e)); return false; }
  }
  const n = f.face; if (!n) return false; const family = n.families[0]; FONTS.files.set(k, { family, bold: n.bold, italic: n.italic }); if (!f.data) return true;
  const u = new Uint8Array(f.data), css: string[] = [], ls = n.families.map(x => x.replace(/['"\\;<>&]/g, '')), d = { weight: n.bold ? 'bold' : 'normal', style: n.italic ? 'italic' : 'normal' };
  try {
    for (const x of ls) { const ff = new FontFace(x, u.slice().buffer, d); await ff.load(); document.fonts.add(ff); const l = loaded.get(x.toLowerCase()); if (l) l.push(ff); else loaded.set(x.toLowerCase(), [ff]); }
    const src = b64(u); for (const x of ls) { css.push(`@font-face{font-family:'${x}';font-weight:${d.weight};font-style:${d.style};src:url(data:font/ttf;base64,${src})}`); FONTS.embed.set(x.toLowerCase(), [...(FONTS.embed.get(x.toLowerCase()) ?? []), css.at(-1)!]); }
    return true;
  } catch { FONTS.files.delete(k); bad.set(k, tr('không đọc được phông TrueType này')); return false; }
}
const refits = new Set<() => void>();
/** f chạy sau khi có phông mới, để vẽ lại các bản vẽ đang mở. */
export const onFonts = (f: () => void) => { refits.add(f); };
const changed = () => { fontsChanged(); for (const f of refits) f(); };
/** Tìm và nạp các phông còn thiếu; trả về true nếu có thêm phông. */
export async function ensureFonts(want: { files: string[]; families: string[] }, host: string): Promise<boolean> {
  if (!autosave) return false; const dir = host.replace(/[^\\/]*$/, '').toLowerCase();
  const swap = [...FONTS.swap.values()], fresh = (n: string) => !tried.has(`${dir}|${n.toLowerCase()}`);
  const files = [...new Set([...want.files, ...swap.filter(x => /\.(shx|ttf|otf|ttc)$/i.test(x))])].filter(n => !FONTS.shx.has(shxKey(n)) && !FONTS.files.has(n.toLowerCase()) && fresh(n)), families = [...new Set([...want.families, ...swap.filter(x => !/\.(shx|ttf|otf|ttc)$/i.test(x))])].filter(n => !FONTS.have(n) && fresh(n));
  if (!files.length && !families.length) return false;
  const got = await autosave.fontsGet({ host, files, families }); [...files, ...families].forEach(n => tried.add(`${dir}|${n.toLowerCase()}`));
  let any = false; for (const f of got) if (!FONTS.shx.has(f.name.toLowerCase()) && !FONTS.files.has(f.name.toLowerCase())) any = (await take(f)) || any;
  if (any) changed(); return any;
}
/** Nạp phông mà nội dung DXF nhắc tới. Lỗi ở đây không được chặn việc mở bản vẽ. */
export const fontsFor = async (dxf: string, host: string) => { try { await ensureFonts(fontsIn(dxf), host); } catch { /* vẫn mở, chữ hiện bằng phông thay thế */ } };

/** Phông thiếu mà người dùng chưa chọn phông thay. */
export const lostFonts = (doc: Doc) => fontUse(doc).filter(u => u.lost);
export const fontLine = (u: FontUse) => (bad.has(u.name.toLowerCase()) ? tr`${u.name}: file hỏng (${bad.get(u.name.toLowerCase())!}), ${u.n} chữ đang hiện bằng ${u.by}` : tr`${u.name}: ${u.n} chữ đang hiện bằng ${u.by}`);
export const swapped = (u: FontUse) => FONTS.swap.has(u.name.toLowerCase()) || (/\.shx$/i.test(u.name) && FONTS.swap.has('*.shx'));

// ---------- Bảng quản lý ----------
export async function shxNames(): Promise<string[]> { const l = autosave ? await autosave.fontsShx().catch(() => []) : []; return [...new Map([...l, ...FONTS.shx.keys()].map(n => [n.toLowerCase(), n])).values()].sort((a, b) => a.localeCompare(b)); }
export async function fontManager(doc: Doc, host: string, families: () => Promise<string[]>, focus: () => void, log: (s: string, err?: boolean) => void) {
  if (document.querySelector('dialog.fonts')) return;
  const [shx, fams] = await Promise.all([shxNames(), families()]); let names = shx, places: FontPlace[] = autosave ? await autosave.fontsState() : [], pick = '';
  const where = { added: tr('đã thêm'), near: tr('cạnh bản vẽ'), acad: 'AutoCAD', win: 'Windows' }, use = el('tbody'), add = el('tbody'), side = el('div', { className: 'ls-side' }), msg = el('p', { className: 'hint', role: 'status' });
  const btn = (t: string, f: () => void, off = false): HTMLButtonElement => el('button', { type: 'button', disabled: off, onclick: f }, t);
  const again = async () => { tried.clear(); seen.clear(); const l = fontUse(doc), a = await ensureFonts({ files: l.map(u => u.name).filter(n => /\.(shx|ttf|otf|ttc)$/i.test(n)), families: l.map(u => u.name).filter(n => !/\.\w{3}$/.test(n)) }, host); if (!a) changed(); names = await shxNames(); draw(); };
  const choice = (key: string, label: string) => {
    const now = FONTS.swap.get(key) ?? '', s: HTMLSelectElement = el('select', { ariaLabel: label, onchange: async () => { if (s.value) FONTS.swap.set(key, s.value); else FONTS.swap.delete(key); saveSwap(); await ensureFonts({ files: [], families: [] }, host); changed(); draw(); } },
      el('option', { value: '' }, tr('Tự chọn')), el('optgroup', { label: 'SHX' }, ...[...new Set([...names, ...(/\.shx$/i.test(now) ? [now] : [])])].map(x => el('option', { value: x }, x))), el('optgroup', { label: 'TrueType' }, ...[...new Set([...fams, ...(now && !/\.shx$/i.test(now) ? [now] : [])])].map(x => el('option', { value: x }, x)))); s.value = now; return s;
  };
  const state = (u: FontUse) => { const k = u.name.toLowerCase(), f = from.get(k); return bad.has(k) ? tr`File hỏng: ${bad.get(k)!}` : u.lost ? tr('Thiếu') : f ? tr`Có, ${where[f]}` : tr('Có'); };
  function draw() {
    const l = fontUse(doc);
    use.replaceChildren(...(l.length ? l.map(u => el('tr', { className: u.lost ? 'bad' : '' }, el('td', {}, u.name), el('td', {}, state(u)), el('td', { className: 'num' }, String(u.n)), el('td', {}, u.lost ? choice(u.name.toLowerCase(), tr`Phông thay cho ${u.name}`) : ''))) : [el('tr', {}, el('td', { colSpan: 4 }, el('p', { className: 'hint' }, tr('Bản vẽ chưa có chữ.'))))]));
    add.replaceChildren(...(places.length ? places.map(p => { const at = () => { pick = p.path; draw(); }; return el('tr', { className: `${p.path === pick ? 'on' : ''}${p.n ? '' : ' bad'}`, tabIndex: 0, ariaSelected: String(p.path === pick), onclick: at, onkeydown: (e: KeyboardEvent) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); at(); } } }, el('td', { title: p.path }, p.path), el('td', {}, p.dir ? tr`${p.n} phông` : p.n ? tr('File phông') : tr('Không còn file'))); }) : [el('tr', {}, el('td', { colSpan: 2 }, el('p', { className: 'hint' }, tr('Chưa thêm phông nào.'))))]));
    const desk = autosave;
    side.replaceChildren(btn(tr('Thêm file phông...'), () => void more(false), !desk), btn(tr('Thêm thư mục...'), () => void more(true), !desk), btn(tr('Bỏ khỏi danh sách'), async () => { places = await desk!.fontsDrop(pick); pick = ''; msg.textContent = tr('Đã bỏ khỏi danh sách, file phông vẫn còn trên máy. Phông đang nạp dùng tới khi đóng HeronCAD.'); draw(); }, !desk || !pick), btn(tr('Tìm lại'), () => void again(), !desk));
  }
  async function more(dir: boolean) {
    try { const l = await autosave!.fontsAdd(dir); if (!l) return; places = l; const before = lostFonts(doc).length; bad.clear(); await again(); const n = before - lostFonts(doc).length; msg.textContent = n > 0 ? tr`Đã có thêm ${n} phông bản vẽ đang thiếu.` : tr('Đã thêm. Bản vẽ này không thiếu phông nào trong số đó.'); }
    catch (e) { log(e instanceof Error ? e.message : String(e), true); }
  }
  const table = (cls: string, heads: string[], body: HTMLElement) => el('div', { className: `xr-list ${cls}` }, el('table', {}, el('thead', {}, el('tr', {}, ...heads.map(t => el('th', {}, t)))), body));
  const d: HTMLDialogElement = el('dialog', { className: 'xrefs fonts' }, el('h2', {}, tr('Quản lý phông chữ')),
    el('h3', {}, tr('Phông của bản vẽ')), table('use', [tr('Phông'), tr('Trạng thái', 'phông'), tr('Số chữ'), tr('Hiện thay bằng')], use), el('label', { className: 'any' }, tr('Phông thay cho mọi phông SHX thiếu khác'), choice('*.shx', tr('Phông thay cho mọi phông SHX thiếu khác'))),
    el('h3', {}, tr('Phông đã thêm')), el('div', { className: 'xr-body' }, table('mine', [tr('File hoặc thư mục'), tr('Trạng thái', 'phông')], add), side), msg,
    el('p', { className: 'hint' }, tr('HeronCAD tự tìm phông cạnh bản vẽ, trong thư mục Fonts của AutoCAD và Windows. Phông thêm ở đây chỉ dùng trong HeronCAD. Phông thay thế chỉ để hiện và in, file lưu vẫn giữ tên phông gốc.')),
    el('div', { className: 'acts' }, el('button', { type: 'button', className: 'main', onclick: () => d.close() }, tr('Đóng'))));
  d.onclose = () => { d.remove(); focus(); }; document.body.append(d); d.showModal(); draw();
}
