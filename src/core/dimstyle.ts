/** Kiểu kích thước theo đúng bộ biến DIM của AutoCAD: giá trị, mã DXF, cách viết số. */
import { tr } from './lang';
import type { TextStyle } from './style';

/** Màu trong kiểu kích thước: 0 = theo đối tượng (ByBlock), 256 = theo layer. */
export interface DimStyle {
  name: string;
  /** Kiểu nét của đường kích thước, hai đường gióng, và góc gấp của bán kính lớn: chỉ giữ để ghi lại. */
  lt?: [string, string, string]; jog?: number;
  /** Nền chữ (69, 70), hướng chữ (294) và cờ chú thích theo tỷ lệ: chỉ giữ để ghi lại. */ keep?: [number, string][]; anno?: true;
  // Đường
  clrd: number; dle: number; dli: number; sd1: number; sd2: number; clre: number; exe: number; exo: number; se1: number; se2: number; fxlon: number; fxl: number;
  // Mũi tên; tên khối viết hoa, '' là mũi tên đặc
  blk: string; blk1: string; blk2: string; ldr: string; sah: number; asz: number; tsz: number; cen: number;
  // Chữ
  st?: TextStyle; clrt: number; txt: number; tfac: number; tad: number; just: number; tvp: number; gap: number; tih: number; toh: number;
  // Xếp chỗ
  atfit: number; tix: number; soxd: number; tmove: number; scale: number; tofl: number;
  // Đơn vị chính
  /** Bề dày nét và kiểu phân số: giữ khi đọc ghi file, chưa hiện trên màn hình. */ lwd: number; lwe: number; frac: number; upt: number;
  lunit: number; dec: number; dsep: number; rnd: number; post: string; lfac: number; zin: number; aunit: number; adec: number; azin: number;
  // Đơn vị phụ
  alt: number; altu: number; altd: number; altf: number; altrnd: number; apost: string; altz: number;
  // Dung sai
  tol: number; lim: number; tdec: number; tp: number; tm: number; tolj: number; tzin: number; alttd: number; alttz: number; /** Dấu cung của kích thước chiều dài cung: 0 trước chữ, 1 trên chữ, 2 không ghi. */ arcsym: number;
}
export type DimKey = Exclude<keyof DimStyle, 'name' | 'lt' | 'jog' | 'keep' | 'anno'>;
export type DimOver = Partial<Omit<DimStyle, 'name' | 'anno'>>;
export type DimKind = 'linear' | 'aligned' | 'radius' | 'diameter' | 'angular' | 'ordinate';
/** r: số thực, i: số nguyên, b: 0/1, s: chữ, c: màu, t: mũi tên, y: kiểu chữ. */
export interface DimVar { k: DimKey; v: string; code: number; t: 'r' | 'i' | 'b' | 's' | 'c' | 't' | 'y'; label: string; min?: number; max?: number; /** Chỉ có từ AutoCAD 2007. */ late?: boolean }
const V = (k: DimKey, code: number, t: DimVar['t'], label: string, min?: number, max?: number, late?: boolean): DimVar => ({ k, v: 'DIM' + (k === 'st' ? 'TXSTY' : k === 'ldr' ? 'LDRBLK' : k.toUpperCase()), code, t, label, min, max, late });
export const VARS: DimVar[] = [
  V('post', 3, 's', tr('Chữ trước và sau số đo')), V('apost', 4, 's', tr('Chữ trước và sau số đo phụ')), V('scale', 40, 'r', tr('Tỷ lệ chung'), 0), V('asz', 41, 'r', tr('Cỡ mũi tên'), 0), V('exo', 42, 'r', tr('Khoảng hở đầu đường gióng'), 0),
  V('dli', 43, 'r', tr('Khoảng cách kích thước chung gốc'), 0), V('exe', 44, 'r', tr('Đường gióng vượt quá'), 0), V('rnd', 45, 'r', tr('Làm tròn số đo'), 0), V('dle', 46, 'r', tr('Đường kích thước vượt quá'), 0), V('tp', 47, 'r', tr('Sai lệch trên')), V('tm', 48, 'r', tr('Sai lệch dưới')),
  V('fxl', 49, 'r', tr('Chiều dài đường gióng cố định'), 0, undefined, true), V('tol', 71, 'b', tr('Ghi dung sai')), V('lim', 72, 'b', tr('Ghi hai kích thước giới hạn')), V('tih', 73, 'b', tr('Chữ bên trong luôn nằm ngang')), V('toh', 74, 'b', tr('Chữ bên ngoài luôn nằm ngang')),
  V('se1', 75, 'b', tr('Bỏ đường gióng 1')), V('se2', 76, 'b', tr('Bỏ đường gióng 2')), V('tad', 77, 'i', tr('Vị trí chữ theo chiều đứng'), 0, 4), V('zin', 78, 'i', tr('Bỏ số 0 của số đo'), 0, 15), V('azin', 79, 'i', tr('Bỏ số 0 của góc'), 0, 3),
  V('txt', 140, 'r', tr('Chiều cao chữ'), 1e-9), V('cen', 141, 'r', tr('Dấu tâm')), V('tsz', 142, 'r', tr('Cỡ gạch chéo'), 0), V('altf', 143, 'r', tr('Hệ số đơn vị phụ'), 1e-12), V('lfac', 144, 'r', tr('Hệ số nhân số đo')), V('tvp', 145, 'r', tr('Độ lệch đứng của chữ')), V('tfac', 146, 'r', tr('Tỷ lệ chữ dung sai'), 1e-9),
  V('gap', 147, 'r', tr('Khoảng hở quanh chữ')), V('altrnd', 148, 'r', tr('Làm tròn số đo phụ'), 0), V('alt', 170, 'b', tr('Hiện đơn vị phụ')), V('altd', 171, 'i', tr('Số thập phân đơn vị phụ'), 0, 8), V('tofl', 172, 'b', tr('Luôn vẽ đường kích thước giữa hai đường gióng')), V('sah', 173, 'b', tr('Hai mũi tên khác nhau')),
  V('tix', 174, 'b', tr('Luôn giữ chữ giữa hai đường gióng')), V('soxd', 175, 'b', tr('Bỏ mũi tên nếu không đủ chỗ')), V('clrd', 176, 'c', tr('Màu đường kích thước'), 0, 256), V('clre', 177, 'c', tr('Màu đường gióng'), 0, 256), V('clrt', 178, 'c', tr('Màu chữ'), 0, 256),
  V('adec', 179, 'i', tr('Số thập phân của góc'), -1, 8), V('dec', 271, 'i', tr('Số thập phân'), 0, 8), V('tdec', 272, 'i', tr('Số thập phân dung sai'), 0, 8), V('altu', 273, 'i', tr('Kiểu số đơn vị phụ'), 1, 8), V('alttd', 274, 'i', tr('Số thập phân dung sai phụ'), 0, 8), V('aunit', 275, 'i', tr('Kiểu số đo góc'), 0, 3),
  V('frac', 276, 'i', tr('Cách viết phân số'), 0, 2), V('upt', 288, 'b', tr('Tự đặt vị trí chữ')), V('lwd', 371, 'i', tr('Bề dày đường kích thước'), -3, 211), V('lwe', 372, 'i', tr('Bề dày đường gióng'), -3, 211),
  V('lunit', 277, 'i', tr('Kiểu số đo dài'), 1, 6), V('dsep', 278, 'i', tr('Dấu thập phân (mã ký tự)'), 32, 126), V('tmove', 279, 'i', tr('Cách dời chữ'), 0, 2), V('just', 280, 'i', tr('Vị trí chữ theo chiều ngang'), 0, 4), V('sd1', 281, 'b', tr('Bỏ nửa đường kích thước 1')), V('sd2', 282, 'b', tr('Bỏ nửa đường kích thước 2')),
  V('tolj', 283, 'i', tr('Căn dung sai theo chiều đứng'), 0, 2), V('tzin', 284, 'i', tr('Bỏ số 0 của dung sai'), 0, 15), V('altz', 285, 'i', tr('Bỏ số 0 của đơn vị phụ'), 0, 15), V('alttz', 286, 'i', tr('Bỏ số 0 của dung sai phụ'), 0, 15), V('atfit', 289, 'i', tr('Cách xếp khi thiếu chỗ'), 0, 3), V('fxlon', 290, 'b', tr('Đường gióng dài cố định'), 0, 1, true), V('arcsym', 90, 'i', tr('Dấu chiều dài cung'), 0, 2, true),
  V('st', 340, 'y', tr('Kiểu chữ')), V('ldr', 341, 't', tr('Mũi tên đường dẫn')), V('blk', 342, 't', tr('Mũi tên')), V('blk1', 343, 't', tr('Mũi tên thứ nhất')), V('blk2', 344, 't', tr('Mũi tên thứ hai')),
];

/** Giá trị AutoCAD hiểu khi mã không có trong DXF. */
export const ACAD: DimStyle = {
  name: 'Standard', clrd: 0, dle: 0, dli: 0.38, sd1: 0, sd2: 0, clre: 0, exe: 0.18, exo: 0.0625, se1: 0, se2: 0, fxlon: 0, fxl: 1, blk: '', blk1: '', blk2: '', ldr: '', sah: 0, asz: 0.18, tsz: 0, cen: 0.09,
  clrt: 0, txt: 0.18, tfac: 1, tad: 0, just: 0, tvp: 0, gap: 0.09, tih: 1, toh: 1, atfit: 3, tix: 0, soxd: 0, tmove: 0, scale: 1, tofl: 0, lwd: -2, lwe: -2, frac: 0, upt: 0, lunit: 2, dec: 4, dsep: 46, rnd: 0, post: '', lfac: 1, zin: 0, aunit: 0, adec: 0, azin: 0,
  alt: 0, altu: 2, altd: 2, altf: 25.4, altrnd: 0, apost: '', altz: 0, tol: 0, lim: 0, tdec: 4, tp: 0, tm: 0, tolj: 1, tzin: 0, alttd: 2, alttz: 0, arcsym: 0,
};
/** Kiểu hệ mét của bản vẽ mới, theo ISO-25 của AutoCAD. */
export const METRIC: DimStyle = { ...ACAD, dli: 7.5, exe: 1.25, exo: 0.625, asz: 2.5, cen: 2.5, txt: 2.5, tad: 1, gap: 0.625, tih: 0, toh: 0, tofl: 1, dec: 2, zin: 8, adec: 2, azin: 2, altf: 1 / 25.4, altd: 3, alttd: 3, tdec: 2, tzin: 8, tolj: 1 };
/** Mặc định người dùng đặt trong Cấu hình cho bản vẽ mới. */
export const NEW = { dimH: 2.5, dimDec: 2, dimCen: 2.5 };
export const freshDim = (): DimStyle => { const k = NEW.dimH / 2.5; return k === 1 && NEW.dimDec === 2 && NEW.dimCen === 2.5 ? METRIC : { ...METRIC, txt: NEW.dimH, asz: NEW.dimH, exe: 1.25 * k, exo: 0.625 * k, gap: 0.625 * k, dli: 7.5 * k, cen: NEW.dimCen, dec: NEW.dimDec, adec: NEW.dimDec }; };

export const textH = (s: DimOver & Pick<DimStyle, 'txt' | 'scale'>) => (s.st?.h || s.txt) * (s.scale || 1);
export const decOf = (s: DimStyle, kind: DimKind) => (kind === 'angular' && s.adec >= 0 ? s.adec : s.dec);
/** Kiểu con dành riêng cho một loại kích thước: tên cha + $ + mã. */
export const CHILD: Record<DimKind, number> = { linear: 0, aligned: 0, angular: 2, diameter: 3, radius: 4, ordinate: 6 };
/** Loại dùng để chọn kiểu con và số thập phân: chiều dài cung là số đo dài. */
export const famOf = (d: { kind: DimKind; arc?: boolean }): DimKind => (d.arc ? 'aligned' : d.kind);
export const parentName = (n: string) => n.replace(/\$[0-7]$/, '');
export const childOf = (n: string) => { const m = /\$([0-7])$/.exec(n); return m ? +m[1] : null; };
export const diff = (a: DimStyle, b: DimStyle) => VARS.filter(v => (v.t === 'y' ? (a.st?.name ?? 'Standard') !== (b.st?.name ?? 'Standard') : v.t === 'r' ? Math.abs((a[v.k] as number) - (b[v.k] as number)) > 1e-9 : a[v.k] !== b[v.k]));

/** Các đầu mũi tên của AutoCAD. */
export const TIPS: [string, string, string][] = [
  ['', '', tr('Đặc')], ['_CLOSEDBLANK', '_ClosedBlank', tr('Rỗng')], ['_CLOSED', '_Closed', tr('Khép kín')], ['_DOT', '_Dot', tr('Chấm tròn')], ['_ARCHTICK', '_ArchTick', tr('Gạch chéo kiến trúc')], ['_OBLIQUE', '_Oblique', tr('Gạch chéo mảnh')],
  ['_OPEN', '_Open', tr('Mở')], ['_ORIGIN', '_Origin', tr('Gốc')], ['_ORIGIN2', '_Origin2', tr('Gốc kép')], ['_OPEN90', '_Open90', tr('Mở 90°')], ['_OPEN30', '_Open30', tr('Mở 30°')], ['_DOTSMALL', '_DotSmall', tr('Chấm nhỏ')], ['_DOTBLANK', '_DotBlank', tr('Chấm rỗng')],
  ['_BOXBLANK', '_BoxBlank', tr('Ô vuông rỗng')], ['_BOXFILLED', '_BoxFilled', tr('Ô vuông đặc')], ['_DATUMBLANK', '_DatumBlank', tr('Tam giác chuẩn rỗng')], ['_DATUMFILLED', '_DatumFilled', tr('Tam giác chuẩn đặc')], ['_INTEGRAL', '_Integral', tr('Tích phân')], ['_NONE', '_None', tr('Không có')],
];
export const tipName = (k: string) => TIPS.find(t => t[0] === k)?.[1] ?? k;
export const tipsOf = (s: DimStyle): [string, string] => (s.tsz > 0 ? ['_OBLIQUE', '_OBLIQUE'] : s.sah ? [s.blk1, s.blk2] : [s.blk, s.blk]);

// ---------- Viết số ----------
/** Phần bù để số đo đúng nửa đơn vị cuối luôn tròn lên như AutoCAD, dù sai số số thực làm nó hụt đi một chút: tối đa 2e-10, số nhỏ thì ít hơn. Không vượt quá một phần nghìn của step. */
const nudge = (v: number, step: number) => Math.min(2e-10, 1e-11 * Math.abs(v), 1e-3 * step);
/** Làm tròn tới bội của step, nửa thì ra xa số 0. */
const snapTo = (v: number, step: number) => Math.sign(v) * Math.floor((Math.abs(v) + nudge(v, step)) / step + 0.5) * step;
const fixed = (v: number, dec: number) => (Math.abs(v) + nudge(v, 10 ** -dec)).toFixed(dec);
/** zin: 4 bỏ số 0 đầu, 8 bỏ số 0 cuối. */
function decimal(v: number, dec: number, zin: number, sep: string) {
  let s = fixed(v, dec);
  if (zin & 8 && s.includes('.')) s = s.replace(/\.?0+$/, '');
  if (zin & 4 && s.startsWith('0.')) s = s.slice(1);
  return (v < 0 && +s ? '-' : '') + s.replace('.', sep);
}
/** Số nguyên và phân số có mẫu là lũy thừa của 2. */
function fraction(v: number, dec: number) {
  const den = 2 ** dec; let n = Math.round((v + nudge(v, 1 / den)) * den), w = Math.floor(n / den), d = den; n -= w * den;
  while (n && n % 2 === 0) { n /= 2; d /= 2; }
  return { w, f: n ? `${n}/${d}` : '' };
}
function feet(v: number, z: number, inch: (x: number, zero: boolean) => string, whole: (x: number) => number) {
  const neg = v < 0 ? '-' : '', t = whole(Math.abs(v)), ft = Math.floor(t / 12 + 1e-9), rest = Math.max(0, t - ft * 12), k = z & 3, noFt = !ft && (k === 0 || k === 3), noIn = rest < 1e-9 && (k === 0 || k === 2) && !noFt;
  return neg + (noFt ? '' : `${ft}'`) + (noIn ? '' : `${noFt ? '' : '-'}${inch(rest, !noFt)}"`);
}
export function length(v: number, unit: number, dec: number, zin: number, sep = '.', rnd = 0): string {
  if (rnd > 0) v = snapTo(v, rnd);
  if (unit === 1) { const [m, e] = (v * (1 + nudge(1, 10 ** -dec))).toExponential(dec).split('e'), n = Math.abs(+e); return `${m.replace('.', sep)}E${+e < 0 ? '-' : '+'}${n < 10 ? '0' : ''}${n}`; }
  if (unit === 3) return feet(v, zin, x => decimal(x, dec, zin & 8, sep), x => +fixed(x, dec));
  const fr = (x: number, zero = false) => { const { w, f } = fraction(x, dec); return f ? (w || zero ? `${w} ${f}` : f) : String(w); };
  if (unit === 4) return feet(v, zin, fr, x => snapTo(x, 1 / 2 ** dec));
  if (unit === 5) return (v < 0 ? '-' : '') + fr(Math.abs(v));
  return decimal(v, dec, zin, sep);
}
/** v tính bằng độ. */
export function angle(v: number, s: Pick<DimStyle, 'aunit' | 'azin' | 'dsep'>, dec: number): string {
  const z = (s.azin & 1 ? 4 : 0) + (s.azin & 2 ? 8 : 0), sep = String.fromCharCode(s.dsep);
  if (s.aunit === 1) {
    const parts = dec <= 0 ? 0 : dec <= 2 ? 1 : 2, more = Math.max(0, dec - 4), t = +fixed(v * (parts === 0 ? 1 : parts === 1 ? 60 : 3600), more);
    if (!parts) return `${t}°`;
    const d = Math.floor(t / (parts === 1 ? 60 : 3600)), r = t - d * (parts === 1 ? 60 : 3600); if (parts === 1) return `${d}°${+r.toFixed(more)}'`;
    const m = Math.floor(r / 60 + 1e-9); return `${d}°${m}'${decimal(r - m * 60, more, z, sep)}"`;
  }
  return s.aunit === 2 ? decimal(v / 0.9, dec, z, sep) + 'g' : s.aunit === 3 ? decimal((v * Math.PI) / 180, dec, z, sep) + 'r' : decimal(v, dec, z, sep) + '°';
}
const wrap = (post: string, v: string, mark: string) => (!post ? v : post.includes(mark) ? post.replace(mark, v) : v + post);
/** Chữ của kích thước. low: dòng sai lệch dưới khi dung sai xếp hai tầng. */
export interface DimText { s: string; /** Dung sai hai tầng, theo thứ tự; next: phần chữ nằm sau nó. */ stacks?: { up: string; low: string; next: string }[]; /** Hai kích thước giới hạn xếp chồng thành một khối. */ limits?: boolean }
export function dimText(s: DimStyle, kind: DimKind, v: number, dec: number, own?: string): DimText {
  const sep = String.fromCharCode(s.dsep), ang = kind === 'angular', main = (x: number, d = dec, z = s.zin, r = s.rnd) => (ang ? angle(x, s, d) : length(x, s.lunit, d, z, sep, r));
  const head = kind === 'radius' ? 'R' : kind === 'diameter' ? 'Ø' : '', swap = !ang && /^[^<]+<>/.test(s.post), dress = (t: string) => (ang ? t : (swap ? '' : head) + wrap(s.post, t, '<>'));
  const tol = (x: number) => main(x, s.tdec, s.tzin, 0), unit = s.altu === 6 ? 4 : s.altu === 7 ? 5 : s.altu === 8 ? 2 : s.altu;
  const alt = (x: number, more = '') => (s.alt && !ang ? ` [${wrap(s.apost, length(x * s.altf, unit, s.altd, s.altz, sep, s.altrnd) + more, '[]')}]` : ''), altTol = (x: number) => length(x * s.altf, unit, s.alttd, s.alttz, sep);
  const put = (t: string) => (own ? own.replace('<>', t) : t);
  if (own && !own.includes('<>')) return { s: own };
  if (s.lim) return { s: put(dress(main(v + s.tp)) + alt(v + s.tp)) + '\n' + put(dress(main(v - s.tm)) + alt(v - s.tm)), limits: true };
  if (s.tol) {
    if (Math.abs(s.tp - s.tm) < 1e-12) return { s: put(dress(`${main(v)}±${tol(s.tp)}`) + alt(v, `±${altTol(s.tp)}`)) };
    const sign = (x: number, t: (x: number) => string) => (Math.abs(x) < 1e-12 ? t(0) : (x > 0 ? '+' : '-') + t(Math.abs(x))), two = (t: (x: number) => string) => ({ up: sign(s.tp, t), low: sign(-s.tm, t) }), a = two(tol), b = two(altTol);
    // Chữ gõ có mã định dạng hoặc nhiều dòng thì không cắt ra được: dung sai chính đứng sau cả khối, dung sai phụ viết liền
    if (own && /[\\{}\n]/.test(own)) return { s: put(dress(main(v)) + alt(v, ` ${b.up}/${b.low}`)), stacks: [{ ...a, next: '' }] };
    const [head, ...rest] = put(dress(main(v) + '\0') + alt(v, '\0')).split('\0');
    return { s: head, stacks: rest.map((next, i) => ({ ...(i ? b : a), next })) };
  }
  return { s: put(dress(main(v)) + alt(v)) };
}
