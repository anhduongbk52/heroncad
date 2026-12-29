/** Hộp thoại bảng và kiểu bảng: lưới ô nhập, gộp ô, định dạng, công thức, dán được từ Excel. */
import { tr } from '../core/lang';
import type { Color, Entity, InsertS, Shape } from '../core/entities';
import { colName, fldOf, toFormula } from '../core/field';
import { framesIn } from '../core/frame';
import { Al9, Cell, Edge, RowStyle, Side, Tab, TabStyle, blank, calcTab, covers, fromData, isTab, kindOf, lookOf, merge, resize, restyleTabs, stdStyle, stylesIn, tabOf, tsv, typed, unmerge, whole } from '../core/table';
import type { Runner } from '../core/runner';
import { cssColor } from '../core/color';
import { colorButton } from './panels';
import { fieldDialog } from './field';
import { el } from './dom';

const MAX = { r: 500, c: 60 };
const n4 = (v: number) => String(Number(v.toFixed(4)));
const read = (s: string) => parseFloat(s.replace(',', '.'));
const ALIGN: [Al9, string][] = [[1, tr('Trên trái')], [2, tr('Trên giữa')], [3, tr('Trên phải')], [4, tr('Giữa trái')], [5, tr('Chính giữa')], [6, tr('Giữa phải')], [7, tr('Dưới trái')], [8, tr('Dưới giữa')], [9, tr('Dưới phải')]];
const select = (label: string, opts: [string, string][], v: string, on: (v: string) => void) => { const s = el('select', { title: label, ariaLabel: label, onchange: () => on(s.value) }, ...opts.map(([k, l]) => el('option', { value: k }, l))); s.value = v; return s; };
type At = [number, number];
const bright = (c: Color) => { const [r, g, b] = (cssColor(c).match(/[0-9a-f]{2}/gi) ?? []).map(x => parseInt(x, 16)); return r * 0.3 + g * 0.59 + b * 0.11 > 130; };

export function tableDialog(h: Runner, run: (t: Tab, edit?: number) => void) {
  if (document.querySelector('dialog.table')) return;
  const doc = h.doc, sel = h.sel.size === 1 ? (doc.get([...h.sel][0]) as (Entity & InsertS) | undefined) : undefined, was = tabOf(sel as Shape | undefined), k = framesIn(doc)[0]?.f.k ?? 1;
  const bom = () => { const z = Number((2.5 * k).toFixed(4)), t = fromData({ title: tr('BẢNG KÊ VẬT LIỆU'), h: z, cols: ([1, 0, 0, 1, 1, 2, 0] as const).map(al => ({ w: null, al })), rows: [[tr('STT'), tr('Tên chi tiết'), tr('Quy cách'), tr('Vật liệu'), tr('SL'), tr('Khối lượng (kg)'), tr('Ghi chú')], ...[1, 2, 3].map(i => Array.from({ length: 7 }, (_, j) => (j ? '' : String(i))))] }, doc.textStyle.name === 'Standard' ? undefined : doc.textStyle); return { ...t, cols: [12, 40, 30, 25, 12, 28, 28].map((w, j) => Math.max(w * k, t.cols[j])) }; };
  let t: Tab = was ?? bom(), at: At = [Math.min(1, t.rows.length - 1), 0], to: At = at, dragging = false;
  const undo: Tab[] = [];
  const env = doc.env(), grid = el('table'), msg = el('p', { className: 'hint' }), tools = el('div', { className: 'table-tools' }), tools2 = el('div', { className: 'table-tools' }), name = el('output', { className: 'num' });
  const box = (i: number, j: number) => grid.querySelector<HTMLTextAreaElement>(`[data-at="${i},${j}"]`);
  const range = () => whole(t, at, to), each = (f: (c: Cell, i: number, j: number) => Cell): Tab => { const [a, b] = range(), cov = covers(t); return { ...t, cells: t.cells.map((r, i) => r.map((c, j) => (i < a[0] || i > b[0] || j < a[1] || j > b[1] || cov.has(`${i},${j}`) ? c : f(c, i, j)))) }; };
  const set = (n: Tab, move?: At) => { if (n === t) return; undo.push(t); if (undo.length > 100) undo.shift(); t = calcTab(n, env); at = to = clampAt(move ?? at); draw(); };
  const clampAt = ([i, j]: At): At => { const p: At = [Math.max(0, Math.min(t.rows.length - 1, i)), Math.max(0, Math.min(t.cols.length - 1, j))]; return covers(t).get(p.join()) ?? p; };
  const focus = (p: At) => { at = to = clampAt(p); box(...at)?.focus(); mark(); };
  const shown = (c: Cell) => { const f = fldOf(c); return f ? toFormula(f.t) ?? c.s : c.s; };
  /** Ghi chữ đang gõ vào ô. */
  const store = (i: number, j: number) => { const b = box(i, j); if (!b) return; const v = b.value, c = t.cells[i][j], n = typed(c, v.replace(/[ \t]+$/gm, '')); if (n !== c) { undo.push(t); t = calcTab(setCellFull(i, j, n), env); return true; } };
  /** Ghi chữ còn đang gõ dở trước khi làm việc khác. */
  const flush = () => grid.querySelectorAll<HTMLTextAreaElement>('textarea[data-v]').forEach(b => { delete b.dataset.v; const [i, j] = b.dataset.at!.split(',').map(Number); if (store(i, j)) refresh(); });
  const setCellFull = (i: number, j: number, c: Cell): Tab => ({ ...t, cells: t.cells.map((r, a) => (a === i ? r.map((x, b) => (b === j ? c : x)) : r)) });
  const paint = (b: HTMLTextAreaElement, i: number, j: number) => { const L = lookOf(t, i, j), c = t.cells[i][j]; b.style.cssText = `text-align:${['left', 'center', 'right'][(L.al - 1) % 3]};${L.bg !== null && L.bg !== 0 ? `background:${cssColor(L.bg)};` : ''}${L.color && L.color !== 256 ? `color:${cssColor(L.color)};` : L.bg ? `color:${bright(L.bg) ? '#111' : '#eee'};` : ''}`; b.title = c.blk ? tr`Khối ${c.blk.def.name}` : fldOf(c) ? toFormula(c.fld!.t) ?? c.fld!.t : ''; b.classList.toggle('fld', !!fldOf(c)); };
  /** Hiện lại mọi ô không đang gõ, sau khi công thức được tính. */
  const refresh = () => { grid.querySelectorAll<HTMLTextAreaElement>('textarea').forEach(b => { if (b === document.activeElement) return; const [i, j] = b.dataset.at!.split(',').map(Number); b.value = t.cells[i][j].blk ? `[${t.cells[i][j].blk!.def.name}]` : t.cells[i][j].s; paint(b, i, j); }); };
  function mark() {
    const [a, b] = range();
    grid.querySelectorAll<HTMLElement>('td').forEach(d => { const [i, j] = d.dataset.cell!.split(',').map(Number); d.classList.toggle('on', i >= a[0] && i <= b[0] && j >= a[1] && j <= b[1]); });
    name.value = colName(a[1]) + (a[0] + 1) + (a.join() === b.join() ? '' : `:${colName(b[1])}${b[0] + 1}`); format();
  }
  function draw() {
    const cov = covers(t);
    grid.replaceChildren(
      el('thead', {}, el('tr', {}, el('th', {}, ''), ...t.cols.map((w, j) => { const i = el('input', { value: n4(w), title: tr('Bề rộng cột'), ariaLabel: tr`Bề rộng cột ${j + 1}`, onchange: () => { const v = read(i.value); if (v > 0) set({ ...t, cols: t.cols.map((x, k) => (k === j ? v : x)) }); else i.value = n4(w); } }); return el('th', {}, el('div', {}, colName(j), i)); }))),
      el('tbody', {}, ...t.rows.map((_, i) => el('tr', { className: kindOf(t, i) }, el('th', {}, String(i + 1)), ...t.cells[i].map((c, j) => {
        if (cov.has(`${i},${j}`)) return null;
        const b = el('textarea', { value: c.blk ? `[${c.blk.def.name}]` : c.s, rows: c.s.split('\n').length, spellcheck: false, readOnly: !!c.blk, ariaLabel: tr`Ô ${colName(j)}${i + 1}`,
          oninput: () => { b.rows = b.value.split('\n').length; b.dataset.v = '1'; },
          onfocus: () => { if (!c.blk) b.value = shown(t.cells[i][j]); },
          onblur: () => { flush(); if (b.isConnected) { b.value = t.cells[i][j].blk ? b.value : t.cells[i][j].s; } },
          onkeydown: e => {
            const go = (p: At) => { e.preventDefault(); b.blur(); focus(p); };
            if (e.key === 'Enter' && !e.altKey && !e.shiftKey) { if (i + (t.cells[i][j].span?.[0] ?? 1) >= t.rows.length && t.rows.length < MAX.r) { e.preventDefault(); b.blur(); set(resize(t, true, t.rows.length, 1)); focus([t.rows.length - 1, j]); } else go([i + (t.cells[i][j].span?.[0] ?? 1), j]); }
            else if (e.key === 'Enter' && e.altKey) { e.preventDefault(); b.setRangeText('\n', b.selectionStart, b.selectionEnd, 'end'); b.dispatchEvent(new Event('input')); }
            else if (e.key === 'ArrowDown' && b.selectionEnd === b.value.length) go([i + (t.cells[i][j].span?.[0] ?? 1), j]); else if (e.key === 'ArrowUp' && !b.selectionStart) go([i - 1, j]);
            else if (e.key === 'Delete' && at.join() !== to.join()) { e.preventDefault(); set(each(c => { const { fld, mt, num, blk, ...o } = c; return { ...o, s: '' }; }), at); }
            else if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && !b.dataset.v && undo.length) { e.preventDefault(); t = undo.pop()!; at = to = clampAt(at); draw(); focus(at); }
          },
          onpaste: e => {
            const s = e.clipboardData?.getData('text/plain') ?? '';
            if (!/\t/.test(s) && !/\n./.test(s.trim())) return;
            e.preventDefault(); delete b.dataset.v;
            const rows = tsv(s); let n = t; const R = Math.min(MAX.r, i + rows.length), C = Math.min(MAX.c, j + Math.max(...rows.map(x => x.length)));
            if (R > n.rows.length) n = resize(n, true, n.rows.length, R - n.rows.length); if (C > n.cols.length) n = resize(n, false, n.cols.length, C - n.cols.length);
            const hid = covers(n);
            n = { ...n, cells: n.cells.map((r, a) => r.map((c, q) => { const v = rows[a - i]?.[q - j]; return v === undefined || hid.has(`${a},${q}`) ? c : typed(c, v); })) };
            set(n, [i, j]); focus([i, j]); msg.textContent = tr`Đã dán ${rows.length} hàng.`;
          } });
        b.dataset.at = `${i},${j}`; paint(b, i, j);
        const d = el('td', { colSpan: c.span?.[1] ?? 1, rowSpan: c.span?.[0] ?? 1,
          onmousedown: e => { if (e.button) return; flush(); if (e.shiftKey) { e.preventDefault(); to = [i, j]; mark(); return; } at = to = [i, j]; dragging = true; mark(); },
          onmouseenter: e => { if (dragging && e.buttons & 1) { if (to.join() !== `${i},${j}`) { to = [i, j]; getSelection()?.removeAllRanges(); mark(); } } } }, b);
        d.dataset.cell = `${i},${j}`; return d;
      })))));
    mark();
  }
  const btn = (l: string, f: () => void, title = '') => el('button', { type: 'button', title, onclick: () => { flush(); f(); box(...at)?.focus(); mark(); } }, l);
  const menu = (l: string, opts: [string, string][], f: (v: string) => void) => { const s = select(l, [['', l], ...opts], '', v => { s.value = ''; if (v) { flush(); f(v); box(...at)?.focus(); } }); return s; };
  const mergeBy = (v: string) => { const [a, b] = range(); let n = t; if (v === 'all') n = merge(t, a, b); else if (v === 'row') for (let i = a[0]; i <= b[0]; i++) n = merge(n, [i, a[1]], [i, b[1]]); else if (v === 'col') for (let j = a[1]; j <= b[1]; j++) n = merge(n, [a[0], j], [b[0], j]); else n = unmerge(t, a, b); set(n, a); };
  const border = (v: string) => { const [a, b] = range(), e: Edge = v === 'none' ? { off: true } : {}; set({ ...t, cells: t.cells.map((r, i) => r.map((c, j) => { if (i < a[0] || i > b[0] || j < a[1] || j > b[1]) return c; const nr = c.span?.[0] ?? 1, nc = c.span?.[1] ?? 1, out: Record<Side, boolean> = { t: i === a[0], l: j === a[1], b: i + nr - 1 >= b[0], r: j + nc - 1 >= b[1] }, bd = { ...c.bd }; for (const s of ['t', 'r', 'b', 'l'] as Side[]) if (v === 'all' || v === 'none' || (v === 'out' && out[s]) || (v === 'in' && !out[s])) bd[s] = { ...e }; return { ...c, bd }; })) }); };
  /** Công thức trên vùng: vùng nhiều ô thì đặt vào ô ngay dưới hoặc bên phải, một ô thì lấy dãy số liền phía trên. */
  const quick = (fn: string) => {
    const [a, b] = range(); let p: At = a, r: [At, At];
    if (a.join() !== b.join()) { r = [a, b]; p = a[0] < b[0] || a[1] === b[1] ? [b[0] + 1, a[1]] : [a[0], b[1] + 1]; if (p[0] >= t.rows.length) t = resize(t, true, t.rows.length, 1); if (p[1] >= t.cols.length) t = resize(t, false, t.cols.length, 1); p = clampAt(p); }
    else { let i = a[0] - 1; while (i >= 0 && kindOf(t, i) === 'data') i--; if (i + 1 >= a[0]) { msg.textContent = tr('Hãy chọn các ô cần tính, hoặc đứng ở ô dưới dãy số.'); return; } r = [[i + 1, a[1]], [a[0] - 1, a[1]]]; }
    const ref = (q: At) => colName(q[1]) + (q[0] + 1); set(setCellFull(p[0], p[1], typed(t.cells[p[0]][p[1]], `=${fn}(${ref(r[0])}:${ref(r[1])})`)), p);
  };
  const addField = () => { const c = t.cells[at[0]][at[1]], p = at; fieldDialog(h, { t: fldOf(c)?.t, env: { ...env, cell: (i, j) => { const x = t.cells[i]?.[j]; return x ? { n: read(x.s) || null, s: x.s } : null; } }, host: d, cell: true }, (f, v) => { const { num, mt, blk, ...o } = c; set(setCellFull(p[0], p[1], { ...o, s: v, fld: { t: f, v } }), p); }); };
  function format() {
    const L = lookOf(t, at[0], at[1]), c = t.cells[at[0]][at[1]];
    const hi = el('input', { value: n4(L.h), className: 'num', title: tr('Chiều cao chữ'), ariaLabel: tr('Chiều cao chữ'), onchange: () => { const v = read(hi.value); if (v > 0) set(each(c => ({ ...c, h: v }))); else hi.value = n4(L.h); } });
    const row = el('input', { value: n4(t.rows[at[0]]), className: 'num', title: tr('Chiều cao hàng'), ariaLabel: tr('Chiều cao hàng'), onchange: () => { const v = read(row.value), [a, b] = range(); if (v > 0) set({ ...t, rows: t.rows.map((x, i) => (i >= a[0] && i <= b[0] ? v : x)) }); } });
    tools2.replaceChildren(name, select(tr('Căn chữ'), ALIGN.map(([v, l]) => [String(v), l]), String(L.al), v => set(each(c => ({ ...c, al: +v as Al9 })))), el('label', {}, tr('Cỡ chữ'), hi), el('label', {}, tr('Hàng cao'), row),
      select(tr('Hướng chữ'), [['0', tr('Chữ ngang')], ['90', tr('Chữ đứng')]], Math.abs(Math.sin(c.rot ?? 0)) > 0.5 ? '90' : '0', v => set(each(({ rot, ...c }) => (v === '90' ? { ...c, rot: Math.PI / 2 } : c)))),
      el('span', { className: 'sws' }, tr('Chữ'), colorButton(L.color || undefined, tr('Màu chữ'), true, v => set(each(({ color, ...c }) => (v === undefined ? c : { ...c, color: v }))))), el('span', { className: 'sws' }, tr('Nền'), colorButton(L.bg ?? undefined, tr('Màu nền'), true, v => set(each(({ bg, ...c }) => (v === undefined ? { ...c, bg: null } : { ...c, bg: v }))))),
      btn(tr('Bỏ định dạng riêng'), () => set(each(({ s, fld, num, span, blk }) => ({ s, ...(fld && { fld }), ...(num && { num }), ...(span && { span }), ...(blk && { blk }) })))));
  }
  const styles = () => { const l = stylesIn(doc); return l.some(s => s.name === t.style.name) ? l : [t.style, ...l]; };
  const pickStyle = el('select', { ariaLabel: tr('Kiểu bảng'), onchange: () => { const s = styles().find(s => s.name === pickStyle.value); if (s) set({ ...t, style: s }); } });
  const listStyles = () => { pickStyle.replaceChildren(...styles().map(s => el('option', { value: s.name }, s.name))); pickStyle.value = t.style.name; };
  tools.append(menu(tr('Hàng'), [['up', tr('Chèn hàng phía trên')], ['down', tr('Chèn hàng phía dưới')], ['del', tr('Xóa hàng')]], v => { const [a, b] = range(), n = b[0] - a[0] + 1; if (v === 'del') set(resize(t, true, a[0], -n), a); else if (t.rows.length + n <= MAX.r) set(resize(t, true, v === 'up' ? a[0] : b[0] + 1, n), v === 'up' ? a : [b[0] + 1, a[1]]); }),
    menu(tr('Cột'), [['left', tr('Chèn cột bên trái')], ['right', tr('Chèn cột bên phải')], ['del', tr('Xóa cột')]], v => { const [a, b] = range(), n = b[1] - a[1] + 1; if (v === 'del') set(resize(t, false, a[1], -n), a); else if (t.cols.length + n <= MAX.c) set(resize(t, false, v === 'left' ? a[1] : b[1] + 1, n), v === 'left' ? a : [a[0], b[1] + 1]); }),
    menu(tr('Gộp ô'), [['all', tr('Gộp tất cả')], ['row', tr('Gộp theo hàng')], ['col', tr('Gộp theo cột')], ['un', tr('Bỏ gộp')]], mergeBy), menu(tr('Đường viền'), [['all', tr('Mọi đường')], ['out', tr('Viền ngoài')], ['in', tr('Đường trong')], ['none', tr('Không kẻ')]], border),
    menu(tr('Công thức'), [['Sum', tr('Tổng')], ['Average', tr('Trung bình')], ['Count', tr('Đếm')]], quick), btn(tr('Trường...'), addField));
  const edit = was ? sel!.id : undefined;
  const d = el('dialog', { className: 'table' }, el('h2', {}, was ? tr('Sửa bảng') : tr('Bảng')),
    el('div', { className: 'table-top' }, el('label', {}, tr('Kiểu bảng'), pickStyle), el('button', { type: 'button', onclick: () => tableStyleDialog(h, () => { const s = stylesIn(doc).find(s => s.name === t.style.name); listStyles(); if (s) set({ ...t, style: s }); }) }, tr('Sửa kiểu...')),
      ...(was ? [] : [btn(tr('Bảng trống'), () => { const s = doc.tabStyles.find(s => s.name === doc.tabStyle) ?? doc.tabStyles[0]; set(blank(s, 5, 4, 25 * k), [0, 0]); listStyles(); })])),
    tools, tools2, el('div', { className: 'grid' }, grid), el('p', { className: 'hint' }, tr('Kéo chuột hoặc Shift+bấm để chọn nhiều ô. Gõ = để viết công thức, ví dụ =Sum(C3:C5)*2. Alt+Enter xuống dòng. Dán được vùng ô chép từ Excel.')), msg,
    el('form', { method: 'dialog' }, el('button', { value: '' }, tr('Hủy')), el('button', { type: 'button', className: 'main', onclick: () => { flush(); d.close(); run(t, edit); } }, was ? tr('Cập nhật') : tr('Chọn vị trí...'))));
  const up = () => { dragging = false; }; addEventListener('mouseup', up);
  d.onclose = () => { d.remove(); removeEventListener('mouseup', up); };
  if (sel && isTab(sel as Shape) && Math.abs(Math.abs(sel.sx) - 1) > 1e-9) msg.textContent = tr`Bảng đang được phóng ${n4(Math.abs(sel.sx))} lần; kích thước trong hộp thoại là trước khi phóng.`;
  document.body.append(d); listStyles(); draw(); d.showModal(); focus(at);
}

/** Kiểu bảng (TABLESTYLE): chung, và riêng cho hàng dữ liệu, tiêu đề bảng, đầu cột. */
export function tableStyleDialog(h: Runner, after?: () => void) {
  if (document.querySelector('dialog.tabstyle')) return;
  const doc = h.doc; let all: TabStyle[] = stylesIn(doc), i = Math.max(0, all.findIndex(s => s.name === doc.tabStyle)), current = doc.tabStyle;
  const was = new Map(all.map(s => [s, s.name])), src = new Map<TabStyle, TabStyle>(all.map(s => [s, s])), used = (n: string) => doc.every().some(e => isTab(e) && e.def.tab.style.name === n);
  const list = el('select', { size: 8, ariaLabel: tr('Các kiểu bảng'), onchange: () => { i = list.selectedIndex; draw(); } }), body = el('div', { className: 'style-form' }), msg = el('p', { className: 'hint warn' });
  const put = (p: Partial<TabStyle>) => { const n = { ...all[i], ...p }; src.set(n, src.get(all[i])!); all[i] = n; };
  const num = (v: number, label: string, set: (v: number) => void, zero = false) => { const x = el('input', { value: n4(v), className: 'num', ariaLabel: label, onchange: () => { const n = read(x.value); if (n > 0 || (zero && n === 0)) { set(n); x.value = n4(n); } else x.value = n4(v); } }); return el('label', {}, label, x); };
  const check = (v: boolean, label: string, set: (v: boolean) => void) => { const x = el('input', { type: 'checkbox', checked: v, onchange: () => set(x.checked) }); return el('label', { className: 'check' }, x, label); };
  const col = (c: Color | null | undefined, label: string, set: (c: Color | undefined) => void) => el('span', { className: 'sws' }, label, colorButton(c || undefined, label, true, v => { set(v); draw(); }));
  function draw() {
    const s = all[i]; msg.textContent = '';
    list.replaceChildren(...all.map(x => el('option', {}, x.name + (x.name === current ? ' ✓' : '')))); list.selectedIndex = i;
    const name = el('input', { value: s.name, ariaLabel: tr('Tên kiểu'), onchange: () => { const v = name.value.trim(); if (!v || /[<>/\\":;?*|=,`]/.test(v) || all.some((x, k) => k !== i && x.name.toLowerCase() === v.toLowerCase())) { msg.textContent = tr('Tên trống, có ký tự không dùng được, hoặc đã tồn tại.'); name.value = s.name; return; } if (current === s.name) current = v; put({ name: v }); draw(); } });
    const kind = (k: 'data' | 'title' | 'head', label: string) => {
      const r = s[k], up = (p: Partial<RowStyle>) => put({ [k]: { ...all[i][k], ...p } }), off = !!r.bd?.length && r.bd.every(e => e.off), first = r.bd?.find(e => e.color)?.color;
      return el('fieldset', {}, el('legend', {}, label), num(r.h, tr('Cỡ chữ'), v => up({ h: v })), el('label', {}, tr('Căn chữ'), select(tr('Căn chữ'), ALIGN.map(([v, l]) => [String(v), l]), String(r.al), v => up({ al: +v as Al9 }))),
        el('label', {}, tr('Kiểu chữ', 'bảng'), select(tr('Kiểu chữ', 'bảng'), doc.styles.map(x => [x.name, x.name]), r.st?.name ?? 'Standard', v => up({ st: doc.styles.find(x => x.name === v) }))), col(r.color, tr('Màu chữ'), v => up({ color: v })), col(r.bg, tr('Màu nền'), v => up({ bg: v })),
        check(!off, tr('Kẻ đường'), v => up({ bd: v ? undefined : Array.from({ length: 6 }, () => ({ off: true })) })), col(first, tr('Màu đường kẻ'), v => up({ bd: v === undefined ? undefined : Array.from({ length: 6 }, (_, q) => ({ ...r.bd?.[q], color: v })) })));
    };
    body.replaceChildren(el('fieldset', {}, el('legend', {}, tr('Chung')), el('label', {}, tr('Tên kiểu'), name), num(s.mh, tr('Lề ngang'), v => put({ mh: v }), true), num(s.mv, tr('Lề dọc'), v => put({ mv: v }), true),
      el('label', {}, tr('Chiều bảng'), select(tr('Chiều bảng'), [['d', tr('Đi xuống')], ['u', tr('Đi lên')]], s.up ? 'u' : 'd', v => put({ up: v === 'u' }))), check(!s.noTitle, tr('Có hàng tiêu đề'), v => put({ noTitle: !v })), check(!s.noHead, tr('Có hàng đầu cột'), v => put({ noHead: !v }))),
      kind('data', tr('Dữ liệu')), kind('title', tr('Tiêu đề')), kind('head', tr('Đầu cột')));
  }
  const btn = (l: string, f: () => void) => el('button', { type: 'button', onclick: () => { f(); } }, l);
  const add = (s: TabStyle) => { let n = 1; while (all.some(x => x.name.toLowerCase() === `${tr('Kiểu')} ${n}`.toLowerCase())) n++; const x = { ...s, name: `${tr('Kiểu')} ${n}` }; src.set(x, x); all.push(x); i = all.length - 1; draw(); };
  const ok = () => {
    let n = 0;
    doc.run(() => { for (const s of all) { const o = src.get(s)!, old = was.get(o); if (old !== undefined && o !== s) n += restyleTabs(doc, s, old); } });
    doc.tabStyles = all; doc.tabStyle = current; d.close(); h.log(n ? tr`Đã cập nhật kiểu cho ${n} bảng.` : tr('Đã lưu kiểu bảng.')); after?.(); h.onChange();
  };
  const d = el('dialog', { className: 'tabstyle' }, el('h2', {}, tr('Kiểu bảng')), el('div', { className: 'style-body' }, el('div', { className: 'style-list' }, list,
    btn(tr('Đặt hiện hành'), () => { current = all[i].name; draw(); }), btn(tr('Tạo từ kiểu này'), () => add(all[i])), btn(tr('Tạo theo cỡ chữ 2.5'), () => add(stdStyle(2.5))),
    btn(tr('Xóa', 'kiểu bảng'), () => { const o = was.get(src.get(all[i])!) ?? all[i].name; if (all[i].name === 'Standard' || all[i].name === current || used(o)) { msg.textContent = tr('Không xóa được kiểu Standard, kiểu hiện hành hoặc kiểu đang có bảng dùng.'); return; } all = all.filter((_, k) => k !== i); i = Math.max(0, i - 1); draw(); })), body), msg,
    el('form', { method: 'dialog' }, el('button', { value: '' }, tr('Hủy')), el('button', { type: 'button', className: 'main', onclick: ok }, tr('Lưu'))));
  d.onclose = () => d.remove(); document.body.append(d); draw(); d.showModal();
}
