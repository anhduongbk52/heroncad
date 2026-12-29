/** Bảng quản lý layer (LA): cửa sổ nổi, không chặn bản vẽ, thao tác như AutoCAD. */
import { tr } from '../core/lang';
import { Layer, LTYPES, isOn, mkLayer } from '../core/doc';
import { badName } from '../core/dimcmd';
import type { Runner } from '../core/runner';
import { LT_NAMES, LWS, colorButton, popList } from './panels';
import { el } from './dom';
import { icon } from './icons';

type Col = 'name' | 'on' | 'frozen' | 'locked' | 'plot' | 'color' | 'ltype' | 'lw' | 'desc';
export function layerManager(h: Runner, changed: () => void, focus: () => void, states: () => void) {
  let sel = new Set<string>(), anchor = '', used = false, find = '', sort: Col = 'name', down = 1, editing: { name: string; col: 'name' | 'desc' } | null = null;
  const rows = el('tbody'), msg = el('p', { className: 'hint', ariaLive: 'polite' }), cur = el('strong');
  const search = el('input', { type: 'search', placeholder: tr('Tìm layer'), ariaLabel: tr('Tìm layer'), oninput: () => { find = search.value; draw(); } });
  const tell = (s = '') => { msg.textContent = s; };
  const inUse = () => new Set([...h.doc.every(), ...h.doc.blocks.flatMap(b => b.ents)].map(e => e.layer));
  const key = (l: Layer): string | number => (sort === 'name' ? 0 : sort === 'on' ? +!l.visible : sort === 'frozen' ? +!!l.frozen : sort === 'locked' ? +l.locked : sort === 'plot' ? +!!l.noPlot : sort === 'color' ? (typeof l.color === 'number' ? l.color : 1000) : sort === 'desc' ? l.desc ?? '' : l[sort]);
  const listed = () => {
    const use = used ? inUse() : null, re = find.trim().toLowerCase().replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.'), ok = re ? new RegExp(re) : null;
    return h.doc.layers.filter(l => (!use || use.has(l.name) || l.name === '0') && (!ok || ok.test(l.name.toLowerCase()) || ok.test((l.desc ?? '').toLowerCase())))
      .sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })) * down; });
  };
  /** Sửa cả các dòng đang chọn nếu bấm vào một dòng trong số đó, như AutoCAD; là một bước hoàn tác. */
  const edit = (l: Layer, p: Partial<Layer>) => {
    const names = sel.has(l.name) ? [...sel] : [l.name]; tell();
    h.doc.run(() => { for (const n of names) { if (p.frozen && n === h.doc.current) { tell(tr('Không đóng băng được layer hiện hành.')); continue; } h.doc.updateLayer(n, p); } });
    if (p.visible === false && names.includes(h.doc.current)) tell(tr('Layer hiện hành đang tắt: nét vẽ mới sẽ không hiện.'));
    h.prune(); changed();
  };
  const setCur = (n = [...sel][0]) => { const l = h.doc.layers.find(x => x.name === n); if (!l) return; if (l.frozen) { tell(tr('Layer đang đóng băng không đặt làm hiện hành được.')); return; } h.doc.setCurrent(n); tell(); changed(); };
  const add = (frozen = false) => {
    const from = h.doc.layers.find(l => l.name === [...sel][0]) ?? mkLayer(''); let i = 1; while (h.doc.layers.some(l => l.name.toLowerCase() === `layer${i}`)) i++;
    const name = `Layer${i}`, { desc: _, frozen: __, ...p } = from; h.doc.addLayer({ ...p, name, ...(frozen && { frozen }) });
    if (find || used) { search.value = find = ''; used = false; filters(); }
    sel = new Set([name]); anchor = name; editing = { name, col: 'name' }; tell(); changed(); draw();
  };
  const del = () => {
    const bad: string[] = []; let n = 0;
    h.doc.run(() => { for (const x of sel) { const why = h.doc.removeLayer(x); if (why) bad.push(why); else n++; } });
    tell(bad.length ? (bad.length > 1 ? tr`${bad.length} layer không xóa được. ${bad[0]}` : bad[0]) : ''); if (n) { sel.clear(); changed(); }
  };
  const pick = (n: string, e: MouseEvent) => {
    const all = listed().map(l => l.name), a = all.indexOf(anchor), b = all.indexOf(n);
    if (e.shiftKey && a >= 0) sel = new Set(all.slice(Math.min(a, b), Math.max(a, b) + 1)); else if (e.ctrlKey || e.metaKey) { if (sel.has(n)) sel.delete(n); else sel.add(n); anchor = n; } else { sel = new Set([n]); anchor = n; }
    mark();
  };
  const mark = () => { for (const r of rows.rows) { const on = sel.has(r.dataset.n!); r.classList.toggle('sel', on); r.ariaSelected = String(on); } btns.del.disabled = !sel.size; btns.cur.disabled = sel.size !== 1; };
  const begin = (col: 'name' | 'desc') => { const n = [...sel][0]; if (!n) return; if (col === 'name' && n === '0') { tell(tr('Không đổi tên được layer 0.')); return; } editing = { name: n, col }; draw(); };
  const box = (l: Layer, col: 'name' | 'desc') => {
    let done = false; const i = el('input', { value: l[col] ?? '', ariaLabel: col === 'name' ? tr('Tên layer') : tr('Mô tả'), className: 'cell' });
    const end = (keep: boolean) => {
      if (done) return; done = true; editing = null; const v = i.value.trim();
      if (keep && col === 'desc' && v !== (l.desc ?? '')) { h.doc.updateLayer(l.name, { desc: v || undefined }); changed(); }
      if (keep && col === 'name' && v !== l.name) { if (badName(v) || !h.doc.updateLayer(l.name, { name: v })) tell(tr('Tên trống, có ký tự không dùng được, hoặc đã tồn tại.')); else { sel = new Set([v]); anchor = v; changed(); } }
      win.focus({ preventScroll: true }); draw();
    };
    i.onblur = () => end(true); i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); end(true); } else if (e.key === 'Escape') { e.preventDefault(); end(false); } }; i.onclick = i.ondblclick = e => e.stopPropagation(); return i;
  };
  const flag = (l: Layer, on: boolean, pics: [string, string], label: string, p: Partial<Layer>) => el('button', { type: 'button', className: on ? '' : 'dimmed', html: icon(on ? pics[0] : pics[1]), title: label, ariaLabel: label, onclick: e => { e.stopPropagation(); edit(l, p); } });
  const drop = (text: string, label: string, opts: () => [string, string][], v: string, set: (v: string) => void) => { const b = el('button', { type: 'button', className: 'val', title: label, onclick: e => { e.stopPropagation(); popList(b, opts(), v, set); } }, text); return b; };
  const mm = (v: number) => (v < 0 ? tr('Mặc định') : `${(v / 100).toFixed(2)} mm`);
  function draw() {
    if (win.hidden) return;
    if (!editing && rows.contains(document.activeElement) && document.activeElement instanceof HTMLInputElement) return;
    const { doc } = h, use = inUse(), list = listed(), top = view.scrollTop; for (const n of sel) if (!doc.layers.some(l => l.name === n)) sel.delete(n);
    cur.textContent = doc.current;
    rows.replaceChildren(...list.map(l => {
      const now = l.name === doc.current, state = now ? tr('Layer hiện hành') : use.has(l.name) ? tr('Đang dùng') : tr('Chưa dùng'), ed = (c: 'name' | 'desc') => editing?.name === l.name && editing.col === c;
      const r = el('tr', { className: isOn(l) ? '' : 'off', onclick: e => pick(l.name, e), ondblclick: e => { if (!(e.target as HTMLElement).closest('button, input')) setCur(l.name); } },
        el('td', { title: state }, now ? el('span', { className: 'ok', html: icon('check') }) : el('span', { className: use.has(l.name) ? '' : 'dimmed', html: icon('LAYER') })),
        el('td', { className: 'name' }, ed('name') ? box(l, 'name') : l.name),
        el('td', {}, flag(l, l.visible, ['bulb', 'bulbOff'], l.visible ? tr('Tắt layer') : tr('Bật layer'), { visible: !l.visible })),
        el('td', {}, flag(l, !l.frozen, ['sun', 'snow'], l.frozen ? tr('Rã băng') : tr('Đóng băng'), { frozen: l.frozen ? undefined : true })),
        el('td', {}, flag(l, !l.locked, ['unlock', 'lock'], l.locked ? tr('Mở khóa layer') : tr('Khóa layer'), { locked: !l.locked })),
        el('td', {}, flag(l, !l.noPlot, ['PLOT', 'noPlot'], l.noPlot ? tr('Cho in') : tr('Không in'), { noPlot: l.noPlot ? undefined : true })),
        el('td', { className: 'col' }, colorButton(l.color, tr('Màu layer'), false, c => edit(l, { color: c ?? 7 })), typeof l.color === 'number' ? String(l.color) : l.color),
        el('td', {}, drop(LT_NAMES[l.ltype] ?? l.ltype, tr('Kiểu nét'), () => [...new Set([...Object.keys(LTYPES), ...Object.keys(doc.ltypes), l.ltype])].map(n => [n, LT_NAMES[n] ? `${LT_NAMES[n]} (${n})` : n]), l.ltype, v => edit(l, { ltype: v }))),
        el('td', {}, drop(mm(l.lw), tr('Bề dày'), () => [...new Set([...LWS, l.lw])].map(v => [String(v), mm(v)]), String(l.lw), v => edit(l, { lw: +v }))),
        el('td', { className: 'desc', ondblclick: e => { e.stopPropagation(); sel = new Set([l.name]); begin('desc'); } }, ed('desc') ? box(l, 'desc') : l.desc ?? ''));
      r.dataset.n = l.name; return r;
    }));
    view.scrollTop = top; count.textContent = tr`Hiện ${list.length} trong ${doc.layers.length} layer`; mark();
    if (editing) { const i = rows.querySelector<HTMLInputElement>('input.cell'); if (i) { i.scrollIntoView({ block: 'nearest' }); i.focus(); i.select(); } else editing = null; }
  }
  const tool = (pic: string, label: string, f: () => void) => el('button', { type: 'button', html: icon(pic), title: label, ariaLabel: label, onclick: () => { f(); } });
  const btns = { add: tool('plus', tr('Layer mới (Alt+N)'), () => add()), froze: tool('snow', tr('Layer mới, đóng băng sẵn'), () => add(true)), del: tool('trash', tr('Xóa layer (Alt+D)'), del), cur: tool('check', tr('Đặt làm hiện hành (Alt+C)'), () => setCur()) };
  const cols: [Col | '', string, string][] = [['', tr('T.thái', 'cột'), tr('Trạng thái')], ['name', tr('Tên'), tr('Tên layer')], ['on', tr('Bật', 'cột'), tr('Bật hoặc tắt')], ['frozen', tr('Băng', 'cột'), tr('Đóng băng hoặc rã băng')], ['locked', tr('Khóa', 'cột'), tr('Khóa hoặc mở khóa')], ['plot', tr('In', 'cột'), tr('In hoặc không in')], ['color', tr('Màu'), tr('Màu layer')], ['ltype', tr('Kiểu nét'), tr('Kiểu nét')], ['lw', tr('Bề dày'), tr('Bề dày')], ['desc', tr('Mô tả'), tr('Mô tả')]];
  const heads = cols.map(([c, l, t]) => el('th', { scope: 'col', title: t }, c ? el('button', { type: 'button', onclick: () => { down = sort === c ? -down : 1; sort = c; heads.forEach((x, i) => { x.ariaSort = cols[i][0] === sort ? (down > 0 ? 'ascending' : 'descending') : 'none'; }); draw(); } }, l) : l));
  heads[1].ariaSort = 'ascending';
  const view = el('div', { className: 'lm-list' }, el('table', { ariaMultiSelectable: 'true' }, el('thead', {}, el('tr', {}, ...heads)), rows)), count = el('span');
  const tree = [false, true].map(u => el('button', { type: 'button', onclick: () => { used = u; filters(); draw(); } }, u ? tr('Các layer đang dùng') : tr('Tất cả')));
  const filters = () => tree.forEach((b, i) => { b.ariaPressed = String(!!i === used); }); filters();
  const title = el('header', {}, el('h2', {}, tr('Quản lý layer')), el('button', { type: 'button' as const, className: 'x', title: tr('Đóng'), ariaLabel: tr('Đóng'), onclick: () => show(false) }, '×'));
  const win = el('section', { id: 'layer-manager', hidden: true, tabIndex: -1, ariaLabel: tr('Quản lý layer') }, title,
    el('div', { className: 'lm-top' }, btns.add, btns.froze, btns.del, btns.cur, tool('LAYERSTATE', tr('Bộ thiết lập layer (LAS)'), states), el('span', { className: 'lm-cur' }, tr('Layer hiện hành: '), cur), search),
    el('div', { className: 'lm-body' }, el('nav', { ariaLabel: tr('Bộ lọc') }, ...tree), view), el('footer', {}, count, msg));
  title.onpointerdown = e => {
    if ((e.target as HTMLElement).closest('button')) return;
    const r = win.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; title.setPointerCapture(e.pointerId);
    title.onpointermove = m => { win.style.left = Math.max(0, Math.min(innerWidth - 80, m.clientX - dx)) + 'px'; win.style.top = Math.max(0, Math.min(innerHeight - 40, m.clientY - dy)) + 'px'; };
    title.onpointerup = title.onpointercancel = () => { title.onpointermove = null; };
  };
  win.onkeydown = e => {
    const k = e.key.toLowerCase(), typing = e.target instanceof HTMLInputElement, take = (f: () => void) => { e.preventDefault(); e.stopPropagation(); f(); };
    if (e.altKey && k === 'n') return take(() => add()); if (e.altKey && k === 'd') return take(del); if (e.altKey && k === 'c') return take(() => setCur());
    if (e.key === 'Escape') return take(() => { if (search.value) { search.value = find = ''; draw(); } else show(false); });
    if (typing) return;
    if (e.key === 'F2') return take(() => begin('name')); if (e.key === 'Delete') return take(del); if (e.ctrlKey && k === 'a') return take(() => { sel = new Set(listed().map(l => l.name)); mark(); });
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') take(() => { const all = listed().map(l => l.name), n = all[Math.max(0, Math.min(all.length - 1, all.indexOf(anchor) + (e.key === 'ArrowDown' ? 1 : -1)))]; if (n) { sel = new Set([n]); anchor = n; mark(); [...rows.rows].find(r => r.dataset.n === n)?.scrollIntoView({ block: 'nearest' }); } });
  };
  function show(on = win.hidden) { win.hidden = !on; if (on) { tell(); if (!sel.size) { sel.add(h.doc.current); anchor = h.doc.current; } draw(); win.focus({ preventScroll: true }); } else focus(); }
  document.body.append(win);
  return { show, update: draw };
}
