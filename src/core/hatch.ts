/** Mẫu gạch mặt cắt và cách sinh nét gạch trong biên. */
import { tr } from './lang';
import { bare } from './width';
import { Pt, TAU, add, dot, mul, perp, polar, primAt, pt, boxOf, Box, inBox } from './geom';
import type { Entity, HatchS, Vtx } from './entities';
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
  if (PATTERNS[pattern]) return { ...e, pattern, scale, angle, lines: patternLines(pattern, scale, angle) };
  const k = scale / e.scale, t = angle - e.angle;
  return { ...e, pattern, scale, angle, lines: e.lines.map(l => ({ a: l.a + t, p: spin(mul(l.p, k), t), d: spin(mul(l.d, k), t), dash: l.dash.map(v => v * k) })) };
}
const LOOK = new Set(['id', 'layer', 'color', 'ltype', 'lw', 'cl', 'tl', 'wl', 'lts', 'tra', 'sp']);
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
const flats = new WeakMap<HatchS, Pt[][]>(), segs = new WeakMap<HatchS, [Pt, Pt][] | null>();
export const flatLoops = (e: HatchS) => { let f = flats.get(e); if (!f) flats.set(e, (f = e.loops.map(flatten))); return f; };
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
