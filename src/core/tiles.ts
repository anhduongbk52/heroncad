/** Các ô của tab Model (VPORTS): vùng vẽ chia thành nhiều ô, mỗi ô nhìn một chỗ của cùng bản vẽ. */
import { Box, Pt, pt } from './geom';

/** Chỗ đang nhìn: tâm, chiều cao theo đơn vị bản vẽ, tỷ lệ ngang trên đứng. h = 0 là chưa biết, cần xem toàn bộ hình. */
export interface Cam { c: Pt; h: number; k: number; /** Góc xoay màn hình, radian: hình được xoay ngược chiều kim đồng hồ chừng đó. */ tw?: number }
export const turned = (p: Pt, a: number): Pt => (a ? pt(p.x * Math.cos(a) - p.y * Math.sin(a), p.x * Math.sin(a) + p.y * Math.cos(a)) : p);
/** r: phần của vùng vẽ mà ô chiếm, từ 0 đến 1, gốc ở góc dưới bên trái như trong DXF. past: các lần nhìn trước của riêng ô, cho ZOOM Previous. */
export interface Tile extends Cam { r: Box; past?: number[][] }
/** Một cách chia đã đặt tên. Giữ nguyên các cặp mã đọc từ file để ghi lại không mất gì. */
export interface TileSet { name: string; recs: [number, string][][] }

export const MAX_TILES = 64;
export const WHOLE: Box = { x0: 0, y0: 0, x1: 1, y1: 1 };
const EPS = 1e-4;
const wide = (r: Box) => r.x1 - r.x0, tall = (r: Box) => r.y1 - r.y0;
/** Các ô phủ kín vùng vẽ và không đè lên nhau. */
export function fits(rs: readonly Box[]): boolean {
  if (!rs.length || rs.length > MAX_TILES || rs.some(r => !(wide(r) > 0.01 && tall(r) > 0.01) || r.x0 < -EPS || r.y0 < -EPS || r.x1 > 1 + EPS || r.y1 > 1 + EPS)) return false;
  if (rs.some((a, i) => rs.some((b, j) => j > i && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > EPS && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > EPS))) return false;
  return Math.abs(rs.reduce((n, r) => n + wide(r) * tall(r), 0) - 1) < 0.002;
}
/** Chỗ nhìn của t khi ô đổi thành r: vẫn thấy hết phần đang thấy. */
export function recut(t: Tile, r: Box): Tile { const k = (t.k * wide(r) * tall(t.r)) / (wide(t.r) * tall(r)); return { r, c: t.c, h: Math.max(t.h, (t.h * t.k) / k), k, ...(t.tw && { tw: t.tw }) }; }
/** Chia ô thứ i theo các phần rs. */
export const cutTile = (ts: readonly Tile[], i: number, rs: readonly Box[]): Tile[] => ts.flatMap((t, j) => (j === i ? rs.map(r => recut(t, r)) : [t]));
/** Ghép ô b vào ô a, giữ chỗ nhìn của a; null nếu hai ô không ghép thành hình chữ nhật. */
export function joinTiles(ts: readonly Tile[], a: number, b: number): Tile[] | null {
  const p = ts[a].r, q = ts[b].r, r = { x0: Math.min(p.x0, q.x0), y0: Math.min(p.y0, q.y0), x1: Math.max(p.x1, q.x1), y1: Math.max(p.y1, q.y1) };
  if (a === b || Math.abs(wide(r) * tall(r) - wide(p) * tall(p) - wide(q) * tall(q)) > EPS) return null;
  return ts.flatMap((t, i) => (i === a ? [recut(t, r)] : i === b ? [] : [t]));
}
/** Ô nhỏ nhất khi chia hay kéo đường ranh, theo phần của vùng vẽ. */
export const MIN_TILE = 0.06;
/** Đường ranh kéo được. up: đường đứng, at là x và from..to theo y; ngược lại là đường ngang. a: các ô bên trái (dưới), b: các ô bên phải (trên). */
export interface Seam { up: boolean; at: number; from: number; to: number; a: number[]; b: number[] }
const side = (r: Box, up: boolean) => (up ? { lo: r.x0, hi: r.x1, from: r.y0, to: r.y1 } : { lo: r.y0, hi: r.y1, from: r.x0, to: r.x1 });
/** Mọi đường ranh giữa các ô. Các đoạn thẳng hàng và nối tiếp nhau là một đường: kéo thì cả hàng ô cùng đổi. */
export function seams(ts: readonly Tile[]): Seam[] {
  const out: Seam[] = [];
  for (const up of [true, false]) {
    const s = ts.map(t => side(t.r, up));
    for (const [i, q] of s.entries()) {
      if (q.hi > 1 - EPS || out.some(o => o.up === up && o.a.includes(i))) continue;
      const m: Seam = { up, at: q.hi, from: q.from, to: q.to, a: [i], b: [] };
      for (let more = true; more; ) {
        more = false;
        for (const [j, p] of s.entries()) {
          const l = Math.abs(p.hi - m.at) < EPS ? m.a : Math.abs(p.lo - m.at) < EPS ? m.b : null;
          if (!l || l.includes(j) || p.from > m.to + EPS || p.to < m.from - EPS) continue;
          l.push(j); m.from = Math.min(m.from, p.from); m.to = Math.max(m.to, p.to); more = true;
        }
      }
      out.push(m);
    }
  }
  return out;
}
/** Chỗ gần v nhất mà đường ranh tới được, không ô nào nhỏ quá mức. Ô vốn đã nhỏ hơn mức đó thì không bị ép nhỏ thêm. */
export function seamTo(ts: readonly Tile[], m: Seam, v: number): number {
  const a = m.a.map(i => side(ts[i].r, m.up)), b = m.b.map(i => side(ts[i].r, m.up));
  const lo = Math.max(...a.map(q => q.lo + Math.min(MIN_TILE, m.at - q.lo))), hi = Math.min(...b.map(q => q.hi - Math.min(MIN_TILE, q.hi - m.at)));
  return Math.max(lo, Math.min(hi, v));
}
/** Chỗ nhìn của t khi ô đổi cỡ thành r mà hình không to nhỏ đi. */
export const stretch = (t: Tile, r: Box): Tile => ({ ...t, r, h: (t.h * tall(r)) / tall(t.r), k: (t.k * wide(r) * tall(t.r)) / (wide(t.r) * tall(r)) });
/** Dời đường ranh m tới v. */
export function moveSeam(ts: readonly Tile[], m: Seam, v: number): Tile[] {
  const at = seamTo(ts, m, v);
  return ts.map((t, i) => (m.a.includes(i) ? stretch(t, m.up ? { ...t.r, x1: at } : { ...t.r, y1: at }) : m.b.includes(i) ? stretch(t, m.up ? { ...t.r, x0: at } : { ...t.r, y0: at }) : t));
}
export const oneTile =(c: Cam): Tile => ({ r: WHOLE, c: c.c, h: c.h, k: c.k, ...(c.tw && { tw: c.tw }) });
/** Ô chưa biết nhìn vào đâu, hoặc nhìn vào chỗ không có hình, thì cho xem cả bản vẽ. */
export function aimed(ts: readonly Tile[], b: Box | null, blank = false): Tile[] {
  const all: Cam = b ? { c: pt((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2), h: Math.max(b.y1 - b.y0, b.x1 - b.x0, 1e-6) * 1.1, k: 1 } : { c: pt(105, 74), h: 165, k: 1 };
  return ts.map(t => {
    const w = (t.h * t.k) / 2, off = blank && b && (t.c.x + w < b.x0 || t.c.x - w > b.x1 || t.c.y + t.h / 2 < b.y0 || t.c.y - t.h / 2 > b.y1);
    if (t.h > 0 && !off) return t;
    const k = t.k > 0 ? t.k : 1; return { ...t, c: all.c, h: b ? Math.max(b.y1 - b.y0, (b.x1 - b.x0) / k, 1e-6) * 1.1 : all.h, k };
  });
}

/** Mã trỏ tới đối tượng khác trong file: file ghi ra không có chúng nên bỏ. */
const LINK = (c: number) => c === 0 || c === 2 || c === 5 || (c >= 100 && c <= 105) || (c >= 320 && c < 370) || (c >= 390 && c < 400) || c >= 1000;
export const plainRec = (c: readonly (readonly [number, string])[]): [number, string][] => {
  let out = 0; return c.flatMap(([k, v]) => { if (k === 102) out = v.trim().startsWith('{') ? 1 : 0; return out || LINK(k) ? [] : [[k, v.trim()] as [number, string]]; });
};
/** Ô từ một bản ghi VPORT. Hướng nhìn nghiêng thì để chưa biết chỗ nhìn. Tâm ghi theo trục màn hình. */
export function tileOf(c: readonly (readonly [number, string])[]): Tile {
  const n = (k: number, d = 0) => { const p = c.find(p => p[0] === k), v = p ? parseFloat(p[1]) : d; return Number.isFinite(v) ? v : d; };
  const h = n(40), k = n(41, 1), z = n(36, 1), flat = h > 0 && k > 0 && z > 0 && Math.hypot(n(16), n(26)) < 1e-6 * z, a = (n(51) * Math.PI) / 180, tw = Math.abs(Math.sin(a)) < 1e-9 && Math.cos(a) > 0 ? 0 : a, m = turned(pt(n(12), n(22)), -tw);
  return { r: { x0: n(10), y0: n(20), x1: n(11, 1), y1: n(21, 1) }, c: pt(m.x + n(17), m.y + n(27)), h: flat ? h : 0, k: k > 0 ? k : 1, ...(flat && tw && { tw }) };
}
export const recOf = (t: Tile, f: (v: number) => string, m = turned(t.c, t.tw ?? 0)): [number, string][] => [[70, '0'], [10, f(t.r.x0)], [20, f(t.r.y0)], [11, f(t.r.x1)], [21, f(t.r.y1)], [12, f(m.x)], [22, f(m.y)], [16, '0.0'], [26, '0.0'], [36, '1.0'], [40, f(t.h > 0 ? t.h : 1)], [41, f(t.k)], [42, '50.0'], ...(t.tw ? [[51, f((((t.tw * 180) / Math.PI) % 360 + 360) % 360)] as [number, string]] : [])];
