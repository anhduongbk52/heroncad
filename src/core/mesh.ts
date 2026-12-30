/** Đổi đối tượng thành đoạn thẳng và cung cho card đồ họa. Chữ, kích thước, mảng tô... được trả về trong rest để vẽ bằng canvas. */
import { Box, Prim, Pt, TAU, primAt } from './geom';
import { Entity, bbox, prims } from './entities';
import { expand } from './blocks';
import { tabShown } from './fldmark';
import { leadEnts } from './leader';
import { hatchSegs, spacing } from './hatch';
import { isWide } from './width';

/** Những gì quyết định màu và kiểu nét của một đối tượng; gap là bước gạch, chỉ có ở mặt cắt. */
export interface Look { layer: string; under?: readonly string[]; cl?: string; tl?: string; wl?: string; color?: Entity['color']; ltype?: string; lw?: number; lts?: number; gap?: number; /** Khung của vùng che, của ảnh. */ wipe?: 'wipe' | 'image' }
/** seg: x0 y0 x1 y1 s0 kiểu; arc: x y r a0 sw s0 kiểu. Tọa độ tính từ o để giữ độ chính xác của số thực 32 bit; s0 là chiều dài nét đã đi qua. */
export interface Mesh { o: Pt; seg: Float32Array; arc: Float32Array; box: Box; rest: Entity[] }
export const SEG = 6, ARC = 7;
/** Một khối lưới dừng nhận thêm khi quá số này. */
const FULL = 6000, MANY = 1024;

const sagitta = (c: Pt[]) => { let m = 0; for (let i = 2; i < c.length; i++) m = Math.max(m, Math.hypot(c[i].x - 2 * c[i - 1].x + c[i - 2].x, c[i].y - 2 * c[i - 1].y + c[i - 2].y)); return m; };
/** Số đoạn thẳng thay cho đường cong, sai lệch không quá 1/3000 cỡ của nó. */
function pieces(p: Prim): number {
  if (p.k === 'e') return Math.max(4, Math.ceil(120 * Math.abs(p.sw) / TAU));
  if (p.k !== 'b') return 1;
  const n = p.c.length - 1; if (n < 2) return 1;
  const xs = p.c.map(q => q.x), ys = p.c.map(q => q.y), size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  return size > 0 ? Math.min(96, Math.max(2, Math.ceil(Math.sqrt((n * (n - 1) * sagitta(p.c)) / (8 * size) * 3000) * (p.w ? 2 : 1)))) : 1;
}

/** Dựng lưới cho es bắt đầu từ i0. style cho mã số của một kiểu. Trả về lưới và vị trí dừng. */
export function build(es: readonly (Entity | undefined)[], i0: number, i1: number, style: (l: Look) => number): { mesh: Mesh; end: number } {
  const S: number[] = [], A: number[] = [], rest: Entity[] = [], box: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  let o: Pt | undefined, i = i0;
  const grow = (x: number, y: number) => { if (x < box.x0) box.x0 = x; if (x > box.x1) box.x1 = x; if (y < box.y0) box.y0 = y; if (y > box.y1) box.y1 = y; };
  const seg = (a: Pt, b: Pt, s: number, k: number) => { o ??= a; S.push(a.x - o.x, a.y - o.y, b.x - o.x, b.y - o.y, s, k); grow(a.x, a.y); grow(b.x, b.y); };
  const later = (e: Entity) => { rest.push(e); const b = bbox(e); if (e.type !== 'xline') { grow(b.x0, b.y0); grow(b.x1, b.y1); } };
  const take = (e: Entity) => {
    if (e.inv) return;
    switch (e.type) {
      case 'insert': for (const k of expand(tabShown(e))) take(k); return;
      case 'leader': for (const k of leadEnts(e)) take(k); return;
      case 'line': seg(e.a, e.b, 0, style(e)); return;
      case 'hatch': { later(e); const h = e.pattern === 'SOLID' ? null : hatchSegs(e); if (h?.length) { const k = style({ layer: e.layer, under: e.under, cl: e.cl, wl: e.wl, color: e.color, lw: e.lw, gap: spacing(e) }); for (const [a, b] of h) seg(a, b, 0, k); } return; }
      case 'text': case 'dim': case 'point': case 'xline': later(e); return;
    }
    if (isWide(e)) { later(e); return; }
    if (e.type === 'wipe' || e.type === 'image') rest.push(e);
    const k = style(e.type === 'wipe' || e.type === 'image' ? { layer: e.layer, under: e.under, cl: e.cl, tl: e.tl, wl: e.wl, color: e.color, ltype: e.ltype, lw: e.lw, lts: e.lts, wipe: e.type } : e);
    let s = 0;
    for (const p of prims(e)) {
      if (p.k === 's') { seg(p.a, p.b, s, k); s += Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y); }
      else if (p.k === 'a' && p.r < 1e5) { o ??= p.c; A.push(p.c.x - o.x, p.c.y - o.y, p.r, p.a0, p.sw, s, k); s += p.r * Math.abs(p.sw); if (Math.abs(p.sw) >= Math.PI) { grow(p.c.x - p.r, p.c.y - p.r); grow(p.c.x + p.r, p.c.y + p.r); } else { const b = bbox(e); grow(b.x0, b.y0); grow(b.x1, b.y1); } }
      else { // cung bán kính rất lớn gần như thẳng: chia đoạn cho khỏi sai số
        const n = p.k === 'a' ? 64 : pieces(p);
        let a = primAt(p, 0);
        for (let j = 1; j <= n; j++) { const b = primAt(p, j / n); seg(a, b, s, k); s += Math.hypot(b.x - a.x, b.y - a.y); a = b; }
      }
    }
  };
  for (; i < i1 && i - i0 < MANY && S.length + A.length < FULL * SEG; i++) { const e = es[i]; if (e) take(e); }
  return { mesh: { o: o ?? { x: 0, y: 0 }, seg: new Float32Array(S), arc: new Float32Array(A), box, rest }, end: i };
}
