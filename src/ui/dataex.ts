/** Hộp thoại trích số liệu: chọn nguồn, loại đối tượng, cột, điều kiện; xem trước rồi đặt bảng hoặc ghi XLSX, CSV. */
import { tr } from '../core/lang';
import { ATT, Col, FIELDS, Grid, NUMERIC, Obj, Op, Spec, collect, fieldName, firstSpec, fmt, tabulate, toCsv, toXlsx } from '../core/dataex';
import type { Doc } from '../core/doc';
import type { Entity } from '../core/entities';
import { stem } from '../core/refs';
import { el } from './dom';
import { autosave } from './files';

export interface DataFile { name: string; path?: string; doc: Doc }
export interface DataIO {
  /** Mở hộp thoại chọn file rồi đọc. */ pick(have: string[]): Promise<DataFile[]>;
  /** Đọc lại các file đã ghi trong bảng. */ load(paths: string[]): Promise<DataFile[]>;
  place(g: Grid, s: Spec): void; log(s: string, err?: boolean): void; done(): void;
}
let last: Spec | null = null;
const SHOW = 300, OPS: [Op, string][] = [['=', tr('bằng')], ['!=', tr('khác')], ['has', tr('có chứa')], ['no', tr('không chứa')], ['>', tr('lớn hơn')], ['<', tr('nhỏ hơn')]];
const errText = (e: unknown) => String((e as Error).message ?? e).replace(/^Error invoking remote method '[^']*': (Error: )?/, '');

export async function dataDialog(doc: Doc, name: string, sel: Entity[], io: DataIO, old?: Spec) {
  let files: DataFile[] = [], objs: Obj[] = [], grid: Grid | null = null, busy = false;
  const start = old ?? last, s: Spec = start ? structuredClone(start) : firstSpec(doc.blocks.length > 0); if (old && sel.length) s.src = 'sel'; if (!old) s.src = sel.length ? 'sel' : s.src === 'sel' || s.src === 'files' ? 'doc' : s.src; if (s.src === 'sel' && !sel.length) s.src = 'doc';
  const opt = (l: [string, string][], v: string, set: (v: string) => void, label = '') => { const x = el('select', { ariaLabel: label, onchange: () => set(x.value) }, ...l.map(([k, t]) => el('option', { value: k }, t))); x.value = v; return x; };
  const chk = (t: string, k: 'nested' | 'xref' | 'hidden' | 'merge' | 'total', f: () => void) => { const x = el('input', { type: 'checkbox', checked: !!s[k], onchange: () => { if (x.checked) s[k] = true; else delete s[k]; f(); } }); return el('label', { className: 'check' }, x, t); };
  const row = (t: string, ...c: (Node | null)[]) => el('label', {}, el('span', {}, t), ...c), mini = (t: string, label: string, f: () => void, off = false) => el('button', { type: 'button', className: 'mini', title: label, ariaLabel: label, disabled: off, onclick: f }, t);
  const info = el('p', { className: 'plot-info', role: 'status' }), view = el('div', { className: 'xr-list dx-view', tabIndex: 0 }), list = el('div', { className: 'dx-list' }), cols = el('div', { className: 'dx-cols' }), cond = el('div', { className: 'dx-cond' }), src = el('div', { className: 'dx-files' });
  const say = (m: string, bad = false) => { info.textContent = m; info.classList.toggle('warn', bad); };
  /** Đọc lại đối tượng khi nguồn đổi. */
  const read = () => {
    try { objs = s.src === 'files' ? files.flatMap(f => collect(f.doc, s, f.name, undefined, doc.units)) : collect(doc, s, name, s.src === 'sel' ? sel : undefined); } catch (e) { objs = []; grid = null; drawAll(); say(errText(e), true); return; }
    drawAll();
  };
  const tags = () => { const m = new Set<string>(); for (const o of objs) for (const k in o.v) if (k.startsWith(ATT)) m.add(k); for (const c of s.cols) if (c.k.startsWith(ATT)) m.add(c.k); return [...m].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true })); };
  const keys = (): [string, string][] => [...Object.keys(FIELDS), ...tags()].map(k => [k, k.startsWith(ATT) ? tr`Thuộc tính ${fieldName(k)}` : FIELDS[k]]);
  function drawFiles() {
    src.hidden = s.src !== 'files';
    src.replaceChildren(...files.map(f => el('div', {}, el('span', { title: f.path ?? f.name }, f.name), mini('×', tr`Bỏ ${f.name}`, () => { files = files.filter(x => x !== f); drawFiles(); read(); }))), el('button', { type: 'button', onclick: () => void addFiles() }, tr('Thêm file...')));
  }
  async function addFiles() { const l = await io.pick(files.flatMap(f => (f.path ? [f.path.toLowerCase()] : []))); files.push(...l.filter(f => !f.path || !files.some(x => x.path?.toLowerCase() === f.path!.toLowerCase()))); drawFiles(); read(); }
  function drawList() {
    list.hidden = !Array.isArray(s.only); if (!Array.isArray(s.only)) return;
    const n = new Map<string, [string, number]>(); for (const o of objs) { const x = n.get(o.k); if (x) x[1]++; else n.set(o.k, [String(o.k.startsWith('b:') ? o.v.name : o.v.type), 1]); }
    for (const k of s.only) if (!n.has(k)) n.set(k, [k.slice(2), 0]);
    list.replaceChildren(...[...n].sort((a, b) => (a[0][0] === b[0][0] ? a[1][0].localeCompare(b[1][0], 'vi', { numeric: true }) : a[0] < b[0] ? -1 : 1)).map(([k, [t, c]]) => { const x = el('input', { type: 'checkbox', checked: (s.only as string[]).includes(k), onchange: () => { const l = (s.only as string[]).filter(v => v !== k); s.only = x.checked ? [...l, k] : l; preview(); } }); return el('label', { className: 'check' }, x, `${t} (${c})`); }));
  }
  function drawCols() {
    const move = (i: number, d: number) => { const [c] = s.cols.splice(i, 1); s.cols.splice(i + d, 0, c); drawCols(); preview(); };
    cols.replaceChildren(...s.cols.map((c, i) => {
      const t = el('input', { type: 'text', value: c.t ?? '', placeholder: fieldName(c.k), ariaLabel: tr`Tiêu đề cột ${fieldName(c.k)}`, maxLength: 200, oninput: () => { if (t.value.trim()) c.t = t.value.trim(); else delete c.t; preview(); } });
      const can = c.k.startsWith(ATT) || (NUMERIC.has(c.k) && !['no', 'count', 'x', 'y', 'rot', 'sx', 'sy'].includes(c.k)), sum = el('input', { type: 'checkbox', checked: !!c.sum, disabled: !s.merge && !s.total, onchange: () => { if (sum.checked) c.sum = true; else delete c.sum; preview(); } });
      return el('div', { className: 'dx-col' }, el('span', { title: fieldName(c.k) }, fieldName(c.k)), t, can ? el('label', { className: 'check', title: tr('Cộng giá trị của các hàng được gộp') }, sum, tr('Cộng')) : el('span'), mini('↑', tr('Đưa cột lên trước'), () => move(i, -1), !i), mini('↓', tr('Đưa cột ra sau'), () => move(i, 1), i === s.cols.length - 1), mini('×', tr('Bỏ cột'), () => { s.cols.splice(i, 1); drawCols(); preview(); }, s.cols.length === 1));
    }), opt([['', tr('Thêm cột...')], ...keys().filter(([k]) => !s.cols.some(c => c.k === k))], '', k => { if (!k) return; const c: Col = { k }; if (k === 'len' || k === 'area') c.sum = true; s.cols.push(c); drawCols(); preview(); }, tr('Thêm cột...')));
  }
  function drawCond() {
    const ks = keys().filter(([k]) => k !== 'no' && k !== 'count');
    cond.replaceChildren(...s.where.map((w, i) => { const v = el('input', { type: 'text', value: w.v, ariaLabel: tr('Giá trị'), oninput: () => { w.v = v.value; preview(); } }); return el('div', { className: 'dx-if' }, opt(ks, w.k, k => { w.k = k; preview(); }, tr('Cột')), opt(OPS, w.op, o => { w.op = o as Op; preview(); }, tr('Phép so sánh')), v, mini('×', tr('Bỏ điều kiện'), () => { s.where.splice(i, 1); drawCond(); preview(); })); }),
      el('button', { type: 'button', onclick: () => { s.where.push({ k: 'layer', op: 'has', v: '' }); drawCond(); preview(); } }, tr('Thêm điều kiện')));
  }
  const sortBox = el('div', { className: 'dx-sort' });
  function drawSort() { const x = el('input', { type: 'checkbox', checked: !!s.sort?.desc, onchange: () => { if (s.sort) { if (x.checked) s.sort.desc = true; else delete s.sort.desc; preview(); } } }); sortBox.replaceChildren(opt([['', tr('Theo thứ tự vẽ')], ...keys().filter(([k]) => k !== 'no')], s.sort?.k ?? '', k => { if (k) s.sort = { k, ...(x.checked && { desc: true }) }; else delete s.sort; preview(); }, tr('Xếp theo')), el('label', { className: 'check' }, x, tr('Giảm dần'))); }
  function preview() {
    grid = tabulate(objs, s); const all = grid.total ? [...grid.rows, grid.total] : grid.rows, cut = grid.rows.slice(0, SHOW);
    view.replaceChildren(el('table', {}, el('thead', {}, el('tr', {}, ...grid.head.map((t, j) => el('th', { className: grid!.rows.some(r => typeof r[j] === 'number') ? 'num' : '' }, t)))), el('tbody', {}, ...[...cut, ...(grid.total ? [grid.total] : [])].map((r, i) => el('tr', { className: i === cut.length ? 'total' : '' }, ...r.map((v, j) => el('td', { className: typeof v === 'number' ? 'num' : '' }, fmt(v, s.dec, s.cols[j].k))))))));
    const none = !grid.rows.length; for (const b of [csv, xlsx, put]) b.disabled = busy || none; if (!autosave) xlsx.disabled = true;
    say(none ? (objs.length ? tr('Không có đối tượng nào khớp.') : tr('Nguồn đã chọn không có đối tượng nào.')) : tr`${grid.n} đối tượng, ${all.length} hàng${grid.rows.length > SHOW ? tr` (đang hiện ${SHOW} hàng đầu)` : ''}`, none);
  }
  const drawAll = () => { drawList(); drawCols(); drawCond(); drawSort(); preview(); };
  async function save(kind: 'csv' | 'xlsx') {
    if (!grid || busy) return; busy = true; preview(); let m = '', bad = false; const file = `${stem(s.src === 'files' && files[0] ? files[0].name : name)} - ${s.title || tr('số liệu')}.${kind}`.replace(/[<>:"/\\|?*]/g, '_');
    try {
      const g = grid!;
      if (autosave) { const to = await autosave.sheetTo(file); if (to) m = tr`Đã ghi ${await autosave.sheetWrite(kind === 'csv' ? { to: to.path, text: toCsv(g, s.dec, to.comma) } : { to: to.path, parts: toXlsx(g, s) })}.`; }
      else { const a = el('a', { href: URL.createObjectURL(new Blob([toCsv(g, s.dec, (1.5).toLocaleString().includes(','))], { type: 'text/csv' })), download: file }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); m = tr`Đã ghi ${file}.`; }
    } catch (e) { m = tr`Không ghi được: ${errText(e)}`; bad = true; }
    busy = false; preview(); if (m) { say(m, bad); io.log(m, bad); }
  }
  const csv = el('button', { type: 'button', onclick: () => void save('csv') }, tr('Lưu CSV...')), xlsx = el('button', { type: 'button', title: autosave ? '' : tr('Chỉ có ở bản cài trên máy.'), onclick: () => void save('xlsx') }, tr('Lưu XLSX...'));
  const put = el('button', { type: 'button', className: 'main', onclick: () => { if (!grid) return; const g = grid, c = structuredClone(s); if (c.src === 'files') { c.files = files.flatMap(f => (f.path ? [f.path] : [])); if (!c.files.length) c.src = 'doc'; } else delete c.files; last = c; d.close(); io.place(g, c); } }, old ? tr('Cập nhật bảng') : tr('Đặt bảng vào bản vẽ'));
  const title = el('input', { type: 'text', value: s.title, maxLength: 200, oninput: () => { s.title = title.value.trim(); } }), dec = el('input', { type: 'number', min: '0', max: '8', step: '1', value: String(s.dec), oninput: () => { const v = dec.valueAsNumber; if (v >= 0 && v <= 8) { s.dec = Math.round(v); preview(); } } });
  const box = (t: string, ...k: Node[]) => el('fieldset', {}, el('legend', {}, t), ...k);
  const again = () => { drawCols(); preview(); };
  const d: HTMLDialogElement = el('dialog', { className: 'dataex' }, el('h2', {}, tr('Trích số liệu')), el('div', { className: 'dx-body' }, el('div', { className: 'dx-form' },
    box(tr('Nguồn'), row(tr('Lấy từ'), opt([['doc', tr('Bản vẽ này')], ...(sel.length ? [['sel', tr`Phần đang chọn (${sel.length})`] as [string, string]] : []), ['files', tr('Nhiều file')]], s.src, v => { s.src = v as Spec['src']; drawFiles(); read(); if (v === 'files' && !files.length) void addFiles(); })), src,
      row(tr('Không gian'), opt([['model', tr('Chỉ Model')], ['here', tr('Trang đang mở')], ['all', tr('Model và mọi layout')]], s.space, v => { s.space = v as Spec['space']; read(); })),
      chk(tr('Cả khối và đối tượng nằm trong khối'), 'nested', read), chk(tr('Cả nội dung bản vẽ tham chiếu'), 'xref', read), chk(tr('Cả layer đang tắt hoặc đóng băng'), 'hidden', read)),
    box(tr('Đối tượng'), row(tr('Tính'), opt([['blocks', tr('Mọi khối')], ['all', tr('Mọi đối tượng')], ['some', tr('Chọn từng loại')]], Array.isArray(s.only) ? 'some' : s.only, v => { s.only = v === 'some' ? [...new Set(objs.filter(o => s.only === 'all' || o.k.startsWith('b:')).map(o => o.k))] : (v as 'all' | 'blocks'); drawList(); preview(); })), list),
    box(tr('Cột'), cols), box(tr('Điều kiện'), cond),
    box(tr('Bảng'), row(tr('Tiêu đề'), title), row(tr('Xếp theo'), sortBox), row(tr('Số lẻ'), dec), chk(tr('Gộp các hàng giống nhau'), 'merge', again), chk(tr('Thêm hàng tổng'), 'total', again))), el('div', { className: 'dx-right' }, view, info)),
    el('div', { className: 'acts' }, el('button', { type: 'button', onclick: () => d.close() }, tr('Đóng')), csv, xlsx, put));
  d.onclose = () => { d.remove(); io.done(); };
  if (s.src === 'files' && s.files?.length) files = await io.load(s.files);
  document.body.append(d); drawFiles(); read(); d.showModal();
}
