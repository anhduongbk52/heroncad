/** Hộp thoại chia ô của tab Model (VPORTS), như hộp Viewports của AutoCAD: kiểu có sẵn, các cách chia đã lưu, xem trước. */
import { same } from '../core/blocks';
import { tr } from '../core/lang';
import type { Runner } from '../core/runner';
import type { Tile } from '../core/tiles';
import { badSet, divide, named, openSet, putTiles, storeSet, tilesOf } from '../core/vports';
import { ask, el } from './dom';

const STD: [string, string][] = [['1', tr('Một ô')], ['2V', tr('Hai ô: trái phải')], ['2H', tr('Hai ô: trên dưới')], ['3R', tr('Ba ô: ô lớn bên phải')], ['3L', tr('Ba ô: ô lớn bên trái')], ['3A', tr('Ba ô: ô lớn ở trên')], ['3B', tr('Ba ô: ô lớn ở dưới')], ['3V', tr('Ba ô: ba cột')], ['3H', tr('Ba ô: ba hàng')], ['4', tr('Bốn ô bằng nhau')]];

/** aspect: tỷ lệ ngang trên đứng của vùng vẽ, để hình xem trước đúng dáng. */
export function vportsDialog(h: Runner, aspect: number, changed: () => void, focus: () => void) {
  if (document.querySelector('dialog.vports')) return;
  const { d: doc, ts, i } = tilesOf(h);
  /** Mục đang chọn: 'now' là giữ cách đang hiện, 'std:' kiểu có sẵn, 'set:' cách đã lưu. */
  let cur = 'now';
  const list = el('div', { className: 'ls-list', role: 'listbox', ariaLabel: tr('Cách chia') }), box = el('div', { className: 'vp-pic', style: `aspect-ratio:${Math.max(0.4, Math.min(3, aspect))}` }), msg = el('p', { className: 'hint', role: 'status' });
  const btn = (t: string, f: () => void) => el('button', { type: 'button', onclick: f }, t);
  const to = el('select', { onchange: () => draw() }, el('option', { value: 'all' }, tr('Cả vùng vẽ')), el('option', { value: 'one' }, tr('Ô đang làm việc'))), name = el('input', { placeholder: tr('Để trống thì không lưu'), oninput: () => { msg.textContent = ''; } });
  const ren = btn(tr('Đổi tên...'), () => rename()), del = btn(tr('Xóa', 'kiểu'), () => void remove()), ok = el('button', { type: 'submit', className: 'main' }, 'OK');
  const act = (f: () => void) => { doc.run(f); changed(); draw(); };
  const picked = () => (cur.startsWith('set:') ? named(doc, cur.slice(4)) : undefined);
  /** Kết quả của mục đang chọn: các ô và ô làm việc; câu báo nếu không dùng được. */
  function result(): { ts: Tile[]; i: number } | string {
    const s = picked(); if (s) { const got = openSet(doc, s); return got ? { ts: got, i: 0 } : tr`Cách chia "${s.name}" bị hỏng, không mở được.`; }
    if (cur === 'now') return { ts: [...ts], i };
    const all = to.value === 'all' || ts.length < 2, got = divide(ts, i, cur.slice(4), all); return got ? { ts: got, i: all ? 0 : i } : tr('Ô đang làm việc quá nhỏ, không chia thêm được.');
  }
  function draw() {
    if (cur.startsWith('set:') && !picked()) cur = 'now';
    const item = (k: string, l: string, sub?: string) => el('button', { type: 'button', role: 'option', ariaSelected: String(k === cur), className: k === cur ? 'on' : '', onclick: () => { cur = k; msg.textContent = ''; draw(); }, ondblclick: () => form.requestSubmit() }, el('b', {}, l), sub ? el('small', {}, sub) : null);
    const at = list.scrollTop; list.replaceChildren(item('now', tr('Đang hiện'), tr`${ts.length} ô`), ...STD.map(([k, l]) => item('std:' + k, l)), ...(doc.tileSets.length ? [el('h3', {}, tr('Đã lưu')), ...doc.tileSets.map(s => item('set:' + s.name, s.name, tr`${s.recs.length} ô`))] : [])); list.scrollTop = at;
    const r = result(), bad = typeof r === 'string'; ok.disabled = bad; if (bad) msg.textContent = r;
    box.replaceChildren(...(bad ? [] : r.ts.map((t, j) => el('span', { className: j === r.i ? 'on' : '', style: `left:${t.r.x0 * 100}%;bottom:${t.r.y0 * 100}%;width:${(t.r.x1 - t.r.x0) * 100}%;height:${(t.r.y1 - t.r.y0) * 100}%` }))));
    to.disabled = !cur.startsWith('std:') || ts.length < 2; ren.disabled = del.disabled = !picked();
  }
  function rename() {
    const s = picked(), n = name.value.trim(); if (!s) return;
    if (!n || n === s.name) { msg.textContent = tr('Gõ tên mới vào ô Tên rồi bấm Đổi tên.'); name.focus(); return; }
    const bad = badSet(n) ?? (!same(n, s.name) && named(doc, n) ? tr`Đã có cách chia "${n}".` : null); if (bad) { msg.textContent = bad; return; }
    cur = 'set:' + n; name.value = ''; act(() => { doc.tileSets = doc.tileSets.map(x => (x === s ? { ...x, name: n } : x)); });
  }
  async function remove() {
    const s = picked(); if (!s || (await ask(tr('Xóa cách chia?'), tr`"${s.name}" sẽ bị xóa. Có thể lấy lại bằng Ctrl+Z.`, [['', tr('Hủy')], ['ok', tr('Xóa', 'kiểu')]])) !== 'ok') return;
    act(() => { doc.tileSets = doc.tileSets.filter(x => x !== s); });
  }
  async function done() {
    const r = result(), n = name.value.trim(); if (typeof r === 'string') return;
    const bad = n && badSet(n); if (bad) { msg.textContent = bad; name.focus(); return; }
    if (n && named(doc, n) && (await ask(tr('Lưu cách chia'), tr`Đã có cách chia "${n}". Ghi đè?`, [['', tr('Hủy')], ['ok', tr('Ghi đè')]])) !== 'ok') return;
    if (n) { doc.run(() => storeSet(doc, n, r.ts, r.i)); h.log(tr`Đã lưu cách chia "${n}".`); }
    if (cur !== 'now') putTiles(doc, r.ts, r.i);
    dlg.close(); changed();
  }
  const form = el('form', { onsubmit: (e: SubmitEvent) => { e.preventDefault(); void done(); } },
    el('div', { className: 'ls-body' }, list, el('div', { className: 'vp-side' }, box, el('label', {}, el('span', {}, tr('Áp dụng cho')), to), el('label', {}, el('span', {}, tr('Tên')), name), el('div', { className: 'vp-set' }, ren, del))),
    msg, el('div', { className: 'acts' }, btn(tr('Hủy'), () => dlg.close()), ok));
  const dlg = el('dialog', { className: 'lstates vports' }, el('h2', {}, tr('Chia ô màn hình')), form);
  dlg.onclose = () => { dlg.remove(); focus(); };
  document.body.append(dlg); draw(); dlg.showModal(); (list.querySelector('.on') as HTMLElement | null)?.focus();
}
