/** Lệnh dòng chữ cho kiểu kích thước: biến DIM, -DIMSTYLE, và các thao tác sửa kiểu dùng chung với hộp thoại. */
import { tr } from './lang';
import { askNum, askOpt, askText, num } from './ask';
import { DimS, Entity, styled } from './entities';
import { CHILD, DimStyle, TIPS, VARS, parentName, textH, tipName, famOf } from './dimstyle';
import { dressed, redress } from './dimgeo';
import type { Doc } from './doc';
import type { TextStyle } from './style';
import type { TabStyle } from './table';
import { isTab, withTab } from './table';
import { OpError } from './ops';
import type { Cmd, Command, Runner } from './runner';

export const badName = (n: string) => !n.trim() || /[<>/\\":;?*|=,`]/.test(n);
/** Thay cả danh sách kiểu kích thước; from: kiểu mới → kiểu cũ mà nó sửa. Kích thước đang dùng kiểu nào thì đổi theo kiểu đó. Trả về số kích thước đã đổi. */
export function setDimStyles(d: Doc, list: DimStyle[], from: Map<DimStyle, DimStyle>): number {
  const now = new Map([...from].map(([n, o]) => [o, n])); let n = 0;
  d.run(() => {
    d.dimStyles = list;
    d.mapEnts(e => {
      if (e.type !== 'dim' || !e.ds) return e;
      const was = parentName(e.ds.name), top = [...now].find(([o]) => o.name === was)?.[1].name ?? was;
      // Kiểu con vừa thêm hoặc bỏ cho loại kích thước này cũng phải có tác dụng
      const ds = list.find(s => s.name === `${top}$${CHILD[famOf(e)]}`) ?? list.find(s => s.name === top) ?? e.ds;
      if (ds === e.ds) return e;
      n++; return { ...redress(e, ds, true), id: e.id, layer: e.layer, ...(e.color !== undefined && { color: e.color }), ...(e.ltype !== undefined && { ltype: e.ltype }), ...(e.lw !== undefined && { lw: e.lw }), ...(e.lts !== undefined && { lts: e.lts }), ...(e.tra !== undefined && { tra: e.tra }), ...(e.xd && { xd: e.xd }), ...(e.inv && { inv: e.inv }), ...(e.sp && { sp: e.sp }), ...(e.cl && { cl: e.cl }), ...(e.tl && { tl: e.tl }), ...(e.wl && { wl: e.wl }) } as Entity;
    });
  });
  return n;
}
/** Thay danh sách kiểu chữ; mọi chữ, kích thước, bảng và kiểu đang dùng kiểu cũ được nối sang kiểu mới. */
export function setTextStyles(d: Doc, list: TextStyle[], from: Map<TextStyle, TextStyle>) {
  const now = new Map([...from].filter(([n, o]) => n !== o).map(([n, o]) => [o, n])), cur = now.get(d.textStyle);
  const st = <T extends { st?: TextStyle }>(t: T): T => { const n = t.st && now.get(t.st); return n ? { ...t, st: n } : t; }, all = <T extends { st?: TextStyle }>(a: T[]) => { const n = a.map(st); return n.some((x, i) => x !== a[i]) ? n : a; };
  const tab = (s: TabStyle): TabStyle => { const data = st(s.data), title = st(s.title), head = st(s.head); return data === s.data && title === s.title && head === s.head ? s : { ...s, data, title, head }; };
  d.run(() => {
    d.styles = list; if (cur) d.textStyle = cur; else if (!list.includes(d.textStyle)) d.textStyle = list[0];
    if (!now.size) return;
    // Kiểu Standard có thể được hiểu ngầm (không ghi trong đối tượng); khi nó đổi thì phải ghi rõ ra
    const std = [...now].find(([o]) => o.name === 'Standard')?.[1], fill = <T extends { st?: TextStyle }>(t: T): T => (t.st || !std ? st(t) : { ...t, st: std });
    const ds = new Map(d.dimStyles.map(s => [s, fill(s)])); d.dimStyles = [...ds.values()]; d.tabStyles = d.tabStyles.map(tab);
    d.mapEnts(e => {
      if (e.type === 'text') return fill(e);
      if (e.type === 'dim') { const s = e.ds && ds.get(e.ds), ov = e.ov && st(e.ov), n = fill(e); if (n === e && (!s || s === e.ds) && ov === e.ov) return e;
        // Kiểu chữ có chiều cao cố định thì cỡ chữ của kích thước lấy từ đó
        const size = (x: DimS, y?: DimStyle) => y && textH({ ...y, ...x.ov, st: x.st ?? y.st }), r = { ...n, ...(s && { ds: s }), ...(ov && { ov }) }, a = size(e, e.ds), b = size(r, r.ds);
        return a && b && a !== b && Math.abs(e.h - a) < 1e-9 * a ? { ...r, h: b } : r; }
      if (e.type === 'leader') { const t = e.text && fill(e.text); return t === e.text ? e : { ...e, text: t }; }
      if (e.type !== 'insert') return e;
      if (isTab(e)) { const t = e.def.tab, s = tab(t.style), cells = t.cells.map(all); return s === t.style && cells.every((r, i) => r === t.cells[i]) ? e : ({ ...e, ...withTab(e, { ...t, style: s, cells }) } as Entity); }
      const att = e.att?.map(fill); return !att || att.every((a, i) => a === e.att![i]) ? e : { ...e, att };
    });
  });
}
/** Giá trị của một biến để người đọc. */
export function showVar(s: DimStyle, k: (typeof VARS)[number]): string {
  if (k.t === 'y') return s.st?.name ?? 'Standard';
  const v = s[k.k];
  return k.t === 't' ? tipName(v as string) || tr('Đặc') : k.t === 's' ? (v as string) || '-' : k.t === 'b' ? (v ? tr('Có') : tr('Không')) : k.t === 'c' ? (v === 0 ? tr('Theo khối (ByBlock)') : v === 256 ? tr('Theo layer') : String(v)) : num(v as number);
}
/** Áp kiểu hiện hành cho các kích thước. */
export function applyDim(d: Doc, ids: Iterable<number>): number {
  let n = 0;
  d.run(() => { for (const id of ids) { const e = d.get(id); if (e?.type !== 'dim') continue; const ds = d.dimCur(e.kind), r = redress(e, ds, false), { h, dec, st, ov, ds: s } = dressed(ds, e.kind, d.dimOver); const { st: _, ov: __, ...g } = r; d.replace(id, { ...g, ds: s, h, dec, ...(st && { st }), ...(ov && { ov }) } as DimS); n++; } });
  return n;
}
/** Đổi các kích thước sang kiểu name, bỏ giá trị đặt riêng của chúng. Kiểu hiện hành giữ nguyên. */
export function useDim(d: Doc, ids: Iterable<number>, name: string): number {
  let n = 0;
  d.run(() => { for (const id of ids) { const e = d.get(id), top = d.findDim(name); if (e?.type !== 'dim' || !top) continue; d.replace(id, redress(e, d.findDim(`${top.name}$${CHILD[famOf(e)]}`) ?? top, false)); n++; } });
  return n;
}
/** Đổi chữ đang chọn sang kiểu chữ; như AutoCAD, kiểu có chiều cao cố định thì chữ theo chiều cao đó. */
export function useText(d: Doc, ids: Iterable<number>, st: TextStyle): number {
  let n = 0;
  d.run(() => { for (const id of ids) { const e = d.get(id); if (e?.type !== 'text') continue; const { st: _, wf, ob, ...g } = e; d.replace(id, { ...g, ...styled(st), ...(st.h && { h: st.h }) }); n++; } });
  return n;
}
export const setCurDim = (d: Doc, name: string) => { d.dimStyle = name; d.dimOver = {}; };

function* cDimStyle(h: Runner): Cmd {
  const d = h.doc, names = () => d.dimStyles.filter(s => !/\$\d$/.test(s.name)).map(s => s.name).join(', '), over = Object.keys(d.dimOver);
  h.log(tr`Kiểu kích thước hiện hành: ${d.dimCur().name}${over.length ? tr` (đặt riêng: ${over.map(k => 'DIM' + k.toUpperCase()).join(', ')})` : ''}`);
  const o = yield* askOpt(tr('Việc cần làm'), { R: tr('Dùng kiểu có sẵn'), S: tr('Lưu thành kiểu'), A: tr('Áp cho kích thước đã chọn'), ST: tr('Xem các biến') }, 'R');
  if (o === 'ST') { h.log(VARS.map(v => `${v.v} ${showVar(h.dim, v)}`).join('; ')); return; }
  if (o === 'A') { if (![...h.sel].some(i => d.get(i)?.type === 'dim')) yield { kind: 'select', msg: tr('Chọn kích thước cần đổi, Enter để tiếp tục') }; h.log(tr`Đã áp dụng cho ${applyDim(d, h.sel)} kích thước.`); return; }
  const n = (yield* askText(tr`Tên kiểu kích thước (đang có: ${names()})`, d.dimCur().name))?.trim();
  if (!n) return;
  const old = d.findDim(n);
  if (o === 'R') { if (!old) throw new OpError(tr`Không có kiểu kích thước "${n}".`); setCurDim(d, old.name); h.log(tr`Kiểu kích thước hiện hành: ${old.name}${''}`); return; }
  if (badName(n) || /\$/.test(n)) throw new OpError(tr('Tên trống, có ký tự không dùng được, hoặc đã tồn tại.'));
  const s: DimStyle = { ...h.dim, name: old?.name ?? n };
  const k = old ? setDimStyles(d, d.dimStyles.map(x => (x === old ? s : x)), new Map([[s, old]])) : (d.dimStyles = [...d.dimStyles, s], 0);
  setCurDim(d, s.name); h.log(tr`Đã lưu kiểu kích thước ${s.name}, đổi ${k} kích thước đang dùng nó.`);
}
/** Mỗi biến là một lệnh như AutoCAD: đổi cho kích thước vẽ sau đó, không sửa kiểu. */
const setVar = (v: (typeof VARS)[number]) => function* (h: Runner): Cmd {
  const s = h.dim, msg = `${v.label} (${v.v})`;
  if (v.t === 's' || v.t === 't' || v.t === 'y') {
    const now = v.t === 'y' ? s.st?.name ?? 'Standard' : v.t === 't' ? tipName(s[v.k] as string) || '.' : (s[v.k] as string) || '.', a = (yield* askText(tr`${msg}, gõ . để bỏ`, now))?.trim();
    if (a === undefined || a === now) return;
    if (v.t === 'y') { const st = h.doc.styles.find(x => x.name.toLowerCase() === a.toLowerCase()); if (!st) throw new OpError(tr('Không có kiểu chữ này. Dùng ST để tạo.')); h.setDim({ st }); }
    else if (v.t === 't') { const k = a === '.' ? '' : TIPS.find(t => t[0] === a.toUpperCase() || t[0] === '_' + a.toUpperCase())?.[0] ?? h.doc.block(a)?.name.toUpperCase(); if (k === undefined) throw new OpError(tr`Không có mũi tên "${a}". Có: ${TIPS.slice(1).map(t => t[1].slice(1)).join(', ')}.`); h.setDim({ [v.k]: k }); }
    else h.setDim({ [v.k]: a === '.' ? '' : a });
    h.log(`${v.v} = ${showVar(h.dim, v)}`); return;
  }
  const [lo, hi] = v.t === 'b' ? [0, 1] : [v.min ?? -Infinity, v.max ?? Infinity], n = (yield* askNum(msg, s[v.k] as number, x => x >= lo && x <= hi && (v.t === 'r' || Number.isInteger(x))))!;
  h.setDim({ [v.k]: n }); h.log(`${v.v} = ${num(n)}`);
};
export const DIMCMDS: Command[] = [
  { name: '-DIMSTYLE', aliases: [], label: tr('Kiểu kích thước (dòng lệnh)'), group: tr('Kích thước'), run: cDimStyle },
  ...VARS.filter(v => !['cen', 'frac', 'upt', 'lwd', 'lwe'].includes(v.k)).map((v): Command => ({ name: v.v, aliases: [], label: v.label, group: tr('Biến'), run: setVar(v) })),
];
