/** Ribbon: tab, nhóm lệnh và thanh truy cập nhanh. Cách sắp nhóm theo AutoCAD để người quen dùng khỏi học lại. */
import { tr } from '../core/lang';
import type { Command } from '../core/runner';
import { MINE } from '../core/usercmd';
import { el } from './dom';
import { icon } from './icons';

/** Một cách gọi khác của lệnh: chạy cmd rồi trả lời ngay câu hỏi đầu bằng arg. */
interface Macro { cmd: string; arg: string; label: string; pic: string }
type One = string | Macro;
/** Một lệnh, hoặc nhiều lệnh dưới cùng một nút có mũi tên. */
type Item = One | One[];
interface Group {
  title: string;
  /** Nút lớn có nhãn bên dưới. */ big?: Item[];
  /** Lưới nút chỉ có hình, xếp theo hàng, cols cột. */ icons?: Item[]; cols?: number;
  /** Ba hàng nút nhỏ có nhãn. */ small?: Item[];
  /** Id vùng do nơi khác vẽ; đứng trên lưới icons. */ slot?: string;
  /** Lệnh ít dùng, mở ra từ tiêu đề nhóm. */ more?: string[];
  /** Lệnh mở hộp thoại của nhóm, nút nhỏ ở góc. */ dlg?: string;
  /** Hình khi nhóm bị thu gọn. */ pic?: string;
  /** Cửa sổ hẹp thì nhóm có số nhỏ thu gọn trước. */ hold?: number;
}
const m = (cmd: string, arg: string, label: string, pic: string): Macro => ({ cmd, arg, label, pic });
const DIMS = ['DIMLINEAR', 'DIMALIGNED', 'DIMANGULAR', 'DIMARC', 'DIMRADIUS', 'DIMDIAMETER', 'DIMORDINATE', 'QDIM', 'DIMCONTINUE', 'DIMBASELINE'];
export const TABS: { name: string; groups: Group[] }[] = [
  { name: tr('Tệp'), groups: [{ title: tr('Bản vẽ'), big: ['NEW', 'OPEN', 'SAVE', 'SAVEAS', 'CLOSE'] }, { title: tr('Xuất'), big: ['PLOT', 'MULTIPLOT', 'PUBLISH', 'PNGOUT', 'JPGOUT', 'WBLOCK', 'ETRANSMIT'] }, { title: tr('Dọn dẹp'), big: ['DWGPROPS', 'PURGE', 'OVERKILL', 'AUDIT', 'RECOVER'] }] },
  { name: tr('Trang chủ'), groups: [
    { title: tr('Vẽ'), hold: 4, big: ['LINE', 'PLINE', ['CIRCLE', m('CIRCLE', '2P', tr('Tròn qua 2 điểm'), 'CIRCLE2P'), m('CIRCLE', '3P', tr('Tròn qua 3 điểm'), 'CIRCLE3P'), m('CIRCLE', 'T', tr('Tròn tiếp xúc 2 đường'), 'CIRCLETTR')], ['ARC', m('ARC', 'C', tr('Cung từ tâm'), 'ARCC')]],
      cols: 1, icons: [['RECTANG', 'POLYGON'], ['ELLIPSE', m('ELLIPSE', 'C', tr('Elip từ tâm'), 'ELLIPSE'), m('ELLIPSE', 'A', tr('Cung elip'), 'ELLIPSEARC')], ['HATCH', 'BOUNDARY']], more: ['SPLINE', 'XLINE', 'RAY', 'POINT', 'DIVIDE', 'MEASURE', 'REVCLOUD', 'WIPEOUT', 'DONUT', 'MLINE', 'MLSTYLE', 'REGION', 'SKETCH', 'ADDSELECTED'] },
    { title: tr('Hiệu chỉnh'), hold: 3, pic: 'MOVE', cols: 4, icons: ['MOVE', 'ROTATE', ['TRIM', 'EXTEND'], 'ERASE', 'COPY', 'MIRROR', ['FILLET', 'CHAMFER'], 'EXPLODE', 'STRETCH', 'SCALE', ['ARRAYRECT', 'ARRAYPATH', 'ARRAYPOLAR'], 'OFFSET'], more: ['PEDIT', 'HATCHEDIT', 'LENGTHEN', 'ALIGN', 'BREAK', 'JOIN', 'DRAWORDER', 'BREAKATPOINT', 'BLEND', 'REVERSE', 'EXTRIM', 'MOCORO', 'SETBYLAYER', 'OVERKILL', 'NCOPY', 'CHSPACE', 'HATCHTOBACK', 'TEXTTOFRONT', 'ARRAYEDIT', 'SPLINEDIT', 'MLEDIT', 'OOPS'] },
    { title: tr('Chú thích', 'nhóm'), pic: 'TEXT', big: ['TEXT', DIMS], cols: 1, icons: [['MLEADER', 'MLEADEREDIT', 'MLEADERALIGN', 'LEADER'], 'TABLE', 'DDEDIT'], more: ['STYLE', 'FONTS', 'DIMSTYLE', 'TABLESTYLE', 'FIELD', 'TOLERANCE', 'CENTERMARK', 'CENTERLINE'] },
    { title: tr('Layer', 'tab'), hold: 2, big: [m('LAYER', '', tr('Thuộc tính layer'), 'LAYER')], slot: 'layer-bar', cols: 5, icons: ['LAYOFF', 'LAYISO', 'LAYFRZ', 'LAYLCK', 'LAYMCUR', 'LAYON', 'LAYUNISO', 'LAYTHW', 'LAYULK', 'LAYMCH'], more: ['LAYCUR', 'COPYTOLAYER', 'LAYERP', 'LAYERSTATE', 'LAYWALK', 'LAYTRANS', 'LAYMRG', 'LAYDEL'] },
    { title: tr('Khối'), big: ['INSERT'], small: ['BLOCK', 'BEDIT', 'REFEDIT', 'BLOCKSPALETTE'], more: ['ATTDEF', 'PARTS', 'WBLOCK', 'BLOCKLIST', 'BURST', 'ATTSYNC', 'BATTMAN', 'RESETBLOCK'] },
    { title: tr('Thuộc tính'), hold: 1, big: ['MATCHPROP'], slot: 'props-bar', dlg: 'PROPERTIES', more: ['LIST', 'CHPROP', 'LTSCALE'] },
    { title: tr('Nhóm', 'ribbon'), big: ['GROUP'], cols: 1, icons: ['UNGROUP', 'GROUPEDIT', 'PICKSTYLE'] },
    { title: tr('Tiện ích'), big: [['DIST', 'MEASURERADIUS', 'MEASUREANGLE', 'AREA', 'MEASUREGEOM']], small: ['QSELECT', 'SELECTSIMILAR', 'SELECTALL', 'FIND', 'ID', 'CAL'], more: ['HIDEOBJECTS', 'ISOLATEOBJECTS', 'UNISOLATEOBJECTS', 'RENAME', 'STATUS', 'UNITS', 'LIMITS'] },
    { title: tr('Bảng tạm'), big: [['PASTECLIP', 'PASTEBLOCK', 'PASTEORIG']], small: ['COPYCLIP', 'COPYBASE', 'CUTCLIP'] },
    { title: tr('Xem'), big: ['ZOOMEXTENTS'], small: ['ZOOM', 'PAN', 'REGEN'] },
  ] },
  { name: tr('Chèn'), groups: [{ title: tr('Khối'), hold: 1, big: ['INSERT', 'BLOCKSPALETTE', 'PARTS', 'BLOCK', 'BEDIT', 'REFEDIT', 'ATTDEF'], small: ['WBLOCK', 'EXPLODE', 'BURST'] }, { title: tr('Tham chiếu'), big: ['XATTACH', 'IMAGEATTACH', 'XREF'], small: ['XCLIP', 'IMAGECLIP', 'IMAGEADJUST', 'IMAGEFRAME', 'BASE'] }, { title: tr('Dữ liệu'), big: ['TABLE', 'DATAEXTRACTION', 'FIELD'], small: ['UPDATEFIELD', 'DATALINKUPDATE', 'BLOCKLIST'] }, { title: tr('Mặt cắt'), big: ['HATCH', 'HATCHEDIT', 'HPLAYER'] }, { title: tr('Khung bản vẽ'), big: ['KHUNGTEN'] }] },
  { name: tr('Chú thích'), groups: [{ title: tr('Kiểu hiện hành'), hold: 1, pic: 'STYLE', slot: 'style-bar' }, { title: tr('Chữ'), dlg: 'STYLE', big: ['TEXT', 'DDEDIT'], small: ['STYLE', 'FIND', 'SCALETEXT'], more: ['FONTS', 'TJUST', 'TXT2MTXT', 'TORIENT', 'TEXTFIT', 'TCOUNT', 'TCIRCLE', 'SPELL'] }, { title: tr('Kích thước'), hold: 1, dlg: 'DIMSTYLE', big: ['DIMLINEAR', 'DIMALIGNED', 'DIMANGULAR', 'DIMRADIUS', 'DIMDIAMETER'], small: ['DIMSTYLE', 'QDIM', 'DIMORDINATE', 'DIMCONTINUE', 'DIMBASELINE', 'TOLERANCE'], more: ['DIMARC', 'DIMSPACE', 'DIMTEDIT', 'DIMEDIT', 'DIMOVERRIDE', 'DIMUPDATE', 'DIMBREAK', 'DIMJOGGED', 'DIMJOGLINE', 'DIMINSPECT', 'DIMREASSOCIATE', 'DIMDISASSOCIATE', 'DIMLAYER'] }, { title: tr('Tâm'), small: ['CENTERMARK', 'CENTERLINE', 'DIMCENTER'] }, { title: tr('Đường dẫn'), big: ['MLEADER'], small: ['MLEADEREDIT', 'MLEADERALIGN', 'LEADER'] }, { title: tr('Bảng'), dlg: 'TABLESTYLE', big: ['TABLE'], small: ['TABLESTYLE', 'FIELD', 'UPDATEFIELD'] }, { title: tr('Đánh dấu'), big: ['REVCLOUD'] }] },
  { name: tr('Layout', 'tab'), groups: [{ title: tr('Khung nhìn', 'vp'), big: ['MVIEW', 'VPSCALE', 'VPLAYER'], small: ['VPCLIP', 'ALIGNSPACE'] }, { title: tr('Giấy và mô hình'), big: ['MSPACE', 'PSPACE', 'CHSPACE'] }, { title: tr('Trang giấy'), big: ['PAGESETUP', 'KHUNGTEN', 'PLOT', 'PUBLISH'], small: ['PSETUPIN'] }] },
  { name: tr('Xem'), groups: [{ title: tr('Khung nhìn'), big: ['ZOOMEXTENTS', 'ZOOM', 'PAN', 'REGEN', 'VIEW'] }, { title: tr('Hệ trục'), big: ['UCS', 'PLAN'] }, { title: tr('Chia ô màn hình'), big: ['VPORTS', m('-VPORTS', 'J', tr('Ghép ô'), 'VPORTS'), m('-VPORTS', 'SI', tr('Về một ô'), 'MVIEW')] }, { title: tr('Bảng công cụ'), big: ['LAYER', 'PROPERTIES', 'PANELS', 'TOOLBAR', 'COMMANDLINE', 'TEXTSCR', 'AICHAT'] }, { title: tr('Vẽ chính xác'), big: ['OSNAP', 'LTSCALE'] }, { title: tr('Giao diện'), big: ['OPTIONS', 'LANGUAGE', 'THEME', 'REPORTBUG'] }] },
  { name: tr('Nâng cao'), groups: [{ title: tr('Ghép hình'), big: ['UNION', 'SUBTRACT', 'INTERSECT', 'XOR'] }, { title: tr('Vẽ kỹ thuật'), small: ['NUMBER', 'BREAKLINE', 'TEXTALONG', 'LINETAN', 'STAR', 'BOUNDINGBOX'] }, { title: tr('Cắt và chia'), small: ['AUTOTRIM', 'BREAKGAP', 'CLIP', 'SPLITEQUAL', 'ADDVERTEX', 'DELVERTEX'] }, { title: tr('Sắp xếp'), small: ['ALIGNOBJ', 'MOVEROTATE', 'SCALETEXT'] }, { title: tr('Chọn'), small: ['SELCHAIN', 'INVERTSEL'] }, { title: tr('Tính và thống kê'), small: ['MASSPROP', 'SUMLENGTH', 'DISTOBJ', 'BLOCKLIST', 'COMPARE'] }] },
  { name: MINE, groups: [{ title: tr('Trợ lý AI'), big: ['AICHAT'] }, { title: tr('Quản lý'), big: ['MYCOMMANDS'] }, { title: tr('File lệnh'), big: ['SCRIPT'], small: ['RSCRIPT', 'RESUME'] }, { title: tr('Lệnh đã cài'), slot: 'user-cmds' }] },
];
const QUICK = ['NEW', 'OPEN', 'SAVE', 'PLOT', 'UNDO', 'REDO'];
const nameOf = (o: One) => (typeof o === 'string' ? o : o.cmd);
/** Tên mọi lệnh có trên Ribbon. */
export const onRibbon = () => new Set(TABS.flatMap(t => t.groups.flatMap(g => [...[...(g.big ?? []), ...(g.icons ?? []), ...(g.small ?? [])].flatMap(i => (Array.isArray(i) ? i : [i])).map(nameOf), ...(g.more ?? []), ...(g.dlg ? [g.dlg] : [])])));

export function buildRibbon(find: (n: string) => Command, go: (c: Command, arg?: string) => void, toggle: () => void, cycle: () => void) {
  const info = (o: One) => {
    const c = find(nameOf(o)), mac = typeof o === 'string' ? null : o, short = mac?.label ?? c.label.replace('...', ''), key = mac?.arg ? '' : [c.aliases[0], c.key].filter(Boolean).join(', ');
    return { c, short, key, tip: `${short}${key ? ` (${key})` : ''}`, pic: mac?.pic ?? c.name, run: () => go(c, mac?.arg) };
  };
  /** Bảng đang bật từ Ribbon: danh sách của nút có mũi tên, hoặc phần mở rộng của một nhóm. */
  let pop: { box: HTMLElement; by: HTMLElement; done: () => void; pinned: boolean } | null = null;
  const shut = () => { const p = pop; if (!p) return; pop = null; p.done(); p.box.remove(); p.by.ariaExpanded = 'false'; };
  const open = (by: HTMLElement, box: HTMLElement, under: HTMLElement, done = () => {}) => {
    shut(); document.body.append(box); by.ariaExpanded = 'true'; pop = { box, by, done, pinned: false };
    const a = under.getBoundingClientRect(), b = box.getBoundingClientRect();
    box.style.left = `${Math.max(4, Math.min(a.left, innerWidth - b.width - 4))}px`; box.style.top = `${a.bottom}px`;
  };
  // Bảng màu, danh sách layer... bật lên từ trong nhóm đang mở thì nhóm vẫn mở
  document.addEventListener('pointerdown', e => { const t = e.target as HTMLElement; if (pop && !pop.pinned && !t.closest('.pop') && !pop.by.contains(t)) shut(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && pop && !pop.pinned) { shut(); e.preventDefault(); e.stopPropagation(); } }, true);
  // Chỉ còn tên tab: bấm tab thì Ribbon hiện đè lên bản vẽ, xong việc thì tự đóng
  const root = document.body, peek = (on: boolean) => { if (root.classList.contains('rib-peek') !== on) { root.classList.toggle('rib-peek', on); if (!on) shut(); } };
  document.addEventListener('pointerdown', e => { if (!(e.target as HTMLElement).closest('#ribbon, .pop, .tabs')) peek(false); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && root.classList.contains('rib-peek')) { peek(false); e.preventDefault(); e.stopPropagation(); } }, true);
  const after = () => { if (pop && !pop.pinned) shut(); peek(false); };

  const btn = (o: One, cls: string, pic?: string) => {
    const i = info(o), b = el('button', { className: cls, title: i.tip, ariaLabel: i.short, onclick: () => { b.blur(); after(); i.run(); } }, el('span', { className: 'ic', html: icon(pic ?? i.pic) }), cls === 'quick' || cls === 'icon' ? null : el('span', { className: 'lb' }, i.short));
    b.dataset.cmd = nameOf(o);
    return b;
  };
  const item = (it: Item, cls: string): HTMLElement => {
    if (!Array.isArray(it)) return btn(it, cls);
    const box = el('div', { className: `split ${cls}-split` });
    const face = (o: One) => {
      const more = el('button', { className: 'caret', title: tr('Các cách khác'), ariaLabel: `${info(it[0]).short}: ${tr('Các cách khác')}`, ariaHasPopup: 'menu', ariaExpanded: 'false', html: icon('chevron'), onclick: () => {
        more.blur(); if (pop?.by === more) { shut(); return; }
        const keep = pop && pop.box.contains(more) ? pop : null; // nút nằm trong nhóm đang mở: danh sách thay chỗ nhóm
        const at = more.getBoundingClientRect(), list = el('div', { className: 'pop menu' }, ...it.map(x => { const b = btn(x, 'menu-item'); b.addEventListener('click', () => face(x)); return b; }));
        open(more, list, box);
        if (keep) { list.style.left = `${Math.min(at.left, innerWidth - list.offsetWidth - 4)}px`; list.style.top = `${at.bottom}px`; }
      } });
      box.replaceChildren(btn(o, cls), more); // như AutoCAD: nút nhớ cách dùng lần trước
    };
    face(it[0]);
    return box;
  };
  const folds: { page: HTMLElement; box: HTMLElement; hold: number }[] = [];
  const group = (g: Group, page: HTMLElement) => {
    const grid = g.icons ? el('div', { className: 'icon-grid', style: `grid-template-columns:repeat(${g.cols ?? 4},auto)` }, ...g.icons.map(n => item(n, 'icon'))) : null, slot = g.slot ? el('div', { id: g.slot }) : null;
    const body = el('div', { className: 'group-body' }, ...(g.big ?? []).map(n => item(n, 'big')), slot && grid ? el('div', { className: 'stack' }, slot, grid) : slot ?? grid, g.small ? el('div', { className: 'small-grid' }, ...g.small.map(n => item(n, 'small'))) : null);
    const box = el('div', { className: 'group' });
    const slide = (by: HTMLElement) => {
      if (pop?.by === by) { shut(); return; }
      const folded = box.classList.contains('folded');
      const pin = el('button', { className: 'pin', title: tr('Ghim để giữ mở'), ariaPressed: 'false', html: icon('pin'), onclick: () => { if (pop) { pop.pinned = !pop.pinned; pin.ariaPressed = String(pop.pinned); } } });
      const panel = el('div', { className: 'pop slide', role: 'group', ariaLabel: g.title }, g.more ? el('div', { className: 'more-grid' }, ...g.more.map(n => btn(n, 'small'))) : null, el('footer', {}, pin, g.title));
      if (folded) panel.prepend(body);
      panel.style.minWidth = `${box.offsetWidth}px`;
      open(by, panel, box, () => { if (folded) title.before(body); });
    };
    const title = el('div', { className: 'group-title' }, g.more ? el('button', { className: 'more', title: tr('Thêm lệnh'), ariaExpanded: 'false', onclick: e => { const b = e.currentTarget as HTMLElement; b.blur(); slide(b); } }, g.title, el('span', { html: icon('chevron') })) : g.title,
      g.dlg ? el('button', { className: 'dlg', title: info(g.dlg).tip, ariaLabel: info(g.dlg).short, html: icon('launch'), onclick: e => { (e.currentTarget as HTMLElement).blur(); info(g.dlg!).run(); } }) : null);
    const first = [...(g.big ?? []), ...(g.icons ?? []), ...(g.small ?? [])][0], fold = el('button', { className: 'big fold-btn', title: g.title, ariaExpanded: 'false', onclick: () => { fold.blur(); slide(fold); } }, el('span', { className: 'ic', html: icon(g.pic ?? (first ? info(Array.isArray(first) ? first[0] : first).pic : 'USERCMD')) }), el('span', { className: 'lb' }, g.title), el('span', { className: 'car', html: icon('chevron') }));
    box.append(fold, body, title); folds.push({ page, box, hold: g.hold ?? 0 });
    return box;
  };
  const panels = TABS.map(t => { const page = el('div', { className: 'ribbon-page', role: 'tabpanel', ariaLabel: t.name, hidden: true }); page.append(...t.groups.map(g => group(g, page))); return page; });
  /** Cửa sổ hẹp thì thu gọn dần các nhóm thành một nút, như AutoCAD. */
  const fit = () => {
    const page = panels.find(p => !p.hidden); if (!page || !page.clientWidth) return;
    if (pop?.by.classList.contains('fold-btn')) shut();
    const all = folds.filter(f => f.page === page); if (root.classList.contains('rib-buttons')) { all.forEach(f => f.box.classList.add('folded')); return; }
    all.forEach(f => f.box.classList.remove('folded'));
    for (const f of all.reverse().sort((a, b) => a.hold - b.hold)) { if (page.scrollWidth <= page.clientWidth) break; f.box.classList.add('folded'); }
    // Nhóm rộng đã gập có thể để dư chỗ cho nhóm khác
    for (const f of all.sort((a, b) => b.hold - a.hold)) if (f.box.classList.contains('folded')) { f.box.classList.remove('folded'); if (page.scrollWidth > page.clientWidth) f.box.classList.add('folded'); }
  };
  const tabs = TABS.map((t, i) => el('button', { role: 'tab', className: 'tab', onclick: () => { const again = tabs[i].ariaSelected === 'true' && root.classList.contains('rib-peek'); show(i); if (root.classList.contains('no-ribbon')) { peek(!again); fit(); } }, ondblclick: toggle }, t.name));
  const show = (i: number) => {
    shut(); tabs.forEach((b, k) => { b.ariaSelected = String(k === i); b.tabIndex = k === i ? 0 : -1; panels[k].hidden = k !== i; });
    fit();
  };
  const list = el('div', { role: 'tablist', className: 'tabs', ariaLabel: 'Ribbon', onkeydown: e => {
    const i = tabs.indexOf(e.target as HTMLButtonElement), d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (d && i >= 0) { const k = (i + d + tabs.length) % tabs.length; show(k); tabs[k].focus(); e.preventDefault(); e.stopPropagation(); }
  } }, ...tabs);
  show(1);
  const body = el('div', { id: 'ribbon' }, ...panels), mine = body.querySelector('#user-cmds')!;
  let width = 0; new ResizeObserver(() => { if (body.clientWidth !== width) { width = body.clientWidth; fit(); } }).observe(body);
  const min = el('button', { type: 'button', id: 'rib-min', html: icon('chevron'), onclick: () => { min.blur(); cycle(); } });
  return { min, quick: el('div', { className: 'quick-bar' }, ...QUICK.map(n => btn(n, 'quick'))), list, body, fit,
    /** Vẽ lại các nút của lệnh người dùng. */
    user(names: string[]) { mine.replaceChildren(...names.map(n => btn(n, 'big', 'USERCMD'))); fit(); } };
}
