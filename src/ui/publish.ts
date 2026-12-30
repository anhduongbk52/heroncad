/** In hàng loạt (PUBLISH): nhiều layout, nhiều bản vẽ, ra một hoặc nhiều PDF. */
import { tr } from '../core/lang';
import type { Doc } from '../core/doc';
import { Plot, SCALES, plotHtml, sideways } from '../core/plot';
import { PageItem, PageRef, pageOf, pagesOf, paperNames, pdfNames } from '../core/publish';
import { Sheet, SheetOpts, fitSheet, quarter } from '../core/multiplot';
import { InkKey, MONO, PAGE, inkFor, inkOptions, loadCtb, pageKey } from './ctb';
import { stem } from '../core/refs';
import { ask, el } from './dom';
import { autosave, plotOut } from './files';
import { donePlot, preparePlot } from './images';

/** Một bản vẽ trong danh sách; lack: tham chiếu, ảnh không nạp được. */
export interface Source { name: string; doc: Doc; lack: string[]; path?: string; /** Các khung đã chọn của MULTIPLOT. */ sheets?: Sheet[] }
interface Row extends PageItem { src: Source; own?: Own; state?: string; bad?: boolean }
const mem = { out: '' as '' | '1' | 'print', auto: '', scale: null as number | null, margin: 5, style: PAGE as InkKey, paper: 'A3' };

type Own = { paper: string; turn: SheetOpts['turn'] };
/** Danh sách trang của PUBLISH; với pick là null thì là của MULTIPLOT: các khung đã chọn, có xem trước. */
export function publishDialog(open: Source[], pick: ((have: string[]) => Promise<Source[]>) | null, log: (s: string, err?: boolean) => void, done: () => void) {
  const multi = !pick, opts = (r: Row): SheetOpts => ({ paper: r.own?.paper || mem.auto, other: mem.paper, margin: mem.margin, scale: mem.scale, turn: r.own?.turn ?? '' });
  const refOf = (r: Row): PageRef => (r.ref.kind === 'sheet' ? { ...r.ref, o: opts(r) } : r.ref), fitOf = (r: Row) => (r.ref.kind === 'sheet' ? fitSheet(r.ref.s, opts(r)) : null);
  const rowsOf = (s: Source): Row[] => (s.sheets ? s.sheets.map((x): Row => ({ ref: { kind: 'sheet', s: x, o: { paper: '', other: mem.paper, margin: 0, scale: null, turn: '' } }, label: x.label, size: '', on: true, own: { paper: '', turn: '' }, src: s })) : pagesOf(s.doc).map(p => ({ ...p, src: s }))), srcs = [...open]; let rows = open.flatMap(rowsOf), at = 0, busy = false, stop = false;
  const body = el('tbody'), info = el('p', { className: 'plot-info', role: 'status' }), bar = el('progress', { max: 1, value: 0, hidden: true });
  const btn = (t: string, f: () => void, main = false) => el('button', { type: 'button', className: main ? 'main' : '', onclick: f }, t), sel = (l: [string, string][], v: string, set: (v: string) => void) => { const s = el('select', { onchange: () => { set(s.value); draw(); } }, ...l.map(([k, t]) => el('option', { value: k }, t))); s.value = v; return s; };
  const keyOf = (r: Row): InkKey => (mem.style === PAGE ? pageKey(r.src.doc, r.ref.kind === 'layout' ? r.src.doc.layouts.find(l => l.id === (r.ref as { id: number }).id) : r.ref.kind === 'sheet' ? r.src.doc.layouts.find(l => l.id === (r.ref as { s: Sheet }).s.sp) : undefined, MONO) : mem.style);
  const inkName = (k: InkKey) => inkOptions([k]).find(([x]) => x.toLowerCase() === k.toLowerCase())?.[1] ?? k;
  const move = (d: number) => { const to = at + d; if (busy || !rows[at] || !rows[to]) return; [rows[at], rows[to]] = [rows[to], rows[at]]; at = to; draw(); };
  const bUp = btn(tr('Lên'), () => move(-1)), bDown = btn(tr('Xuống'), () => move(1)), bDrop = btn(tr('Bỏ khỏi danh sách'), () => { rows.splice(at, 1); at = Math.max(0, Math.min(at, rows.length - 1)); draw(); });
  const bAll = btn(tr('Chọn hoặc bỏ chọn tất cả'), () => { const on = !rows.every(r => r.on); rows.forEach(r => (r.on = on)); draw(); }), bAdd = btn(tr('Thêm bản vẽ...'), () => { void add(); });
  if (!multi && mem.out === 'print') mem.out = '';
  const out = sel([['', tr('Một PDF nhiều trang')], ['1', tr('Mỗi trang một PDF')], ...(multi ? [['print', tr('Máy in')] as [string, string]] : [])], mem.out, v => (mem.out = v as typeof mem.out)), style = el('select', { onchange: () => { mem.style = style.value; draw(); } }), paper = sel(paperNames.map(p => [p, p]), mem.paper, v => (mem.paper = v));
  // Phần riêng của MULTIPLOT: cách đặt lên giấy, cho cả loạt và cho trang đang chọn
  const papers: [string, string][] = paperNames.map(p => [p, p]), auto = sel([['', tr('Tự nhận')], ...papers], mem.auto, v => (mem.auto = v)), scale = sel([['', tr('Tự động')], ...SCALES.map(([l, v]): [string, string] => [String(v), l])], mem.scale === null ? '' : String(mem.scale), v => (mem.scale = v ? +v : null));
  const margin = el('input', { type: 'number', min: '0', max: '50', step: '1', value: String(mem.margin), oninput: () => { const v = margin.valueAsNumber; if (v >= 0 && v <= 50) { mem.margin = v; draw(); } } });
  const own = (f: (r: Row & { own: Own }) => void) => { const r = rows[at]; if (r?.own) { f(r as Row & { own: Own }); draw(); } }, onePaper = sel([['', tr('Như cả loạt')], ...papers], '', v => own(r => (r.own.paper = v))), oneTurn = sel([['', tr('Tự động')], ['L', tr('Ngang', 'giấy')], ['P', tr('Đứng', 'giấy')]], '', v => own(r => (r.own.turn = v as Own['turn']))), bTurn = btn(tr('Xoay hình 90 độ'), () => own(r => { if (r.ref.kind === 'sheet') r.ref = { ...r.ref, s: quarter(r.ref.s) }; }));
  const preview = el('div', { className: 'plot-page' }); let seenKey = '', later = 0;
  function peek() {
    if (!multi || busy) return; const r = rows[at], key = r ? JSON.stringify([refOf(r), keyOf(r)]) : ''; if (key === seenKey) return; seenKey = key; clearTimeout(later); if (!r) { preview.replaceChildren(); return; }
    later = window.setTimeout(() => { try { const p = pageOf(r.src.doc, refOf(r), inkFor(keyOf(r)).ink), f = Math.min(250 / p.w, 230 / p.h), img = el('img', { alt: tr`Xem trước ${r.label}`, src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(p.svg) }); img.width = Math.round(p.w * f); img.height = Math.round(p.h * f); preview.replaceChildren(img); } catch (e) { preview.replaceChildren(text(e)); } }, 60);
  }
  const fill = () => { style.replaceChildren(...[[PAGE, tr('Theo từng trang')] as [string, string], ...inkOptions(mem.style === PAGE ? [] : [mem.style])].map(([k, t]) => el('option', { value: k }, t))); style.value = mem.style; if (style.selectedIndex < 0) style.value = mem.style = PAGE; };
  const bCtb = btn(tr('Nạp file CTB...'), () => loadCtb((_, bad) => { fill(); draw(); if (bad.length) say(bad.join(' '), true); })), bGo = btn(tr('Xuất PDF'), () => { void run(); }, true), bStop = btn(tr('Đóng'), () => { if (busy) { stop = true; autosave?.publishStop(); say(tr('Đang dừng...')); } else d.close(); });
  const say = (s: string, bad = false) => { info.textContent = s; info.classList.toggle('warn', bad); };
  function draw() {
    body.replaceChildren(...rows.map((r, i) => {
      const k = keyOf(r), lost = inkFor(k).missing, warn = [...(lost ? [tr`chưa có ${lost}`] : []), ...(fitOf(r)?.clipped ? [tr('khung lớn hơn giấy, bị cắt')] : []), ...(fitOf(r)?.unsure ? [tr('không rõ khổ, dùng khổ dự phòng')] : []), ...(r.src.lack.length ? [tr`thiếu ${r.src.lack.length} file tham chiếu`] : [])], c = el('input', { type: 'checkbox', checked: r.on, disabled: busy, ariaLabel: tr`In ${r.label}`, onchange: () => { r.on = c.checked; draw(); } });
      const row = el('tr', { className: `${i === at ? 'sel' : ''}${r.bad || warn.length ? ' bad' : ''}`, tabIndex: 0, onclick: () => { at = i; body.querySelector('.sel')?.classList.remove('sel'); row.classList.add('sel'); marks(); peek(); }, onkeydown: (e: KeyboardEvent) => { const v = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (!v) return; e.preventDefault(); if (e.altKey) move(v); else if (rows[at + v]) { at += v; draw(); } (body.children[at] as HTMLElement)?.focus(); } },
        el('td', {}, c), el('td', { title: r.src.path ?? '' }, r.src.name), el('td', {}, r.label), el('td', {}, fitOf(r)?.label ?? (r.size || mem.paper)), el('td', {}, inkName(k)), el('td', { title: r.src.lack.join('\n') }, r.state ?? warn.join(', '))); return row;
    }));
    marks(); peek(); if (!busy && !info.classList.contains('warn')) say(tr`${rows.filter(r => r.on).length} trên ${rows.length} trang được chọn.`);
  }
  function marks() { bUp.disabled = busy || at < 1; bDown.disabled = busy || at >= rows.length - 1; bDrop.disabled = busy || !rows.length; for (const b of [bAll, bAdd, bCtb, out, style, paper, auto, scale, margin, onePaper, oneTurn, bTurn]) b.disabled = busy; if (rows[at]?.own) { onePaper.value = rows[at].own!.paper; oneTurn.value = rows[at].own!.turn; } bGo.textContent = mem.out === 'print' ? tr('In...') : tr('Xuất PDF'); bGo.disabled = busy || !rows.some(r => r.on); bStop.textContent = busy ? tr('Hủy') : tr('Đóng'); bar.hidden = !busy; }
  async function add() { if (!pick) return; const l = await pick(srcs.flatMap(s => s.path?.toLowerCase() ?? [])); srcs.push(...l); rows.push(...l.flatMap(rowsOf)); info.classList.remove('warn'); draw(); }
  const pause = () => new Promise(r => setTimeout(r));
  async function run() {
    const list = rows.filter(r => r.on), files = [...new Set(list.map(r => r.src))], base = stem(files[0].name); if (!autosave || !list.length) return; rows.forEach(r => { r.state = undefined; r.bad = false; }); info.classList.remove('warn');
    const lack = list.filter(r => r.src.lack.length || inkFor(keyOf(r)).missing).length; if (lack && (await ask(tr('Một số trang chưa đủ dữ liệu'), tr`${lack} trang thiếu file tham chiếu hoặc bảng CTB. Phần thiếu sẽ không có trên bản in. Vẫn in?`, [['', tr('Hủy')], ['yes', tr('Vẫn in')]])) !== 'yes') return;
    const many = mem.out === '1', toPrinter = mem.out === 'print', to = toPrinter ? tr('máy in') : await autosave.publishTo({ many, name: `${base}.pdf` }); if (!to) return; let names = pdfNames(list.map(r => ({ file: r.src.name, page: r.label }))), over = false;
    if (many) { const old = await autosave.publishExist({ dir: to, names }); if (old.length) { const a = await ask(tr('File đã có sẵn'), `${tr`${old.length} file đã có trong thư mục này:`}\n${old.slice(0, 8).join('\n')}${old.length > 8 ? '\n...' : ''}`, [['', tr('Hủy')], ['over', tr('Ghi đè')], ['new', tr('Đặt tên khác')]]); if (!a) return; if (a === 'over') over = true; else names = pdfNames(list.map(r => ({ file: r.src.name, page: r.label })), old); } }
    busy = true; stop = false; draw(); const pages: { r: Row; p: Plot }[] = []; let ok = 0, whole = ''; const fail = (r: Row, e: unknown) => { r.state = tr`Lỗi: ${text(e)}`; r.bad = true; };
    try {
      for (const [i, r] of list.entries()) {
        if (stop) break; bar.value = i / (list.length + (many ? 0 : 1)); say(tr`Trang ${i + 1} / ${list.length}: ${r.src.name}, ${r.label}`); r.state = tr('Đang in...'); draw(); await pause();
        try {
          const im = r.src.doc.images(true); if (im.length) await preparePlot(im, true); if (stop) { r.state = undefined; break; }
          const p = pageOf(r.src.doc, refOf(r), inkFor(keyOf(r)).ink, mem.paper);
          if (!many) { pages.push({ r, p }); r.state = tr('Đã dựng'); continue; }
          if (await autosave.publishWrite({ to, name: names[i], html: plotHtml(p, stem(names[i])), over })) { ok++; r.state = tr`Xong: ${names[i]}`; } else { r.state = undefined; break; }
        } catch (e) { fail(r, e); }
      }
      if (toPrinter && !stop) {
        // Một lần in chỉ có một khổ giấy: gom theo khổ, trang đứng nằm nghiêng để cùng hướng
        const by = new Map<string, typeof pages>(); for (const x of pages) { const f = [x.p.w, x.p.h].sort((a, b) => a - b).join(' x '); by.set(f, [...(by.get(f) ?? []), x]); }
        for (const [f, l] of by) { if (stop) break; say(tr`Đang gửi ${l.length} trang khổ ${f} mm tới máy in...`); try { const q = l.map(x => (x.p.h > x.p.w ? sideways(x.p) : x.p)), done = await plotOut({ html: plotHtml(q, base), w: q[0].w, h: q[0].h, name: base, mode: 'print' }); if (done) ok += l.length; l.forEach(x => (x.r.state = done ? tr('Đã gửi') : tr('Đã hủy'))); } catch (e) { l.forEach(x => fail(x.r, e)); } }
      } else if (!many && !stop && pages.length) { say(tr`Đang ghi PDF ${pages.length} trang...`); await pause(); try { if (await autosave.publishWrite({ to, html: plotHtml(pages.map(x => x.p), base) })) { ok = pages.length; pages.forEach(x => (x.r.state = tr('Xong'))); } } catch (e) { whole = text(e); pages.forEach(x => fail(x.r, e)); } }
    } finally { donePlot(); busy = false; if (stop) for (const r of list) if (!r.bad && !many) r.state = undefined; }
    const bad = list.filter(r => r.bad), msg = whole ? tr`Không ghi được PDF: ${whole}` : (stop ? tr`Đã dừng. Xong ${ok} trên ${list.length} trang.` : tr`Đã in ${ok} trên ${list.length} trang vào ${to}.`) + (bad.length ? ' ' + tr`${bad.length} trang lỗi: ${bad.map(r => `${r.src.name} ${r.label}`).join(', ')}.` : '');
    draw(); say(msg, !!bad.length || !!whole); log(msg, !!bad.length || !!whole);
  }
  const text = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']*': (Error: )?/, '');
  const field = (t: string, c: HTMLElement) => el('label', {}, el('span', {}, t), c);
  const d = el('dialog', { className: `xrefs publish${multi ? ' multi' : ''}` }, el('h2', {}, multi ? tr('In nhiều khung') : tr('In hàng loạt')), el('div', { className: 'xr-body' }, el('div', { className: 'xr-list' }, el('table', {}, el('thead', {}, el('tr', {}, ...['', tr('Bản vẽ'), tr('Trang'), tr('Khổ giấy'), tr('Kiểu nét in'), tr('Trạng thái')].map(t => el('th', {}, t)))), body)), el('div', { className: 'ls-side' }, multi ? preview : bAdd, ...(multi ? [field(tr('Khổ trang này'), onePaper), field(tr('Hướng trang này'), oneTurn), bTurn] : []), bUp, bDown, bDrop, bAll, bCtb)),
    el('div', { className: 'xa-form' }, field(tr('Xuất ra'), out), field(tr('Kiểu nét in'), style), ...(multi ? [field(tr('Khổ giấy'), auto), field(tr('Khổ khi không nhận ra'), paper), field(tr('Tỷ lệ'), scale), field(tr('Lề (mm)'), margin)] : [field(tr('Khổ giấy cho Model'), paper)])), info, bar, el('div', { className: 'acts' }, bStop, bGo));
  d.oncancel = e => { if (busy) { e.preventDefault(); bStop.click(); } }; d.onclose = () => { d.remove(); done(); }; fill(); document.body.append(d); draw(); d.showModal();
}
