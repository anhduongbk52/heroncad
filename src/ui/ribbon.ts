/** Ribbon: tab, nhóm lệnh và thanh truy cập nhanh. */
import { tr } from '../core/lang';
import type { Command } from '../core/runner';
import { MINE } from '../core/usercmd';
import { el } from './dom';
import { icon } from './icons';

interface Group { title: string; big?: string[]; small?: string[]; slot?: string }
/** big: nút lớn có nhãn bên dưới; small: ba hàng nút nhỏ; slot: id vùng do nơi khác vẽ. */
export const TABS: { name: string; groups: Group[] }[] = [
  { name: tr('Tệp'), groups: [{ title: tr('Bản vẽ'), big: ['NEW', 'OPEN', 'SAVE', 'SAVEAS', 'CLOSE'] }, { title: tr('Xuất'), big: ['PLOT'] }] },
  { name: tr('Trang chủ'), groups: [
    { title: tr('Vẽ'), big: ['LINE', 'PLINE', 'CIRCLE', 'ARC'], small: ['RECTANG', 'POLYGON', 'ELLIPSE', 'POINT', 'TEXT', 'DIMLINEAR', 'HATCH', 'INSERT', 'BLOCK', 'SPLINE', 'XLINE', 'RAY'] },
    { title: tr('Hiệu chỉnh'), small: ['MOVE', 'COPY', 'ROTATE', 'MIRROR', 'SCALE', 'STRETCH', 'TRIM', 'EXTEND', 'OFFSET', 'FILLET', 'CHAMFER', 'ARRAY', 'BREAK', 'JOIN', 'EXPLODE', 'ERASE'] },
    { title: tr('Nét vẽ hiện hành'), big: ['MATCHPROP'], slot: 'props-bar' },
  ] },
  { name: tr('Chú thích'), groups: [{ title: tr('Kiểu hiện hành'), big: ['STYLE', 'DIMSTYLE'], slot: 'style-bar' }, { title: tr('Chữ'), big: ['TEXT', 'DDEDIT', 'TABLE'], small: ['FIELD', 'UPDATEFIELD', 'TABLESTYLE'] }, { title: tr('Kích thước'), big: ['DIMLINEAR', 'DIMALIGNED', 'DIMANGULAR', 'DIMRADIUS', 'DIMDIAMETER'], small: ['QDIM', 'DIMORDINATE', 'TOLERANCE', 'DIMCONTINUE', 'DIMBASELINE'] }, { title: tr('Tâm và ghi chú'), big: ['MLEADER'], small: ['LEADER', 'MLEADEREDIT', 'MLEADERALIGN', 'DIMCENTER', 'CENTERMARK', 'CENTERLINE', 'REVCLOUD'] }] },
  { name: tr('Chèn'), groups: [{ title: tr('Khối'), big: ['INSERT', 'BLOCK', 'BEDIT', 'ATTDEF', 'EXPLODE'] }, { title: tr('Bảng'), big: ['TABLE'] }, { title: tr('Mặt cắt'), big: ['HATCH', 'HATCHEDIT'] }, { title: tr('Khung bản vẽ'), big: ['KHUNGTEN', 'PLOT'] }] },
  { name: tr('Layout', 'tab'), groups: [{ title: tr('Khung nhìn', 'vp'), big: ['MVIEW', 'VPSCALE', 'VPLAYER'] }, { title: tr('Giấy và mô hình'), big: ['MSPACE', 'PSPACE', 'CHSPACE'] }, { title: tr('Trang giấy'), big: ['PAGESETUP', 'KHUNGTEN', 'PLOT'] }] },
  { name: tr('Công cụ'), groups: [{ title: tr('Đo'), small: ['DIST', 'MEASUREANGLE', 'MEASURERADIUS', 'AREA', 'LIST', 'ID'] }, { title: tr('Tìm và chọn'), small: ['QSELECT', 'SELECTSIMILAR', 'FIND'] }, { title: tr('Vẽ thêm'), small: ['DIVIDE', 'MEASURE', 'BOUNDARY', 'DONUT'] }, { title: tr('Hiệu chỉnh thêm'), small: ['ALIGN', 'LENGTHEN', 'PEDIT', 'DRAWORDER', 'OVERKILL', 'PURGE'] }, { title: tr('Sao chép và dán'), small: ['COPYCLIP', 'COPYBASE', 'CUTCLIP', 'PASTECLIP', 'PASTEORIG', 'PASTEBLOCK', 'NCOPY'] }] },
  { name: tr('Nâng cao'), groups: [{ title: tr('Ghép hình'), big: ['UNION', 'SUBTRACT', 'INTERSECT', 'XOR'] }, { title: tr('Vẽ kỹ thuật'), small: ['NUMBER', 'BREAKLINE', 'TEXTALONG', 'LINETAN', 'STAR', 'BOUNDINGBOX'] }, { title: tr('Cắt và chia'), small: ['AUTOTRIM', 'BREAKGAP', 'CLIP', 'SPLITEQUAL', 'ADDVERTEX', 'DELVERTEX'] }, { title: tr('Sắp xếp'), small: ['ALIGNOBJ', 'MOVEROTATE', 'SCALETEXT'] }, { title: tr('Chọn'), small: ['SELCHAIN', 'INVERTSEL'] }, { title: tr('Tính và thống kê'), small: ['MASSPROP', 'SUMLENGTH', 'DISTOBJ', 'BLOCKLIST'] }] },
  { name: tr('Layer', 'tab'), groups: [{ title: tr('Hiện và ẩn'), big: ['LAYER', 'LAYISO', 'LAYUNISO', 'LAYOFF', 'LAYON', 'LAYFRZ', 'LAYTHW'] }, { title: tr('Hiện hành và khóa'), big: ['LAYMCUR', 'LAYLCK', 'LAYULK'] }, { title: tr('Chuyển và gộp'), big: ['LAYMCH', 'LAYMRG', 'LAYDEL'] }] },
  { name: MINE, groups: [{ title: tr('Trợ lý AI'), big: ['AICHAT'] }, { title: tr('Quản lý'), big: ['MYCOMMANDS'] }, { title: tr('Lệnh đã cài'), slot: 'user-cmds' }] },
  { name: tr('Xem'), groups: [{ title: tr('Khung nhìn'), big: ['ZOOMEXTENTS', 'ZOOM', 'PAN'] }, { title: tr('Vẽ chính xác'), big: ['OSNAP'] }, { title: tr('Nét'), big: ['LTSCALE'] }, { title: tr('Giao diện'), big: ['OPTIONS', 'LANGUAGE', 'THEME', 'PANELS', 'TOOLBAR', 'AICHAT'] }] },
];
const QUICK = ['NEW', 'OPEN', 'SAVE', 'PLOT', 'UNDO', 'REDO'];

export function buildRibbon(find: (n: string) => Command, go: (c: Command) => void, toggle: () => void) {
  const btn = (name: string, cls: string, pic = name) => {
    const c = find(name), short = c.label.replace('...', ''), key = [c.aliases[0], c.key].filter(Boolean).join(', ');
    const b = el('button', { className: cls, title: `${short}${key ? ` (${key})` : ''}`, ariaLabel: short, onclick: () => { b.blur(); go(c); } }, el('span', { className: 'ic', html: icon(pic) }), cls === 'quick' ? null : el('span', { className: 'lb' }, short));
    b.dataset.cmd = name;
    return b;
  };
  const panels = TABS.map(t => el('div', { className: 'ribbon-page', role: 'tabpanel', ariaLabel: t.name, hidden: true }, ...t.groups.map(g =>
    el('div', { className: `group${g.small && g.small.length > 9 ? ' tight' : ''}` }, el('div', { className: 'group-body' }, ...(g.big ?? []).map(n => btn(n, 'big')),
      g.small ? el('div', { className: 'small-grid' }, ...g.small.map(n => btn(n, 'small'))) : null, g.slot ? el('div', { id: g.slot }) : null), el('div', { className: 'group-title' }, g.title)))));
  const tabs = TABS.map((t, i) => el('button', { role: 'tab', className: 'tab', onclick: () => show(i), ondblclick: toggle }, t.name));
  const show = (i: number) => {
    tabs.forEach((b, k) => { b.ariaSelected = String(k === i); b.tabIndex = k === i ? 0 : -1; panels[k].hidden = k !== i; });
    document.body.classList.remove('no-ribbon');
  };
  const list = el('div', { role: 'tablist', className: 'tabs', ariaLabel: 'Ribbon', onkeydown: e => {
    const i = tabs.indexOf(e.target as HTMLButtonElement), d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (d && i >= 0) { const k = (i + d + tabs.length) % tabs.length; show(k); tabs[k].focus(); e.preventDefault(); e.stopPropagation(); }
  } }, ...tabs);
  show(1);
  return { quick: el('div', { className: 'quick-bar' }, ...QUICK.map(n => btn(n, 'quick'))), list, body: el('div', { id: 'ribbon' }, ...panels),
    /** Vẽ lại các nút của lệnh người dùng. */
    user(names: string[]) { const s = panels.flatMap(p => [...p.querySelectorAll('#user-cmds')])[0]; s?.replaceChildren(...names.map(n => btn(n, 'big', 'USERCMD'))); } };
}
