/** Bộ tính của lệnh CAL: số và điểm (véc tơ), hàm và cách viết theo AutoCAD. Góc tính bằng độ. */
import { type Pt, add, ang, cross, dist, dot, len, mul, norm, perp, polar, pt, sub, unit } from './geom';
import { tr } from './lang';
import { OpError } from './ops';
import type { SnapMode } from './snap';

export type CalVal = number | Pt;
/** Thứ phải chỉ trên bản vẽ trước khi tính: điểm bắt, điểm bất kỳ, bán kính của một cung. */
export type Ask = SnapMode | 'cur' | 'rad';
export interface CalCtx { /** Trả lời cho asks, đúng thứ tự. */ got: readonly CalVal[]; last: Pt; vars: ReadonlyMap<string, CalVal> }
export interface Cal { asks: Ask[]; /** Tên biến nhận kết quả. */ set?: string; run(c: CalCtx): CalVal }
type Node = (c: CalCtx) => CalVal;

const err = (s: string): never => { throw new OpError(s); };
const isN = (v: CalVal): v is number => typeof v === 'number';
const D = Math.PI / 180, turn = (r: number) => norm(r) / D;
/** Bỏ đuôi sai số nhị phân của hàm lượng giác: sin(30) đúng 0.5, cos(90) đúng 0. */
const tidy = (v: number) => (Math.abs(v) < 1e-15 ? 0 : Number(v.toPrecision(15)));
const sin = (d: number) => tidy(Math.sin((d % 360) * D)), cos = (d: number) => tidy(Math.cos((d % 360) * D));
const tan = (d: number) => { const c = cos(d); return c ? tidy(sin(d) / c) : NaN; };
const O = pt(0, 0);

/** Đơn vị của cvunit: loại và số đơn vị gốc trong một đơn vị. */
const UNITS: Record<string, [string, number]> = {};
for (const [kind, k, names] of [
  ['l', 1, 'mm millimeter millimeters'], ['l', 10, 'cm centimeter centimeters'], ['l', 100, 'dm decimeter decimeters'], ['l', 1000, 'm meter meters'], ['l', 1e6, 'km kilometer kilometers'],
  ['l', 25.4, 'in inch inches'], ['l', 304.8, 'ft foot feet'], ['l', 914.4, 'yd yard yards'], ['l', 1609344, 'mi mile miles'],
  ['a', 1, 'deg degree degrees'], ['a', 180 / Math.PI, 'rad radian radians'], ['a', 0.9, 'grad grads'],
  ['w', 1, 'g gram grams'], ['w', 1000, 'kg kilogram kilograms'], ['w', 1e6, 't tonne tonnes'], ['w', 453.59237, 'lb lbs pound pounds'],
] as [string, number, string][]) for (const n of names.split(' ')) UNITS[n] = [kind, k];

function meet(a: Pt, b: Pt, c: Pt, d: Pt): Pt {
  const u = sub(b, a), v = sub(d, c), k = cross(u, v); if (Math.abs(k) <= 1e-12 * len(u) * len(v)) err(tr('Hai đường song song, không có giao điểm.'));
  return add(a, mul(u, cross(sub(c, a), v) / k));
}
const dir = (v: Pt) => (len(v) ? unit(v) : err(tr('Hai điểm trùng nhau, không có hướng.')));
type F = (...a: never[]) => CalVal;
const n1 = (f: (x: number) => number): [string, F][] => [['n', f]];
const list = (f: (v: number[]) => number): [string, F][] => [['*', (...v: number[]) => f(v)]];
/** Mỗi hàm có các kiểu đối số nhận được: n là số, p là điểm hoặc véc tơ, * là một hay nhiều số. */
const FN: Record<string, [string, F][]> = {
  sin: n1(sin), cos: n1(cos), tang: n1(tan), tan: n1(tan), asin: n1(x => tidy(Math.asin(x) / D)), acos: n1(x => tidy(Math.acos(x) / D)), atan: n1(x => tidy(Math.atan(x) / D)),
  ln: n1(Math.log), log: n1(Math.log10), exp: n1(Math.exp), exp10: n1(x => 10 ** x), sqr: n1(x => x * x), sqrt: n1(Math.sqrt),
  round: n1(x => Math.sign(x) * Math.round(Math.abs(x))), trunc: n1(Math.trunc), r2d: n1(x => x / D), d2r: n1(x => x * D),
  abs: [['n', Math.abs], ['p', len]], min: list(v => Math.min(...v)), max: list(v => Math.max(...v)), sum: list(v => v.reduce((a, b) => a + b, 0)), average: list(v => v.reduce((a, b) => a + b, 0) / v.length),
  vec: [['pp', (a: Pt, b: Pt) => sub(b, a)]], vec1: [['pp', (a: Pt, b: Pt) => dir(sub(b, a))]], nor: [['p', (v: Pt) => perp(dir(v))], ['pp', (a: Pt, b: Pt) => perp(dir(sub(b, a)))]],
  dist: [['pp', dist]], dpl: [['ppp', (p: Pt, a: Pt, b: Pt) => Math.abs(cross(dir(sub(b, a)), sub(p, a)))]],
  ang: [['p', (v: Pt) => turn(ang(v))], ['pp', (a: Pt, b: Pt) => turn(ang(sub(b, a)))], ['ppp', (o: Pt, a: Pt, b: Pt) => turn(ang(sub(b, o)) - ang(sub(a, o)))]],
  rot: [['ppn', (p: Pt, o: Pt, a: number) => { const v = sub(p, o), c = cos(a), s = sin(a); return pt(o.x + v.x * c - v.y * s, o.y + v.x * s + v.y * c); }]],
  ill: [['pppp', meet]], plt: [['ppn', (a: Pt, b: Pt, t: number) => add(a, mul(sub(b, a), t))]], pld: [['ppn', (a: Pt, b: Pt, d: number) => add(a, mul(dir(sub(b, a)), d))]],
  xof: [['p', (p: Pt) => pt(p.x, 0)]], yof: [['p', (p: Pt) => pt(0, p.y)]], rxof: [['p', (p: Pt) => p.x]], ryof: [['p', (p: Pt) => p.y]],
};
/** Tên gọi việc chỉ trên bản vẽ. */
const ASKS: Record<string, Ask> = { cur: 'cur', rad: 'rad', end: 'end', mid: 'mid', cen: 'cen', int: 'int', nod: 'node', node: 'node', qua: 'quad', quad: 'quad', ins: 'ins', nea: 'near', near: 'near' };
/** Viết tắt nhiều lần bắt điểm đầu mút, như dee là dist(end,end). */
const SHORT: Record<string, [number, (p: Pt[]) => CalVal]> = { dee: [2, p => dist(p[0], p[1])], mee: [2, p => mul(add(p[0], p[1]), 0.5)], vee: [2, p => sub(p[1], p[0])], vee1: [2, p => dir(sub(p[1], p[0]))], nee: [2, p => perp(dir(sub(p[1], p[0])))], ille: [4, p => meet(p[0], p[1], p[2], p[3])] };
const taken = (n: string) => n === 'pi' || n === 'cvunit' || [FN, ASKS, SHORT].some(o => Object.hasOwn(o, n));

/** Đọc biểu thức. Ném OpError kèm lý do khi viết sai. */
export function parseCal(src: string): Cal {
  const asks: Ask[] = [], as = /^\s*([a-z_]\w*)\s*=(.*)$/is.exec(src), set = as?.[1].toLowerCase(), s = as ? as[2] : src; let i = 0, deep = 0;
  if (set && taken(set)) err(tr`Tên "${as![1]}" đã dùng cho hàm của CAL, hãy đặt tên biến khác.`);
  const ws = () => { while (/\s/.test(s[i] ?? '')) i++; }, look = () => { ws(); return s[i] ?? ''; };
  const eat = (cs: string) => (look() && cs.includes(s[i]) ? s[i++] : ''), need = (c: string) => { if (!eat(c)) err(look() ? tr`Chờ "${c}" nhưng gặp "${s[i]}".` : tr`Thiếu "${c}".`); };
  const take = (r: RegExp) => { ws(); r.lastIndex = i; const m = r.exec(s); if (m) i = r.lastIndex; return m; };
  const want = (c: 'n' | 'p', f: Node): Node => x => { const v = f(x); return isN(v) === (c === 'n') ? v : err(c === 'n' ? tr('Chỗ này cần một số, không phải điểm.') : tr('Chỗ này cần một điểm dạng [x,y], không phải số.')); };
  const N = (f: Node) => want('n', f) as (c: CalCtx) => number;

  const number = (): Node | null => {
    // Góc độ phút giây 45d30'15", radian 1.5r, grad 100g; số thường, có thể có mũ
    const a = take(/(\d+\.?\d*|\.\d+)d(?:(\d+\.?\d*)')?(?:(\d+\.?\d*)")?(?![\w.])/iy); if (a) { const v = +a[1] + +(a[2] ?? 0) / 60 + +(a[3] ?? 0) / 3600; return () => v; }
    const m = take(/(\d+\.?\d*(?:e[-+]?\d+)?|\.\d+(?:e[-+]?\d+)?)([rg](?!\w))?/iy); if (!m) return null;
    if (/[\w.]/.test(s[i] ?? '')) err(tr`Không hiểu "${m[0] + /^[\w.]+/.exec(s.slice(i))![0]}".`);
    const u = m[2]?.toLowerCase(), v = +m[1] * (u === 'r' ? 1 / D : u === 'g' ? 0.9 : 1); return () => v;
  };
  /** [x,y], [dài<góc], thêm @ ở đầu là tính từ điểm gần nhất; tọa độ bỏ trống là 0. */
  const point = (): Node => {
    const rel = !!eat('@'); if (rel && eat(']')) return c => c.last;
    const one = (): ((c: CalCtx) => number) => (',]'.includes(look()) && look() ? () => 0 : N(sum())), a = one();
    let f: (c: CalCtx) => Pt;
    if (eat('<')) { const b = N(sum()); f = c => { const r = a(c), t = b(c); return pt(r * cos(t), r * sin(t)); }; }
    else { need(','); const b = one(), z = eat(',') ? one() : null; f = c => { if (z?.(c)) err(tr('HeronCAD chỉ có hai chiều: tọa độ Z phải là 0.')); return pt(a(c), b(c)); }; }
    need(']'); return rel ? c => add(c.last, f(c)) : f;
  };
  const word = (raw: string): Node => {
    const n = raw.toLowerCase();
    if (look() !== '(') {
      if (n === 'pi') return () => Math.PI;
      if (Object.hasOwn(ASKS, n)) { const k = asks.push(ASKS[n]) - 1; return c => c.got[k]; }
      if (Object.hasOwn(SHORT, n)) { const [m, f] = SHORT[n], k = asks.length; for (let j = 0; j < m; j++) asks.push('end'); return c => f(c.got.slice(k, k + m) as Pt[]); }
      if (Object.hasOwn(FN, n) || n === 'cvunit') err(tr`Hàm ${n} cần đối số trong ngoặc, như ${n}(...).`);
      return c => c.vars.get(n) ?? err(tr`Không có biến hoặc hàm "${raw}".`);
    }
    i++;
    if (n === 'cvunit') {
      const v = N(sum()), unitOf = () => { need(','); const w = take(/[a-z]+/iy)?.[0] ?? ''; return Object.hasOwn(UNITS, w.toLowerCase()) ? UNITS[w.toLowerCase()] : err(tr`Không có đơn vị "${w}".`); }, a = unitOf(), b = unitOf(); need(')');
      if (a[0] !== b[0]) err(tr('Hai đơn vị khác loại, không đổi được.')); return c => tidy((v(c) * a[1]) / b[1]);
    }
    if (!Object.hasOwn(FN, n)) err(tr`Không có hàm "${raw}".`);
    const args: Node[] = []; if (look() !== ')') do args.push(sum()); while (eat(',')); need(')');
    const fs = FN[n]; if (!fs.some(([k]) => (k === '*' ? args.length > 0 : k.length === args.length))) err(tr`Hàm ${n} nhận sai số đối số: ${args.length}.`);
    return c => {
      const v = args.map(f => f(c)), sig = v.map(x => (isN(x) ? 'n' : 'p')).join(''), f = fs.find(([k]) => k === sig || (k === '*' && !sig.includes('p')));
      return f ? (f[1] as (...a: CalVal[]) => CalVal)(...v) : err(tr`Hàm ${n} nhận sai kiểu đối số: điểm viết dạng [x,y], số viết thường.`);
    };
  };
  const atom = (): Node => {
    if (eat('(')) { const v = sum(); need(')'); return v; }
    if (eat('[')) return point();
    if (eat('@')) return c => c.last;
    const v = number(); if (v) return v; const w = take(/[a-z_]\w*/iy); if (w) return word(w[0]);
    return err(look() ? tr`Không hiểu "${s[i]}".` : tr('Biểu thức còn thiếu ở cuối.'));
  };
  // Cùng bậc thì tính từ trái sang, kể cả lũy thừa, như AutoCAD
  const power = (): Node => { let v = atom(); while (eat('^')) { const a = N(v), b = N(signed(atom)); v = c => a(c) ** b(c); } return v; };
  const signed = (f: () => Node): Node => {
    if (++deep > 200) err(tr('Biểu thức lồng quá sâu.'));
    try { const o = eat('+-'); if (!o) return f(); const v = signed(f); return o === '+' ? v : c => { const a = v(c); return isN(a) ? -a : mul(a, -1); }; } finally { deep--; }
  };
  const prod = (): Node => {
    let v = signed(power);
    for (let o = eat('*/'); o; o = eat('*/')) {
      const a = v, b = signed(power);
      v = o === '*' ? c => { const x = a(c), y = b(c); return isN(x) ? (isN(y) ? x * y : mul(y, x)) : isN(y) ? mul(x, y) : dot(x, y); }
        : c => { const x = a(c), y = b(c); if (!isN(y)) return err(tr('Không chia được cho điểm.')); if (!y) return err(tr('Chia cho 0.')); return isN(x) ? x / y : pt(x.x / y, x.y / y); };
    }
    return v;
  };
  function sum(): Node {
    let v = prod();
    for (let o = eat('+-'); o; o = eat('+-')) { const a = v, b = prod(), k = o === '+' ? 1 : -1; v = c => { const x = a(c), y = b(c); return isN(x) ? (isN(y) ? x + k * y : err(tr('Không cộng trừ số với điểm được.'))) : isN(y) ? err(tr('Không cộng trừ số với điểm được.')) : add(x, mul(y, k)); }; }
    return v;
  }
  const v = sum(); if (look()) err(s[i] === ',' ? tr('Dấu phẩy chỉ dùng để ngăn cách. Số thập phân viết bằng dấu chấm, như 2.5.') : tr`Không hiểu "${s.slice(i, i + 20)}".`);
  return { asks, ...(set && { set }), run: c => { const r = v(c); return (isN(r) ? [r] : [r.x, r.y]).every(Number.isFinite) ? r : err(tr('Phép tính không ra số hợp lệ.')); } };
}
const clean = (n: number, d: number) => String(Number(n.toPrecision(d)) || 0);
/** Kết quả để đọc. */
export const showCal = (v: CalVal) => (isN(v) ? clean(v, 10) : `${clean(v.x, 10)},${clean(v.y, 10)}`);
/** Kết quả để trả lời lệnh đang hỏi, dạng gõ được ở dòng lệnh. Tọa độ giữ nguyên từng số để điểm bắt vẫn trùng khít. */
export const feedCal = (v: CalVal) => (isN(v) ? clean(v, 15) : `${v.x},${v.y}`);
