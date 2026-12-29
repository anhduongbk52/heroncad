/** Ribbon: tab, nhóm lệnh và thanh truy cập nhanh. */
import type { Command } from '../core/runner';
import { el } from './dom';
import { icon } from './icons';

interface Group { title: string; big?: string[]; small?: string[]; slot?: string }
/** big: nút lớn có nhãn bên dưới; small: ba hàng nút nhỏ; slot: id vùng do nơi khác vẽ. */
export const TABS: { name: string; groups: Group[] }[] = [
  { name: 'Tệp', groups: [{ title: 'Bản vẽ', big: ['NEW', 'OPEN', 'SAVE', 'SAVEAS', 'CLOSE'] }, { title: 'Xuất', big: ['PLOT'] }] },
  { name: 'Trang chủ', groups: [
    { title: 'Vẽ', big: ['LINE', 'PLINE', 'CIRCLE', 'ARC'], small: ['RECTANG', 'POLYGON', 'ELLIPSE', 'POINT', 'TEXT', 'DIMLINEAR', 'HATCH', 'INSERT', 'BLOCK', 'SPLINE', 'XLINE', 'RAY'] },
    { title: 'Hiệu chỉnh', small: ['MOVE', 'COPY', 'ROTATE', 'MIRROR', 'SCALE', 'STRETCH', 'TRIM', 'EXTEND', 'OFFSET', 'FILLET', 'CHAMFER', 'ARRAY', 'BREAK', 'JOIN', 'EXPLODE', 'ERASE'] },
    { title: 'Nét vẽ hiện hành', big: ['MATCHPROP'], slot: 'props-bar' },
  ] },
  { name: 'Chú thích', groups: [{ title: 'Chữ', big: ['TEXT', 'DDEDIT', 'TABLE'] }, { title: 'Kích thước', big: ['DIMLINEAR', 'DIMALIGNED', 'DIMANGULAR', 'DIMRADIUS', 'DIMDIAMETER'], small: ['QDIM', 'DIMORDINATE', 'TOLERANCE', 'DIMCONTINUE', 'DIMBASELINE', 'DIMSTYLE'] }, { title: 'Tâm và ghi chú', small: ['DIMCENTER', 'CENTERMARK', 'CENTERLINE', 'LEADER', 'REVCLOUD', 'STYLE'] }] },
  { name: 'Chèn', groups: [{ title: 'Khối', big: ['INSERT', 'BLOCK', 'BEDIT', 'ATTDEF', 'EXPLODE'] }, { title: 'Bảng', big: ['TABLE'] }, { title: 'Mặt cắt', big: ['HATCH', 'HATCHEDIT'] }, { title: 'Khung bản vẽ', big: ['KHUNGTEN', 'PLOT'] }] },
  { name: 'Công cụ', groups: [{ title: 'Đo', small: ['DIST', 'MEASUREANGLE', 'MEASURERADIUS', 'AREA', 'LIST', 'ID'] }, { title: 'Tìm và chọn', small: ['QSELECT', 'SELECTSIMILAR', 'FIND'] }, { title: 'Vẽ thêm', small: ['DIVIDE', 'MEASURE', 'BOUNDARY', 'DONUT'] }, { title: 'Hiệu chỉnh thêm', small: ['ALIGN', 'LENGTHEN', 'PEDIT', 'DRAWORDER', 'OVERKILL', 'PURGE'] }, { title: 'Sao chép và dán', small: ['COPYCLIP', 'COPYBASE', 'CUTCLIP', 'PASTECLIP', 'PASTEORIG', 'PASTEBLOCK', 'NCOPY'] }] },
  { name: 'Nâng cao', groups: [{ title: 'Ghép hình', big: ['UNION', 'SUBTRACT', 'INTERSECT', 'XOR'] }, { title: 'Vẽ kỹ thuật', small: ['NUMBER', 'BREAKLINE', 'TEXTALONG', 'LINETAN', 'STAR', 'BOUNDINGBOX'] }, { title: 'Cắt và chia', small: ['AUTOTRIM', 'BREAKGAP', 'CLIP', 'SPLITEQUAL', 'ADDVERTEX', 'DELVERTEX'] }, { title: 'Sắp xếp', small: ['ALIGNOBJ', 'MOVEROTATE', 'SCALETEXT'] }, { title: 'Chọn', small: ['SELCHAIN', 'INVERTSEL'] }, { title: 'Tính và thống kê', small: ['MASSPROP', 'SUMLENGTH', 'DISTOBJ', 'BLOCKLIST'] }] },
  { name: 'Layer', groups: [{ title: 'Hiện và ẩn', big: ['LAYER', 'LAYISO', 'LAYUNISO', 'LAYOFF', 'LAYON'] }, { title: 'Hiện hành và khóa', big: ['LAYMCUR', 'LAYLCK', 'LAYULK'] }, { title: 'Chuyển và gộp', big: ['LAYMCH', 'LAYMRG', 'LAYDEL'] }] },
  { name: 'Xem', groups: [{ title: 'Khung nhìn', big: ['ZOOMEXTENTS', 'ZOOM', 'PAN'] }, { title: 'Vẽ chính xác', big: ['OSNAP'] }, { title: 'Nét', big: ['LTSCALE'] }, { title: 'Giao diện', big: ['OPTIONS', 'THEME', 'PANELS', 'TOOLBAR'] }] },
];
const QUICK = ['NEW', 'OPEN', 'SAVE', 'PLOT', 'UNDO', 'REDO'];

export function buildRibbon(find: (n: string) => Command, go: (c: Command) => void, toggle: () => void) {
  const btn = (name: string, cls: string) => {
    const c = find(name), short = c.label.replace('...', ''), key = [c.aliases[0], c.key].filter(Boolean).join(', ');
    const b = el('button', { className: cls, title: `${short}${key ? ` (${key})` : ''}`, ariaLabel: short, onclick: () => { b.blur(); go(c); } }, el('span', { className: 'ic', html: icon(name) }), cls === 'quick' ? null : el('span', { className: 'lb' }, short));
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
  return { quick: el('div', { className: 'quick-bar' }, ...QUICK.map(n => btn(n, 'quick'))), list, body: el('div', { id: 'ribbon' }, ...panels) };
}
