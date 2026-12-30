/** Layout (trang giấy) và khung nhìn từ giấy sang mô hình. */
import { Box, Pt, add, boxOf, dist, polar, pt, sub } from './geom';
import type { Vtx } from './entities';

/** w, h: khổ giấy, mm. o: góc dưới trái tờ giấy trong tọa độ layout. u: số mm trên giấy của một đơn vị layout. */
export interface Layout { id: number; name: string; w: number; h: number; o: Pt; u: number; /** Chưa mở lần nào: lần mở đầu sẽ tự có một khung nhìn, như AutoCAD. */ fresh?: boolean; /** Thiết lập in của AutoCAD, giữ để ghi lại. */ raw?: [number, string][]; /** Bảng kiểu nét in (CTB) của trang này. */ ctb?: string }
/** Bảng CTB đang dùng trong thiết lập trang của AutoCAD; cờ 32 là có áp dụng. */
export const rawCtb = (r?: [number, string][]) => { const g = (c: number) => r?.find(p => p[0] === c)?.[1]; return (parseInt(g(70) ?? '0', 10) & 32 && g(7)?.trim()) || undefined; };
/** Ghi tên bảng vào thiết lập trang; không đổi thì giữ nguyên từng mục. */
export function withCtb(r: [number, string | number][], ctb?: string): [number, string | number][] {
  if (rawCtb(r.map(([c, v]) => [c, String(v)])) === ctb) return r; const has = r.some(p => p[0] === 7), out = r.map(([c, v]): [number, string | number] => (c === 7 ? [7, ctb ?? ''] : c === 70 && ctb ? [70, (parseInt(String(v), 10) || 0) | 32] : [c, v]));
  if (!has) { const i = out.findIndex(p => p[0] === 75); out.splice(i < 0 ? out.length : i, 0, [7, ctb ?? '']); } return out;
}
/**
 * c, w, h: khung trên giấy. vc: điểm mô hình nằm ở tâm khung. k: số đơn vị giấy cho một đơn vị mô hình.
 * tw: góc xoay hình, radian. clip: biên không phải chữ nhật, tọa độ giấy. frz: layer bị ẩn riêng trong khung.
 */
export interface ViewportS { type: 'viewport'; c: Pt; w: number; h: number; vc: Pt; k: number; tw?: number; clip?: Vtx[]; lock?: boolean; off?: boolean; frz?: string[] }

export const PAPERS: Record<string, [number, number]> = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189] };
export const mkLayout = (id: number, name: string): Layout => ({ id, name, w: 420, h: 297, o: pt(0, 0), u: 1, fresh: true });
export const sheetOf = (l: Layout): Box => ({ x0: l.o.x, y0: l.o.y, x1: l.o.x + l.w / l.u, y1: l.o.y + l.h / l.u });
/** Tên khổ giấy, ví dụ "A3"; khổ lạ thì ghi kích thước. */
export const paperName = (l: Pick<Layout, 'w' | 'h'>) => { const a = Math.min(l.w, l.h), b = Math.max(l.w, l.h); return Object.entries(PAPERS).find(([, p]) => Math.abs(p[0] - a) < 1.5 && Math.abs(p[1] - b) < 1.5)?.[0] ?? `${Math.round(l.w)}x${Math.round(l.h)}`; };

const turn = (v: Pt, a: number) => (a ? pt(v.x * Math.cos(a) - v.y * Math.sin(a), v.x * Math.sin(a) + v.y * Math.cos(a)) : v);
export const toPaper = (e: ViewportS, p: Pt): Pt => { const v = turn(sub(p, e.vc), e.tw ?? 0); return pt(e.c.x + v.x * e.k, e.c.y + v.y * e.k); };
export const toModel = (e: ViewportS, p: Pt): Pt => add(e.vc, turn(pt((p.x - e.c.x) / e.k, (p.y - e.c.y) / e.k), -(e.tw ?? 0)));
export const vpBox = (e: ViewportS): Box => ({ x0: e.c.x - e.w / 2, y0: e.c.y - e.h / 2, x1: e.c.x + e.w / 2, y1: e.c.y + e.h / 2 });
const corners = (b: Box): Vtx[] => [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => ({ x, y, b: 0 }));
/** Đường biên của khung nhìn. */
export const vpLoop = (e: ViewportS): Vtx[] => e.clip ?? corners(vpBox(e));
/** Phần mô hình nhìn thấy qua khung (khung bao, khi hình bị xoay thì rộng hơn thực tế). */
export const vpSees = (e: ViewportS): Box => boxOf(corners(vpBox(e)).map(p => toModel(e, p)));

/** Khung mới có tâm và cỡ theo b; hình bên trong đứng yên trên giấy. */
export const reframe = (e: ViewportS, b: Box): ViewportS => { const c = pt((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2); return { ...e, c, w: Math.max(b.x1 - b.x0, 1e-6), h: Math.max(b.y1 - b.y0, 1e-6), vc: toModel(e, c) }; };
export const vpGrips = (e: ViewportS): Pt[] => [...vpLoop(e).map(v => pt(v.x, v.y)), e.c];
export function moveVpGrip(e: ViewportS, i: number, p: Pt): ViewportS {
  const l = vpLoop(e);
  if (i >= l.length) return moveVp(e, sub(p, e.c));
  if (e.clip) { const clip = e.clip.map((v, k) => (k === i ? { ...v, x: p.x, y: p.y } : v)); return { ...reframe(e, boxOf(clip)), clip }; }
  return reframe(e, boxOf([l[(i + 2) % 4], p]));
}
export const moveVp = (e: ViewportS, d: Pt): ViewportS => ({ ...e, c: add(e.c, d), ...(e.clip && { clip: e.clip.map(v => ({ ...v, x: v.x + d.x, y: v.y + d.y })) }) });
/** Dời, co giãn; khung luôn thẳng theo giấy nên chỉ xoay được theo bội của 90 độ. */
export function mapVp(e: ViewportS, c: Pt, k: number, rot: number, mirrored: boolean): ViewportS {
  const q = Math.round(rot / (Math.PI / 2)), ok = !mirrored && Math.abs(rot - (q * Math.PI) / 2) < 1e-6, a = ok ? (q * Math.PI) / 2 : 0, tw = (((e.tw ?? 0) + a) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI), flat = tw < 1e-9 || tw > 2 * Math.PI - 1e-9, odd = ok && q % 2 !== 0;
  const { tw: _, ...g } = e;
  return { ...g, c, w: (odd ? e.h : e.w) * k, h: (odd ? e.w : e.h) * k, k: e.k * k, ...(!flat && { tw }), ...(e.clip && { clip: e.clip.map(v => { const d = turn(sub(v, e.c), a); return { ...v, x: c.x + d.x * k, y: c.y + d.y * k }; }) }) };
}

const STD = [100, 50, 20, 10, 5, 2, 1, ...[2, 5, 10, 20, 25, 50, 100, 200, 500, 1000, 2000, 5000].map(n => 1 / n)];
/** Khung nhìn mới thấy trọn m; tỷ lệ lấy xuống mức chuẩn gần nhất. u: mm trên một đơn vị layout. */
export function mkVp(b: Box, m: Box | null, u = 1): ViewportS {
  const e = reframe({ type: 'viewport', c: pt(0, 0), w: 1, h: 1, vc: pt(0, 0), k: 1 }, b), s = m ?? { x0: 0, y0: 0, x1: e.w, y1: e.h };
  return fitVp(e, s, u);
}
export function fitVp(e: ViewportS, m: Box, u = 1): ViewportS {
  const fit = Math.min(e.w / Math.max(m.x1 - m.x0, 1e-9), e.h / Math.max(m.y1 - m.y0, 1e-9)) * 0.98, k = STD.find(v => v / u <= fit);
  return { ...e, vc: pt((m.x0 + m.x1) / 2, (m.y0 + m.y1) / 2), k: Math.min(1e6, k ? k / u : fit) };
}
/** Biên hình tròn thành hai nửa cung. */
export const roundLoop = (c: Pt, r: number): Vtx[] => [0, Math.PI].map(a => ({ ...polar(c, r, a), b: 1 }));
export const sameVp = (a: ViewportS, b: ViewportS) => dist(a.vc, b.vc) < 1e-12 && a.k === b.k;
