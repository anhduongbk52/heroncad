/** Hộp thoại bảng: lưới ô nhập, dán được từ Excel. */
import { tr } from '../core/lang';
import type { InsertS, Entity, Shape } from '../core/entities';
import { framesIn } from '../core/frame';
import { Al, TableData, tableOf } from '../core/table';
import type { Runner } from '../core/runner';
import { el } from './dom';

const BOM: [string, Al][] = [['STT', 1], [tr('Tên chi tiết'), 0], [tr('Quy cách'), 0], [tr('Vật liệu'), 1], ['SL', 1], [tr('Khối lượng (kg)'), 2], [tr('Ghi chú'), 0]];
const MAX = { r: 300, c: 30 };

export function tableDialog(h: Runner, run: (t: TableData, edit?: number) => void) {
  if (document.querySelector('dialog.table')) return;
  const sel = h.sel.size === 1 ? (h.doc.get([...h.sel][0]) as (Entity & InsertS) | undefined) : undefined, was = tableOf(sel as Shape | undefined);
  const k = framesIn(h.doc)[0]?.f.k ?? 1;
  const t: TableData = was ?? { title: tr('BẢNG KÊ VẬT LIỆU'), h: Number((2.5 * k).toFixed(4)), cols: BOM.map(([, al]) => ({ w: null, al })), rows: [BOM.map(([n]) => n), ...[1, 2, 3].map(i => BOM.map((_, j) => (j ? '' : String(i))))] };
  let at = { r: 1, c: 1 };
  const title = el('input', { value: t.title, oninput: () => (t.title = title.value) }), height = el('input', { value: String(t.h), className: 'num' }), grid = el('table'), msg = el('p', { className: 'hint' });
  const cell = (r: number, c: number) => grid.querySelector<HTMLTextAreaElement>(`[data-at="${r},${c}"]`);
  const focus = (r: number, c: number) => cell(Math.max(0, Math.min(t.rows.length - 1, r)), Math.max(0, Math.min(t.cols.length - 1, c)))?.focus();
  const grow = (r: number, c: number) => {
    while (t.cols.length < Math.min(c, MAX.c)) { t.cols.push({ w: null, al: 0 }); t.rows.forEach(x => x.push('')); }
    while (t.rows.length < Math.min(r, MAX.r)) t.rows.push(t.cols.map(() => ''));
  };
  function draw() {
    const opts: [Al, string][] = [[0, tr('Trái')], [1, tr('Giữa')], [2, tr('Phải')]];
    grid.replaceChildren(
      el('thead', {}, el('tr', {}, el('th', {}, ''), ...t.cols.map((c, j) => {
        const w = el('input', { value: c.w === null ? '' : String(Number(c.w.toFixed(3))), placeholder: tr('Tự động'), title: tr('Bề rộng cột, để trống thì theo nội dung'), ariaLabel: tr`Bề rộng cột ${j + 1}`, onchange: () => { const v = parseFloat(w.value.replace(',', '.')); c.w = v > 0 ? v : null; w.value = c.w === null ? '' : String(c.w); } });
        const a = el('select', { title: tr('Căn chữ'), ariaLabel: tr`Căn chữ cột ${j + 1}`, onchange: () => (c.al = +a.value as Al) }, ...opts.map(([v, l]) => el('option', { value: String(v) }, l))); a.value = String(c.al);
        return el('th', {}, el('div', {}, w, a));
      }))),
      el('tbody', {}, ...t.rows.map((r, i) => el('tr', { className: i ? '' : 'head' }, el('th', {}, i ? String(i) : ''), ...r.map((v, j) => {
        const c = el('textarea', { value: v, rows: v.split('\n').length, spellcheck: false, ariaLabel: tr`Hàng ${i}, cột ${j + 1}`,
          oninput: () => { r[j] = c.value; c.rows = c.value.split('\n').length; }, onfocus: () => { at = { r: i, c: j }; },
          onkeydown: e => {
            if (e.key === 'Enter' && !e.altKey && !e.shiftKey) { e.preventDefault(); if (i === t.rows.length - 1 && t.rows.length < MAX.r) { grow(i + 2, 0); draw(); } focus(i + 1, j); }
            else if (e.key === 'Enter' && e.altKey) { e.preventDefault(); c.setRangeText('\n', c.selectionStart, c.selectionEnd, 'end'); c.dispatchEvent(new Event('input')); }
            else if (e.key === 'ArrowDown' && c.selectionEnd === c.value.length) { e.preventDefault(); focus(i + 1, j); } else if (e.key === 'ArrowUp' && !c.selectionStart) { e.preventDefault(); focus(i - 1, j); }
          },
          onpaste: e => {
            const s = e.clipboardData?.getData('text/plain') ?? '';
            if (!/\t/.test(s) && !/\n./.test(s.trim())) return;
            e.preventDefault();
            const rows = tsv(s); grow(i + rows.length, j + Math.max(...rows.map(x => x.length)));
            rows.forEach((x, a) => x.forEach((v, b) => { if (t.rows[i + a] && j + b < t.cols.length) t.rows[i + a][j + b] = v; }));
            msg.textContent = tr`Đã dán ${rows.length} hàng.`; draw(); focus(i, j);
          } });
        c.dataset.at = `${i},${j}`;
        return el('td', {}, c);
      })))));
  }
  const btn = (l: string, f: () => void) => el('button', { type: 'button', onclick: () => { f(); draw(); focus(at.r, at.c); } }, l);
  const d = el('dialog', { className: 'table' }, el('h2', {}, was ? tr('Sửa bảng') : tr('Bảng')),
    el('div', { className: 'table-top' }, el('label', {}, tr('Tiêu đề'), title), el('label', {}, tr('Chiều cao chữ'), height)),
    el('div', { className: 'table-tools' }, btn(tr('Thêm hàng'), () => { if (t.rows.length < MAX.r) t.rows.splice(++at.r, 0, t.cols.map(() => '')); }), btn(tr('Xóa hàng'), () => { if (t.rows.length > 1) t.rows.splice(at.r, 1); }),
      btn(tr('Thêm cột'), () => { if (t.cols.length < MAX.c) { at.c++; t.cols.splice(at.c, 0, { w: null, al: 0 }); t.rows.forEach(r => r.splice(at.c, 0, '')); } }), btn(tr('Xóa cột'), () => { if (t.cols.length > 1) { t.cols.splice(at.c, 1); t.rows.forEach(r => r.splice(at.c, 1)); } })),
    el('div', { className: 'grid' }, grid), el('p', { className: 'hint' }, tr('Enter xuống ô dưới, Alt+Enter xuống dòng trong ô. Có thể dán thẳng vùng ô chép từ Excel.')), msg,
    el('form', { method: 'dialog' }, el('button', { value: '' }, tr('Hủy')), el('button', { type: 'button', className: 'main', onclick: () => {
      const v = parseFloat(height.value.replace(',', '.'));
      if (!(v > 0)) { msg.textContent = tr('Chiều cao chữ phải lớn hơn 0.'); msg.classList.add('warn'); height.focus(); return; }
      t.h = v; d.close(); run({ ...t, rows: t.rows.map(r => r.map(s => s.trim())) }, was ? sel!.id : undefined);
    } }, was ? tr('Cập nhật') : tr('Chọn vị trí...'))));
  d.onclose = () => d.remove();
  document.body.append(d); draw(); d.showModal(); focus(1, 1);
}
/** Tách văn bản chép từ Excel; ô có xuống dòng được Excel bọc trong dấu nháy. */
export function tsv(s: string): string[][] {
  const rows: string[][] = [['']];
  let q = false;
  s = s.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; i < s.length; i++) {
    const r = rows[rows.length - 1], ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { r[r.length - 1] += '"'; i++; } else q = false; } else r[r.length - 1] += ch; }
    else if (ch === '"' && !r[r.length - 1]) q = true;
    else if (ch === '\t') r.push(''); else if (ch === '\n') rows.push(['']); else r[r.length - 1] += ch;
  }
  return rows;
}
