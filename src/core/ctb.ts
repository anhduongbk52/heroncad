/** Bảng kiểu nét in theo màu (.ctb): đọc file, bảng dựng sẵn, và tính mực in cho từng màu ACI. */
import { tr } from './lang';
import { ACI, cssColor } from './color';
import type { Color } from './entities';

/** Cách in của một màu; thiếu mục nào thì theo đối tượng. lw: mm. lt: số thứ tự kiểu nét của bảng in. */
export interface Pen { c?: string; gray?: true; scr?: number; lw?: number; lt?: number; fill?: number; cap?: number; join?: number }
/** lts: hệ số dài của nét đứt khi bảng yêu cầu. */
export interface Ctb { name: string; pens: Record<number, Pen>; lts?: number }
/** true: mọi nét đen. false: giữ màu của đối tượng. */
export type Ink = boolean | Ctb;

const every = (p: () => Pen) => Object.fromEntries(Array.from({ length: 255 }, (_, i) => [i + 1, p()]));
const make = (name: string, p: Pen): Ctb => ({ name, pens: Object.keys(p).length ? every(() => ({ ...p })) : {} });
/** Các bảng có sẵn, tự dựng theo đúng cách chạy của bảng cùng tên trong AutoCAD. */
export const BUILTIN: Ctb[] = [make('monochrome.ctb', { c: '#000000' }), make('Grayscale.ctb', { gray: true }), make('acad.ctb', {}), ...[75, 50, 25].map(n => make(`Screening ${n}%.ctb`, { scr: n })), make('Screening 100%.ctb', {})];
export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const isStb = (n?: string) => !!n && /\.stb$/i.test(n.trim());

const ZIP_MAX = 4e6, TEXT_MAX = 16e6, HEAD = 60;
/** Đọc file .ctb. File đến từ bên ngoài nên chặn cỡ lúc giải nén và bỏ qua giá trị vô lý. */
export async function readCtb(name: string, buf: ArrayBuffer): Promise<Ctb> {
  const bad = (why: string) => new Error(tr`Không đọc được ${name}: ${why}`), head = new TextDecoder('latin1').decode(buf.slice(0, 48));
  if (/^PIAFILEVERSION_[\d.]+,STBVER/i.test(head)) throw bad(tr('đây là bảng kiểu in theo tên (STB), HeronCAD chỉ hỗ trợ CTB.'));
  if (!/^PIAFILEVERSION_[\d.]+,CTBVER\d+,compress\r\npmzlibcodec$/i.test(head)) throw bad(tr('không phải file CTB.'));
  if (buf.byteLength > ZIP_MAX) throw bad(tr('file quá lớn.'));
  let text = '';
  try {
    const r = new Blob([buf.slice(HEAD)]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(), dec = new TextDecoder('latin1'); let n = 0;
    for (;;) { const { done, value } = await r.read(); if (done) break; if ((n += value.length) > TEXT_MAX) { void r.cancel().catch(() => {}); throw new RangeError(); } text += dec.decode(value, { stream: true }); }
  } catch (e) { throw bad(e instanceof RangeError ? tr('nội dung giải nén quá lớn.') : tr('file bị hỏng.')); }
  return parseCtb(name, text) ?? (() => { throw bad(tr('file bị hỏng.')); })();
}

type Node = Map<string, string | Node>;
/** Nội dung sau giải nén: các dòng khóa=giá trị lồng trong khóa{ ... }. */
export function parseCtb(name: string, text: string): Ctb | null {
  const root: Node = new Map(), stack: Node[] = [root];
  for (const raw of text.split(/\r\n|\n|\r|\0/)) {
    const l = raw.trim(), top = stack[stack.length - 1]; if (!l) continue;
    if (l === '}') { if (stack.length < 2) return null; stack.pop(); continue; }
    const eq = l.indexOf('=');
    if (eq > 0) top.set(l.slice(0, eq), l.slice(eq + 1)); else if (l.endsWith('{')) { if (stack.length > 8) return null; const n: Node = new Map(); top.set(l.slice(0, -1).trim(), n); stack.push(n); }
  }
  const table = root.get('plot_style'), widths = root.get('custom_lineweight_table'); if (stack.length > 1 || !(table instanceof Map)) return null;
  const pens: Record<number, Pen> = {}, int = (m: Node, k: string) => { const v = m.get(k), n = typeof v === 'string' ? Number(v) : NaN; return Number.isInteger(n) ? n : undefined; };
  for (const [k, m] of table) {
    const aci = Number(k) + 1; if (!(m instanceof Map) || !Number.isInteger(aci) || aci < 1 || aci > 255) continue;
    const p: Pen = {}, policy = int(m, 'color_policy') ?? 1, c = inkColor(int(m, 'color'), int(m, 'mode_color'), !!(policy & 4)), scr = int(m, 'screen'), w = int(m, 'lineweight') ?? 0, lt = int(m, 'linetype') ?? 31, fill = int(m, 'fill_style') ?? 73, cap = int(m, 'end_style') ?? 4, join = int(m, 'join_style') ?? 5;
    if (c) p.c = c; if (policy & 2) p.gray = true; if (scr !== undefined && scr >= 0 && scr < 100) p.scr = scr;
    if (w > 0 && widths instanceof Map) { const v = widths.get(String(w - 1)), mm = typeof v === 'string' ? parseFloat(v) : NaN; if (mm >= 0 && mm <= 50) p.lw = mm; }
    if (lt >= 0 && lt < 31) p.lt = lt; if (fill >= 65 && fill <= 72) p.fill = fill; if (cap >= 0 && cap < 4) p.cap = cap; if (join >= 0 && join < 5) p.join = Math.min(join, 3);
    if (Object.keys(p).length) pens[aci] = p;
  }
  const f = root.get('apply_factor'), s = Number(root.get('scale_factor')); return { name, pens, ...(typeof f === 'string' && /^true$/i.test(f) && s > 0 && s < 1e4 && s !== 1 && { lts: s }) };
}
/** Màu ghi kiểu số 32 bit: byte đầu là cách chọn (C3: theo số ACI, 0 là theo đối tượng), ba byte sau là màu. */
function inkColor(color?: number, mode?: number, own = false): string | undefined {
  if (color === undefined) return undefined; const u = color >>> 0, rgb = u & 0xffffff, how = u >>> 24, m = mode === undefined ? 0 : mode >>> 0;
  if (how === 0xc3) return rgb > 0 && rgb < 256 ? ACI[rgb] : rgb === 0 || rgb === 0xffffff ? undefined : '#' + rgb.toString(16).padStart(6, '0');
  if (m >>> 24 === 0xc3 && (m & 0xffffff) > 0 && (m & 0xffffff) < 256) return ACI[m & 0xffffff];
  return rgb === 0xffffff && !own ? undefined : '#' + rgb.toString(16).padStart(6, '0');
}

const rgb = (s: string) => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), hex = (v: number[]) => '#' + v.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
/** Mực của một màu. light: nền sáng nên nét trắng của màu 7 thành đen. Màu 24 bit không đi qua bảng CTB, đúng như AutoCAD. */
export function inkOf(ink: Ink, c: Color, light = true): { col: string; pen?: Pen } {
  const css = cssColor(c), seen = light && css === '#ffffff' ? '#000000' : css;
  if (typeof ink === 'boolean') return { col: ink ? '#000000' : seen };
  if (typeof c === 'string') return { col: css };
  const pen = ink.pens[c]; if (!pen) return { col: seen };
  let v = rgb(pen.c ?? seen); if (pen.gray) { const g = 0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2]; v = [g, g, g]; }
  if (pen.scr !== undefined) v = v.map(x => 255 - ((255 - x) * pen.scr!) / 100);
  return { col: hex(v), pen };
}
/** Các kiểu nét của bảng in, tính theo bội số bề dày nét (dương là nét, âm là hở, 0 là chấm). */
const D = 12, L = 24, S = 6, G = -3, DASHES: number[][] = [[], [D, G], [0, G], [D, G, 0, G], [S, G], [D, G], [L, G], [S, 2 * G], [D, 2 * G], [L, 2 * G], [L, G, D, G], [D, G, S, G, S, G], [L, G, S, G], [L, G, 0, G, 0, G], [L, G, 0, G], [D, G, 0, G, S, G, 0, G], [0, 2 * G],
  [D, G], [D, -18], [L, G, 0, G], [L, G, 0, G, 0, G], [L, G, 0, G, 0, G, 0, G], [0, G], [L, G, S, G], [L, G, S, G, S, G], [D, G, 0, G], [D, G, D, G, 0, G], [D, G, 0, G, 0, G], [D, G, D, G, 0, G, 0, G], [D, G, 0, G, 0, G, 0, G], [D, G, D, G, 0, G, 0, G, 0, G]];
/** Nét đứt trên giấy (mm), hoặc null khi theo đối tượng. */
export const penDash = (p: Pen | undefined, lw: number): number[] | null => (p?.lt === undefined ? null : (DASHES[p.lt] ?? []).map(v => (v === 0 ? lw : Math.abs(v) * lw)));
/** Phần của bảng mà HeronCAD chưa in đúng được. */
export function ctbLimits(t: Ctb): string[] { return Object.values(t.pens).some(p => p.fill !== undefined) ? [tr`${t.name} có kiểu tô bằng hoa văn; HeronCAD in các vùng đó đặc.`] : []; }
