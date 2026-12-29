/** Kiểu chữ: giữ nguyên khai báo của file gốc, và chọn font để hiển thị. */
export interface TextStyle {
  name: string; font: string; big: string;
  /** Tên họ font TrueType và cờ đậm/nghiêng như AutoCAD ghi (mã 1000, 1071). */
  family?: string; flags?: number;
  /** h: chiều cao cố định (0 = tùy ý); wf: hệ số rộng; ob: độ nghiêng (độ). */
  h: number; wf: number; ob: number; gen: number; bits: number;
}
export const STANDARD: TextStyle = { name: 'Standard', font: 'arial.ttf', big: '', h: 0, wf: 1, ob: 0, gen: 0, bits: 0 };
/** Phần kiểu chữ của một đối tượng. ff: mã font ghi thẳng trong MTEXT, ví dụ \fArial|b0|i0|c0|p34; */
export interface Styled { st?: TextStyle; wf?: number; ob?: number; ff?: string }
export interface Face { family: string; css: string; bold: boolean; italic: boolean; /** Co giãn ngang để font thay thế rộng gần bằng font SHX. */ sx: number }

const FILES: Record<string, [string, boolean?, boolean?]> = {
  arial: ['Arial'], arialbd: ['Arial', true], ariali: ['Arial', false, true], arialbi: ['Arial', true, true], arialn: ['Arial Narrow'], ariblk: ['Arial Black'],
  times: ['Times New Roman'], timesbd: ['Times New Roman', true], timesi: ['Times New Roman', false, true], timesbi: ['Times New Roman', true, true],
  cour: ['Courier New'], courbd: ['Courier New', true], calibri: ['Calibri'], calibrib: ['Calibri', true], tahoma: ['Tahoma'], tahomabd: ['Tahoma', true],
  verdana: ['Verdana'], segoeui: ['Segoe UI'], consola: ['Consolas'], cambria: ['Cambria'],
};
/** Tên file font và họ font của các font thường gặp, chỉ lấy bản thường. */
export const FAMILIES: Record<string, string> = Object.fromEntries(Object.entries(FILES).filter(([, v]) => !v[1] && !v[2]).map(([k, v]) => [k, v[0]]));
const faces = new Map<string, Face>();
const mk = (family: string, bold = false, italic = false, sx = 1): Face => { const f = family.replace(/['"\\;<>&]/g, ''); return { family: f, css: `'${f}', Arial, 'Liberation Sans', sans-serif`, bold, italic, sx }; };
/** Font hiển thị cho một chữ. SHX là nét vẽ riêng của AutoCAD nên phải thay bằng font có độ rộng gần đúng. */
export function faceOf(t: Styled): Face {
  const st = t.st ?? STANDARD, key = `${t.ff ?? ''}|${st.family ?? ''}|${st.flags ?? 0}|${st.font}`;
  let f = faces.get(key);
  if (!f) faces.set(key, (f = find(t.ff, st)));
  return f;
}
function find(ff: string | undefined, st: TextStyle): Face {
  const m = ff && /^\\f([^|;]+)([^;]*);/.exec(ff);
  if (m) return mk(m[1], /\|b1/i.test(m[2]), /\|i1/i.test(m[2]));
  const file = ff ? ff.slice(2, -1).split(',')[0] : st.font;
  if (!ff && st.family) return mk(st.family, !!((st.flags ?? 0) & 0x2000000), !!((st.flags ?? 0) & 0x1000000));
  const base = file.replace(/^.*[\\/]/, '').replace(/\.\w+$/, '').toLowerCase();
  if (!/\.(ttf|otf|ttc)$/i.test(file)) return base === 'monotxt' ? mk('Consolas', false, false, 1.16) : mk('Arial', false, false, base ? 1.15 : 1);
  const k = FILES[base];
  return k ? mk(...k) : mk(/^vn/.test(base) ? '.' + base : base);
}
