/**
 * Chi tiết theo tham số: bu lông, đai ốc, đệm, thép hình. Chỉ có các cỡ đã đối chiếu được:
 * - Bu lông ISO 4014, 4017 (k, s, bước ren, chiều dài ren): bảng của Westfield Fasteners và wermac.org.
 * - Đai ốc ISO 4032: wermac.org; cỡ chìa trùng ISO 4014. Đệm ISO 7089: fasten.it và McMaster-Carr.
 * - IPE, UPN (EN 10365), thép góc (EN 10056-1): ArcelorMittal Orange Book cùng wermac.org, Kocaer và bảng Euro L.
 *   Diện tích tính từ kích thước khớp diện tích công bố của từng cỡ (tests/parts.test.ts).
 * - Thép hộp: người dùng tự nhập; bán kính góc gợi ý là giữa khoảng cho phép của EN 10219-2.
 */
import { tr } from './lang';
import { Pt, pt } from './geom';
import type { AttS, Entity, InsertS, Shape, Vtx } from './entities';
import { BlockDef, makeAtts } from './blocks';
import { STANDARD } from './style';
import { Doc } from './doc';
import { LibItem, bringBlock, clashes } from './library';
import { unitScale } from './xref';
import { askPt, isPt, askAng } from './ask';
import type { Cmd, Runner } from './runner';

export type KindId = 'bolt' | 'screw' | 'nut' | 'washer' | 'ipe' | 'upn' | 'angle' | 'box';
export type View = 'side' | 'top' | 'section';
export interface PartSpec { kind: KindId; /** Cỡ tiêu chuẩn; trống là kích thước tự nhập. */ size: string; v: Record<string, number>; view: View }
interface Kind { name: string; group: string; std: string; views: View[]; /** Các kích thước, theo thứ tự trong bảng cỡ. */ keys: string[]; /** Kích thước luôn do người dùng nhập. */ free?: string[]; sizes: Record<string, number[]>; code: string }
export const VIEWS: Record<View, string> = { side: tr('Nhìn ngang'), top: tr('Nhìn từ đầu'), section: tr('Mặt cắt', 'part') };
export const DIM: Record<string, string> = { d: tr('Đường kính ren'), P: tr('Bước ren'), k: tr('Chiều cao đầu'), s: tr('Cỡ chìa'), m: tr('Chiều cao đai ốc'), d1: tr('Đường kính lỗ'), d2: tr('Đường kính ngoài', 'part'), t: tr('Bề dày', 'part'), h: tr('Chiều cao', 'part'), b: tr('Bề rộng'), tw: tr('Dày bụng'), tf: tr('Dày cánh'), r: tr('Bán kính góc trong'), r1: tr('Bán kính góc trong'), r2: tr('Bán kính mép cánh'), a: tr('Cạnh'), R: tr('Bán kính góc ngoài'), L: tr('Chiều dài') };
const F = tr('Chi tiết kẹp chặt'), S = tr('Thép hình');
const HEX = { M5: [5, 0.8, 3.5, 8], M6: [6, 1, 4, 10], M8: [8, 1.25, 5.3, 13], M10: [10, 1.5, 6.4, 16], M12: [12, 1.75, 7.5, 18], M16: [16, 2, 10, 24], M20: [20, 2.5, 12.5, 30], M24: [24, 3, 15, 36], M30: [30, 3.5, 18.7, 46] };
export const KINDS: Record<KindId, Kind> = {
  bolt: { name: tr('Bu lông lục giác, ren một phần'), group: F, std: 'ISO 4014', code: 'ISO4014', views: ['side', 'top'], keys: ['d', 'P', 'k', 's'], free: ['L'], sizes: HEX },
  screw: { name: tr('Bu lông lục giác, ren suốt'), group: F, std: 'ISO 4017', code: 'ISO4017', views: ['side', 'top'], keys: ['d', 'P', 'k', 's'], free: ['L'], sizes: HEX },
  nut: { name: tr('Đai ốc lục giác'), group: F, std: 'ISO 4032', code: 'ISO4032', views: ['side', 'top'], keys: ['d', 'P', 'm', 's'], sizes: { M5: [5, 0.8, 4.7, 8], M6: [6, 1, 5.2, 10], M8: [8, 1.25, 6.8, 13], M10: [10, 1.5, 8.4, 16], M12: [12, 1.75, 10.8, 18], M16: [16, 2, 14.8, 24], M20: [20, 2.5, 18, 30], M24: [24, 3, 21.5, 36], M30: [30, 3.5, 25.6, 46] } },
  washer: { name: tr('Đệm phẳng'), group: F, std: 'ISO 7089', code: 'ISO7089', views: ['side', 'top'], keys: ['d1', 'd2', 't'], sizes: { M5: [5.3, 10, 1], M6: [6.4, 12, 1.6], M8: [8.4, 16, 1.6], M10: [10.5, 20, 2], M12: [13, 24, 2.5], M16: [17, 30, 3], M20: [21, 37, 3], M24: [25, 44, 4], M30: [31, 56, 4] } },
  ipe: { name: tr('Thép I cánh song song (IPE)'), group: S, std: 'EN 10365', code: 'I', views: ['section', 'side'], keys: ['h', 'b', 'tw', 'tf', 'r'], free: ['L'], sizes: { 'IPE 80': [80, 46, 3.8, 5.2, 5], 'IPE 100': [100, 55, 4.1, 5.7, 7], 'IPE 120': [120, 64, 4.4, 6.3, 7], 'IPE 140': [140, 73, 4.7, 6.9, 7], 'IPE 160': [160, 82, 5, 7.4, 9], 'IPE 180': [180, 91, 5.3, 8, 9], 'IPE 200': [200, 100, 5.6, 8.5, 12], 'IPE 220': [220, 110, 5.9, 9.2, 12], 'IPE 240': [240, 120, 6.2, 9.8, 15], 'IPE 270': [270, 135, 6.6, 10.2, 15], 'IPE 300': [300, 150, 7.1, 10.7, 15] } },
  upn: { name: tr('Thép U cánh nghiêng (UPN)'), group: S, std: 'EN 10365', code: 'U', views: ['section', 'side'], keys: ['h', 'b', 'tw', 'tf', 'r1', 'r2'], free: ['L'], sizes: { 'UPN 80': [80, 45, 6, 8, 8, 4], 'UPN 100': [100, 50, 6, 8.5, 8.5, 4.5], 'UPN 120': [120, 55, 7, 9, 9, 4.5], 'UPN 140': [140, 60, 7, 10, 10, 5], 'UPN 160': [160, 65, 7.5, 10.5, 10.5, 5.5], 'UPN 180': [180, 70, 8, 11, 11, 5.5], 'UPN 200': [200, 75, 8.5, 11.5, 11.5, 6], 'UPN 220': [220, 80, 9, 12.5, 12.5, 6.5], 'UPN 240': [240, 85, 9.5, 13, 13, 6.5], 'UPN 260': [260, 90, 10, 14, 14, 7], 'UPN 300': [300, 100, 10, 16, 16, 8] } },
  angle: { name: tr('Thép góc đều cạnh (L)'), group: S, std: 'EN 10056-1', code: 'L', views: ['section', 'side'], keys: ['a', 't', 'r1', 'r2'], free: ['L'], sizes: { 'L 40x4': [40, 4, 6, 3], 'L 50x5': [50, 5, 7, 3.5], 'L 60x6': [60, 6, 8, 4], 'L 63x6': [63, 6, 9, 4.5], 'L 70x7': [70, 7, 9, 4.5], 'L 75x8': [75, 8, 9, 4.5], 'L 80x8': [80, 8, 10, 5], 'L 90x9': [90, 9, 11, 5.5], 'L 100x10': [100, 10, 12, 6], 'L 120x12': [120, 12, 13, 6.5], 'L 150x15': [150, 15, 16, 8] } },
  box: { name: tr('Thép hộp'), group: S, std: '', code: 'BOX', views: ['section', 'side'], keys: ['h', 'b', 't', 'R'], free: ['L'], sizes: {} },
};
/** Bán kính ngoài của góc hộp cán nguội: giữa khoảng của EN 10219-2 (1.6-2.4T, 2-3T, 2.4-3.6T). */
export const boxR = (t: number) => t * (t <= 6 ? 2 : t <= 10 ? 2.5 : 3);
const TAG = 'HERONPART', isSteel = (k: KindId) => KINDS[k].group === S;
const START: Partial<Record<KindId, Record<string, number>>> = { box: { h: 100, b: 50, t: 4, R: 8 } };
export function sizeSpec(kind: KindId, size: string, old?: PartSpec): PartSpec {
  const K = KINDS[kind], n = K.sizes[size] ? size : '', v: PartSpec['v'] = n ? Object.fromEntries(K.keys.map((k, i) => [k, K.sizes[n][i]])) : { ...(old?.kind === kind ? old.v : START[kind] ?? sizeSpec(kind, Object.keys(K.sizes)[0]).v) };
  if (old && KINDS[old.kind].group !== K.group) old = undefined; // chiều dài và hình chiếu của bu lông không hợp với thép hình
  if (K.free) v.L = old?.v.L ?? (isSteel(kind) ? 1000 : 50); return { kind, size: n, v, view: old && K.views.includes(old.view) ? old.view : K.views[0] };
}
/** Lý do kích thước không dựng được hình, null nếu được. */
export function badPart(p: PartSpec): string | null {
  const v = p.v, K = KINDS[p.kind]; for (const k of [...K.keys, ...(K.free ?? [])]) if (!(Number.isFinite(v[k]) && (v[k] > 0 || (v[k] === 0 && /^[rR]/.test(k))) && v[k] <= 1e6)) return tr`${DIM[k]} (${k}) phải là số dương.`;
  const no = tr('Các kích thước không khớp nhau.');
  switch (p.kind) {
    case 'bolt': case 'screw': return v.P * 1.0825 >= v.d || v.s <= v.d ? no : null;
    case 'nut': return v.P * 1.0825 >= v.d || v.s <= v.d ? no : null;
    case 'washer': return v.d2 <= v.d1 ? no : null;
    case 'ipe': return 2 * (v.tf + v.r) > v.h || v.tw + 2 * v.r > v.b ? no : null;
    case 'upn': { const g = 0.08; return v.tw + v.r1 + v.r2 > v.b || v.tf - (g * v.b) / 2 <= v.r2 * (1 - g) || 2 * (v.tf + (g * v.b) / 2 + v.r1) > v.h ? no : null; }
    case 'angle': return v.t + v.r1 + v.r2 > v.a || v.r2 > v.t ? no : null;
    case 'box': return 2 * v.t >= Math.min(v.h, v.b) || 2 * v.R > Math.min(v.h, v.b) ? no : null;
  }
}
type C = [number, number, number?];
/** Đa tuyến kín qua các góc, góc có bán kính được bo tròn. */
function rounded(c: C[]): Shape {
  const v: Vtx[] = []; c.forEach(([x, y, r = 0], i) => {
    if (!r) { v.push({ x, y, b: 0 }); return; } const [ax, ay] = c[(i + c.length - 1) % c.length], [bx, by] = c[(i + 1) % c.length], a = Math.atan2(y - ay, x - ax), b = Math.atan2(by - y, bx - x); let t = b - a; while (t > Math.PI) t -= 2 * Math.PI; while (t < -Math.PI) t += 2 * Math.PI;
    const l = r * Math.tan(Math.abs(t) / 2); v.push({ x: x - l * Math.cos(a), y: y - l * Math.sin(a), b: Math.tan(t / 4) }, { x: x + l * Math.cos(b), y: y + l * Math.sin(b), b: 0 });
  }); return { type: 'poly', closed: true, v };
}
/** Đường bao mặt cắt thép hình; hộp có thêm đường bao trong. */
export function profile(p: PartSpec): Shape[] {
  const v = p.v;
  if (p.kind === 'ipe') { const x = v.b / 2, y = v.h / 2, w = v.tw / 2, f = y - v.tf; return [rounded([[-x, -y], [x, -y], [x, -f], [w, -f, v.r], [w, f, v.r], [x, f], [x, y], [-x, y], [-x, f], [-w, f, v.r], [-w, -f, v.r], [-x, -f]])]; }
  if (p.kind === 'upn') { const y = v.h / 2, at = (x: number) => y - (v.tf + 0.08 * (v.b / 2 - x)); return [rounded([[0, -y], [v.b, -y], [v.b, -at(v.b), v.r2], [v.tw, -at(v.tw), v.r1], [v.tw, at(v.tw), v.r1], [v.b, at(v.b), v.r2], [v.b, y], [0, y]])]; }
  if (p.kind === 'angle') return [rounded([[0, 0], [v.a, 0], [v.a, v.t, v.r2], [v.t, v.t, v.r1], [v.t, v.a, v.r2], [0, v.a]])];
  const box = (x: number, y: number, r: number) => rounded([[-x, -y, r], [x, -y, r], [x, y, r], [-x, y, r]]); return [box(v.b / 2, v.h / 2, v.R), box(v.b / 2 - v.t, v.h / 2 - v.t, Math.max(0, v.R - v.t))];
}
/** Chiều dài ren của ISO 4014 theo chiều dài bu lông. */
export const threadLen = (d: number, L: number) => 2 * d + (L <= 125 ? 6 : L <= 200 ? 12 : 25);
interface Look { ltype?: string; lw?: number }
function shapes(p: PartSpec): [Shape, Look?][] {
  const v = p.v, out: [Shape, Look?][] = [], ln = (x0: number, y0: number, x1: number, y1: number, l?: Look) => { out.push([{ type: 'line', a: pt(x0, y0), b: pt(x1, y1) }, l]); }, box = (x0: number, y0: number, x1: number, y1: number) => { out.push([rounded([[x0, y0], [x1, y0], [x1, y1], [x0, y1]])]); };
  const thin = { lw: 13 }, mid = { ltype: 'CENTER', lw: 13 }, hid = { ltype: 'HIDDEN', lw: 13 }, ring = (r: number, l?: Look) => { out.push([{ type: 'circle', c: pt(0, 0), r }, l]); }, cross = (r: number) => { ln(-r, 0, r, 0, mid); ln(0, -r, 0, r, mid); };
  const hex = () => { const e = v.s / Math.sqrt(3); out.push([rounded([0, 1, 2, 3, 4, 5].map((i): C => [e * Math.cos((i * Math.PI) / 3), e * Math.sin((i * Math.PI) / 3)]))]); }, core = () => (v.d - 1.0825 * v.P) / 2;
  /** Đầu lục giác nhìn vuông góc trục, thấy ba mặt. */
  const head = (x0: number, x1: number) => { const e = v.s / Math.sqrt(3); box(x0, -e, x1, e); ln(x0, e / 2, x1, e / 2); ln(x0, -e / 2, x1, -e / 2); };
  if (p.kind === 'bolt' || p.kind === 'screw') {
    if (p.view === 'top') { hex(); ring(v.s * 0.475); cross(v.s * 0.65); return out; }
    const r = v.d / 2, q = core(), c = Math.min(r - q, v.L / 2), from = p.kind === 'bolt' ? Math.max(0, v.L - threadLen(v.d, v.L)) : 0;
    head(-v.k, 0); out.push([rounded([[0, -r], [v.L - c, -r], [v.L, -r + c], [v.L, r - c], [v.L - c, r], [0, r]])]); ln(v.L - c, -r, v.L - c, r); if (from) ln(from, -r, from, r); ln(from, q, v.L, q, thin); ln(from, -q, v.L, -q, thin); ln(-v.k - v.d * 0.3, 0, v.L + v.d * 0.3, 0, mid); return out;
  }
  if (p.kind === 'nut') { if (p.view === 'side') { head(0, v.m); ln(-v.d * 0.3, 0, v.m + v.d * 0.3, 0, mid); return out; } hex(); ring(v.s * 0.475); ring(core()); const r = v.d / 2; out.push([{ type: 'arc', c: pt(0, 0), r, a0: Math.PI / 2 + 0.1, a1: 2 * Math.PI - 0.1 }, thin]); cross(v.s * 0.65); return out; }
  if (p.kind === 'washer') { if (p.view === 'side') { box(0, -v.d2 / 2, v.t, v.d2 / 2); ln(0, v.d1 / 2, v.t, v.d1 / 2, hid); ln(0, -v.d1 / 2, v.t, -v.d1 / 2, hid); ln(-v.t, 0, 2 * v.t, 0, mid); return out; } ring(v.d2 / 2); ring(v.d1 / 2); cross(v.d2 * 0.6); return out; }
  if (p.view === 'section') return profile(p).map(s => [s]);
  if (p.kind === 'angle') { box(0, 0, v.L, v.a); ln(0, v.t, v.L, v.t); return out; }
  const y = v.h / 2, f = y - (p.kind === 'box' ? v.t : p.kind === 'upn' ? v.tf - 0.04 * v.b : v.tf), l = p.kind === 'box' ? hid : undefined; box(0, -y, v.L, y); ln(0, f, v.L, f, l); ln(0, -f, v.L, -f, l); return out;
}
const nice = (v: number) => String(Math.round(v * 1000) / 1000), own = (p: PartSpec) => KINDS[p.kind].keys.map(k => nice(p.v[k])).join('x');
/** Quy cách ghi vào thuộc tính SIZE. */
export const partSize = (p: PartSpec) => (isSteel(p.kind) ? p.size || `${KINDS[p.kind].code} ${own(p)}` : `${p.size || `${KINDS[p.kind].code.replace('ISO', '')} ${own(p)}`}${'L' in p.v ? `x${nice(p.v.L)}` : ''}`);
/** Kích thước tự nhập thì không ghi số hiệu tiêu chuẩn. */
export const partStd = (p: PartSpec) => (p.size ? KINDS[p.kind].std : '');
export const partCode = (p: PartSpec) => [p.kind, `view=${p.view}`, ...(p.size ? [`size=${p.size}`] : KINDS[p.kind].keys.map(k => `${k}=${nice(p.v[k])}`)), ...('L' in p.v ? [`L=${nice(p.v.L)}`] : [])].join(';');
export function parsePart(s: string): PartSpec | null {
  const [kind, ...r] = s.split(';'); if (!Object.hasOwn(KINDS, kind)) return null; const K = KINDS[kind as KindId], m = new Map(r.map(x => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1)] as const; })), size = m.get('size') ?? '', view = m.get('view') as View;
  if (!K.views.includes(view) || (size && !Object.hasOwn(K.sizes, size))) return null; const p: PartSpec = { kind: kind as KindId, size, view, v: {} };
  K.keys.forEach((k, i) => { p.v[k] = size ? K.sizes[size][i] : parseFloat(m.get(k) ?? ''); }); if (K.free) for (const k of K.free) p.v[k] = parseFloat(m.get(k) ?? ''); return badPart(p) ? null : p;
}
export const partOf = (e: Shape | undefined): PartSpec | null => { const a = e?.type === 'insert' ? e.att?.find(a => a.tag === TAG) : undefined; return a ? parsePart(a.s) : null; };

/** Tên khối nói đủ hình: thép ở mặt cắt không phụ thuộc chiều dài nên mọi thanh dùng chung một khối. */
export function partDef(p: PartSpec): BlockDef {
  const K = KINDS[p.kind], long = 'L' in p.v && p.view === 'side', name = `${isSteel(p.kind) ? '' : `${p.size ? K.code : `${K.code.replace('ISO', 'HC')}`}_`}${p.size ? p.size.replace(/\s/g, '') : isSteel(p.kind) ? K.code + own(p) : own(p)}${long ? `x${nice(p.v.L)}` : ''}_${p.view.toUpperCase()}`;
  const ents = shapes(p).map(([s, l], i) => ({ ...s, ...l, layer: '0', id: i + 1 }) as Entity);
  for (const [tag, prompt] of [['PART', tr('Tên chi tiết')], ['SIZE', tr('Quy cách')], ['STANDARD', tr('Tiêu chuẩn')], ['LENGTH', tr('Chiều dài')], [TAG, 'HeronCAD']]) if (tag !== 'LENGTH' || K.free) ents.push({ type: 'text', p: pt(0, 0), h: 2.5, rot: 0, s: '', ha: 0, va: 0, st: STANDARD, tag, prompt, hid: true, layer: '0', id: ents.length + 1 } as Entity);
  return { name, base: pt(0, 0), ents };
}
const values = (p: PartSpec): Record<string, string> => ({ PART: KINDS[p.kind].name, SIZE: partSize(p), STANDARD: partStd(p), LENGTH: 'L' in p.v ? nice(p.v.L) : '', [TAG]: partCode(p) });
export function partIns(p: PartSpec, def: BlockDef, at: Pt, k: number, rot: number): InsertS { const e: InsertS = { type: 'insert', def, p: at, sx: k, sy: k, rot }, v = values(p); return { ...e, att: makeAtts(e, (t, s) => v[t] ?? s) as AttS[] }; }
/** Đưa khối của chi tiết vào bản vẽ; tên đã bị khối khác hình chiếm thì lấy tên khác. */
export function partBlock(doc: Doc, p: PartSpec): BlockDef { const from = new Doc(), def = partDef(p), it: LibItem = { def, from, k: 1, lost: 0 }; return bringBlock(doc, it, clashes(doc, it).length ? 'rename' : 'use'); }
export function* partCmd(h: Runner, p: PartSpec): Cmd {
  const k = unitScale(4, h.doc.units), ghost = partDef(p), u = h.ucs.a; let rot = u, def: BlockDef | null = null, n = 0;
  for (;;) {
    const a = yield* askPt(tr`Điểm đặt ${partSize(p)}, Enter để kết thúc`, { opts: { R: tr('Góc xoay') }, preview: q => [partIns(p, ghost, q, k, rot)] }); if (!a) break;
    if (isPt(a)) { def ??= partBlock(h.doc, p); h.doc.add(partIns(p, def, a, k, rot)); n++; } else if ('opt' in a) rot = ((yield* askAng(h, tr('Góc xoay (độ)'), ((rot - u) * 180) / Math.PI))! * Math.PI) / 180 + u;
  }
  if (n) h.log(tr`Đã đặt ${n} chi tiết ${partSize(p)}.`);
}
/** Đổi cỡ các chi tiết đã đặt, giữ vị trí, góc, tỷ lệ và layer. */
export function changeParts(doc: Doc, ids: number[], p: PartSpec): number {
  let n = 0; doc.run(() => { const def = partBlock(doc, p); for (const id of ids) { const e = doc.get(id); if (e?.type !== 'insert' || !partOf(e) || !doc.isEditable(e)) continue; const v = values(p), m = { ...e, def }; doc.replace(id, { ...m, att: makeAtts(m, (t, s) => v[t] ?? e.att?.find(a => a.tag === t)?.s ?? s) as AttS[] }); n++; } }); return n;
}
