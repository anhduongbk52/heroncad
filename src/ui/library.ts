/** Bảng thư viện khối: chọn thư mục, tìm, xem hình, bấm hoặc kéo thả để chèn; mở từng file để lấy khối bên trong. */
import { tr } from '../core/lang';
import type { Pt } from '../core/geom';
import type { Doc } from '../core/doc';
import type { BlockDef } from '../core/blocks';
import { readDxf } from '../core/dxf';
import { decodeDxf } from '../core/dxf';
import { baseOf, dirOf } from '../core/refs';
import { LibItem, libBlocks, oneBlock, wholeFile } from '../core/library';
import { $, el } from './dom';
import { autosave as desk, isDwg } from './files';
import { icon } from './icons';
import { thumb } from './panels';

export interface LibHost { insert(it: LibItem, o: { k: number; rot: number; at?: Pt }): void; wait(m: string | null): Promise<void>; log(s: string, err?: boolean): void; close(): void; idle(): boolean; focus(): void }
const PAGE = 60, W = 80, H = 60, AUTO = { dwg: 3e6, dxf: 8e6 };
export const DRAG = 'application/x-heroncad-block';
const errText = (e: unknown) => String((e as Error).message ?? e).replace(/^Error invoking remote method '[^']*': (Error: )?/, '');
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
const mem = { dir: '', group: '', q: '', k: 1, rot: 0 };

export function libraryPane(host: LibHost) {
  const box = $('library'); let roots: string[] = [], files: string[] = [], more = false, shown = PAGE, open = '', dragging: { rel: string; block?: string } | null = null, turn = 0;
  const docs = new Map<string, Doc>(), pics = new Map<string, string>(), queue: { rel: string; img: HTMLElement }[] = []; let working = false, loaded = false;
  const key = (rel: string) => `${mem.dir}|${rel}`;
  async function read(rel: string): Promise<Doc> {
    const k = key(rel), hit = docs.get(k); if (hit) { docs.delete(k); docs.set(k, hit); return hit; }
    const d = readDxf(decodeDxf(await desk!.libRead({ dir: mem.dir, rel }))).doc; d.path = rel; docs.set(k, d); if (docs.size > 4) docs.delete(docs.keys().next().value!); return d;
  }
  const png = (b: BlockDef) => thumb(b, W, H, '#000', 4000).toDataURL('image/png');
  /** Dựng hình thu nhỏ từng file một, chỉ khi thẻ đang nằm trong tầm nhìn và không có lệnh nào chạy. */
  async function work() {
    if (working) return; working = true;
    try {
      while (queue.length) {
        if (!host.idle()) { await new Promise(r => setTimeout(r, 400)); continue; }
        const { rel, img } = queue.shift()!, k = key(rel), at = { dir: mem.dir, rel }; if (!img.isConnected || pics.has(k)) continue;
        try {
          const t = await desk!.libThumb(at); let s = t.img;
          if (!s && t.size <= (isDwg(rel) ? AUTO.dwg : AUTO.dxf)) { s = png(wholeFile(await read(rel), rel).def); void desk!.libKeep({ ...at, img: s }).catch(() => {}); }
          if (s) { pics.set(k, s); if (img.isConnected) put(img, s); } else img.title = tr('File lớn: bấm mũi tên để mở');
        } catch (e) { pics.set(k, ''); img.title = errText(e); img.classList.add('bad'); }
        await new Promise(r => setTimeout(r));
      }
    } finally { working = false; }
  }
  const put = (img: HTMLElement, s: string) => { if (s) img.replaceChildren(el('img', { src: s, alt: '', draggable: false })); };
  const watch = new IntersectionObserver(l => { for (const x of l) if (x.isIntersecting) { watch.unobserve(x.target); const img = x.target as HTMLElement; if (img.dataset.more) { shown += PAGE; draw(); return; } queue.push({ rel: img.dataset.rel!, img }); } void work(); }, { root: box, rootMargin: '60px' });
  async function take(rel: string, block?: string, at?: Pt) {
    await host.wait(tr`Đang đọc ${baseOf(rel)}...`);
    try { const d = await read(rel), it = block === undefined ? wholeFile(d, rel) : oneBlock(d, block); await host.wait(null); if (!it) return; if (!it.def.ents.length) { host.log(tr`${baseOf(rel)} không có hình nào trong Model.`, true); return; } host.insert(it, { k: mem.k, rot: (mem.rot * Math.PI) / 180, at }); }
    catch (e) { await host.wait(null); host.log(tr`Không đọc được ${baseOf(rel)}: ${errText(e)}`, true); }
  }
  const drag = (b: HTMLElement, rel: string, block?: string) => { b.draggable = true; b.ondragstart = e => { dragging = { rel, block }; e.dataTransfer!.setData(DRAG, block ?? rel); e.dataTransfer!.effectAllowed = 'copy'; }; b.ondragend = () => { dragging = null; }; };
  function card(rel: string) {
    const name = baseOf(rel).replace(/\.[^.]*$/, ''), img = el('span', { className: 'pic' }), k = key(rel); img.dataset.rel = rel;
    const s = pics.get(k); if (s) put(img, s); else if (s === undefined) watch.observe(img);
    const b = el('button', { type: 'button', className: 'block', title: `${rel}\n${tr('Bấm hoặc kéo vào bản vẽ để chèn')}`, onclick: () => void take(rel) }, img, el('span', { className: 'name' }, name)); drag(b, rel);
    const kids = el('div', { className: 'lib-kids' }), on = open === rel, x = el('button', { type: 'button', className: 'lib-open', html: icon('chevron'), title: tr('Các khối bên trong'), ariaLabel: tr`Các khối bên trong ${name}`, onclick: () => { open = on ? '' : rel; draw(); } }); x.ariaExpanded = String(on);
    if (on) void inside(rel, kids); return el('div', {}, el('div', { className: 'block-row' }, b, x), on ? kids : null);
  }
  async function inside(rel: string, to: HTMLElement) {
    to.replaceChildren(el('p', { className: 'hint' }, tr`Đang đọc ${baseOf(rel)}...`)); await new Promise(r => setTimeout(r, 30));
    try {
      const d = await read(rel), l = libBlocks(d); if (!to.isConnected) return; const q = fold(mem.q), pick = q && !fold(rel).includes(q) ? l.filter(b => fold(b.name).includes(q)) : l;
      to.replaceChildren(...(pick.length ? pick.slice(0, 200).map(b => { const img = el('span', { className: 'pic' }); put(img, png(b)); const n = el('button', { type: 'button', className: 'block', title: tr`Chèn khối ${b.name}`, onclick: () => void take(rel, b.name) }, img, el('span', { className: 'name' }, b.name)); drag(n, rel, b.name); return el('div', { className: 'block-row' }, n); }) : [el('p', { className: 'hint' }, tr('File này không có khối nào.'))]), pick.length > 200 ? el('p', { className: 'hint' }, tr`Còn ${pick.length - 200} khối nữa, hãy tìm theo tên.`) : '');
    } catch (e) { to.replaceChildren(el('p', { className: 'hint' }, errText(e))); }
  }
  const list = el('div', { className: 'scroll' }), find = el('input', { type: 'search', placeholder: tr('Tìm theo tên'), ariaLabel: tr('Tìm theo tên'), oninput: () => { mem.q = find.value; shown = PAGE; draw(); } }), folder = el('select', { ariaLabel: tr('Thư mục thư viện'), onchange: () => void go(folder.value) }), group = el('select', { ariaLabel: tr('Nhóm', 'thư viện'), onchange: () => { mem.group = group.value; shown = PAGE; draw(); } });
  const numb = (label: string, v: number, ok: (v: number) => boolean, set: (v: number) => void) => { const i = el('input', { type: 'number', step: 'any', value: String(v), oninput: () => { const x = i.valueAsNumber; i.ariaInvalid = String(!ok(x)); if (ok(x)) set(x); } }); return el('label', {}, label, i); };
  function draw() {
    watch.disconnect(); queue.length = 0; const q = fold(mem.q), l = files.filter(f => (!mem.group || dirOf(f) === mem.group || dirOf(f).startsWith(mem.group + '\\') || dirOf(f).startsWith(mem.group + '/')) && (!q || fold(baseOf(f)).includes(q) || f === open));
    const end = el('div', { className: 'lib-more' }); end.dataset.more = '1';
    list.replaceChildren(...(l.length ? l.slice(0, shown).map(card) : [el('p', { className: 'hint' }, !desk ? tr('Thư viện chỉ có ở bản cài trên máy.') : !mem.dir ? tr('Chọn thư mục có sẵn file DWG, DXF để làm thư viện.') : loaded ? tr('Không có bản vẽ nào khớp.') : tr('Đang tìm bản vẽ...'))]), ...(l.length > shown ? [end] : []), more ? el('p', { className: 'hint' }, tr`Thư mục quá nhiều file, chỉ hiện ${files.length} file đầu.`) : ''); if (l.length > shown) watch.observe(end);
  }
  function heads() { folder.replaceChildren(...roots.map(r => el('option', { value: r, title: r }, baseOf(r) || r))); folder.value = mem.dir; folder.hidden = !roots.length; folder.title = mem.dir; const gs = [...new Set(files.flatMap(f => { const o: string[] = []; for (let d = dirOf(f); d; d = dirOf(d)) o.push(d); return o; }))].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true })); if (!gs.includes(mem.group)) mem.group = ''; group.replaceChildren(el('option', { value: '' }, tr('Mọi nhóm')), ...gs.map(g => el('option', { value: g }, g))); group.value = mem.group; group.hidden = !gs.length; drop.disabled = again.disabled = !mem.dir; }
  async function go(dir: string) {
    const n = ++turn; mem.dir = dir; files = []; more = false; open = ''; shown = PAGE; loaded = false; try { localStorage.setItem('vicad.lib', dir); } catch { /* không nhớ được thì thôi */ } heads(); draw(); if (!dir) return;
    try { const r = await desk!.libIndex(dir); if (n !== turn) return; files = r.files.sort((a, b) => a.localeCompare(b, 'vi', { numeric: true })); more = r.more; } catch (e) { if (n === turn) host.log(errText(e), true); }
    if (n === turn) { loaded = true; heads(); draw(); }
  }
  const btn = (i: string, t: string, f: () => void) => el('button', { type: 'button', html: icon(i), title: t, ariaLabel: t, onclick: f });
  const add = btn('plus', tr('Thêm thư mục...'), async () => { const d = await desk?.libPick(); if (!d) return; if (!roots.includes(d)) roots.push(d); await go(d); }), drop = btn('trash', tr('Bỏ thư mục khỏi thư viện (không xóa file)'), async () => { await desk!.libDrop(mem.dir); roots = roots.filter(r => r !== mem.dir); await go(roots[0] ?? ''); }), again = btn('REGEN', tr('Tìm lại trong thư mục'), () => { pics.clear(); docs.clear(); void go(mem.dir); });
  add.disabled = !desk;
  box.replaceChildren(el('header', {}, el('span', { className: 'lib-title' }, tr('Thư viện khối')), el('span', {}, again, add, drop, el('button', { type: 'button', className: 'hide', title: tr('Đóng'), ariaLabel: tr('Đóng'), onclick: host.close }, '×'))), el('div', { className: 'lib-top' }, el('div', { className: 'lib-two' }, folder, group), find, el('div', { className: 'lib-opt' }, numb(tr('Tỷ lệ'), mem.k, v => Number.isFinite(v) && v !== 0, v => (mem.k = v)), numb(tr('Góc'), mem.rot, Number.isFinite, v => (mem.rot = v)))), list);
  let ready = false;
  return {
    /** Mở lần đầu mới đọc thư mục. */
    async show() { if (ready) return; ready = true; draw(); if (!desk) return; roots = await desk.libRoots(); let d = ''; try { d = localStorage.getItem('vicad.lib') ?? ''; } catch { /* dùng thư mục đầu */ } await go(roots.includes(d) ? d : roots[0] ?? ''); },
    dragging: () => !!dragging, drop(at: Pt) { const d = dragging; dragging = null; if (d) void take(d.rel, d.block, at); },
  };
}
