/** Trường (FIELD) và biểu thức: mã viết như AutoCAD, %<\AcVar Date \f "d/M/yyyy">%. Tham chiếu đối tượng dùng id trong bản vẽ: %<\_ObjId 12>%. */
import { trueArea, trueLen } from './true3';
import { netArea } from './bool';
import { nameOf } from './blocks';
import { locale } from './lang';
import { type DwgProps, propVar } from './dwgprops';
import { TAU, Pt } from './geom';
import { Entity, Shape, area, curveLen, dimValue } from './entities';

/** t: mẫu có mã trường, v: chữ hiện ra ở lần tính gần nhất. Chữ bị sửa tay khác v thì trường không còn hiệu lực, như AutoCAD. vals: giá trị ghi trong file của từng mã (mã và chữ DXF xen nhau, theo thứ tự của codesIn), đúng khi of bằng v. m: phần chữ quanh các mã, còn nguyên định dạng MTEXT; nhiều hơn số mã một phần. */
export interface Fld { t: string; v: string; vals?: { of: string; l: (number | string)[][] }; m?: string[] }
export const fldOf = (e: { s: string; fld?: Fld }): Fld | undefined => (e.fld && e.fld.v === e.s ? e.fld : undefined);
export interface FldEnv { get: (id: number) => Entity | undefined; file: string; user: string; now: Date; tab: string; /** Thuộc tính bản vẽ. */ props?: DwgProps; /** Giá trị ô của bảng đang tính. */ cell?: (r: number, c: number) => CellVal | null; /** Giá trị ô của bảng id. undefined: id không phải bảng. */ other?: (id: number, r: number, c: number) => CellVal | null | undefined }
/** Số (chưa làm tròn nếu biết) và chữ đang hiện của một ô. */
export interface CellVal { n: number | null; s: string; /** Số nguyên theo cách hiểu của AutoCAD: không có số lẻ nào tham gia. */ int?: boolean }
/** Kết quả một biểu thức. */
export interface Res { v: number; int: boolean }
/** Máy đang chạy: tên người dùng, số lẻ mặc định, đồng hồ. */
export const HOST = { user: '', prec: 4, now: () => new Date() };
/** Kết quả khi biểu thức sai hoặc đối tượng không còn. */
export const BAD = '####';

/** Tách mẫu thành chữ thường và mã trường ở lớp ngoài cùng. */
export function pieces(t: string): { s: string; code: boolean }[] {
  const out: { s: string; code: boolean }[] = [];
  let i = 0;
  while (i < t.length) {
    const a = t.indexOf('%<', i);
    if (a < 0) break;
    let d = 1, j = a + 2;
    while (j < t.length && d) { if (t.startsWith('%<', j)) { d++; j += 2; } else if (t.startsWith('>%', j)) { d--; j += 2; } else j++; }
    if (d) break;
    if (a > i) out.push({ s: t.slice(i, a), code: false });
    out.push({ s: t.slice(a + 2, j - 2), code: true }); i = j;
  }
  if (i < t.length) out.push({ s: t.slice(i), code: false });
  return out;
}
export const hasCode = (t: string) => pieces(t).some(p => p.code);
/** Mã gồm tên bộ tính, thân và định dạng. */
export function split(code: string): { ev: string; body: string; fmt: string } | null {
  const m = /^\s*\\(\w+)(?:\.[\d.]+)?\s*([\s\S]*?)(?:\s*\\f\s+"([^"]*)"\s*)?$/.exec(code);
  return m && { ev: m[1], body: m[2].trim(), fmt: m[3] ?? '' };
}

// ---------- Định dạng ----------
/** Kiểu 3 và 4 chỉ viết hoa chữ đầu, các chữ hoa khác để nguyên như AutoCAD. */
const cased = (s: string, k: number) => (k === 1 ? s.toLocaleUpperCase(locale) : k === 2 ? s.toLocaleLowerCase(locale) : k === 3 ? s.slice(0, 1).toLocaleUpperCase(locale) + s.slice(1) : k === 4 ? s.replace(/(^|[\s_.-])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase(locale)) : s);
const flag = (f: string, k: string) => { const m = new RegExp(`%${k}(\\d+)`).exec(f); return m ? +m[1] : null; };
/** Số theo mã định dạng của AutoCAD; null nếu kiểu số không hỗ trợ (feet, phân số). */
export function fmtNum(v: number, f: string): string | null {
  if (!Number.isFinite(v)) return BAD;
  const lu = flag(f, 'lu'), ct = flag(f, 'ct'), pr = flag(f, 'pr'), k = /%ct8\[([-\d.eE]+)\]/.exec(f);
  if ((lu !== null && ![1, 2, 6].includes(lu)) || (ct !== null && !k)) return null;
  if (k) v *= +k[1];
  v *= 1 + 1e-13; // 235.35 lưu nhị phân hơi thấp hơn: vẫn làm tròn lên như AutoCAD
  let s = lu === 1 ? v.toExponential(pr ?? HOST.prec).toUpperCase().replace(/E([+-])(\d)$/, 'E$10$2') : v.toFixed(Math.min(15, pr ?? HOST.prec));
  if ((flag(f, 'zs') ?? 0) & 8) s = s.replace(/(\.\d*?)0+(?=E|$)/, '$1').replace(/\.(?=E|$)/, '');
  if (/^-0(\.0*)?$/.test(s)) s = s.slice(1);
  const ds = flag(f, 'ds'), th = flag(f, 'th'), [int, rest = ''] = s.split('.');
  s = (th ? int.replace(/\B(?=(\d{3})+$)/g, String.fromCharCode(th)) : int) + (rest && (ds ? String.fromCharCode(ds) : '.') + rest);
  const p = /%ps\[([^,\]]*),([^\]]*)\]/.exec(f);
  return p ? p[1] + s + p[2] : s;
}
export function fmtDate(d: Date, f: string): string {
  if (!f || /%#?[a-zA-Z]/.test(f)) return /%#?[Xx]/.test(f) && !/%#?x/.test(f) ? d.toLocaleTimeString(locale) : /%#?c/.test(f) ? d.toLocaleString(locale) : d.toLocaleDateString(locale);
  const z = (n: number, k: number) => String(n).padStart(k, '0'), nm = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, o).format(d), h12 = d.getHours() % 12 || 12;
  return f.replace(/d{1,4}|M{1,4}|y{1,4}|H{1,2}|h{1,2}|m{1,2}|s{1,2}|t{1,2}|'([^']*)'/g, (m, q) => {
    switch (m) {
      case 'd': case 'dd': return z(d.getDate(), m.length);
      case 'ddd': return nm({ weekday: 'short' }); case 'dddd': return nm({ weekday: 'long' });
      case 'M': case 'MM': return z(d.getMonth() + 1, m.length);
      case 'MMM': return nm({ month: 'short' }); case 'MMMM': return nm({ month: 'long' });
      case 'y': case 'yy': return z(d.getFullYear() % 100, m.length); case 'yyy': case 'yyyy': return String(d.getFullYear());
      case 'H': case 'HH': return z(d.getHours(), m.length); case 'h': case 'hh': return z(h12, m.length);
      case 'm': case 'mm': return z(d.getMinutes(), m.length); case 's': case 'ss': return z(d.getSeconds(), m.length);
      case 't': case 'tt': return (d.getHours() < 12 ? 'AM' : 'PM').slice(0, m.length);
      default: return q ?? m;
    }
  });
}
function fileName(path: string, f: string) {
  const k = flag(f, 'fn') ?? 7, m = /^(.*[\\/])?(.*?)(\.[^.\\/]*)?$/.exec(path)!;
  return (k & 1 ? m[1] ?? '' : '') + (k & 2 ? m[2] : '') + (k & 4 ? m[3] ?? '' : '');
}

// ---------- Thuộc tính của đối tượng ----------
type Val = { n: number; ang?: boolean } | { s: string } | { p: Pt };
const N = (n: number | null | undefined): Val | null => (n === null || n === undefined ? null : { n });
/** Các thuộc tính đọc được, tên như AutoCAD. */
export function propOf(e: Shape & { layer?: string; ltype?: string; lts?: number }, name: string): Val | null {
  const len = () => { const l = trueLen(e); return l > 0 ? N(l) : null; };
  switch (name.toLowerCase()) {
    case 'layer': return { s: e.layer ?? '0' };
    case 'linetype': return { s: e.ltype ?? 'ByLayer' };
    case 'linetypescale': return N(e.lts ?? 1);
    case 'area': return N(trueArea(e));
    case 'length': case 'arclength': case 'perimeter': case 'circumference': return len();
    case 'radius': return e.type === 'circle' || e.type === 'arc' ? N(e.r) : null;
    case 'diameter': return e.type === 'circle' ? N(2 * e.r) : null;
    case 'center': return e.type === 'circle' || e.type === 'arc' || e.type === 'ellipse' ? { p: e.c } : null;
    case 'startpoint': return e.type === 'line' ? { p: e.a } : null;
    case 'endpoint': return e.type === 'line' ? { p: e.b } : null;
    case 'angle': return e.type === 'line' ? { n: (Math.atan2(e.b.y - e.a.y, e.b.x - e.a.x) + TAU) % TAU, ang: true } : null;
    case 'totalangle': return e.type === 'arc' ? { n: (e.a1 - e.a0 + TAU) % TAU, ang: true } : null;
    case 'insertionpoint': case 'position': return e.type === 'insert' || e.type === 'text' ? { p: e.p } : null;
    case 'rotation': return e.type === 'insert' || e.type === 'text' ? { n: e.rot, ang: true } : null;
    case 'height': return e.type === 'text' ? N(e.h) : null;
    case 'textstring': case 'contents': return e.type === 'text' ? { s: e.s } : null;
    case 'name': case 'effectivename': return e.type === 'insert' ? { s: nameOf(e.def) } : null;
    case 'measurement': return e.type === 'dim' ? N(dimValue(e)) : null;
    case 'numberofvertices': return e.type === 'poly' ? N(e.v.length) : null;
    default: return null;
  }
}
/** Thuộc tính hợp với một đối tượng, để chọn trong hộp thoại. */
export const PROPS = ['Area', 'Length', 'Circumference', 'Radius', 'Diameter', 'Center', 'StartPoint', 'EndPoint', 'Angle', 'TotalAngle', 'InsertionPoint', 'Rotation', 'Height', 'TextString', 'Name', 'Measurement', 'NumberOfVertices', 'Layer', 'Linetype'];
export const propsFor = (e: Shape) => PROPS.filter(p => propOf(e, p) && !(p === 'Length' && e.type === 'circle') && !(p === 'Circumference' && e.type !== 'circle'));
export const isNumeric = (e: Shape, p: string) => { const v = propOf(e, p); return !!v && 'n' in v && !v.ang; };
function show(v: Val, f: string): string | null {
  if ('s' in v) return cased(v.s, flag(f, 'tc') ?? 0);
  if ('p' in v) { const k = flag(f, 'pt') ?? 7, o = [v.p.x, v.p.y, 0].filter((_, i) => k & (1 << i)).map(x => fmtNum(x, f.replace(/%p[st]\S*/g, '') || '%lu2%pr4')); return o.includes(null) ? null : o.join(','); }
  if (v.ang) { const a = flag(f, 'au') ?? 0; return a === 0 || a === 5 ? fmtNum((v.n * 360) / TAU, f.replace(/%au\d+/, '')) : a === 3 ? fmtNum(v.n, f.replace(/%au\d+/, '')) : null; }
  return fmtNum(v.n, f);
}

// ---------- Biểu thức ----------
export const colName = (c: number): string => (c < 26 ? '' : colName(Math.floor(c / 26) - 1)) + String.fromCharCode(65 + (c % 26));
export const colOf = (s: string) => [...s.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
/** Phần chưa hỗ trợ: giữ chữ cũ. */
class Unknown extends Error {}
/** Công thức chắc chắn sai: ####. */
class Wrong extends Error {}
/** Tính biểu thức: + - * / ^, ngoặc, ô A1 hoặc $A$1, ô của bảng khác Table(%<\_ObjId 12>%).A1, Sum/Average/Count trên vùng A1:B3, và trường lồng bên trong. Trả null khi có phần không hiểu, NaN khi công thức sai. */
export const calc = (src: string, env: FldEnv): number | null => calcRes(src, env)?.v ?? null;
const whole = (s: string) => /^\s*[-+]?\d+\s*$/.test(s);
export function calcRes(src: string, env: FldEnv): Res | null {
  let int = true; const wrong: Res = { v: NaN, int: false };
  const T: string[] = [], nested: string[] = [];
  let t = pieces(src).map(p => (p.code ? `{${nested.push(p.s) - 1}}` : p.s)).join('');
  if (/\?{4}|#{4}/.test(t)) return wrong; // ô được trỏ tới đã bị xóa
  while ((t = t.trimStart())) { const m = /^(\{\d+\}|\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+|\$?[A-Za-z]{1,3}\$?\d+(?![\w$])|[A-Za-z_]\w*|[-+*/^():,;.])/.exec(t); if (!m) return null; T.push(m[0]); t = t.slice(m[0].length); }
  let i = 0;
  const cell = (s: string) => { const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(s); return m ? { c: colOf(m[1]), r: +m[2] - 1 } : null; };
  const at = (r: number, c: number, tab?: number) => { const v = tab === undefined ? env.cell?.(r, c) : env.other?.(tab, r, c); if (v === undefined) throw new Unknown(); if (!v) throw new Wrong(); return v; };
  /** Đọc A1, A1:B3 hoặc Table(id).A1:B3 tại vị trí i; không phải tham chiếu ô thì không đọc gì. */
  const ref = (): { tab?: number; a: { r: number; c: number }; b?: { r: number; c: number } } | null => {
    let j = i, tab: number | undefined;
    if (T[j]?.toLowerCase() === 'table' && T[j + 1] === '(') {
      const k = /^\{(\d+)\}$/.exec(T[j + 2] ?? ''), id = k && /^\\_ObjId (-?\d+)$/.exec(nested[+k[1]].trim());
      if (!id || T[j + 3] !== ')' || T[j + 4] !== '.') throw new Unknown();
      tab = +id[1]; j += 5;
    }
    const a = cell(T[j] ?? ''); if (!a) { if (tab !== undefined) throw new Unknown(); return null; }
    if (T[j + 1] !== ':') { i = j + 1; return { tab, a }; }
    const b = cell(T[j + 2] ?? ''); if (!b) throw new Wrong(); i = j + 3; return { tab, a, b };
  };
  const FN: Record<string, (v: number[]) => number> = { sum: v => v.reduce((a, b) => a + b, 0), average: v => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN), count: v => v.length };
  const M: Record<string, (x: number) => number> = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, exp: Math.exp, round: Math.round, trunc: Math.trunc };
  const sum = (): number => { let v = term(); while (T[i] === '+' || T[i] === '-') v = T[i++] === '+' ? v + term() : v - term(); return v; };
  const term = (): number => { let v = unary(); while (T[i] === '*' || T[i] === '/') v = T[i++] === '*' ? v * unary() : ((int = false), v / unary()); return v; };
  // Như AutoCAD: dấu trừ tính trước mũ (-2^2 = 4), mũ tính từ trái sang (2^3^2 = 64), kết quả là số thực
  const unary = (): number => { let v = sign(); while (T[i] === '^') { i++; v **= sign(); int = false; } return v; };
  const sign = (): number => (T[i] === '-' ? (i++, -sign()) : T[i] === '+' ? (i++, sign()) : atom());
  const eat = (c: string) => { if (T[i++] !== c) throw new Wrong(); };
  const atom = (): number => {
    const one = T[i + 1] === '(' && T[i].toLowerCase() !== 'table' ? null : ref();
    if (one) { if (one.b) throw new Wrong(); const v = at(one.a.r, one.a.c, one.tab); if (v.n === null && v.s.trim()) throw new Wrong(); if (v.n !== null && !v.int) int = false; return v.n ?? 0; }
    const k = T[i++];
    if (k === undefined) throw new Wrong();
    if (k === '(') { const v = sum(); eat(')'); return v; }
    if (/^\.?\d/.test(k)) { if (!whole(k)) int = false; return parseFloat(k); }
    if (k[0] === '{') { const s = evalCode(nested[+k.slice(1, -1)], env, true); if (s === null) throw new Unknown(); if (typeof s === 'string') { if (!whole(s)) int = false; return num(s) ?? NaN; } if (!s.int) int = false; return s.v; }
    const f = k.toLowerCase();
    if (T[i] === '(') {
      i++;
      if (FN[f]) {
        const v: number[] = [];
        for (;;) {
          const i0 = i, q = ref(), add = (x: CellVal) => { if (f === 'count' ? x.s.trim() : x.n !== null) { if (f === 'sum' && !x.int) int = false; v.push(x.n ?? 0); } };
          if (q?.b) {
            const { a, b } = q;
            for (let r = Math.min(a.r, b.r); r <= Math.max(a.r, b.r); r++) for (let c = Math.min(a.c, b.c); c <= Math.max(a.c, b.c); c++) add(at(r, c, q.tab));
          } else if (q && /^[,;)]$/.test(T[i] ?? '')) add(at(q.a.r, q.a.c, q.tab)); else { i = i0; v.push(sum()); }
          if (T[i] === ',' || T[i] === ';') { i++; continue; }
          if (f === 'average') int = false; eat(')'); return FN[f](v);
        }
      }
      if (!M[f]) throw new Unknown();
      const was = int, v = sum(); eat(')'); int = (f === 'round' || f === 'trunc') && was; return M[f](v);
    }
    if (f === 'pi') { int = false; return Math.PI; }
    if (/^[A-Za-z_]/.test(k)) throw new Unknown();
    throw new Wrong();
  };
  try { const v = sum(); return i < T.length || !Number.isFinite(v) ? wrong : { v, int: int && Number.isInteger(v) }; } catch (e) { return e instanceof Wrong ? wrong : null; }
}
/** Số viết trong chữ, hiểu cả dấu phẩy thập phân và dấu tách nghìn. */
export function num(s: string): number | null {
  let t = s.replace(/[\s\u00a0]/g, '');
  if (!/^[-+]?[\d.,]*\d[\d.,]*(?:[eE][+-]?\d+)?$/.test(t)) return null;
  const c = t.lastIndexOf(','), d = t.lastIndexOf('.');
  if (c >= 0 && d >= 0) t = c > d ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (c >= 0) t = t.split(',').length > 2 ? t.replace(/,/g, '') : t.replace(',', '.');
  else if (t.split('.').length > 2) t = t.replace(/\./g, '');
  const v = Number(t); return Number.isFinite(v) ? v : null;
}

/** Giá trị một mã; null: không hỗ trợ, giữ chữ đang có. exact: trả số chưa làm tròn, dùng trong biểu thức. */
function evalCode(code: string, env: FldEnv, exact = false): string | Res | null {
  const c = split(code);
  if (!c) return null;
  if (c.ev === 'AcVar') switch (c.body.toLowerCase()) {
    case 'date': return fmtDate(env.now, c.fmt);
    case 'filename': return env.file ? cased(fileName(env.file, c.fmt), flag(c.fmt, 'tc') ?? 0) : null;
    case 'login': return env.user ? cased(env.user, flag(c.fmt, 'tc') ?? 0) : null;
    case 'ctab': return cased(env.tab, flag(c.fmt, 'tc') ?? 0);
    default: { const v = propVar(c.body, env.props); return v === undefined ? null : v === null ? BAD : cased(v, flag(c.fmt, 'tc') ?? 0); }
  }
  if (c.ev === 'AcObjProp') {
    const m = /^Object\(%<\\_ObjId (-?\d+)>%(?:,\s*\d+)?\)\.(\w+)$/.exec(c.body);
    if (!m) return null;
    const e = env.get(+m[1]);
    if (!e) return +m[1] >= 0 ? BAD : null; // 0: nguồn đã mất từ lúc lưu; số âm: có mà không đọc được
    const v = propOf(e, m[2]);
    return v && (exact && 'n' in v ? { v: v.n, int: m[2].toLowerCase() === 'numberofvertices' } : show(v, c.fmt));
  }
  if (c.ev === 'AcExpr') { const r = calcRes(c.body, env); return r && (exact ? r : c.fmt || Number.isNaN(r.v) ? fmtNum(r.v, c.fmt) : r.int ? String(r.v) : r.v.toFixed(6)); } // không có định dạng: AutoCAD hiện số nguyên trơn, số thực 6 số lẻ
  return null;
}
/** Chữ đang hiện của từng mã trong mẫu, tách ra từ chữ v của cả mẫu; null khi có hơn một cách tách. */
function shownBy(t: string, v: string): string[] | null {
  const ps = pieces(t), re = (any: string) => new RegExp('^' + ps.map(p => (p.code ? any : p.s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('') + '$', 's').exec(v)?.slice(1), a = re('(.*?)'), b = re('(.*)');
  return a && b && a.every((x, i) => x === b[i]) ? a : null;
}
/** Giá trị từng mã; mã không tính được (đối tượng nguồn không còn, bộ tính lạ) lấy chữ đang hiện trong old, để các mã khác vẫn được tính. null: không tính được. */
function codeVals(t: string, env: FldEnv, old?: string): string[] | null {
  const l = pieces(t).filter(p => p.code).map(p => evalCode(p.s, env) as string | null); if (!l.includes(null)) return l as string[];
  const was = l.length > 1 && l.some(v => v !== null) && old !== undefined ? shownBy(t, old) : null; return was && l.map((v, i) => v ?? was[i]);
}
/** Chữ của cả mẫu; null nếu có mã không tính được. old: chữ đang hiện. */
export function evalTpl(t: string, env: FldEnv, old?: string): string | null {
  const l = codeVals(t, env, old); let i = 0;
  return l && pieces(t).map(p => (p.code ? l[i++] : p.s)).join('');
}
const quoted = (s: string) => s.replace(/[\\{}]/g, '\\$&').replace(/\n/g, '\\P');
/** Các phần chữ quanh mã trong mẫu. */
export function around(t: string): string[] { const m = ['']; for (const p of pieces(t)) if (p.code) m.push(''); else m[m.length - 1] += p.s; return m; }
/** Như trên nhưng viết theo MTEXT, giữ định dạng gốc nếu có. */
export const wraps = (f: Fld): string[] => { const m = around(f.t); return f.m?.length === m.length ? f.m : m.map(quoted); };
/** Chữ MTEXT có định dạng ứng với giá trị mới của trường. */
export function rawFld(f: Fld, env: FldEnv, old?: string): string | null {
  const m = wraps(f), l = codeVals(f.t, env, old); return l && m[0] + l.map((v, i) => quoted(v) + m[i + 1]).join('');
}
/** Chữ MTEXT có định dạng ứng với chữ đang hiện, không tính lại; null nếu không tách được. */
export function rawNow(f: Fld): string | null { const m = wraps(f), l = shownBy(f.t, f.v); return l && m[0] + l.map((v, i) => quoted(v) + m[i + 1]).join(''); }
/** Mọi mã trong mẫu, kể cả mã lồng bên trong, mã ngoài đứng trước; không kể tham chiếu đối tượng. */
export const codesIn = (t: string): string[] => pieces(t).flatMap(p => (p.code && !/^\\_ObjId #?-?\w+$/.test(p.s) ? [p.s, ...codesIn(p.s)] : []));
/** Chữ AutoCAD hiện khi trường sai, có thể dài hơn hay ngắn hơn ####. */
export const HASH = /^#{2,}$/;
/** Giá trị của một mã để ghi ra file. shown: chữ đang hiện nếu biết; n: số, int: số nguyên. null: không biết. */
export function valueOf(code: string, env: FldEnv, shown?: string): { s: string; n?: number; int?: boolean } | null {
  const now = evalCode(code, env), s = shown ?? (typeof now === 'string' ? now : null), c = split(code); if (s === null) return null;
  const x = now === s ? evalCode(code, env, true) : null;
  if (x && typeof x === 'object' && Number.isFinite(x.v)) return { s, n: x.v, int: x.int };
  if (c?.ev !== 'AcExpr' || HASH.test(s)) return { s };
  const k = /%ct8\[([-\d.eE]+)\]/.exec(c.fmt), n = num(s.replace(/^[^\d.,+-]+|[^\d.,]+$/g, '')); return n === null ? null : { s, n: k ? n / +k[1] : n, int: !k && whole(s) };
}
export function seenOf(f: Fld): (string | undefined)[] { return shownBy(f.t, f.v) ?? (pieces(f.t).filter(p => p.code).length === 1 ? [f.v] : []); }
/** Trong định nghĩa khối, trường trỏ tới hình cùng khối bằng số âm: id n của hình viết thành -(n + 1). Số dương luôn là đối tượng của bản vẽ, 0 là tham chiếu rỗng, -1 là đối tượng không đọc được. */
export const local = (id: number) => -id - 1;
export const isLocal = (ref: number) => ref < -1;
/** Id các đối tượng mà mẫu trỏ tới. */
export const refsIn = (t: string) => [...t.matchAll(/%<\\_ObjId (-?\d+)>%/g)].map(m => +m[1]);
/** Mẫu trỏ tới đối tượng đã xóa (0: mất từ lúc lưu). Số âm là đối tượng không đọc được hoặc nằm trong khối khác nên không kết luận. */
export const orphan = (t: string, get: (id: number) => unknown) => t.includes('_ObjId') && refsIn(t).some(i => i >= 0 && !get(i));
export const mapRefs = (t: string, f: (id: string) => string) => t.replace(/%<\\_ObjId (#?-?\w+)>%/g, (_, id) => `%<\\_ObjId ${f(id)}>%`);
/** Công thức gõ trong ô, =A1+B2, đổi qua lại với mã trường. */
export const formula = (s: string, fmt = '%lu2%pr4%zs8') => `%<\\AcExpr (${s.replace(/^\s*=/, '').trim()})${fmt && ` \\f "${fmt}"`}>%`;
/** Định dạng số của công thức đang có, để sửa công thức mà không mất nó; undefined khi mẫu không phải một công thức. */
export function fmtOf(t: string): string | undefined { const p = pieces(t), c = p.length === 1 && p[0].code ? split(p[0].s) : null; return c?.ev === 'AcExpr' ? c.fmt : undefined; }
export function toFormula(t: string): string | null {
  const p = pieces(t), c = p.length === 1 && p[0].code ? split(p[0].s) : null;
  if (c?.ev !== 'AcExpr') return null;
  const m = /^\(([\s\S]*)\)$/.exec(c.body); let d = 0;
  return '=' + (m && [...m[1]].every(k => (d += k === '(' ? 1 : k === ')' ? -1 : 0) >= 0) ? m[1] : c.body);
}
/** Giá trị chưa làm tròn khi cả mẫu chỉ là một mã cho ra số; null khi không phải số. */
export function exactOf(t: string, env: FldEnv): Res | null { const p = pieces(t), v = p.length === 1 && p[0].code ? evalCode(p[0].s, env, true) : null; return v && typeof v === 'object' && Number.isFinite(v.v) ? v : null; }
/** Địa chỉ ô hoặc vùng viết trong công thức; tab: bảng khác, như AutoCAD viết Table(%<\_ObjId 12>%).A1. */
export const refText = (a: [number, number], b?: [number, number], tab?: number) => {
  const one = (r: number, c: number) => colName(c) + (r + 1), t = b && (a[0] !== b[0] || a[1] !== b[1]) ? `${one(Math.min(a[0], b[0]), Math.min(a[1], b[1]))}:${one(Math.max(a[0], b[0]), Math.max(a[1], b[1]))}` : one(...a);
  return tab === undefined ? t : `Table(%<\\_ObjId ${tab}>%).${t}`;
};
// Hàm trên vùng của bảng khác: AutoCAD chỉ hiểu Table(id).Sum(A1:B3), viết Sum(Table(id).A1:B3) thì nó cho ####. HeronCAD dùng cách viết sau, chỉ đổi khi đọc và ghi file.
const TREF = String.raw`Table\s*\(\s*%<\\_ObjId #?-?\w+>%\s*\)\s*\.\s*`, CREF = String.raw`\$?[A-Za-z]{1,3}\$?\d+(?:\s*:\s*\$?[A-Za-z]{1,3}\$?\d+)?`, SETF = '(?<![\\w.])(Sum|Average|Count)';
/** Mẫu trường theo cách viết của AutoCAD. Sum, Count lẫn ô của nhiều bảng thì tách thành tổng; Average lẫn nhiều bảng không có cách viết tương đương nên để nguyên. */
export function toAcad(t: string): string {
  const arg = `\\s*(?:${TREF})?${CREF}\\s*`;
  return t.replace(new RegExp(`${SETF}\\s*\\((${arg}(?:[,;]${arg})*)\\)`, 'gi'), (m, fn: string, args: string) => {
    const by = new Map<string, string[]>(); for (const a of args.split(/[,;]/)) { const k = new RegExp(`^\\s*(${TREF})?(${CREF})\\s*$`, 'i').exec(a)!, l = by.get(k[1] ?? ''); if (l) l.push(k[2]); else by.set(k[1] ?? '', [k[2]]); }
    if ((by.size === 1 && by.has('')) || (by.size > 1 && /^average$/i.test(fn))) return m;
    const s = [...by].map(([q, l]) => `${q}${fn}(${l.join(',')})`).join('+'); return by.size > 1 ? `(${s})` : s;
  });
}
/** Ngược lại với toAcad. */
export const fromAcad = (t: string): string => t.replace(new RegExp(`(?<![\\w.])(${TREF})(Sum|Average|Count)\\s*\\((\\s*${CREF}\\s*(?:[,;]\\s*${CREF}\\s*)*)\\)`, 'gi'), (_, q: string, fn: string, args: string) => `${fn}(${args.split(/[,;]/).map(a => q + a.trim()).join(',')})`);
/** Dời các ô trong công thức khi thêm hoặc xóa hàng, cột: n > 0 là thêm n trước vị trí at, n < 0 là xóa. Dấu $ được giữ. Không có tab: các ô của chính bảng chứa công thức; có tab: chỉ những ô viết là của bảng tab. */
export function shiftRefs(t: string, row: boolean, at: number, n: number, tab?: number): string {
  const mv = (k: number) => (k < at ? k : n < 0 && k < at - n ? null : k + n);
  const move = (_: string, p1: string, c1: string, q1: string, r1: string, p2?: string, c2?: string, q2?: string, r2?: string) => {
    const one = (cc: string, rr: string, end: boolean, pc: string, pr: string): string | null => { let r = +rr - 1, k = colOf(cc); const v = mv(row ? r : k); if (v === null) { if (!c2) return null; const e = end ? at - 1 : at; if (row) r = e; else k = e; } else if (row) r = v; else k = v; return r < 0 || k < 0 ? null : pc + colName(k) + pr + (r + 1); };
    const back = !!c2 && (row ? +r1 > +r2! : colOf(c1) > colOf(c2)); // vùng viết ngược B9:A1: góc nào xa hơn thì co về phía trước
    const a = one(c1, r1, back, p1, q1), b = c2 ? one(c2, r2!, !back, p2!, q2!) : ''; if (a === null || b === null) return '????';
    const u = mv(row ? Math.min(+r1, +(r2 ?? r1)) - 1 : Math.min(colOf(c1), colOf(c2 ?? c1))), w = mv(row ? Math.max(+r1, +(r2 ?? r1)) - 1 : Math.max(colOf(c1), colOf(c2 ?? c1)));
    return c2 ? (u === null && w === null ? '????' : `${a}:${b}`) : a; // cả vùng bị xóa thì công thức sai
  };
  const REF = '(\\$?)([A-Za-z]{1,3})(\\$?)(\\d+)(?::(\\$?)([A-Za-z]{1,3})(\\$?)(\\d+))?\\b(?!\\s*\\()', own = new RegExp(`(?<![\\w$.:])${REF}`, 'g'), far = new RegExp(`^(\\s*\\)\\s*\\.\\s*)${REF}`);
  return pieces(t).map(p => {
    if (!p.code) return p.s;
    const same = `%<${p.s}>%`, c = split(p.s); if (c?.ev !== 'AcExpr') return same;
    const ps = pieces(c.body), body = ps.map((q, i) => {
      if (q.code) return shiftRefs(`%<${q.s}>%`, row, at, n, tab);
      if (tab === undefined) return q.s.replace(own, move);
      const k = ps[i - 1]; return k?.code && k.s.trim() === `\\_ObjId ${tab}` && /table\s*\(\s*$/i.test(ps[i - 2]?.s ?? '') ? q.s.replace(far, (m, h: string, ...r) => h + move(m, ...(r as [string, string, string, string]))) : q.s;
    }).join('');
    return body === c.body ? same : `%<\\AcExpr ${body}${c.fmt && ` \\f "${c.fmt}"`}>%`;
  }).join('');
}
