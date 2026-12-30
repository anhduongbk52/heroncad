/** Khung bản vẽ và khung tên: khối có thuộc tính, vẽ theo milimét trên giấy rồi phóng theo tỷ lệ bản vẽ. */
import { tr } from './lang';
import { Box, Pt, add, mid, mul, pt, sub } from './geom';
import { AttS, Entity, InsertS, Shape, TextS, line, metrics, poly } from './entities';
import { BlockDef, makeAtts } from './blocks';
import { coded } from './mtext';
import { Doc, Layer, mkLayer } from './doc';
import { PAPERS, SCALES, scaleText } from './plot';
import { boundsOf } from './ops';
import { TextStyle } from './style';
import { G, askPt, isPt } from './ask';
import type { Runner } from './runner';

export const FRAME_SCALES: [string, number][] = [...SCALES, ...[15, 30, 40, 75].map((n): [string, number] => [`1:${n}`, 1 / n])].sort((a, b) => b[1] - a[1]);
/** Lề theo TCVN 7285: trái 20 mm để đóng tập, ba cạnh còn lại 10 mm. */
const LEFT = 20, EDGE = 10, W = 180, H = 49;
const STYLE: TextStyle = { name: 'KHUNG_TEN', font: 'arial.ttf', big: '', family: 'Arial', flags: 0, h: 0, wf: 1, ob: 0, gen: 0, bits: 0 };
const THICK = 'KHUNG_TEN', THIN = 'KHUNG_TEN_MANH', SHEET = 'KHUNG_GIAY';
const LAYERS: Layer[] = [{ ...mkLayer(THICK), lw: 70 }, { ...mkLayer(THIN), lw: 25 }, { ...mkLayer(SHEET, 8), noPlot: true }];

export interface Field { tag: string; label: string; /** Vị trí trong khung tên, mm, tính từ góc trái dưới. */ x: number; y: number; w: number; h: number; ha: 0 | 1; auto?: boolean }
const row = (i: number, tag: string, who: string): Field[] => [{ tag, label: who, x: 23.5, y: 38.5 - 7 * i, w: 25, h: 2.5, ha: 0 }, { tag: `NGAY_${tag}`, label: tr`Ngày (${who.toLowerCase()})`, x: 72.5, y: 38.5 - 7 * i, w: 14, h: 2.5, ha: 1 }];
export const FIELDS: Field[] = [
  { tag: 'TEN_BAN_VE', label: tr('Tên bản vẽ'), x: 130, y: 28.5, w: 95, h: 5, ha: 1 }, { tag: 'TEN_BAN_VE_2', label: tr('Tên, dòng 2'), x: 130, y: 20.5, w: 95, h: 5, ha: 1 },
  { tag: 'SO_BAN_VE', label: tr('Số bản vẽ'), x: 106, y: 5, w: 49, h: 5, ha: 1 }, { tag: 'CONG_TY', label: tr('Công ty'), x: 130, y: 42, w: 95, h: 4, ha: 1 },
  { tag: 'VAT_LIEU', label: tr('Vật liệu'), x: 25, y: 5, w: 47, h: 3.5, ha: 1 }, { tag: 'KHOI_LUONG', label: tr('Khối lượng'), x: 65, y: 5, w: 27, h: 3.5, ha: 1 },
  { tag: 'LAN_SUA', label: tr('Lần sửa'), x: 138, y: 5, w: 10.5, h: 3.5, ha: 1 }, { tag: 'TY_LE', label: tr('Tỷ lệ'), x: 151, y: 5, w: 12.5, h: 3.5, ha: 1, auto: true },
  { tag: 'KHO_GIAY', label: tr('Khổ'), x: 163, y: 5, w: 8.5, h: 3.5, ha: 1, auto: true }, { tag: 'TO_SO', label: tr('Tờ'), x: 174, y: 5, w: 10.5, h: 3.5, ha: 1 },
  ...row(0, 'THIET_KE', tr('Thiết kế')), ...row(1, 'VE', tr('Vẽ', 'khung tên')), ...row(2, 'KIEM_TRA', tr('Kiểm tra')), ...row(3, 'DUYET', tr('Duyệt')),
];

const size = (paper: string, landscape: boolean) => { const [a, b] = PAPERS[paper]; return landscape ? { w: b, h: a } : { w: a, h: b }; };
export const frameName = (paper: string, landscape: boolean) => `KHUNG ${paper} ${landscape ? 'NGANG' : 'DUNG'}`;

export function frameDef(paper: string, landscape: boolean): BlockDef {
  const { w, h } = size(paper, landscape), ents: Entity[] = [], x0 = LEFT, y0 = EDGE, x1 = w - EDGE, y1 = h - EDGE, tx = x1 - W, ty = y0;
  const put = (s: Shape, layer: string) => { ents.push({ ...s, layer, id: ents.length + 1 } as Entity); };
  const seg = (a: number, b: number, c: number, d: number, layer: string) => put(line(pt(a, b), pt(c, d)), layer);
  const box = (a: number, b: number, c: number, d: number, layer: string) => put(poly([pt(a, b), pt(c, b), pt(c, d), pt(a, d)], true), layer);
  const text = (s: string, x: number, y: number, hh: number, ha: 0 | 1, layer = THIN) => put({ type: 'text', p: pt(x, y), h: hh, rot: 0, s, ha, va: 2, st: STYLE }, layer);
  box(0, 0, w, h, SHEET); box(x0, y0, x1, y1, THICK);

  // Dấu giữa tờ; phần thò vào trong bỏ đi khi vướng khung tên
  const cx = w / 2, cy = h / 2;
  seg(x0 - 5, cy, x0 + 5, cy, THICK); seg(x1 + 5, cy, x1 - 5, cy, THICK); seg(cx, y1 + 5, cx, y1 - 5, THICK); seg(cx, y0 - 5, cx, cx > tx ? y0 : y0 + 5, THICK);
  // Lưới tọa độ, mỗi ô 50 mm tính từ giữa tờ
  if (paper !== 'A4') {
    box(x0 - 5, y0 - 5, x1 + 5, y1 + 5, THIN);
    const ticks = (c: number, lo: number, hi: number) => { const t: number[] = []; for (let k = -30; k <= 30; k++) { const v = c + 50 * k; if (v > lo + 10 && v < hi - 10) t.push(v); } return t; };
    const xs = ticks(cx, x0, x1), ys = ticks(cy, y0, y1).reverse(), abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    for (const x of xs) if (x !== cx) { seg(x, y0 - 5, x, y0, THIN); seg(x, y1, x, y1 + 5, THIN); }
    for (const y of ys) if (y !== cy) { seg(x0 - 5, y, x0, y, THIN); seg(x1, y, x1 + 5, y, THIN); }
    [x0, ...xs].forEach((x, i) => { const m = (x + (xs[i] ?? x1)) / 2; text(String(i + 1), m, y0 - 2.5, 3, 1); text(String(i + 1), m, y1 + 2.5, 3, 1); });
    [y1, ...ys].forEach((y, i) => { const m = (y + (ys[i] ?? y0)) / 2; text(abc[i], x0 - 2.5, m, 3, 1); text(abc[i], x1 + 2.5, m, 3, 1); });
  }

  // Khung tên 180 x 49 ở góc phải dưới
  const S = (a: number, b: number, c: number, d: number, layer = THIN) => seg(tx + a, ty + b, tx + c, ty + d, layer), T = (s: string, x: number, y: number, hh = 2.5, ha: 0 | 1 = 1) => text(s, tx + x, ty + y, hh, ha);
  S(0, H, W, H, THICK); if (tx > x0 + 1e-6) S(0, 0, 0, H, THICK);
  S(80, 0, 80, H, THICK); S(0, 14, W, 14, THICK); S(80, 35, W, 35);
  for (const y of [42, 35, 28, 21]) S(0, y, 80, y);
  for (const x of [22, 50, 65]) S(x, 14, x, H);
  for (const x of [50, 132, 144, 158, 168]) S(x, 0, x, 14);
  T(tr('Chức danh'), 11, 45.5); T(tr('Họ và tên'), 36, 45.5); T(tr('Chữ ký'), 57.5, 45.5); T(tr('Ngày'), 72.5, 45.5);
  [tr('Thiết kế'), tr('Vẽ', 'khung tên'), tr('Kiểm tra'), tr('Duyệt')].forEach((s, i) => T(s, 1.5, 38.5 - 7 * i, 2.5, 0));
  for (const [s, x] of [[tr('Vật liệu'), 0], [tr('Khối lượng'), 50], [tr('Số bản vẽ'), 80], [tr('Lần sửa'), 132], [tr('Tỷ lệ'), 144], [tr('Khổ'), 158], [tr('Tờ'), 168]] as [string, number][]) T(s, x + 1, 11.7, 2, 0);
  for (const f of FIELDS) put({ type: 'text', p: pt(tx + f.x, ty + f.y), h: f.h, rot: 0, s: '', ha: f.ha, va: 2, st: STYLE, tag: f.tag, prompt: f.label } as TextS, THIN);
  return { name: frameName(paper, landscape), base: pt(0, 0), ents };
}

export interface FrameInfo { paper: string; landscape: boolean; /** Số đơn vị bản vẽ cho mỗi mm trên giấy. */ k: number; box: Box; scale: string }
/** Nhận ra khung do HeronCAD chèn (theo tên khối), còn nằm thẳng và co giãn đều. */
export function frameOf(e: Shape | undefined): FrameInfo | null {
  const m = e?.type === 'insert' && /^KHUNG (A[0-4]) (NGANG|DUNG)$/i.exec(e.def.name);
  if (!m || e.type !== 'insert' || Math.abs(Math.sin(e.rot)) > 1e-9 || Math.cos(e.rot) < 0 || e.sy <= 0 || Math.abs(e.sx - e.sy) > 1e-9 * e.sx) return null;
  const paper = m[1].toUpperCase(), landscape = m[2].toUpperCase() === 'NGANG', s = size(paper, landscape), k = e.sx, o = sub(e.p, mul(e.def.base, k));
  return { paper, landscape, k, box: { x0: o.x, y0: o.y, x1: o.x + s.w * k, y1: o.y + s.h * k }, scale: scaleText(1 / k) };
}
export const framesIn = (d: Doc) => d.visible().flatMap(e => { const f = frameOf(e as Shape); return f ? [{ e: e as Entity & InsertS, f }] : []; });
export const valuesOf = (e: InsertS): Record<string, string> => Object.fromEntries((e.att ?? []).map(a => [a.tag, a.s]));

/** Lần chèn khung với nội dung các ô; chữ dài được bóp hẹp cho vừa ô. */
export function frameInsert(def: BlockDef, p: Pt, k: number, vals: Record<string, string>): InsertS {
  const ins: InsertS = { type: 'insert', def, p, sx: k, sy: k, rot: 0 }, one = !vals.TEN_BAN_VE_2?.trim();
  const att = makeAtts(ins, t => coded((vals[t] ?? '').replace(/\s+/g, ' ').trim()))?.map((a): AttS => {
    const f = FIELDS.find(f => f.tag === a.tag);
    if (!f) return a;
    const w = metrics.width(a.s, a.h, a), wf = w > f.w * k ? (f.w * k) / w : 1;
    return { ...a, ...(wf < 1 && { wf: Math.max(0.3, Math.floor(wf * 100) / 100) }), ...(a.tag === 'TEN_BAN_VE' && one && { p: add(a.p, pt(0, -4 * k)) }) }; // chỉ một dòng tên thì đặt giữa ô
  });
  return { ...ins, att };
}

/** Phần bản vẽ cần đóng khung: mọi thứ trừ các khung đã có. */
const content = (d: Doc) => boundsOf(d.visible().filter(e => !frameOf(e as Shape) && e.type !== 'xline'));
/** Tỷ lệ tiêu chuẩn lớn nhất chứa vừa bản vẽ và vị trí đặt khung; scale cho trước thì chỉ tìm vị trí. */
export function fitFrame(d: Doc, paper: string, landscape: boolean, scale: number | null): { scale: number; p: Pt; fits: boolean } {
  const b = content(d), { w, h } = size(paper, landscape), gap = 5;
  if (!b) return { scale: scale ?? 1, p: pt(0, 0), fits: true };
  const x0 = LEFT + gap, x1 = w - EDGE - gap, y0 = EDGE + gap, y1 = h - EDGE - gap;
  const zones: Box[] = [{ x0, x1, y0: EDGE + H + gap, y1 }, { x0, x1: w - EDGE - W - gap, y0, y1 }].filter(z => z.x1 - z.x0 > 20); // trên khung tên, hoặc bên trái khung tên
  const room = (z: Box) => Math.min((z.x1 - z.x0) / Math.max(b.x1 - b.x0, 1e-9), (z.y1 - z.y0) / Math.max(b.y1 - b.y0, 1e-9));
  const std = (z: Box) => FRAME_SCALES.find(([, v]) => v <= room(z) * (1 + 1e-9))?.[1] ?? 0;
  let z = zones[0];
  for (const q of zones) if (scale === null ? std(q) > std(z) : room(z) < scale && room(q) > room(z)) z = q;
  const s = scale ?? (std(z) || FRAME_SCALES[FRAME_SCALES.length - 1][1]), at = mid(pt(z.x0, z.y0), pt(z.x1, z.y1));
  return { scale: s, p: sub(mid(pt(b.x0, b.y0), pt(b.x1, b.y1)), mul(at, 1 / s)), fits: s <= room(z) * (1 + 1e-9) };
}

export interface FrameOpts { paper: string; landscape: boolean; /** null: tự chọn tỷ lệ vừa bản vẽ. */ scale: number | null; vals: Record<string, string>; pick: boolean; /** Khung đang sửa. */ edit?: number }
export function* frameCmd(h: Runner, o: FrameOpts): G<void> {
  const d = h.doc, old = o.edit === undefined ? undefined : d.get(o.edit), was = old && frameOf(old as Shape), fit = fitFrame(d, o.paper, o.landscape, o.scale), k = 1 / fit.scale;
  const def = d.block(frameName(o.paper, o.landscape)) ?? frameDef(o.paper, o.landscape);
  const vals = { ...o.vals, TY_LE: scaleText(fit.scale), KHO_GIAY: o.paper }, mk = (p: Pt) => frameInsert(def, p, k, vals);
  let p: Pt = fit.p;
  if (o.pick) { const a = yield* askPt(tr('Góc trái dưới của tờ giấy'), { preview: q => [mk(q)] }); if (!isPt(a)) return; p = a; }
  else if (was && Math.abs(was.k - k) < 1e-9 * k) p = pt(was.box.x0, was.box.y0);
  for (const l of LAYERS) d.addLayer(l);
  if (!d.block(def.name)) d.styles.some(s => s.name === STYLE.name) || (d.styles = [...d.styles, STYLE]);
  if (old?.type === 'insert') {
    if (!d.block(def.name)) d.defineBlock(def);
    d.replace(old.id, { ...mk(p), def: d.block(def.name)! });
    if (old.def.name !== def.name) d.removeBlock(old.def.name);
  } else d.add(mk(p), { layer: THICK });
  h.log(tr`Khung ${o.paper} ${o.landscape ? tr('ngang') : tr('đứng')}, tỷ lệ ${vals.TY_LE}.${!o.pick && !fit.fits ? tr(' Bản vẽ lớn hơn khung: hãy chọn khổ giấy lớn hơn hoặc tỷ lệ nhỏ hơn.') : ''}`, !o.pick && !fit.fits);
  if (Math.abs(k - 1) > 1e-9 && !old) h.log(tr`Để chữ kích thước in ra cao 2.5 mm ở tỷ lệ này, đặt DIMSCALE = ${Number(k.toFixed(4))}.`);
}
