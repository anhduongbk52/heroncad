/** Thanh tab Model / Layout dưới khung vẽ, thiết lập trang và nút tỷ lệ khung nhìn. */
import { tr } from '../core/lang';
import type { Runner } from '../core/runner';
import { pt } from '../core/geom';
import { isVp, lockVp, scaleVp } from '../core/commands7';
import { SCALES, parseScale, scaleText } from '../core/scale';
import { Layout, PAPERS, paperName } from '../core/vport';
import { ask, el } from './dom';
import { MONO, NONE, inkOptions } from './ctb';

/** Hỏi một dòng chữ; check trả về lý do nếu chưa dùng được. */
function askName(title: string, def: string, check: (s: string) => string | null): Promise<string | null> {
  return new Promise(res => {
    const i = el('input', { value: def, ariaLabel: title }), why = el('p', { className: 'plot-info warn' }), d = el('dialog', { className: 'plot' });
    let out: string | null = null;
    const f = el('form', { onsubmit: (e: Event) => { e.preventDefault(); const bad = check(i.value.trim()); if (bad) { why.textContent = bad; return; } out = i.value.trim(); d.close(); } }, i, why, el('div', { className: 'acts' }, el('button', { type: 'button', onclick: () => d.close() }, tr('Hủy')), el('button', { className: 'main' }, tr('Đồng ý'))));
    d.append(el('h2', {}, title), f); d.onclose = () => { d.remove(); res(out); };
    document.body.append(d); d.showModal(); i.select();
  });
}
export interface LayoutUi { /** Vẽ lại mọi thứ sau khi bản vẽ đổi. */ refresh(): void; plot(): void; menu(items: ([string, () => void] | null)[], /** Mép trái trên màn hình. */ x: number): void; focus(): void; busy(): boolean }

/** Thiết lập trang của một layout: khổ giấy và hướng. */
export function pageSetup(h: Runner, l: Layout, done: () => void) {
  const known = paperName(l) in PAPERS, sel: HTMLSelectElement = el('select', {}, ...Object.entries(PAPERS).map(([k, [a, b]]) => el('option', { value: k }, `${k} (${a} × ${b})`)), el('option', { value: '' }, tr('Khổ khác')));
  sel.value = known ? paperName(l) : '';
  const num = (v: number, name: string) => el('input', { type: 'number', min: '50', max: '5000', step: '1', value: String(Number(v.toFixed(2))), ariaLabel: name });
  const land = el('select', {}, el('option', { value: '1' }, tr('Ngang', 'giấy')), el('option', { value: '' }, tr('Đứng', 'giấy'))); land.value = l.w >= l.h ? '1' : '';
  const w = num(l.w, tr('Bề rộng (mm)')), H = num(l.h, tr('Chiều cao (mm)')), own = el('label', {}, el('span', {}, tr('Cỡ (mm)')), el('span', { className: 'pair' }, w, H)), dir = el('label', {}, el('span', {}, tr('Hướng giấy')), land);
  const ink = el('select', {}, ...inkOptions([l.ctb ?? '*']).filter(([k]) => k !== MONO).map(([k, t]) => el('option', { value: k }, t))), inkRow = el('label', {}, el('span', {}, tr('Kiểu nét in')), ink); ink.value = inkOptions([l.ctb ?? '*']).find(([k]) => k.toLowerCase() === (l.ctb ?? NONE).toLowerCase())![0];
  const show = () => { own.hidden = !!sel.value; dir.hidden = !sel.value; };
  sel.onchange = show; show();
  const d = el('dialog', { className: 'plot page' });
  const apply = () => {
    const p = PAPERS[sel.value], [a, b] = p ? (land.value ? [p[1], p[0]] : p) : [w.valueAsNumber, H.valueAsNumber];
    if (!(a >= 50 && b >= 50 && a <= 5000 && b <= 5000)) return;
    if (Math.abs(a - l.w) > 1e-6 || Math.abs(b - l.h) > 1e-6) h.doc.updateLayout(l.id, { w: a, h: b, o: pt(0, 0), raw: undefined });
    const c = ink.value === NONE ? undefined : ink.value; if (c !== l.ctb) h.doc.updateLayout(l.id, { ctb: c });
    d.close(); done();
  };
  d.append(el('h2', {}, tr`Thiết lập trang: ${l.name}`), el('div', { className: 'plot-form' }, el('label', {}, el('span', {}, tr('Khổ giấy')), sel), dir, own, inkRow),
    el('div', { className: 'acts' }, el('button', { type: 'button', onclick: () => d.close() }, tr('Hủy')), el('button', { type: 'button', className: 'main', onclick: apply }, tr('Đồng ý'))));
  d.onclose = () => d.remove(); document.body.append(d); d.showModal();
}

export function layoutBar(h: Runner, ui: LayoutUi) {
  const bar = el('nav', { id: 'layouts', ariaLabel: tr('Mô hình và layout') }), box = el('span', { id: 'vp-box' });
  const act = (f: () => void) => { if (ui.busy()) return; h.cancel(true); f(); ui.refresh(); ui.focus(); };
  const add = () => act(() => { const cur = h.doc.layout ?? h.doc.layouts[0]; h.doc.begin(); const id = h.doc.addLayout(h.doc.layoutName(), { w: cur.w, h: cur.h }); h.go(id); h.doc.commit(); });
  const rename = async (l: Layout) => { const n = await askName(tr('Đổi tên layout'), l.name, s => h.doc.badLayout(s, l.id)); if (n && n !== l.name) act(() => h.doc.updateLayout(l.id, { name: n })); };
  const remove = async (l: Layout) => { const n = h.doc.list(l.id).length; if (!n || (await ask(tr('Xóa layout?'), tr`"${l.name}" có ${n} đối tượng trên giấy. Hình trong mô hình không bị ảnh hưởng.`, [['', tr('Hủy')], ['yes', tr('Xóa')]])) === 'yes') act(() => h.doc.removeLayout(l.id)); };
  let key = '';
  const update = () => {
    const d = h.doc, busy = ui.busy(), k = `${d.tab}|${busy}|${d.layouts.map(l => `${l.id}:${l.name}`).join('|')}`;
    if (k !== key) {
      key = k; bar.hidden = busy;
      const tab = (id: number, name: string, l?: Layout) => {
        const b = el('button', { role: 'tab', ariaSelected: String(d.tab === id), tabIndex: -1, onclick: () => act(() => h.go(id)), title: l ? tr('Bấm đúp để đổi tên, chuột phải để xem thêm') : '' }, name);
        if (l) b.ondblclick = () => { rename(l); };
        if (l) b.oncontextmenu = e => { e.preventDefault(); const { left } = b.getBoundingClientRect(); act(() => h.go(l.id)); ui.menu([[tr('Layout mới'), add], [tr('Sao chép layout'), () => act(() => h.go(h.doc.copyLayout(l.id, h.doc.layoutName(`${l.name} (`, ')'))))], [tr('Đổi tên...'), () => { rename(l); }], [tr('Xóa layout'), () => { remove(l); }], null, [tr('Thiết lập trang...'), () => pageSetup(h, h.doc.layout ?? l, () => act(() => {}))], [tr('In layout...'), ui.plot]], left); };
        return b;
      };
      bar.replaceChildren(tab(0, 'Model'), ...d.layouts.map(l => tab(l.id, l.name, l)), el('button', { className: 'add', title: tr('Layout mới'), ariaLabel: tr('Layout mới'), tabIndex: -1, onclick: add }, '+'));
      bar.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    ports();
  };
  /** Nút PAPER/MODEL, tỷ lệ và khóa của khung nhìn đang vào hoặc đang chọn. */
  const ports = () => {
    const d = h.doc, l = d.layout;
    if (!l) { box.replaceChildren(); return; }
    const b = el('button', { className: 'on', title: tr('Chuyển giữa giấy và mô hình (MS, PS)'), onclick: () => act(() => h.start(d.vp ? 'PSPACE' : 'MSPACE')) }, d.vp ? 'MODEL' : 'PAPER'), es = d.port ? [d.port] : [...h.sel].map(i => d.get(i)).filter(isVp);
    if (!es.length) { box.replaceChildren(b); return; }
    const k = es[0].k * l.u, same = es.every(e => Math.abs(e.k / es[0].k - 1) < 1e-9), locked = es.every(e => e.lock), set = (f: (e: (typeof es)[0]) => Parameters<typeof d.replace>[1]) => act(() => { d.begin(); for (const e of es) d.replace(e.id, f(e)); d.commit(); });
    const std = SCALES.find(([, v]) => Math.abs(v / k - 1) < 1e-6), s = el('select', { ariaLabel: tr('Tỷ lệ khung nhìn'), title: tr('Tỷ lệ khung nhìn'), disabled: locked, onchange: async () => {
      let v: number | null = +s.value;
      if (s.value === 'own') { const t = await askName(tr('Tỷ lệ khung nhìn (ví dụ 1:15)'), scaleText(k), x => (parseScale(x) ? null : tr('Nhập dạng 1:15 hoặc 2:1'))); v = t ? parseScale(t) : null; }
      if (v) { const z = v / l.u; set(e => (e.lock ? e : scaleVp(e, z))); } else { key = ''; update(); }
    } }, ...(std && same ? [] : [el('option', { value: '?' }, same ? scaleText(k) : tr('Nhiều giá trị'))]), ...SCALES.map(([n, v]) => el('option', { value: String(v) }, n)), el('option', { value: 'own' }, tr('Tự nhập...')));
    s.value = std && same ? String(std[1]) : '?';
    box.replaceChildren(b, s, el('button', { className: locked ? 'on' : '', title: tr('Khóa tỷ lệ để không lỡ tay đổi khi cuộn chuột'), ariaPressed: String(locked), onclick: () => set(e => lockVp(e, !locked)) }, locked ? tr('Đã khóa') : tr('Khóa', 'nút')));
  };
  return { bar, box, update };
}
