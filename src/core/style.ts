import { type OldCode, codeOf } from './vn';
import type { Shx } from './shx';

/** Kiểu chữ: giữ nguyên khai báo của file gốc, và chọn font để hiển thị. */
export interface TextStyle {
  name: string; font: string; big: string;
  /** Tên họ font TrueType và cờ đậm/nghiêng như AutoCAD ghi (mã 1000, 1071). */
  family?: string; flags?: number; /** Kiểu chú thích theo tỷ lệ; chỉ giữ để ghi lại. */ anno?: true;
  /** h: chiều cao cố định (0 = tùy ý); wf: hệ số rộng; ob: độ nghiêng (độ). */
  h: number; wf: number; ob: number; gen: number; bits: number;
}
export const STANDARD: TextStyle = { name: 'Standard', font: 'arial.ttf', big: '', h: 0, wf: 1, ob: 0, gen: 0, bits: 0 };
/** Phần kiểu chữ của một đối tượng. ff: mã font ghi thẳng trong MTEXT, ví dụ \fArial|b0|i0|c0|p34; */
export interface Styled { st?: TextStyle; wf?: number; ob?: number; ff?: string }
export interface Face { family: string; css: string; bold: boolean; italic: boolean; /** Co giãn ngang để font thay thế rộng gần bằng font SHX. */ sx: number;
  /** Phông SHX vẽ bằng nét, và phông chữ Hán, Nhật, Hàn đi kèm. */ shx?: Shx; big?: Shx; bigName?: string;
  /** Bảng mã cũ phải đổi sang Unicode trước khi vẽ. */ code?: OldCode; /** Bảng mã của chính phông đang dùng. */ old?: OldCode;
  /** Tên phông bản vẽ cần mà máy không có. */ lost?: string }

const FILES: Record<string, [string, boolean?, boolean?]> = {
  arial: ['Arial'], arialbd: ['Arial', true], ariali: ['Arial', false, true], arialbi: ['Arial', true, true], arialn: ['Arial Narrow'], ariblk: ['Arial Black'],
  times: ['Times New Roman'], timesbd: ['Times New Roman', true], timesi: ['Times New Roman', false, true], timesbi: ['Times New Roman', true, true],
  cour: ['Courier New'], courbd: ['Courier New', true], calibri: ['Calibri'], calibrib: ['Calibri', true], tahoma: ['Tahoma'], tahomabd: ['Tahoma', true],
  verdana: ['Verdana'], segoeui: ['Segoe UI'], consola: ['Consolas'], cambria: ['Cambria'],
};
/** Tên file font và họ font của các font thường gặp, chỉ lấy bản thường. */
export const FAMILIES: Record<string, string> = Object.fromEntries(Object.entries(FILES).filter(([, v]) => !v[1] && !v[2]).map(([k, v]) => [k, v[0]]));
/** Phông đang có: do giao diện nạp vào. */
export const FONTS = {
  shx: new Map<string, Shx>(), /** Tên file TrueType đã nạp → họ phông. */ files: new Map<string, { family: string; bold: boolean; italic: boolean }>(),
  /** Phông thay thế người dùng chọn: tên phông thiếu, chữ thường → tên phông dùng thay. */ swap: new Map<string, string>(),
  /** Máy có họ phông này không. */ have: (_family: string): boolean => true, /** Họ phông nạp thêm → khai báo @font-face kèm dữ liệu, để in và xuất ảnh. */ embed: new Map<string, string[]>(), /** Xóa các phép đo đã nhớ. */ reset: [] as (() => void)[],
};
const base = (f: string) => f.replace(/^.*[\\/]/, '').trim().toLowerCase();
export const isTtf = (f: string) => /\.(ttf|otf|ttc)$/i.test(f);
/** Tên file SHX đầy đủ, chữ thường. */
export const shxKey = (f: string) => { const b = base(f); return !b ? '' : /\.shx$/.test(b) ? b : b + '.shx'; };
const faces = new Map<string, Face>();
/** Gọi sau khi nạp, bỏ phông hoặc đổi phông thay thế. */
export function fontsChanged() { faces.clear(); lone = undefined; for (const f of FONTS.reset) f(); }
const mk = (family: string, bold = false, italic = false, sx = 1): Face => { const f = family.replace(/['"\\;<>&]/g, ''); return { family: f, css: `'${f}', Arial, 'Liberation Sans', sans-serif`, bold, italic, sx }; };
let lone: Face | undefined;
/** Phông vẽ những chữ mà phông SHX không có. */
export const plainFace = (): Face => (lone ??= mk('Arial'));
/** Font hiển thị cho một chữ. */
export function faceOf(t: Styled): Face {
  const st = t.st ?? STANDARD, key = `${t.ff ?? ''}|${st.family ?? ''}|${st.flags ?? 0}|${st.font}|${st.big}`;
  let f = faces.get(key);
  if (!f) faces.set(key, (f = find(t.ff, st)));
  return f;
}
/** Phông bản vẽ gọi tới: họ TrueType, hoặc file. */
export interface Want { family?: string; file?: string; big?: string; bold: boolean; italic: boolean }
export function wantOf(ff: string | undefined, st: TextStyle): Want {
  const m = ff && /^\\f([^|;]+)([^;]*);/.exec(ff);
  if (m) return { family: m[1].trim(), bold: /\|b1/i.test(m[2]), italic: /\|i1/i.test(m[2]) };
  if (ff) { const [file, big] = ff.slice(2, -1).split('|')[0].split(','); return { file: file.trim(), ...(big?.trim() && { big: big.trim() }), bold: false, italic: false }; }
  if (st.family) return { family: st.family, bold: !!((st.flags ?? 0) & 0x2000000), italic: !!((st.flags ?? 0) & 0x1000000) };
  return { file: st.font, ...(st.big && { big: st.big }), bold: false, italic: false };
}
function find(ff: string | undefined, st: TextStyle): Face {
  const w = wantOf(ff, st); if (w.family) return family(w.family, w.bold, w.italic);
  const b = base(w.file ?? '');
  if (!isTtf(b)) return b ? stroke(b, w.big) : mk('Arial');
  const got = FONTS.files.get(b), n = b.replace(/\.\w+$/, ''), k = FILES[n]; if (got) return mk(got.family, got.bold, got.italic);
  return k ? family(...k) : family(/^vn/.test(n) ? '.' + n : n, false, false, b);
}
/** Phông thay cho name; to rỗng nghĩa là chưa chọn. */
function instead(name: string, lost: string, bold: boolean, italic: boolean): Face | null {
  const to = FONTS.swap.get(name.toLowerCase()) ?? (/\.shx$/i.test(name) ? FONTS.swap.get('*.shx') : undefined); if (!to) return null; const f = /\.shx$/i.test(to) ? FONTS.shx.get(shxKey(to)) : undefined, code = codeOf(name), old = codeOf(to), fix = code && code !== old ? { code } : {};
  if (/\.shx$/i.test(to)) return f ? { ...mk('Arial', bold, italic), family: to, shx: f, ...(old && { old }), ...fix, lost } : null;
  return { ...mk(to, bold, italic), ...fix, lost };
}
function family(name: string, bold = false, italic = false, lost = name): Face {
  const dlg = /^ms shell dlg( 2)?$/i.exec(name); if (dlg) name = dlg[1] ? 'Tahoma' : 'Microsoft Sans Serif'; // tên quy ước của Windows, không phải phông thật
  if (FONTS.have(name)) return mk(name, bold, italic);
  const code = codeOf(name); return instead(name, lost, bold, italic) ?? (lost !== name ? instead(lost, lost, bold, italic) : null) ?? { ...mk(name, bold, italic), ...(code && { code }), lost };
}
/** Phông SHX: vẽ đúng nét nếu có file, không thì thay bằng font có độ rộng gần đúng. */
function stroke(b: string, bigName?: string): Face {
  const k = shxKey(b), f = FONTS.shx.get(k), old = codeOf(k), bk = bigName ? shxKey(bigName) : '', big = bk ? FONTS.shx.get(bk) : undefined, wide = big?.kind === 'bigfont' ? { big, bigName: bk } : {};
  if (f && f.kind !== 'bigfont' && f.above > 0) return { ...mk('Arial'), family: k, shx: f, ...(old && { old }), ...wide };
  const o = instead(k, k, false, false); if (o) return { ...o, ...wide };
  return { ...(k === 'monotxt.shx' ? mk('Consolas', false, false, 1.16) : mk('Arial', false, false, 1.15)), ...(old && { code: old }), lost: k };
}
