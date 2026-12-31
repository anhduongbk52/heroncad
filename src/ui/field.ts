/** Hộp thoại trường (FIELD): ghép chữ thường với trường, xem trước, chọn đối tượng trên bản vẽ. */
import { tr } from '../core/lang';
import { FldEnv, HOST, evalTpl, isNumeric, pieces, propsFor, refsIn, split } from '../core/field';
import { STD, lackProps, propVar } from '../core/dwgprops';
import { PROP_NAMES } from './dwgprops';
import { noteFrames, notesOf, pickCells } from '../core/tabpick';
import { seenEnv, tabNames } from '../core/table';
import { Easy, Names } from '../core/easy';
import { bbox } from '../core/entities';
import { pt } from '../core/geom';
import type { Runner } from '../core/runner';
import { el } from './dom';

/** Tạm cất các hộp thoại; hàm trả về mở lại chúng. */
function away(hide: HTMLDialogElement[]) {
  const closers = hide.map(d => d.onclose);
  hide.forEach(d => { d.onclose = null; d.close(); });
  return () => hide.forEach((d, i) => { d.showModal(); d.onclose = closers[i]; });
}
/** Tạm cất các hộp thoại, bấm một ô (area: hai góc của một vùng) trên bản vẽ rồi mở lại. done nhận null khi nhấn Esc. */
export function pickRef(h: Runner, hide: HTMLDialogElement[], area: boolean, own: number | undefined, done: (ref: string | null) => void, bad?: (id: number) => string | undefined) {
  const back = away(hide);
  h.exec({ name: 'FIELD', label: tr('Trường...'), aliases: [], group: '' }, pickCells(h, area, own, r => queueMicrotask(() => { back(); done(r); }), e => bad?.(e.id)));
}
/** Tạm cất các hộp thoại, chọn một đối tượng trên bản vẽ rồi mở lại; nhấn Esc cũng mở lại. */
export function pickObject(h: Runner, hide: HTMLDialogElement[], done: (id: number) => void) {
  const back = away(hide);
  h.exec({ name: 'FIELD', label: tr('Trường...'), aliases: [], group: '' }, (function* () {
    let id: number | undefined;
    try { const a = yield { kind: 'pick' as const, msg: tr('Chọn đối tượng cho trường') }; if (a && 'id' in a) id = a.id; } finally { queueMicrotask(() => { back(); if (id !== undefined) done(id); }); }
  })());
}
/** Giải thích các bảng khác mà mẫu t trỏ tới, mỗi bảng một dòng; nút Xem tạm cất hộp thoại và khung bảng trên bản vẽ. */
export function tabNotes(h: Runner, t: string, names: Names, hide: () => HTMLDialogElement[], done: () => void): HTMLElement[] {
  return notesOf(h.doc, t, names).map(n => {
    if (!n.e) return el('div', { className: 'warn' }, tr`${n.label}: bảng này không còn trong bản vẽ.`);
    const on = h.doc.list().includes(n.e), vals = n.cells.map(c => (c.s === undefined ? c.ref : `${c.ref} = ${c.s.replace(/\s+/g, ' ').trim() || '""'}`)).join(', ');
    const see = el('button', { type: 'button', disabled: !on, title: on ? '' : tr('Bảng nằm ở trang khác'), onclick: () => {
      const back = away(hide()), fs = noteFrames(n), b = fs.length ? bbox(fs[0]) : undefined;
      h.exec({ name: 'FIELD', label: tr('Trường...'), aliases: [], group: '' }, (function* () {
        try { yield { kind: 'point' as const, noSnap: true, msg: tr`${n.label} đang được khung. Bấm chuột hoặc Enter để quay lại`, preview: () => fs }; } finally { queueMicrotask(() => { if (b) h.view?.previous(); back(); done(); }); }
      })());
      if (b) { const k = Math.max(b.x1 - b.x0, b.y1 - b.y0) * 0.3; h.view?.window(pt(b.x0 - k, b.y0 - k), pt(b.x1 + k, b.y1 + k)); }
    } }, tr('Xem'));
    return el('div', {}, el('b', {}, n.label), el('span', {}, tr`${n.title} (${n.e.def.tab.rows.length} hàng, ${n.e.def.tab.cols.length} cột)`), el('span', {}, vals), see);
  });
}
const DATES = ['dd/MM/yyyy', 'd/M/yyyy', 'M/d/yyyy', 'yyyy-MM-dd', 'd MMMM yyyy', 'MMMM yyyy', 'yyyy', 'HH:mm', 'dd/MM/yyyy HH:mm'];
const PROP: Record<string, string> = { Area: tr('Diện tích'), Length: tr('Chiều dài'), Circumference: tr('Chu vi'), Radius: tr('Bán kính'), Diameter: tr('Đường kính'), Center: tr('Tâm'), StartPoint: tr('Điểm đầu'), EndPoint: tr('Điểm cuối'), Angle: tr('Góc'), TotalAngle: tr('Góc mở'), InsertionPoint: tr('Điểm chèn'), Rotation: tr('Góc xoay'), Height: tr('Chiều cao'), TextString: tr('Nội dung chữ'), Name: tr('Tên khối'), Measurement: tr('Giá trị đo'), NumberOfVertices: tr('Số đỉnh'), Layer: tr('Layer'), Linetype: tr('Kiểu nét') };
type Cat = 'date' | 'prop' | 'file' | 'object' | 'tab' | 'login' | 'expr';

export interface FieldOpts { /** Chèn vào chữ đang gõ. */ ins?: boolean; /** Đóng hộp thoại mà không lấy trường. */ quit?: () => void; /** Mẫu đang sửa. */ t?: string; /** Đặt vào ô bảng, công thức tính được theo ô. */ env?: FldEnv; host?: HTMLDialogElement; cell?: boolean; /** Loại trường mở sẵn. */ cat?: Cat; /** Bảng chứa ô đang sửa. */ own?: number; /** Vì sao không bấm được ô của bảng này trên bản vẽ. */ bad?: (id: number) => string | undefined }
export function fieldDialog(h: Runner, o: FieldOpts, done: (t: string, v: string) => void) {
  if (document.querySelector('dialog.field')) return;
  const env = () => o.env ?? seenEnv(h.doc.env())();
  const names = tabNames(h.doc, o.own), z = new Easy(names), P = pieces(o.t ?? ''), c = P.length === 1 && P[0].code ? split(P[0].s) : null, own = c?.ev === 'AcExpr' ? z.show(o.t!) : null; // sửa một công thức đơn: ô Công thức giữ nội dung, ô Nội dung để trống
  let cat: Cat = 'date', id = refsIn(o.t ?? '')[0] ?? ([...h.sel].length === 1 && !o.cell && !o.ins ? [...h.sel][0] : 0);
  const sel = (opts: [string, string][], v: string, label: string, on = () => side()) => { const s = el('select', { ariaLabel: label, onchange: on }, ...opts.map(([k, l]) => el('option', { value: k }, l))); s.value = v; return s; };
  const text = el('textarea', { value: own !== null || !o.t ? '' : z.show(o.t, true) ?? o.t, rows: 3, spellcheck: false, ariaLabel: tr('Nội dung'), oninput: () => show() });
  const cats = sel([['date', tr('Ngày giờ')], ['prop', tr('Thuộc tính bản vẽ')], ['file', tr('Tên file')], ['object', tr('Đối tượng')], ['tab', tr('Tên layout')], ['login', tr('Tên người dùng')], ['expr', tr('Công thức')]], cat, tr('Loại trường'), () => { cat = cats.value as Cat; draw(); });
  const box = el('div', { className: 'field-opts' }), demo = el('output', {}), out = el('output', {}), msg = el('p', { className: 'hint warn' }), notes = el('div', { className: 'tab-notes' });
  const pname = sel([...h.doc.info.custom.map(([k]): [string, string] => [`CustomDP.${k}`, k]), ...lackProps(h.doc).map((u): [string, string] => [`CustomDP.${u.name}`, tr`${u.name} (chưa có)`]), ...STD.map(([k, v]): [string, string] => [v, PROP_NAMES[k]])], '', tr('Tên thuộc tính')); pname.selectedIndex = 0;
  const custom = el('input', { value: DATES[0], ariaLabel: tr('Mẫu ngày'), oninput: () => side() });
  const dates = sel(DATES.map(f => [f, evalTpl(`%<\\AcVar Date \\f "${f}">%`, { ...env(), now: HOST.now() }) ?? f]), DATES[0], tr('Dạng ngày'), () => { custom.value = dates.value; side(); });
  const part = sel([['2', tr('Chỉ tên')], ['6', tr('Tên và đuôi file')], ['7', tr('Cả đường dẫn')], ['1', tr('Chỉ thư mục')]], '2', tr('Phần hiển thị'));
  const kase = sel([['0', tr('Giữ nguyên')], ['1', tr('CHỮ HOA')], ['2', tr('chữ thường')], ['3', tr('Hoa đầu câu')], ['4', tr('Hoa Đầu Từ')]], '0', tr('Kiểu chữ hoa'));
  const prop = el('select', { ariaLabel: tr('Thuộc tính'), onchange: () => draw() });
  const prec = sel([...Array(9).keys()].map(n => [String(n), n ? '0.' + '0'.repeat(n) : '0']), '2', tr('Số lẻ'));
  const factor = el('input', { value: '1', className: 'num', ariaLabel: tr('Hệ số nhân'), oninput: () => side() }), pre = el('input', { className: 'num', ariaLabel: tr('Tiền tố'), oninput: () => side() }), suf = el('input', { className: 'num', ariaLabel: tr('Hậu tố'), oninput: () => side() });
  const zeros = el('input', { type: 'checkbox', checked: true, onchange: () => side() });
  const expr = el('input', { value: '', placeholder: o.cell ? 'Sum(C3:C5)*1.1' : '2*(100+50)', ariaLabel: tr('Công thức'), oninput: () => side() });
  const lab = (l: string, ...k: HTMLElement[]) => el('label', {}, l, ...k);
  const nums = () => [lab(tr('Số lẻ'), prec), lab(tr('Hệ số nhân'), factor), lab(tr('Tiền tố'), pre), lab(tr('Hậu tố'), suf), el('label', { className: 'check' }, zeros, tr('Bỏ số 0 ở cuối'))];
  const clean = (s: string) => s.replace(/["\],%\\]/g, '');
  const numF = () => { const k = parseFloat(factor.value.replace(',', '.')); return `%lu2%pr${prec.value}${zeros.checked ? '%zs8' : ''}${k && k !== 1 ? `%ct8[${k}]` : ''}${pre.value || suf.value ? `%ps[${clean(pre.value)},${clean(suf.value)}]` : ''}`; };
  /** Định dạng số: không đụng vào các ô chọn thì giữ đúng mã đang có. */
  let was: string | undefined; const keepF = () => { const f = numF(); return c?.ev === 'AcExpr' && f === was ? c.fmt : f; };
  /** Cả nội dung ở dạng mã trường. */
  const full = () => (text.value ? z.read(text.value, true, !!o.cell) ?? text.value : code());
  const obj = () => (id ? env().get(id) : undefined);
  /** Mã của trường đang chọn, rỗng khi chưa đủ. */
  const code = (): string => {
    const tc = +kase.value ? `%tc${kase.value}` : '', q = (b: string, f: string) => `%<\\${b}${f && ` \\f "${f}"`}>%`;
    if (cat === 'date') return q('AcVar Date', clean(custom.value));
    if (cat === 'prop') return q(`AcVar ${pname.value}`, tc);
    if (cat === 'file') return q('AcVar Filename', `${tc}%fn${part.value}`);
    if (cat === 'tab') return q('AcVar ctab', tc); if (cat === 'login') return q('AcVar Login', tc);
    if (cat === 'expr') return expr.value.trim() ? q(`AcExpr (${z.expr(expr.value.replace(/^\s*=/, '').trim())})`, keepF()) : '';
    const e = obj(); return e && prop.value ? q(`AcObjProp Object(%<\\_ObjId ${id}>%).${prop.value}`, isNumeric(e, prop.value) ? numF() : /Point|Center/.test(prop.value) ? `%lu2%pt3%pr${prec.value}` : /Angle|Rotation/.test(prop.value) ? `%au0%pr${prec.value}` : tc) : '';
  };
  const val = (t: string) => evalTpl(t, env());
  function side() { const c = code(); demo.value = c ? val(c) ?? tr('(chưa có giá trị, lưu bản vẽ trước)') : '---'; add.disabled = !c; show(); }
  function show() { z.miss = []; const t = full(); out.value = t ? val(t) ?? '---' : ''; ok.disabled = !t; msg.textContent = z.miss.length ? tr`Không có ${[...new Set(z.miss)].join(', ')} trong bản vẽ.` : ''; const l = tabNotes(h, t, names, () => (o.host ? [o.host, d] : [d]), () => (cat === 'expr' && !text.value ? expr : text).focus()); notes.replaceChildren(...l); }
  function draw() {
    const e = obj(), was = prop.value, ps = e ? propsFor(e) : [];
    prop.replaceChildren(...ps.map(p => el('option', { value: p }, PROP[p] ?? p))); prop.value = ps.includes(was) ? was : ps[0] ?? '';
    const pick = el('button', { type: 'button', onclick: () => pickObject(h, o.host ? [o.host, d] : [d], x => { id = x; draw(); }) }, e ? tr('Chọn đối tượng khác...') : tr('Chọn đối tượng...'));
    box.replaceChildren(...(cat === 'date' ? [lab(tr('Dạng ngày'), dates), lab(tr('Mẫu ngày'), custom)] : cat === 'file' ? [lab(tr('Phần hiển thị'), part), lab(tr('Kiểu chữ hoa'), kase)] : cat === 'prop' ? [lab(tr('Tên thuộc tính'), pname), lab(tr('Kiểu chữ hoa'), kase), el('p', { className: 'hint' }, tr('Thêm hoặc sửa thuộc tính bằng lệnh DWGPROPS.'))] : cat === 'tab' || cat === 'login' ? [lab(tr('Kiểu chữ hoa'), kase)]
      : cat === 'expr' ? [lab(tr('Công thức'), expr), el('div', { className: 'field-pick' }, from(tr('Lấy ô...'), tr('Bấm một ô của bảng trên bản vẽ'), false), from(tr('Tổng vùng...'), tr('Bấm hai góc của vùng ô trên bản vẽ'), true)), ...nums()] : [pick, ...(e ? [lab(tr('Thuộc tính'), prop), ...(isNumeric(e, prop.value) ? nums() : /Point|Center|Angle|Rotation/.test(prop.value) ? [lab(tr('Số lẻ'), prec)] : [lab(tr('Kiểu chữ hoa'), kase)])] : [el('p', { className: 'hint' }, tr('Trường lấy diện tích, chiều dài, bán kính... và đổi theo đối tượng.'))])]));
    side();
  }
  /** Nút bấm ô trên bản vẽ rồi viết địa chỉ vào chỗ con trỏ của công thức. */
  function from(l: string, title: string, sum: boolean) { return el('button', { type: 'button', title, onclick: () => { const a = expr.selectionStart ?? expr.value.length, b = expr.selectionEnd ?? a; pickRef(h, o.host ? [o.host, d] : [d], sum, o.own, r => { if (r) { r = z.ref(r); expr.setRangeText(sum ? `Sum(${r})` : r, a, b, 'end'); side(); } expr.focus(); }, o.bad); } }, l); }
  const add = el('button', { type: 'button', onclick: () => { text.setRangeText(z.show(code(), true) ?? code(), text.selectionStart, text.selectionEnd, 'end'); text.focus(); show(); } }, tr('Chèn vào nội dung'));
  let took = false;
  const ok = el('button', { type: 'button', className: 'main', onclick: () => { const t = full().trim(); if (!t) return; took = true; d.close(); done(t, val(t) ?? '----'); } }, o.t !== undefined || o.cell ? tr('Cập nhật') : o.ins ? tr('Chèn') : tr('Chọn vị trí...'));
  const d = el('dialog', { className: 'field' }, el('h2', {}, o.t !== undefined ? tr('Sửa trường') : tr('Trường')),
    el('div', { className: 'field-body' }, el('div', { className: 'field-opts' }, lab(tr('Loại trường'), cats), box), el('div', { className: 'field-opts' }, lab(tr('Giá trị'), demo), add)),
    el('label', { className: 'field-text' }, tr('Nội dung'), text), el('p', { className: 'hint' }, tr('Để trống nếu chỉ cần một trường. Có thể gõ chữ thường xen giữa các trường; {=...} là một công thức, ví dụ d{=Table1!B2}x8.')), el('label', { className: 'field-out' }, tr('Kết quả'), out), notes, msg,
    el('form', { method: 'dialog' }, el('button', { value: '' }, tr('Hủy')), ok));
  d.onclose = () => { if (d.open) return; d.remove(); if (!took) o.quit?.(); }; // sự kiện của lần tạm cất có thể tới sau khi đã mở lại
  // Sửa một trường đơn: hiện lại đúng loại đang dùng
  if (c?.ev === 'AcObjProp') cat = 'object'; else if (c?.ev === 'AcExpr') { cat = 'expr'; expr.value = own?.slice(1) ?? ''; const f = c.fmt, n = /%pr(\d+)/.exec(f), k = /%ct8\[([-\d.eE]+)\]/.exec(f), s = /%ps\[([^,\]]*),([^\]]*)\]/.exec(f); prec.value = String(Math.min(8, n ? +n[1] : HOST.prec)); zeros.checked = !!(+(/%zs(\d+)/.exec(f)?.[1] ?? 0) & 8); if (k) factor.value = k[1]; if (s) { pre.value = s[1]; suf.value = s[2]; } was = numF(); } else if (c && /^filename$/i.test(c.body)) cat = 'file'; else if (c && /^ctab$/i.test(c.body)) cat = 'tab'; else if (c?.ev === 'AcVar' && propVar(c.body, undefined) !== undefined) { const v = c.body.toLowerCase(), op = [...pname.options].find(x => x.value.toLowerCase() === v); if (op) { cat = 'prop'; pname.value = op.value; } } else if (!o.t && id && !o.cell) cat = 'object';
  if (!o.t && o.cat) cat = o.cat;
  { const m = c && /%tc([0-4])/.exec(c.fmt); if (m) kase.value = m[1]; }
  cats.value = cat; document.body.append(d); draw();
  if (c?.ev === 'AcObjProp') { prop.value = /\.(\w+)$/.exec(c.body)?.[1] ?? prop.value; draw(); }
  d.showModal(); if (own !== null) { expr.focus(); expr.setSelectionRange(expr.value.length, expr.value.length); } else (o.t ? text : cats).focus();
}
