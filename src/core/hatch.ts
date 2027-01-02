/** Mẫu gạch mặt cắt và cách sinh nét gạch trong biên. */
import { tr } from './lang';
import { bare } from './width';
import { Pt, TAU, add, dist, dot, mul, onPrim, perp, polar, primAt, pt, boxOf, Box, inBox } from './geom';
import type { Color, Entity, Grad, HatchS, Vtx } from './entities';
import { cssColor } from './color';
import { bulgePrim } from './geom';

/** Một họ nét song song: góc a (rad), điểm gốc p, bước dời d giữa hai nét, dash như kiểu nét (âm = trống). */
export interface HatchLine { a: number; p: Pt; d: Pt; dash: number[] }
type Raw = [deg: number, x: number, y: number, dx: number, dy: number, ...dash: number[]]; // dx, dy theo hướng nét
export const PATTERNS: Record<string, { label: string; rows: Raw[] }> = {
  SOLID: { label: tr('Tô đặc'), rows: [] },
  ANSI31: { label: tr('Gạch chéo (kim loại)'), rows: [[45, 0, 0, 0, 3.175]] },
  ANSI32: { label: tr('Gạch chéo đôi (thép)'), rows: [[45, 0, 0, 0, 9.525], [45, 4.49013, 0, 0, 9.525]] },
  ANSI33: { label: tr('Gạch liền và đứt (đồng)'), rows: [[45, 0, 0, 0, 6.35], [45, 4.49013, 0, 0, 6.35, 3.175, -1.5875]] },
  ANSI37: { label: tr('Gạch ô chéo (cách điện)'), rows: [[45, 0, 0, 0, 3.175], [135, 0, 0, 0, 3.175]] },
  LINE: { label: tr('Gạch ngang'), rows: [[0, 0, 0, 0, 3.175]] },
  NET: { label: tr('Ô vuông'), rows: [[0, 0, 0, 0, 3.175], [90, 0, 0, 0, 3.175]] },
  BRICK: { label: tr('Gạch xây'), rows: [[0, 0, 0, 0, 6.35], [90, 0, 0, 6.35, 6.35, 6.35, -6.35]] },
  DOTS: { label: tr('Chấm'), rows: [[0, 0, 0, 0.79375, 1.5875, 0, -1.5875]] },
};
const spin = (p: Pt, a: number) => pt(p.x * Math.cos(a) - p.y * Math.sin(a), p.x * Math.sin(a) + p.y * Math.cos(a));
export const patternLines = (name: string, scale: number, angle: number): HatchLine[] => (PATTERNS[name]?.rows ?? []).map(([deg, x, y, dx, dy, ...dash]) => {
  const a = (deg * Math.PI) / 180;
  return { a: a + angle, p: spin(pt(x * scale, y * scale), angle), d: spin(pt(dx * scale, dy * scale), a + angle), dash: dash.map(v => v * scale) };
});
/** Đổi mẫu, tỷ lệ hoặc góc; mẫu lạ từ file ngoài được co giãn từ nét đang có. */
export function restyle(e: HatchS, pattern: string, scale: number, angle: number): HatchS {
  if (e.grad) { const { grad, ...r } = e; return pattern === 'SOLID' ? { ...r, grad: angle === e.angle ? grad : { ...grad, ang: angle } } : restyle(r, pattern, scale, angle); }
  if (PATTERNS[pattern]) return { ...e, pattern, scale, angle, lines: patternLines(pattern, scale, angle) };
  const k = scale / e.scale, t = angle - e.angle;
  return { ...e, pattern, scale, angle, lines: e.lines.map(l => ({ a: l.a + t, p: spin(mul(l.p, k), t), d: spin(mul(l.d, k), t), dash: l.dash.map(v => v * k) })) };
}
const LOOK = new Set(['fl', 'id', 'layer', 'color', 'ltype', 'lw', 'cl', 'tl', 'wl', 'lts', 'tra', 'xd', 'inv', 'sp', 'under']);
/** Hai đối tượng có cùng hình, bỏ qua layer, màu, nét. */
export const sameForm = (a: Entity, b: Entity) => { if (a === b) return true; const k = (e: Entity) => JSON.stringify(Object.entries(e).filter(([n, v]) => !LOOK.has(n) && v !== undefined).sort(([x], [y]) => (x < y ? -1 : 1))); return a.type === b.type && a.type !== 'insert' && k(a) === k(b); };
/** Đường bao của từng vòng; null khi không có liên kết, vùng gạch đã sửa riêng hoặc thiếu đường bao. */
export function boundOf(e: HatchS, get: (id: number) => Entity | undefined): Entity[][] | null {
  const b = e.bond; if (!b || b.loops !== e.loops) return null;
  const out: Entity[][] = []; for (let i = 0; i < b.ids.length; i++) { const l: Entity[] = []; for (let j = 0; j < b.ids[i].length; j++) { const x = get(b.ids[i][j]); if (!x) return null; l.push(x); } out.push(l); }
  return out;
}
export const mkHatch = (loops: Vtx[][], pattern: string, scale: number, angle: number): HatchS => ({ type: 'hatch', loops: loops.map(bare), pattern, scale, angle, lines: patternLines(pattern, scale, angle) });

/** Biên dạng gấp khúc, cung chia mỗi 2 độ. */
export function flatten(v: Vtx[]): Pt[] {
  const out: Pt[] = [];
  v.forEach((p, i) => {
    out.push(pt(p.x, p.y));
    const g = p.b ? bulgePrim(p, v[(i + 1) % v.length], p.b) : null;
    if (g?.k === 'a') { const n = Math.ceil(Math.abs(g.sw) / (TAU / 180)); for (let j = 1; j < n; j++) out.push(primAt(g, j / n)); }
  });
  return out;
}
export function inside(loops: Pt[][], q: Pt): boolean {
  let c = false;
  for (const l of loops) for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i].y > q.y !== l[j].y > q.y && q.x < ((l[j].x - l[i].x) * (q.y - l[i].y)) / (l[j].y - l[i].y) + l[i].x) c = !c;
  return c;
}
/** Cách tô của vùng chuyển màu: dải thẳng từ a tới b, hoặc vòng tròn tâm a đi qua b. Kiểu LINEAR và CYLINDER đúng theo số đo AutoCAD; các kiểu khác là gần đúng. */
export interface GradFill { round: boolean; a: Pt; b: Pt; stops: [number, Color][] }
/** Kiểu vẽ được đúng, không cần báo khi mở file. */
export const gradExact = (g: Grad) => /^(LINEAR|(INV)?CYLINDER)$/.test(g.name) && (!g.shift || ((g.shift === 1 || g.shift === 0.5) && g.cols.length < 3));
/** Có độ lệch: vị trí t = 0, 0.05... 1 trên dải lấy màu ở đâu; đo từ bản in của AutoCAD. AutoCAD tô độ lệch 0.5 giống hệt 1; các giá trị khác chưa đo, coi như vậy. */
const SHIFT = [0, 0.09, 0.17, 0.25, 0.33, 0.408, 0.478, 0.533, 0.569, 0.602, 0.637, 0.672, 0.708, 0.743, 0.778, 0.814, 0.85, 0.885, 0.921, 0.955, 0.99];
const hex = (v: number[]) => '#' + v.map(x => Math.round(x).toString(16).padStart(2, '0')).join(''), chan = (c: Color) => { const s = cssColor(c); return [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)); };
const tint = (a: Color, b: Color, k: number): Color => { if (k < 1e-9) return a; if (k > 1 - 1e-9) return b; const p = chan(a), q = chan(b); return hex(p.map((v, i) => v + (q[i] - v) * k)); };
export function gradFill(e: HatchS & { grad: Grad }): GradFill {
  const g = e.grad, ps = flatLoops(e).flat(), u = polar(pt(0, 0), 1, g.ang), n = perp(u), cs = [...g.cols].sort((p, q) => p.v - q.v).map((c): Color => (c.rgb !== undefined ? '#' + c.rgb.toString(16).padStart(6, '0') : c.aci ?? 7));
  if (cs.length < 2) { const c = chan(cs[0] ?? 7), t = Math.min(1, Math.max(0, g.tint)), to = t < 0.5 ? 0 : 255, k = Math.abs(t - 0.5) * 2; cs.splice(0, 1, hex(c), hex(c.map(v => v + (to - v) * k))); }
  // Dải màu trải theo hình chiếu của khung bao lên hướng tô, không theo chính vùng
  const box = boxOf(ps), cn = [pt(box.x0, box.y0), pt(box.x1, box.y0), pt(box.x1, box.y1), pt(box.x0, box.y1)], xs = cn.map(p => dot(p, u)), ys = cn.map(p => dot(p, n));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), at = (x: number, y: number) => pt(u.x * x + n.x * y, u.y * x + n.y * y), xm = (x0 + x1) / 2, ym = (y0 + y1) / 2;
  const kind = g.name.replace(/^INV/, ''), last = cs[cs.length - 1], [p, q] = g.name.startsWith('INV') ? [last, cs[0]] : [cs[0], last];
  /** 20 khoảng đều; f: phần của màu q tại t. */
  const ramp = (f: (t: number) => number) => Array.from({ length: 21 }, (_, i): [number, Color] => [i / 20, tint(p, q, f(i / 20))]), bend = (t: number) => (g.shift ? SHIFT[Math.round(t * 20)] : t);
  if (kind === 'CYLINDER') return { round: false, a: at(x0, ym), b: at(x1, ym), stops: ramp(t => Math.sin(Math.PI * bend(t))) };
  // Hình vuông cùng tâm khung bao, cạnh bằng cạnh dài: SPHERICAL lấy tâm, HEMISPHERICAL lấy giữa cạnh dưới
  const side = Math.max(box.x1 - box.x0, box.y1 - box.y0), fall = (t: number) => Math.cos((Math.PI / 2) * t);
  if (kind === 'SPHERICAL') return { round: true, a: at(xm, ym), b: at(xm + side / 2, ym), stops: ramp(fall) };
  if (kind === 'HEMISPHERICAL') return { round: true, a: at(xm, ym - side / 2), b: at(xm, ym + side / 2), stops: ramp(fall) };
  if (kind === 'CURVED') return { round: false, a: at(xm, y0), b: at(xm, y1), stops: ramp(fall) };
  return { round: false, a: at(x0, ym), b: at(x1, ym), stops: g.shift && cs.length < 3 ? ramp(bend) : cs.map((c, i): [number, Color] => [i / (cs.length - 1), c]) };
}
const flats = new WeakMap<HatchS, Pt[][]>(), segs = new WeakMap<HatchS, [Pt, Pt][] | null>();
const fills = new WeakMap<HatchS, Vtx[][]>(), nests = new WeakMap<Vtx[][], number[]>(), plains = new WeakMap<Vtx[][], number[]>(), owned = new WeakMap<Vtx[][], number[]>(), ownedPick = new WeakMap<Vtx[][], number[]>();
/** Phần lớn trong vài đỉnh rải đều thỏa ok. Dùng cho vòng không cắt vòng khác: một đỉnh nằm sát biên thì riêng nó không nói được vòng ở trong hay ngoài. */
export function most(l: readonly Pt[], ok: (q: Pt) => boolean): boolean { const n = Math.min(5, l.length), need = (n >> 1) + 1; let yes = 0; for (let i = 0; i < n; i++) { if (ok(l[Math.floor((i * l.length) / n)])) yes++; if (yes >= need) return true; if (i + 1 - yes > n - need) return false; } return false; }
/** Cờ 1 và 16 của từng vòng: lấy từ file nếu có, không thì tính theo cách các vòng lồng nhau. */
export const loopFlags = (e: HatchS): number[] => (e.fl?.length === e.loops.length ? e.fl : e.bond?.loops !== e.loops ? nested(e.loops) : e.bond.flags.some(f => f & 4) ? picked(e.loops, e.bond.es) : nested(e.loops, false, e.bond.es));
/** Vòng trùng khít với một vòng đứng trước. */
export function twins(loops: Vtx[][]): number[] {
  const out = loops.map(() => -1); if (loops.length < 2) return out; const b = loops.map(l => boxOf(l)), w = b.map(x => x.x1 - x.x0 + x.y1 - x.y0), ord = loops.map((_, i) => i).sort((i, j) => b[i].x0 - b[j].x0 || i - j);
  const same = (i: number, k: number) => { const e = 1e-7 * w[i], g = loops[k], l = loops[i]; return g.length === l.length && Math.abs(b[k].y0 - b[i].y0) + Math.abs(b[k].x1 - b[i].x1) + Math.abs(b[k].y1 - b[i].y1) <= e && g.every(p => l.some(q => Math.abs(p.x - q.x) + Math.abs(p.y - q.y) <= e)) && Math.abs(sizeOf(g) - sizeOf(l)) <= e * (w[i] + Math.sqrt(sizeOf(l))); };
  for (let a = 0; a < ord.length; a++) for (let c = a + 1; c < ord.length && b[ord[c]].x0 - b[ord[a]].x0 <= 1e-7 * w[ord[a]]; c++) { const i = Math.max(ord[a], ord[c]), k = Math.min(ord[a], ord[c]); if ((out[i] < 0 || k < out[i]) && same(i, k)) out[i] = k; }
  return out;
}
const sizeOf = (v: Vtx[]) => Math.abs(flatten(v).reduce((s, p, i, l) => { const q = l[(i + 1) % l.length]; return s + p.x * q.y - q.x * p.y; }, 0));
const flagOf = (d: number) => (!d ? 1 : d === 0.5 ? 17 : d < 2 ? 16 : 0);
/**
 * Hatch dò từ điểm bấm. Vòng lấy hai lần (vừa là đảo, vừa là vòng ngoài của điểm khác): bản sau nằm trong bản trước một bậc, hoặc nửa bậc khi từ điểm đầu
 * của nó tia ngang sang phải đi ra ngoài ngay: elip có đầu trục ở bên phải, đa giác dò từ đỉnh thấp nhất (low, xem lowStart).
 */
export const picked = (loops: Vtx[][], of?: readonly (readonly Entity[])[], low?: readonly boolean[]): number[] => levels(loops, true, of, low).map(flagOf);
/** Từ điểm đầu của bản chép thứ i, tia ngang sang phải ra ngoài ngay. */
const halfIn = (i: number, of?: readonly (readonly Entity[])[], low?: readonly boolean[]) => { const o = of?.[i].length === 1 ? of[i][0] : undefined; if (o?.type === 'circle') return false; if (o?.type !== 'ellipse') return !!low?.[i]; const e = 1e-12 * Math.hypot(o.mj.x, o.mj.y); return o.mj.x > e || (o.mj.x >= -e && o.mj.y < 0); };
/** Đảo v dò từ điểm bấm q: AutoCAD đi theo chiều kim đồng hồ từ cuối cạnh gần q nhất, gần một đỉnh nhất thì từ đỉnh ấy. Đỉnh đó có phải chỗ thấp nhất của vòng không. */
export function lowStart(v: Vtx[], q: Pt): boolean {
  const f = flatten(v), y0 = boxOf(f).y0, n = v.length; let best = Infinity, s: Pt = v[0]; const cw = f.reduce((a, p, i) => { const r = f[(i + 1) % f.length]; return a + p.x * r.y - r.x * p.y; }, 0) < 0;
  for (let i = 0; i < n; i++) {
    const a = v[i], b = v[(i + 1) % n], end = cw ? b : a, take = (p: Pt, at: Pt) => { const d = dist(p, q); if (d < best * (at === p ? 1 : 1 - 1e-3)) { best = d; s = at; } }; take(a, a);
    if (a.b) { const g = bulgePrim(a, b, a.b), c = g.k === 'a' ? polar(g.c, g.r, Math.atan2(q.y - g.c.y, q.x - g.c.x)) : a; if (onPrim(g, c) !== null) take(c, end); continue; }
    const u = { x: b.x - a.x, y: b.y - a.y }, l = dot(u, u), t = l ? ((q.x - a.x) * u.x + (q.y - a.y) * u.y) / l : 0; if (t > 0 && t < 1) take({ x: a.x + u.x * t, y: a.y + u.y * t }, end);
  }
  return s.y - y0 <= 1e-9 * (1 + Math.abs(y0));
}
/** Hai vòng: 2 là cắt qua nhau, 1 là chỉ chạm, 0 là rời nhau hoặc nằm trọn trong nhau. */
function meet(f: Pt[], bf: Box, g: Pt[], bg: Box): 0 | 1 | 2 {
  const eps = 1e-7 * Math.max(bf.x1 - bf.x0, bf.y1 - bf.y0, bg.x1 - bg.x0, bg.y1 - bg.y0), x0 = Math.max(bf.x0, bg.x0) - eps, x1 = Math.min(bf.x1, bg.x1) + eps, y0 = Math.max(bf.y0, bg.y0) - eps, y1 = Math.min(bf.y1, bg.y1) + eps;
  if (x0 > x1 || y0 > y1) return 0;
  const cut = (l: Pt[]) => { const o: [Pt, Pt, number][] = []; for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length], n = Math.hypot(b.x - a.x, b.y - a.y); if (n && Math.min(a.x, b.x) <= x1 && Math.max(a.x, b.x) >= x0 && Math.min(a.y, b.y) <= y1 && Math.max(a.y, b.y) >= y0) o.push([a, b, n]); } return o; };
  if (f.length > g.length) [f, g] = [g, f]; const A = cut(f); if (!A.length) return 0; const B = cut(g), off = (s: [Pt, Pt, number], p: Pt) => ((s[1].x - s[0].x) * (p.y - s[0].y) - (s[1].y - s[0].y) * (p.x - s[0].x)) / s[2]; let r: 0 | 1 = 0;
  const on = (s: [Pt, Pt, number], p: Pt, d: number) => { if (Math.abs(d) > eps) return false; const t = ((s[1].x - s[0].x) * (p.x - s[0].x) + (s[1].y - s[0].y) * (p.y - s[0].y)) / s[2]; return t >= -eps && t <= s[2] + eps; };
  for (const a of A) for (const b of B) {
    const u = off(a, b[0]), v = off(a, b[1]); if ((u > eps && v > eps) || (u < -eps && v < -eps)) continue; const p = off(b, a[0]), q = off(b, a[1]);
    if (((u > eps && v < -eps) || (u < -eps && v > eps)) && ((p > eps && q < -eps) || (p < -eps && q > eps))) return 2;
    if (!r && (on(a, b[0], u) || on(a, b[1], v) || on(b, a[0], p) || on(b, a[1], q))) r = 1;
  }
  return r;
}
/** Điểm đầu của vòng theo cách AutoCAD vẽ: elip kín từ đầu trục, đường tròn từ bên phải; dò từ điểm bấm (pick) thì từ bên trái. */
const startOf = (v: Vtx[], f: Pt[], pick: boolean, of?: readonly Entity[]): Pt => {
  const o = of?.length === 1 ? of[0] : undefined;
  if (o?.type === 'circle') return { x: o.c.x + (pick ? -o.r : o.r), y: o.c.y };
  if (o?.type === 'ellipse') return primAt({ k: 'e', c: o.c, mj: o.mj, ratio: o.ratio, a0: o.a0, sw: TAU }, 0);
  return pick && of && of.length > 1 ? { x: NaN, y: NaN } : v[0];
};
/** p nằm đúng trên vòng v. Cạnh ngang trên cùng của đường gấp khúc thì AutoCAD coi là ở trong. */
function onEdge(p: Pt, v: Vtx[], f: Pt[], eps: number): boolean {
  for (let i = 0; i < v.length; i++) {
    const a = v[i], b = v[(i + 1) % v.length];
    if (a.b) { const q = bulgePrim(a, b, a.b), s = onPrim(q, p); if (s !== null && dist(primAt(q, s), p) <= eps) return true; continue; }
    const n = dist(a, b); if (!n || Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) > eps * n) continue;
    const t = ((b.x - a.x) * (p.x - a.x) + (b.y - a.y) * (p.y - a.y)) / n; if (t < -eps || t > n + eps) continue;
    if (Math.abs(a.y - b.y) > eps || inside([f], { x: (a.x + b.x) / 2, y: a.y + 1e-4 * n })) return true;
    return false;
  }
  return false;
}
/**
 * Cờ như AutoCAD tự tính: vòng ngoài cùng 1, vòng nằm trọn trong nó 16, sâu hơn 0. Vòng chỉ cắt qua nhau thì không tính là lồng nhau. AutoCAD thử lồng nhau
 * bằng điểm đầu của vòng trong, theo tia ngang sang phải: tia đi đúng qua điểm đầu của đường tròn hay elip bao ngoài (như các đường tròn đồng tâm), hoặc điểm
 * đầu nằm ngay trên vòng ngoài cùng, thì chỉ tính nửa bậc, nên có 17 và dãy 1, 17, 16, 16, 0. pick: hatch dò từ điểm bấm.
 */
export const nested = (loops: Vtx[][], pick = false, of?: readonly (readonly Entity[])[]): number[] => levels(loops, pick, of).map(flagOf);
function levels(loops: Vtx[][], pick: boolean, of?: readonly (readonly Entity[])[], low?: readonly boolean[]): number[] {
  const memo = of ? (pick ? ownedPick : owned) : pick ? plains : nests; const r = memo.get(loops); if (r && !low) return r;
  const f = loops.map(flatten), b = f.map(boxOf), n = f.length, size = f.map(l => Math.abs(l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + p.x * q.y - q.x * p.y; }, 0))), depth = new Array<number>(n).fill(0);
  const B = new Float64Array(4 * n); b.forEach((x, i) => B.set([x.x0, x.y0, -x.x1, -x.y1], 4 * i)); const in1 = (i: number, j: number) => { i *= 4; j *= 4; return B[i] >= B[j] - 1e-9 && B[i + 2] >= B[j + 2] - 1e-9 && B[i + 1] >= B[j + 1] - 1e-9 && B[i + 3] >= B[j + 3] - 1e-9; };
  const within = (i: number, j: number) => { const m = meet(f[i], b[i], f[j], b[j]); return m === 2 ? false : m === 0 ? most(f[i], q => inside([f[j]], q)) : f[i].filter((p, k) => { const q = f[i][(k + 1) % f[i].length]; return inside([f[j]], { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }) || inside([f[j]], p); }).length * 2 > f[i].length; };
  const start = loops.map((v, i) => startOf(v, f[i], pick, of?.[i])), round = (j: number) => { const o = of?.[j]; return o?.length === 1 && (o[0].type === 'circle' || o[0].type === 'ellipse'); };
  const aligned = (i: number, j: number) => { const p = start[i], q = start[j]; return round(j) && q.x > p.x && Math.abs(q.y - p.y) <= 1e-13 * Math.max(1, Math.abs(p.y)); };
  const touch = (i: number, j: number) => onEdge(start[i], loops[j], f[j], 1e-9 * Math.max(b[j].x1 - b[j].x0, b[j].y1 - b[j].y0, Math.abs(start[i].x) * 1e-6, Math.abs(start[i].y) * 1e-6));
  const dup = pick ? twins(loops) : []; dup.forEach((k, i) => { if (k >= 0) size[i] = size[k]; });
  const order = f.map((_, i) => i).sort((i, j) => size[j] - size[i] || i - j), twin = new Set<number>();
  order.forEach((i, at) => {
    for (let k = at - 1; k >= 0 && depth[i] < 2; k--) {
      const j = order[k]; if (dup[i] === j) { depth[i] = depth[j] ? Math.max(depth[i], depth[j] + (halfIn(i, of, low) ? 0.5 : 1)) : 2; continue; } if (!in1(i, j)) continue; // vòng lấy hai lần: bản sau nằm trong bản trước
      if (size[j] - size[i] <= 1e-9 * size[j]) { // trùng khít: hai vòng ngoài cùng đều là 17, ở trong thì bản sau sâu thêm nửa bậc
        if (!pick && in1(j, i) && meet(f[i], b[i], f[j], b[j]) === 1) { if (twin.has(j)) depth[i] = 2; else if (!depth[j]) depth[i] = depth[j] = 0.5; else depth[i] = Math.max(depth[i], depth[j] + 0.5); twin.add(i).add(j); }
        continue;
      }
      if (depth[j] + 1 <= depth[i]) continue;
      if (within(i, j)) depth[i] = Math.max(depth[i], twin.has(j) ? 2 : depth[j] + ((aligned(i, j) && !(dup[j] >= 0)) || (!pick && !depth[j] && touch(i, j)) ? 0.5 : 1));
    }
  });
  if (!low) memo.set(loops, depth); return depth;
}
/** Các vòng quyết định phần được tô theo luật chẵn lẻ. Như AutoCAD: chỉ vành ngoài thì lấy vòng có cờ 1 hoặc 16, tô kín thì lấy vòng có cờ 1. */
export function filled(e: HatchS): Vtx[][] {
  if (!e.isl) return e.loops; let r = fills.get(e); if (r) return r;
  const m = e.isl === 1 ? 17 : 1, by = (fl: number[]) => e.loops.filter((_, i) => fl[i] & m); r = by(loopFlags(e)); if (!r.length) r = by(nested(e.loops)); // file không ghi cờ: đừng để vùng gạch biến mất
  fills.set(e, r); return r;
}
/** Các vòng của phần được tô, dạng gấp khúc. */
export const flatLoops = (e: HatchS) => { let f = flats.get(e); if (!f) flats.set(e, (f = filled(e).map(flatten))); return f; };
export const inHatch = (e: HatchS, q: Pt) => inBox(boxOf(flatLoops(e).flat()), q) && inside(flatLoops(e), q);
/** Khoảng cách nhỏ nhất giữa hai nét gạch kề nhau. */
export const spacing = (e: HatchS) => Math.min(...e.lines.map(l => Math.abs(dot(l.d, polar(pt(0, 0), 1, l.a + Math.PI / 2)))));

const MAX_LINES = 20000, MAX_SEGS = 200000;
/** Các nét gạch đã cắt theo biên; null khi mẫu quá dày so với hình. */
export function hatchSegs(e: HatchS): [Pt, Pt][] | null {
  let s = segs.get(e);
  if (s === undefined) segs.set(e, (s = build(e)));
  return s;
}
function build(e: HatchS): [Pt, Pt][] | null {
  const loops = flatLoops(e), out: [Pt, Pt][] = [], b: Box = boxOf(loops.flat());
  const corners = [pt(b.x0, b.y0), pt(b.x1, b.y0), pt(b.x1, b.y1), pt(b.x0, b.y1)];
  for (const l of e.lines) {
    const u = polar(pt(0, 0), 1, l.a), n = perp(u), step = dot(l.d, n);
    if (Math.abs(step) < 1e-9) return null;
    const hs = corners.map(c => (dot(c, n) - dot(l.p, n)) / step), k0 = Math.ceil(Math.min(...hs)), k1 = Math.floor(Math.max(...hs));
    if (k1 - k0 > MAX_LINES) return null;
    // Gom giao điểm theo từng nét; quy tắc nửa mở để đỉnh không bị đếm hai lần
    const cuts: number[][] = Array.from({ length: Math.max(0, k1 - k0 + 1) }, () => []);
    for (const lp of loops) for (let i = 0; i < lp.length; i++) {
      const p = lp[i], q = lp[(i + 1) % lp.length], hp = (dot(p, n) - dot(l.p, n)) / step, hq = (dot(q, n) - dot(l.p, n)) / step;
      if (hp === hq) continue;
      const lo = Math.min(hp, hq), hi = Math.max(hp, hq), up = dot(p, u), uq = dot(q, u);
      for (let k = Math.max(k0, Math.floor(lo) + 1); k <= hi && k <= k1; k++) cuts[k - k0].push(up + ((uq - up) * (k - hp)) / (hq - hp));
    }
    const period = l.dash.reduce((x, y) => x + Math.abs(y), 0);
    for (let i = 0; i < cuts.length; i++) {
      const c = cuts[i].sort((x, y) => x - y), o = add(l.p, mul(l.d, i + k0)), o0 = dot(o, u), at = (s: number) => add(o, mul(u, s - o0));
      for (let j = 0; j + 1 < c.length; j += 2) {
        const [s0, s1] = [c[j], c[j + 1]];
        if (s1 - s0 < 1e-9) continue;
        if (!period) out.push([at(s0), at(s1)]);
        else {
          if ((s1 - s0) / period > MAX_SEGS) return null;
          for (let t = o0 + Math.floor((s0 - o0) / period) * period; t < s1; t += period) {
            let x = t;
            for (const d of l.dash) { const w = d === 0 ? period * 0.06 : Math.abs(d); if (d >= 0) { const f = Math.max(x, s0), g = Math.min(x + w, s1); if (g > f) out.push([at(f), at(g)]); } x += Math.abs(d); }
          }
        }
        if (out.length > MAX_SEGS) return null;
      }
    }
  }
  return out;
}
