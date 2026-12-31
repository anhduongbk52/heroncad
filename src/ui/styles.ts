/** Hộp thoại kiểu chữ (ST) và quản lý kiểu kích thước (D), bố cục và tên gọi theo AutoCAD. */
import { ensureFonts, shxNames } from './fonts';
import { tr } from '../core/lang';
import { add, mul, polar, pt } from '../core/geom';
import { DimS, Entity, TextS, dimGeo, styled } from '../core/entities';
import { CHILD, DimKey, DimKind, DimOver, DimStyle, TIPS, VARS, childOf, diff, parentName, textH } from '../core/dimstyle';
import { badName, setCurDim, setDimStyles, setTextStyles, showVar, useDim, useText } from '../core/dimcmd';
import { dressed } from '../core/dimgeo';
import { FAMILIES, STANDARD, TextStyle, faceOf } from '../core/style';
import { isTab } from '../core/table';
import type { Doc } from '../core/doc';
import type { Runner } from '../core/runner';
import { cssColor } from '../core/color';
import { boundsOf } from '../core/ops';
import { THEMES, View } from './view';
import { prefs } from './prefs';
import { colorButton } from './panels';
import { ask, el } from './dom';

const n4 = (v: number) => String(Number(v.toFixed(6)));
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const btn = (l: string, f: () => void, main = false) => el('button', { type: 'button', className: main ? 'main' : '', onclick: () => { f(); } }, l);
const pickOne = (label: string, opts: [string, string][], v: string, on: (v: string) => void) => { const s = el('select', { ariaLabel: label, onchange: () => on(s.value) }, ...opts.map(([k, l]) => el('option', { value: k }, l))); s.value = v; return s; };
const BAD = tr('Tên trống, có ký tự không dùng được, hoặc đã tồn tại.');
/** Hỏi một tên; trả về null nếu bỏ. ok: tên dùng được. */
function askName(title: string, def: string, ok: (n: string) => boolean, more: HTMLElement[] = []): Promise<string | null> {
  return new Promise(res => {
    let out: string | null = null; const i = el('input', { value: def, ariaLabel: tr('Tên kiểu') }), msg = el('p', { className: 'hint warn', ariaLive: 'polite' });
    const go = () => { const v = i.value.trim(); if (!ok(v)) { msg.textContent = BAD; i.focus(); return; } out = v; d.close(); };
    i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
    const d = el('dialog', { className: 'askname' }, el('h2', {}, title), el('label', {}, tr('Tên kiểu'), i), ...more, msg, el('div', { className: 'acts' }, btn(tr('Hủy'), () => d.close()), btn(tr('Tiếp tục'), go, true)));
    d.onclose = () => { d.remove(); res(out); }; document.body.append(d); d.showModal(); i.select();
  });
}
const freeName = (base: string, has: (n: string) => boolean) => { let i = 1; while (has(`${base} ${i}`)) i++; return `${base} ${i}`; };
const everyEnt = (d: Doc): Entity[] => [...d.every(), ...d.blocks.flatMap(b => b.ents as Entity[])];

// ---------- Kiểu chữ ----------
const BOLD = 0x2000000, ITALIC = 0x1000000, SHX = ['txt.shx', 'simplex.shx', 'romans.shx', 'romand.shx', 'isocp.shx', 'gothice.shx', 'monotxt.shx'];
let families: string[] | null = null;
/** Tên các font cài trên máy; không hỏi được thì dùng danh sách font thường có. */
export async function fontFamilies(): Promise<string[]> {
  if (families) return families;
  try { const q = (window as { queryLocalFonts?: () => Promise<{ family: string }[]> }).queryLocalFonts, all = q ? await q.call(window) : []; if (all.length) return (families = [...new Set(all.map(f => f.family))].sort((a, b) => a.localeCompare(b))); } catch { /* bị từ chối: dùng danh sách sẵn */ }
  return (families = [...new Set(Object.values(FAMILIES))].sort());
}
const usedText = (d: Doc) => {
  const s = new Set<string>([d.textStyle.name, 'Standard']), put = (t?: TextStyle) => { if (t) s.add(t.name); };
  for (const x of d.dimStyles) put(x.st); for (const x of d.tabStyles) for (const r of [x.data, x.title, x.head]) put(r.st);
  for (const e of everyEnt(d)) { if (e.type === 'text' || e.type === 'dim') put(e.st); else if (e.type === 'leader') put(e.text?.st); else if (e.type === 'insert') { e.att?.forEach(a => put(a.st)); if (isTab(e)) e.def.tab.cells.flat().forEach(c => put(c.st)); } }
  return s;
};
export function textStyleDialog(h: Runner, changed: () => void) {
  if (document.querySelector('dialog.textstyle')) return;
  const doc = h.doc; let all = [...doc.styles], i = Math.max(0, all.indexOf(doc.textStyle)), src = new Map(all.map(s => [s, s])), current = all[i].name, dirty = false, names = Object.values(FAMILIES), shxs = SHX, onlyUsed = false;
  const list = el('select', { size: 12, ariaLabel: tr('Các kiểu chữ') }), form = el('div', { className: 'style-form one' }), msg = el('p', { className: 'hint warn', ariaLive: 'polite' }), cur = el('strong'), pv = el('canvas', { width: 360, height: 130, ariaLabel: tr('Xem trước') });
  const sample = el('input', { value: tr('AaBb Ø123 Đường ống'), ariaLabel: tr('Chữ xem trước'), oninput: () => show() });
  const put = (p: Partial<TextStyle>) => { const n = { ...all[i], ...p }; src.set(n, src.get(all[i])!); src.delete(all[i]); all[i] = n; dirty = true; show(); buttons(); };
  const show = () => {
    const c = pv.getContext('2d')!, v = new View(), t = THEMES[prefs.theme], e: TextS = { type: 'text', p: pt(0, 0), h: 10, rot: 0, s: sample.value || ' ', ha: 1, va: 2, ...styled(all[i]) };
    c.fillStyle = t.bg; c.fillRect(0, 0, 360, 130); v.w = 360; v.h = 130; const b = boundsOf([e]); if (!b) return; v.fit(b, 0.9); v.scale = Math.min(v.scale, 4.2); v.ox = 180; v.oy = 65; c.fillStyle = c.strokeStyle = t.ink; v.text(c, e);
  };
  const num = (label: string, v: number, ok: (n: number) => boolean, set: (n: number) => void) => { const x = el('input', { value: n4(v), className: 'num', ariaLabel: label, onchange: () => { const n = parseFloat(x.value.replace(',', '.')); if (Number.isFinite(n) && ok(n)) set(n); x.value = n4(Number.isFinite(n) && ok(n) ? n : v); } }); return el('label', {}, label, x); };
  const shown = () => { const u = onlyUsed ? usedText(doc) : null; return all.filter(s => !u || u.has(src.get(s)!.name)); };
  function buttons() { apply.disabled = !dirty; }
  function draw() {
    const s = all[i], vis = shown(); cur.textContent = current; list.replaceChildren(...vis.map(x => el('option', { value: x.name }, x.name))); list.value = s.name;
    const shx = !s.family && /\.shx$|^[^.]+$/i.test(s.font), fam = shx ? s.font : faceOf({ st: s }).family, opts = [...new Set([...names, ...(shx ? [] : [fam])])].sort((a, b) => a.localeCompare(b)), f = s.flags ?? 0, face = faceOf({ st: s }), style = (face.bold ? 1 : 0) + (face.italic ? 2 : 0);
    const font = (family: string, k: number): Partial<TextStyle> => ({ family, flags: 34 | (k & 1 ? BOLD : 0) | (k & 2 ? ITALIC : 0) | (f & 0xff00), font: (Object.entries(FAMILIES).find(([, v]) => v === family)?.[0] ?? family.toLowerCase().replace(/[^a-z0-9]/g, '')) + '.ttf', big: '' });
    const pick = el('select', { ariaLabel: tr('Tên font'), onchange: () => { const v = pick.value; if (/\.shx$/i.test(v) || v === s.font) { const { family, flags, ...g } = all[i]; all[i] = g; src.set(g, src.get(s)!); put({ font: v }); void ensureFonts({ files: [v], families: [] }, doc.path ?? '').then(ok => ok && draw()); } else put(font(v, style)); draw(); } }, el('optgroup', { label: 'TrueType' }, ...opts.map(x => el('option', { value: x }, x))), el('optgroup', { label: 'SHX' }, ...[...new Set([...shxs, ...(shx ? [s.font] : [])])].map(x => el('option', { value: x }, x)))); pick.value = fam;
    form.replaceChildren(
      el('fieldset', {}, el('legend', {}, tr('Font')), el('label', {}, tr('Tên font'), pick), el('label', {}, tr('Kiểu font'), Object.assign(pickOne(tr('Kiểu font'), [['0', tr('Thường')], ['1', tr('Đậm')], ['2', tr('Nghiêng')], ['3', tr('Đậm nghiêng')]], String(style), v => { put(font(fam, +v)); draw(); }), { disabled: shx })), shx && !face.shx && el('p', { className: 'hint' }, tr('Máy chưa có file SHX này nên chữ hiện bằng phông gần giống. Tên phông trong file vẫn giữ nguyên. Gõ FONTS để thêm phông.'))),
      el('fieldset', {}, el('legend', {}, tr('Cỡ')), num(tr('Chiều cao (0 = hỏi khi viết)'), s.h, v => v >= 0, v => put({ h: v }))),
      el('fieldset', {}, el('legend', {}, tr('Hiệu ứng')), num(tr('Hệ số rộng', 'kiểu'), s.wf, v => v >= 0.01 && v <= 100, v => put({ wf: v })), num(tr('Góc nghiêng', 'kiểu'), s.ob, v => Math.abs(v) <= 85, v => put({ ob: v }))));
    show(); buttons();
  }
  const save = () => { if (!dirty) return; const st = all.find(s => s.name === current); setTextStyles(doc, all, new Map(src)); if (st) doc.textStyle = st; src = new Map(all.map(s => [s, s])); dirty = false; changed(); draw(); };
  const isFree = (n: string) => !badName(n) && !all.some(s => same(s.name, n));
  const make = async () => { const n = await askName(tr('Kiểu chữ mới'), freeName(tr('Kiểu'), x => all.some(s => same(s.name, x))), isFree); if (!n) return; const s = { ...all[i], name: n }; src.set(s, s); all.push(s); i = all.length - 1; current = n; dirty = true; draw(); };
  const rename = async () => { const s = all[i]; if (s.name === 'Standard') { msg.textContent = tr('Không đổi tên hoặc xóa được kiểu Standard.'); return; } const n = await askName(tr('Đổi tên kiểu'), s.name, x => x === s.name || same(x, s.name) || isFree(x)); if (!n || n === s.name) return; if (current === s.name) current = n; put({ name: n }); draw(); };
  const drop = () => { const s = all[i]; if (s.name === 'Standard') msg.textContent = tr('Không đổi tên hoặc xóa được kiểu Standard.'); else if (s.name === current || usedText(doc).has(src.get(s)!.name)) msg.textContent = tr('Không xóa được kiểu hiện hành hoặc kiểu đang được dùng.'); else { all.splice(i, 1); src.delete(s); i = Math.max(0, i - 1); dirty = true; draw(); } };
  list.onchange = () => { i = all.findIndex(s => s.name === list.value); msg.textContent = ''; draw(); }; list.onkeydown = e => { if (e.key === 'F2') void rename(); else if (e.key === 'Delete') drop(); };
  list.ondblclick = () => { current = all[i].name; dirty = true; draw(); };
  const apply = btn(tr('Áp dụng'), save), d = el('dialog', { className: 'textstyle' }, el('h2', {}, tr('Kiểu chữ', 'hộp thoại')), el('p', { className: 'hint' }, tr('Kiểu chữ hiện hành: '), cur),
    el('div', { className: 'style-body three' }, el('div', { className: 'style-list' }, list, pickOne(tr('Lọc'), [['a', tr('Mọi kiểu')], ['u', tr('Kiểu đang dùng')]], 'a', v => { onlyUsed = v === 'u'; if (!shown().includes(all[i])) i = Math.max(0, all.indexOf(shown()[0])); draw(); }), pv, sample), form,
      el('div', { className: 'style-list' }, btn(tr('Đặt hiện hành'), () => { current = all[i].name; dirty = true; msg.textContent = ''; draw(); }), btn(tr('Mới...'), () => void make()), btn(tr('Đổi tên...'), () => void rename()), btn(tr('Xóa', 'kiểu'), drop))), msg,
    el('div', { className: 'acts' }, apply, btn(tr('Hủy'), () => { dirty = false; d.close(); }), btn(tr('Đóng'), () => { save(); d.close(); }, true)));
  d.onclose = () => { d.remove(); changed(); }; document.body.append(d); draw(); d.showModal(); list.focus(); void Promise.all([fontFamilies(), shxNames()]).then(([f, x]) => { names = f; shxs = [...new Set([...SHX, ...x])].sort(); if (d.open) draw(); });
}

// ---------- Kiểu kích thước ----------
const KINDS: [number, string][] = [[0, tr('Thẳng', 'kích thước')], [2, tr('Góc', 'kích thước')], [3, tr('Đường kính')], [4, tr('Bán kính')], [6, tr('Tọa độ', 'kích thước')]];
/** Hình mẫu như trong AutoCAD: chi tiết có kích thước ngang, đứng, nghiêng, góc và bán kính. child: chỉ hiện loại của kiểu con. */
function preview(c: HTMLCanvasElement, of: (k: DimKind) => DimStyle, unitH: number, child: number | null) {
  const x = c.getContext('2d')!, t = THEMES[prefs.theme], v = new View(), u = unitH / 2.5, P = (a: number, b: number) => pt(a * u, b * u), W = c.width, H = c.height;
  x.fillStyle = t.bg; x.fillRect(0, 0, W, H); v.w = W; v.h = H; v.scale = Math.min(W / 78, H / 62) / u; v.ox = W / 2 - 24 * u * v.scale; v.oy = H / 2 + 17 * u * v.scale;
  const dim = (kind: DimKind, g: Partial<DimS>) => { if (child !== null && CHILD[kind] !== child) return; const s = of(kind); const e = { type: 'dim', kind, rot: 0, ...dressed({ ...s, scale: 1, lfac: 1 / u }, kind), ...g } as DimS, G = dimGeo(e); x.lineWidth = 1; v.dim(x, G, n => (!n || n === 256 ? t.acc : cssColor(n))); };
  const a = P(0, 0), b = P(36, 0), q = P(48, 21), e = P(22, 30), f = P(0, 30), m = P(13, 19), r = 6;
  x.strokeStyle = t.ink; x.lineWidth = 1.6; x.beginPath(); [a, b, q, e, f].forEach((p, i) => { const s = v.toS(p); if (i) x.lineTo(s.x, s.y); else x.moveTo(s.x, s.y); }); x.closePath(); const ms = v.toS(m); x.moveTo(ms.x + r * u * v.scale, ms.y); x.arc(ms.x, ms.y, r * u * v.scale, 0, 7); x.stroke();
  dim('linear', { p1: f, p2: e, p3: P(0, 38) }); dim('linear', { p1: a, p2: f, p3: P(-8, 0), rot: Math.PI / 2 }); dim('aligned', { p1: e, p2: q, p3: add(e, polar(pt(0, 0), 7 * u, 1.234)) });
  dim('angular', { p1: P(10, 0), p2: P(41, 8.75), p3: P(28, 9), p4: b }); const w = polar(pt(0, 0), 1, -2.3);
  dim('radius', { p1: m, p2: add(m, mul(w, r * u)), p3: add(m, mul(w, (r + 5) * u)) }); if (child === 3) dim('diameter', { p1: add(m, mul(w, -r * u)), p2: add(m, mul(w, r * u)), p3: add(m, mul(w, (r + 5) * u)) }); if (child === 6) dim('ordinate', { p1: b, p2: P(38, -9), p3: b, p4: a });
}
type Tab = [string, () => HTMLElement[]];
/** Sửa một kiểu: bảy thẻ như AutoCAD. Trả về null nếu bỏ. */
function editStyle(doc: Doc, title: string, from: DimStyle): Promise<DimStyle | null> {
  return new Promise(res => {
    let s = { ...from }, out: DimStyle | null = null, tab = lastTab, method = from.lim ? 'lim' : from.tol ? (Math.abs(from.tp - from.tm) < 1e-12 ? 'sym' : 'dev') : from.gap < 0 ? 'basic' : 'none';
    const unit = from.st?.h || from.txt, kid = childOf(from.name), body = el('div', { className: 'dim-form' }), pv = el('canvas', { width: 380, height: 300, ariaLabel: tr('Xem trước') });
    const show = () => preview(pv, () => s, unit, kid), put = (p: DimOver, redraw = false) => { s = { ...s, ...p }; show(); if (redraw) draw(); };
    const lab = (l: string, c: HTMLElement) => el('label', {}, el('span', {}, l), c), set = (l: string, ...k: (HTMLElement | false)[]) => el('fieldset', {}, el('legend', {}, l), ...k);
    const num = (l: string, k: DimKey, o: { min?: number; max?: number; off?: boolean; v?: number; put?: (n: number) => DimOver } = {}) => {
      const V = VARS.find(x => x.k === k)!, lo = o.min ?? V.min ?? -Infinity, hi = o.max ?? V.max ?? Infinity; let now = o.v ?? (s[k] as number);
      const x = el('input', { value: n4(now), className: 'num', disabled: !!o.off, title: V.v, onchange: () => { const n = parseFloat(x.value.replace(',', '.')); if (Number.isFinite(n) && n >= lo && n <= hi) { now = n; put(o.put ? o.put(n) : { [k]: n }); } x.value = n4(now); } }); return lab(l, x);
    };
    const check = (l: string, on: boolean, f: (v: boolean) => void, off = false) => { const x = el('input', { type: 'checkbox', checked: on, disabled: off, onchange: () => f(x.checked) }); return el('label', { className: 'check' }, x, l); };
    const flag = (l: string, k: DimKey, redraw = false, off = false) => check(l, !!s[k], v => put({ [k]: +v }, redraw), off), radio = (g: string, l: string, on: boolean, f: () => void) => el('label', { className: 'check' }, el('input', { type: 'radio', name: g, checked: on, onchange: f }), l);
    const sel = (l: string, k: DimKey, opts: [number | string, string][], redraw = false) => lab(l, pickOne(l, opts.map(([a, b]) => [String(a), b]), String(s[k]), v => put({ [k]: typeof s[k] === 'number' ? +v : v }, redraw)));
    const color = (l: string, k: 'clrd' | 'clre' | 'clrt') => {
      const v = s[k], box = el('span', { className: 'clr' }, pickOne(l, [['0', 'ByBlock'], ['256', 'ByLayer'], ...[1, 2, 3, 4, 5, 6, 7].map((n): [string, string] => [String(n), tr`Màu ${n}`]), ...(v > 7 && v < 256 ? [[String(v), tr`Màu ${v}`] as [string, string]] : [])], String(v), x => put({ [k]: +x }, true)), colorButton(v && v < 256 ? v : undefined, l, true, c => put({ [k]: c === undefined ? 256 : typeof c === 'number' ? c : 7 }, true)));
      return el('div', { className: 'lab' }, el('span', {}, l), box);
    };
    const arrows = (l: string, now: string, f: (v: string) => DimOver) => lab(l, pickOne(l, [...TIPS.map(([k, , n]): [string, string] => [k, n]), ...(TIPS.some(t => t[0] === now) ? [] : [[now, now] as [string, string]])], now, v => put(f(v), true)));
    const text = (l: string, v: string, f: (v: string) => void) => { const x = el('input', { value: v, onchange: () => f(x.value) }); return lab(l, x); };
    const decs = (l: string, k: DimKey, unitKind: number) => sel(l, k, Array.from({ length: 9 }, (_, i) => [i, unitKind >= 4 && unitKind !== 6 && unitKind !== 8 ? (i ? `0 1/${2 ** i}` : '0') : i ? `0.${'0'.repeat(i)}` : '0']));
    /** Ô bỏ số 0; feet: có hai ô riêng của foot và inch. */
    const zeros = (k: 'zin' | 'tzin' | 'altz', feet: boolean) => { const z = s[k], q = z & 3, ft = q === 0 || q === 3, inch = q === 0 || q === 2, ft4 = (a: boolean, b: boolean) => (a ? (b ? 0 : 3) : b ? 2 : 1), up = (n: number) => put({ [k]: n }, true); return set(tr('Bỏ số 0'), check(tr('Ở đầu'), !!(z & 4), v => up((z & ~4) | (v ? 4 : 0))), check(tr('Ở cuối'), !!(z & 8), v => up((z & ~8) | (v ? 8 : 0))), feet && check('0 feet', ft, v => up((z & ~3) | ft4(v, inch))), feet && check('0 inch', inch, v => up((z & ~3) | ft4(ft, v)))); };
    const parts = (post: string, mark: string) => { const i = post.indexOf(mark); return i < 0 ? ['', post] : [post.slice(0, i), post.slice(i + mark.length)]; }, join = (a: string, b: string, mark: string) => (a ? a + mark + b : b);
    const G = () => [s.sah ? s.blk1 : s.blk, s.sah ? s.blk2 : s.blk];
    const two = (a: string, b: string): DimOver => (a === b ? { sah: 0, blk: a, blk1: '', blk2: '', tsz: 0 } : { sah: 1, blk1: a, blk2: b, tsz: 0 });
    const UNITS: [number, string][] = [[1, tr('Khoa học')], [2, tr('Thập phân')], [3, tr('Kỹ thuật (feet)')], [4, tr('Kiến trúc (feet)')], [5, tr('Phân số')], [6, tr('Theo Windows')]];
    const tabs: Tab[] = [
      [tr('Đường', 'thẻ'), () => [
        set(tr('Đường kích thước'), color(tr('Màu'), 'clrd'), num(tr('Vượt quá gạch chéo'), 'dle'), num(tr('Khoảng cách chung gốc'), 'dli'), flag(tr('Bỏ đường kích thước 1'), 'sd1'), flag(tr('Bỏ đường kích thước 2'), 'sd2')),
        set(tr('Đường gióng'), color(tr('Màu'), 'clre'), num(tr('Vượt quá đường kích thước'), 'exe'), num(tr('Khoảng hở tới điểm gốc'), 'exo'), flag(tr('Bỏ đường gióng 1'), 'se1'), flag(tr('Bỏ đường gióng 2'), 'se2'), flag(tr('Đường gióng dài cố định'), 'fxlon', true), num(tr('Chiều dài'), 'fxl', { off: !s.fxlon }))]],
      [tr('Mũi tên và ký hiệu'), () => [
        set(tr('Đầu mũi tên', 'kiểu'), arrows(tr('Thứ nhất'), s.tsz > 0 ? '_OBLIQUE' : G()[0], v => (s.sah ? two(v, s.blk2) : two(v, v))), arrows(tr('Thứ hai'), s.tsz > 0 ? '_OBLIQUE' : G()[1], v => two(G()[0], v)), arrows(tr('Đường dẫn', 'kiểu'), s.ldr, v => ({ ldr: v })), num(tr('Cỡ mũi tên'), 'asz', { v: s.tsz > 0 ? s.tsz : s.asz, put: n => (s.tsz > 0 ? { tsz: n, asz: n } : { asz: n }) })),
        set(tr('Dấu tâm', 'kiểu'), radio('cen', tr('Không có'), !s.cen, () => put({ cen: 0 }, true)), radio('cen', tr('Dấu cộng'), s.cen > 0, () => put({ cen: Math.abs(s.cen) || unit }, true)), radio('cen', tr('Dấu cộng và đường tâm'), s.cen < 0, () => put({ cen: -(Math.abs(s.cen) || unit) }, true)), num(tr('Cỡ'), 'cen', { v: Math.abs(s.cen), min: 1e-9, off: !s.cen, put: n => ({ cen: s.cen < 0 ? -n : n }) })), set(tr('Dấu chiều dài cung'), ...[tr('Trước chữ kích thước'), tr('Trên chữ kích thước'), tr('Không ghi', 'dấu')].map((t, i) => radio('arcsym', t, s.arcsym === i, () => put({ arcsym: i }, true))))]],
      [tr('Chữ'), () => [
        set(tr('Hình thức chữ'), lab(tr('Kiểu chữ', 'bảng'), pickOne(tr('Kiểu chữ', 'bảng'), doc.styles.map(x => [x.name, x.name]), s.st?.name ?? 'Standard', v => put({ st: doc.styles.find(x => x.name === v) }, true))), color(tr('Màu chữ'), 'clrt'), num(tr('Chiều cao chữ'), 'txt', { off: !!s.st?.h, v: s.st?.h || s.txt }), check(tr('Vẽ khung quanh chữ'), s.gap < 0, v => { method = v ? 'basic' : method === 'basic' ? 'none' : method; put({ gap: v ? -Math.abs(s.gap) || -unit / 4 : Math.abs(s.gap) }, true); })),
        set(tr('Vị trí chữ', 'kiểu'), sel(tr('Theo chiều đứng'), 'tad', [[0, tr('Giữa đường')], [1, tr('Trên')], [2, tr('Phía ngoài')], [3, 'JIS'], [4, tr('Dưới')]]), sel(tr('Theo chiều ngang'), 'just', [[0, tr('Chính giữa', 'kiểu')], [1, tr('Sát đường gióng 1')], [2, tr('Sát đường gióng 2')], ...(s.just > 2 ? [[s.just, tr`Trên đường gióng ${s.just - 2}`] as [number, string]] : [])]), num(tr('Khoảng hở với đường'), 'gap', { v: Math.abs(s.gap), min: 0, put: n => ({ gap: s.gap < 0 ? -n : n }) })),
        set(tr('Hướng chữ', 'kiểu'), radio('tih', tr('Nằm ngang'), !!s.tih && !!s.toh, () => put({ tih: 1, toh: 1 })), radio('tih', tr('Theo đường kích thước'), !s.tih && !s.toh, () => put({ tih: 0, toh: 0 })), radio('tih', tr('Theo ISO: ngoài nằm ngang'), !s.tih && !!s.toh, () => put({ tih: 0, toh: 1 })))]],
      [tr('Xếp chỗ'), () => [
        set(tr('Khi không đủ chỗ giữa hai đường gióng, đưa ra ngoài trước'), ...([[3, tr('Chữ hoặc mũi tên, cái nào hợp hơn')], [1, tr('Mũi tên', 'kiểu')], [2, tr('Chữ')], [0, tr('Cả chữ và mũi tên')]] as [number, string][]).map(([v, l]) => radio('fit', l, !s.tix && s.atfit === v, () => put({ atfit: v, tix: 0 }, true))), radio('fit', tr('Luôn giữ chữ ở giữa'), !!s.tix, () => put({ tix: 1 }, true)), flag(tr('Bỏ mũi tên nếu không đủ chỗ'), 'soxd', false, !s.tix)),
        set(tr('Tỷ lệ'), num(tr('Tỷ lệ chung'), 'scale', { min: 1e-9, v: s.scale || 1 }), el('p', { className: 'hint' }, tr('Nhân mọi cỡ chữ, mũi tên và khoảng hở; không đổi số đo. Bản in 1:50 thì đặt 50.'))),
        set(tr('Tinh chỉnh'), flag(tr('Vẽ đường kích thước giữa hai đường gióng'), 'tofl'))]],
      [tr('Đơn vị chính'), () => { const [a, b] = parts(s.post, '<>'); return [
        set(tr('Số đo dài'), sel(tr('Kiểu số'), 'lunit', UNITS, true), decs(tr('Độ chính xác'), 'dec', s.lunit), sel(tr('Dấu thập phân'), 'dsep', [[46, tr('Dấu chấm')], [44, tr('Dấu phẩy')], [32, tr('Dấu cách')], ...([46, 44, 32].includes(s.dsep) ? [] : [[s.dsep, String.fromCharCode(s.dsep)] as [number, string]])]), num(tr('Làm tròn tới'), 'rnd'), text(tr('Chữ phía trước'), a, v => put({ post: join(v, parts(s.post, '<>')[1], '<>') })), text(tr('Chữ phía sau'), b, v => put({ post: join(parts(s.post, '<>')[0], v, '<>') })), num(tr('Hệ số nhân số đo'), 'lfac', { min: 1e-12, v: Math.abs(s.lfac), put: n => ({ lfac: s.lfac < 0 ? -n : n }) })),
        zeros('zin', s.lunit === 3 || s.lunit === 4), set(tr('Số đo góc'), sel(tr('Kiểu số'), 'aunit', [[0, tr('Độ thập phân')], [1, tr('Độ phút giây')], [2, 'Grad'], [3, 'Radian']], true), sel(tr('Độ chính xác'), 'adec', [...(s.adec < 0 ? [[-1, tr('Như số đo dài')] as [number, string]] : []), ...Array.from({ length: 9 }, (_, i): [number, string] => [i, s.aunit === 1 ? ['0°', '0°00\'', '0°00\'', '0°00\'00"', '0°00\'00"'][i] ?? `0°00'00.${'0'.repeat(i - 4)}"` : i ? `0.${'0'.repeat(i)}` : '0'])]), check(tr('Bỏ số 0 ở đầu'), !!(s.azin & 1), v => put({ azin: (s.azin & ~1) | +v })), check(tr('Bỏ số 0 ở cuối'), !!(s.azin & 2), v => put({ azin: (s.azin & ~2) | (v ? 2 : 0) })))]; }],
      [tr('Đơn vị phụ'), () => { const [a, b] = parts(s.apost, '[]'), on = !!s.alt; return [set(tr('Đơn vị phụ'), flag(tr('Hiện đơn vị phụ'), 'alt', true), ...(on ? [sel(tr('Kiểu số'), 'altu', [[1, tr('Khoa học')], [2, tr('Thập phân')], [3, tr('Kỹ thuật (feet)')], [6, tr('Kiến trúc (feet)')], [7, tr('Phân số')], [8, tr('Theo Windows')], ...(s.altu === 4 || s.altu === 5 ? [[s.altu, s.altu === 4 ? tr('Kiến trúc (feet)') : tr('Phân số')] as [number, string]] : [])], true), decs(tr('Độ chính xác'), 'altd', [4, 5, 6, 7].includes(s.altu) ? 4 : 2), num(tr('Hệ số nhân'), 'altf'), num(tr('Làm tròn tới'), 'altrnd'), text(tr('Chữ phía trước'), a, v => put({ apost: join(v, parts(s.apost, '[]')[1], '[]') })), text(tr('Chữ phía sau'), b, v => put({ apost: join(parts(s.apost, '[]')[0], v, '[]') }))] : [])), ...(on ? [zeros('altz', [3, 4, 6].includes(s.altu))] : [])]; }],
      [tr('Dung sai'), () => { const no = method === 'none' || method === 'basic'; return [set(tr('Dung sai'), lab(tr('Cách ghi'), pickOne(tr('Cách ghi'), [['none', tr('Không ghi')], ['sym', tr('Đối xứng')], ['dev', tr('Sai lệch trên, dưới')], ['lim', tr('Kích thước giới hạn')], ['basic', tr('Kích thước lý thuyết (đóng khung)')]], method, v => { method = v; put({ tol: v === 'sym' || v === 'dev' ? 1 : 0, lim: v === 'lim' ? 1 : 0, gap: v === 'basic' ? -Math.abs(s.gap) || -unit / 4 : Math.abs(s.gap), ...(v === 'sym' && { tm: s.tp }) }, true); })), ...(no ? [] : [decs(tr('Độ chính xác'), 'tdec', s.lunit), num(tr('Sai lệch trên'), 'tp', { put: n => (method === 'sym' ? { tp: n, tm: n } : { tp: n }) }), num(tr('Sai lệch dưới'), 'tm', { off: method === 'sym' }), num(tr('Tỷ lệ chữ dung sai'), 'tfac'), sel(tr('Vị trí theo chiều đứng'), 'tolj', [[0, tr('Dưới')], [1, tr('Giữa')], [2, tr('Trên')]])])), ...(no ? [] : [zeros('tzin', s.lunit === 3 || s.lunit === 4)])]; }],
    ];
    const heads = tabs.map(([l], i) => el('button', { type: 'button', role: 'tab', onclick: () => { tab = i; draw(); } }, l));
    function draw() { lastTab = tab; const at = document.activeElement, k = body.contains(at) ? [...body.querySelectorAll('input, select, button')].indexOf(at!) : -1; heads.forEach((b, i) => { b.ariaSelected = String(i === tab); b.tabIndex = i === tab ? 0 : -1; }); body.replaceChildren(...tabs[tab][1]()); if (k >= 0) ([...body.querySelectorAll('input, select, button')][k] as HTMLElement | undefined)?.focus(); show(); }
    const strip = el('div', { className: 'opt-tabs', role: 'tablist', onkeydown: e => { const k = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (k) { tab = (tab + k + tabs.length) % tabs.length; draw(); heads[tab].focus(); } } }, ...heads);
    const d = el('dialog', { className: 'dimedit' }, el('h2', {}, title), strip, el('div', { className: 'dim-body' }, body, pv), el('div', { className: 'acts' }, btn(tr('Hủy'), () => d.close()), btn('OK', () => { (document.activeElement as HTMLElement | null)?.blur(); out = s; d.close(); }, true)));
    d.onclose = () => { d.remove(); res(out); }; document.body.append(d); draw(); d.showModal();
  });
}
let lastTab = 0;

export function dimStyleDialog(h: Runner, changed: () => void) {
  if (document.querySelector('dialog.dimstyle')) return;
  const doc = h.doc, OVER = '\u0000'; let at = doc.dimCur().name, onlyUsed = false;
  const list = el('select', { size: 14, ariaLabel: tr('Các kiểu kích thước') }), msg = el('p', { className: 'hint', ariaLive: 'polite' }), cur = el('strong'), pv = el('canvas', { width: 380, height: 300, ariaLabel: tr('Xem trước') }), note = el('p', { className: 'hint' }), of = el('span');
  const say = (s = '', bad = false) => { msg.textContent = s; msg.classList.toggle('warn', bad); }, over = () => Object.keys(doc.dimOver).length > 0;
  const used = () => new Set(everyEnt(doc).flatMap(e => (e.type === 'dim' && e.ds ? [parentName(e.ds.name)] : [])));
  const pick = () => (at === OVER ? { ...doc.dimCur(), ...doc.dimOver } : doc.findDim(at) ?? doc.dimCur()), label = (s: DimStyle) => { const k = childOf(s.name); return k === null ? s.name : KINDS.find(x => x[0] === k)?.[1] ?? s.name; };
  function draw() {
    const u = onlyUsed ? used() : null, tops = doc.dimStyles.filter(s => childOf(s.name) === null && (!u || u.has(s.name) || s === doc.dimCur())).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (at === OVER ? !over() : !doc.findDim(at)) at = doc.dimCur().name;
    list.replaceChildren(...tops.flatMap(s => [el('option', { value: s.name }, s.name), ...(s === doc.dimCur() && over() ? [el('option', { value: OVER }, '\u2003' + tr('<giá trị đặt riêng>'))] : []), ...doc.dimStyles.filter(c => childOf(c.name) !== null && parentName(c.name) === s.name).map(c => el('option', { value: c.name }, '\u2003' + label(c)))])); list.value = at;
    cur.textContent = doc.dimCur().name; const s = pick(), kid = at === OVER ? null : childOf(s.name), base = kid === null ? null : doc.findDim(parentName(s.name));
    of.textContent = at === OVER ? tr`Xem trước: ${doc.dimCur().name} với giá trị đặt riêng` : kid === null ? tr`Xem trước: ${s.name}` : tr`Xem trước: ${parentName(s.name)}, ${label(s)}`;
    const ch = at === OVER ? diff(s, doc.dimCur()) : base ? diff(s, base) : diff(s, doc.dimCur()), ref = base?.name ?? doc.dimCur().name;
    note.textContent = at === doc.dimCur().name ? tr`Đang là kiểu hiện hành. Cỡ chữ ${n4(textH(s))}, tỷ lệ ${n4(s.scale || 1)}.` : ch.length ? tr`${ref} + ${ch.slice(0, 8).map(v => `${v.label} = ${showVar(s, v)}`).join(', ')}${ch.length > 8 ? '...' : ''}` : tr`Giống ${ref}.`;
    preview(pv, k => (kid === null && at !== OVER && doc.findDim(`${s.name}$${CHILD[k]}`)) || s, s.st?.h || s.txt, kid);
  }
  const top = () => { const s = pick(); return doc.findDim(parentName(s.name))!; }, free = (n: string) => !badName(n) && !/\$/.test(n) && !doc.dimStyles.some(s => same(s.name, n));
  const put = (l: DimStyle[], from: [DimStyle, DimStyle][] = []) => { const n = setDimStyles(doc, l, new Map(from)); changed(); return n; };
  const make = async () => {
    let from = pick(), kind = '-1'; const nameOf = (v: string) => (v === OVER ? tr('<giá trị đặt riêng>') : v), opts: [string, string][] = [...list.options].map(o => [o.value, childOf(o.value) !== null ? `${parentName(o.value)}: ${o.text.trim()}` : nameOf(o.value)]);
    const n = await askName(tr('Kiểu kích thước mới'), freeName(at === OVER ? doc.dimCur().name : top().name, x => !!doc.findDim(x)), x => +kind >= 0 || free(x), [
      el('label', {}, tr('Bắt đầu từ'), pickOne(tr('Bắt đầu từ'), opts, at, v => { from = v === OVER ? { ...doc.dimCur(), ...doc.dimOver } : doc.findDim(v)!; })), el('label', {}, tr('Dùng cho'), pickOne(tr('Dùng cho'), [['-1', tr('Mọi kích thước')], ...KINDS.map(([k, l]): [string, string] => [String(k), l])], kind, v => { kind = v; const i = document.querySelector<HTMLInputElement>('dialog.askname input'); if (i) i.disabled = +v >= 0; }))]);
    if (n === null) return; const name = +kind >= 0 ? `${parentName(from.name)}$${kind}` : n, old = doc.findDim(name);
    const s = await editStyle(doc, tr`Kiểu kích thước mới: ${+kind >= 0 ? `${parentName(from.name)}, ${KINDS.find(k => k[0] === +kind)![1]}` : name}`, { ...from, name }); if (!s) return;
    put(old ? doc.dimStyles.map(x => (x === old ? s : x)) : [...doc.dimStyles, s], old ? [[s, old]] : []); at = name; say(tr`Đã tạo kiểu ${label(s)}.`); draw();
  };
  const modify = async () => {
    if (at === OVER) return override(); const o = pick(), s = await editStyle(doc, tr`Sửa kiểu kích thước: ${childOf(o.name) === null ? o.name : `${parentName(o.name)}, ${label(o)}`}`, o); if (!s || !diff(s, o).length) return;
    if (o === doc.dimCur()) doc.dimOver = {}; const n = put(doc.dimStyles.map(x => (x === o ? s : x)), [[s, o]]); say(tr`Đã sửa kiểu, ${n} kích thước đổi theo.`); draw();
  };
  const override = async () => {
    const o = doc.dimCur(), s = await editStyle(doc, tr`Giá trị đặt riêng cho kiểu hiện hành: ${o.name}`, { ...o, ...doc.dimOver }); if (!s) return;
    doc.dimOver = Object.fromEntries(diff(s, o).map(v => [v.k, s[v.k]])) as DimOver; at = over() ? OVER : o.name; changed(); say(over() ? tr('Áp dụng cho các kích thước vẽ từ bây giờ, kích thước đã vẽ giữ nguyên.') : ''); draw();
  };
  const rename = async () => {
    if (at === OVER) return; const o = pick(); if (childOf(o.name) !== null) { say(tr('Kiểu con mang tên của kiểu cha, không đổi tên riêng được.'), true); return; } if (o.name === 'Standard') { say(tr('Không đổi tên hoặc xóa được kiểu Standard.'), true); return; }
    const n = await askName(tr('Đổi tên kiểu'), o.name, x => same(x, o.name) || free(x)); if (!n || n === o.name) return; const was = doc.dimCur() === o, map: [DimStyle, DimStyle][] = doc.dimStyles.filter(s => parentName(s.name) === o.name).map(s => [{ ...s, name: n + s.name.slice(o.name.length) }, s]);
    put(doc.dimStyles.map(s => map.find(m => m[1] === s)?.[0] ?? s), map); if (was) doc.dimStyle = n; at = n; changed(); say(); draw();
  };
  const drop = async () => {
    if (at === OVER) { doc.dimOver = {}; changed(); draw(); return; } const o = pick(), kid = childOf(o.name) !== null; if (o.name === 'Standard') { say(tr('Không đổi tên hoặc xóa được kiểu Standard.'), true); return; }
    if (!kid && (o === doc.dimCur() || used().has(o.name))) { say(tr('Không xóa được kiểu hiện hành hoặc kiểu đang được dùng.'), true); return; }
    if ((await ask(tr('Xóa kiểu kích thước'), kid ? tr`Xóa kiểu con ${label(o)} của ${parentName(o.name)}? Kích thước đang dùng nó sẽ theo kiểu cha.` : tr`Xóa kiểu ${o.name}?`, [['', tr('Hủy')], ['y', tr('Xóa', 'kiểu')]])) !== 'y') return;
    put(doc.dimStyles.filter(s => (kid ? s !== o : parentName(s.name) !== o.name))); at = kid ? parentName(o.name) : doc.dimCur().name; say(); draw();
  };
  const current = () => { if (at === OVER) return; setCurDim(doc, top().name); changed(); say(); draw(); };
  const saveOver = () => { if (!over()) return; const o = doc.dimCur(), s = { ...o, ...doc.dimOver }; doc.dimOver = {}; const n = put(doc.dimStyles.map(x => (x === o ? s : x)), [[s, o]]); at = s.name; say(tr`Đã sửa kiểu, ${n} kích thước đổi theo.`); draw(); };
  const compare = () => {
    const names = doc.dimStyles.map((s): [string, string] => [s.name, childOf(s.name) === null ? s.name : `${parentName(s.name)}: ${label(s)}`]); let a = at === OVER ? doc.dimCur().name : at, b = doc.dimCur().name; const body = el('tbody'), info = el('p', { className: 'hint' });
    const fill = () => { const x = doc.findDim(a)!, y = doc.findDim(b)!, one = a === b, rows = one ? VARS : diff(x, y); info.textContent = one ? tr('Mọi giá trị của kiểu này:') : rows.length ? tr`${rows.length} giá trị khác nhau:` : tr('Hai kiểu giống nhau.'); body.replaceChildren(...rows.map(v => el('tr', {}, el('td', {}, v.label), el('td', {}, v.v), el('td', {}, showVar(x, v)), one ? null : el('td', {}, showVar(y, v))))); };
    const d = el('dialog', { className: 'dimcmp' }, el('h2', {}, tr('So sánh kiểu kích thước')), el('div', { className: 'cmp' }, el('label', {}, tr('So sánh'), pickOne(tr('So sánh'), names, a, v => { a = v; fill(); })), el('label', {}, tr('với'), pickOne(tr('với'), names, b, v => { b = v; fill(); }))), info, el('div', { className: 'cmp-list' }, el('table', {}, body)), el('div', { className: 'acts' }, btn(tr('Đóng'), () => d.close(), true)));
    d.onclose = () => d.remove(); document.body.append(d); fill(); d.showModal();
  };
  list.onchange = () => { at = list.value; say(); draw(); }; list.ondblclick = () => current(); list.onkeydown = e => { if (e.key === 'F2') void rename(); else if (e.key === 'Delete') void drop(); else if (e.key === 'Enter') void modify(); };
  const d = el('dialog', { className: 'dimstyle' }, el('h2', {}, tr('Quản lý kiểu kích thước')), el('p', { className: 'hint' }, tr('Kiểu kích thước hiện hành: '), cur),
    el('div', { className: 'style-body three' }, el('div', { className: 'style-list' }, list, pickOne(tr('Lọc'), [['a', tr('Mọi kiểu')], ['u', tr('Kiểu đang dùng')]], 'a', v => { onlyUsed = v === 'u'; draw(); })), el('div', { className: 'dim-view' }, of, pv, note),
      el('div', { className: 'style-list' }, btn(tr('Đặt hiện hành'), current), btn(tr('Mới...'), () => void make()), btn(tr('Sửa...'), () => void modify()), btn(tr('Đặt riêng...'), () => void override()), btn(tr('So sánh...'), compare), el('hr'), btn(tr('Đổi tên...'), () => void rename()), btn(tr('Xóa', 'kiểu'), () => void drop()), btn(tr('Lưu giá trị riêng vào kiểu'), saveOver))), msg,
    el('div', { className: 'acts' }, btn(tr('Đóng'), () => d.close(), true)));
  d.onclose = () => { d.remove(); changed(); }; document.body.append(d); draw(); d.showModal(); list.focus();
}
/** Ô chọn kiểu chữ và kiểu kích thước hiện hành trên dải lệnh. */
export function styleBar(h: Runner, box: HTMLElement, changed: () => void) {
  const d = h.doc, cur = d.dimCur(), o = Object.keys(d.dimOver).length, es = h.active ? [] : [...h.sel].map(i => d.get(i));
  // Như AutoCAD: đang chọn chữ hay kích thước thì ô này nói về chúng, chọn kiểu khác là đổi chúng
  const texts = es.filter(e => e?.type === 'text') as (Entity & TextS)[], dims = es.filter(e => e?.type === 'dim') as (Entity & DimS)[], ids = (l: Entity[]) => l.map(e => e.id), one = (l: string[]) => (l.every(x => x === l[0]) ? l[0] : ''), many: [string, string][] = [['', tr('Nhiều giá trị')]];
  const ts = texts.length ? one(texts.map(e => e.st?.name ?? 'Standard')) : d.textStyle.name, ds = dims.length ? one(dims.map(e => parentName(e.ds?.name ?? 'Standard'))) : cur.name;
  box.replaceChildren(el('label', {}, el('span', {}, tr('Chữ')), pickOne(tr('Kiểu chữ hiện hành'), [...(ts ? [] : many), ...d.styles.map((s): [string, string] => [s.name, s.name])], ts, v => { const s = d.styles.find(s => s.name === v); if (texts.length) { if (s) h.log(tr`Đã đổi kiểu chữ của ${useText(d, ids(texts), s)} đối tượng sang ${s.name}.`); } else d.textStyle = s ?? STANDARD; changed(); })),
    el('label', {}, el('span', {}, tr('K.thước')), pickOne(tr('Kiểu kích thước hiện hành'), [...(ds ? [] : many), ...d.dimStyles.filter(s => childOf(s.name) === null).map((s): [string, string] => [s.name, s === cur && o ? `${s.name} *` : s.name])], ds, v => { if (dims.length) { if (v) h.log(tr`Đã đổi ${useDim(d, ids(dims), v)} kích thước sang kiểu ${v}.`); } else setCurDim(d, v); changed(); })),
    el('label', {}, el('span', {}, tr('Layer KT')), pickOne(tr('Layer mặc định của kích thước (DIMLAYER)'), [['', tr('Theo layer hiện hành')], ...d.layers.map((l): [string, string] => [l.name, l.name])], d.layerFor.dim, v => { d.setLayerFor('dim', v); changed(); })));
}
