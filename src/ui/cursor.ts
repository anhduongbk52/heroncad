/** Con trỏ trên bản vẽ: dấu thập, ô chọn và ký hiệu theo lệnh, như AutoCAD. */
import type { Runner } from '../core/runner';

export type Badge = 'brush' | 'erase' | 'move' | 'copy' | 'rotate' | 'scale' | 'zoom' | 'ask' | 'lock' | 'hand' | 'stack';
export interface Look { /** Có dấu thập. */ cross: boolean; /** Có ô chọn. */ box: boolean; badge?: Badge }
const AT_POINT: Record<string, Badge> = { MOVE: 'move', COPY: 'copy', NCOPY: 'copy', ROTATE: 'rotate', SCALE: 'scale', ZOOM: 'zoom', PAN: 'hand', DIST: 'ask', AREA: 'ask', ID: 'ask', MEASUREGEOM: 'ask', MEASUREANGLE: 'ask', MEASURERADIUS: 'ask' };

/** Hình con trỏ ứng với bước hiện tại của lệnh. */
export function lookOf(h: Pick<Runner, 'req' | 'active'>): Look {
  const r = h.req, n = h.active?.cmd.name ?? '';
  if (!r) return { cross: true, box: true };
  if (r.kind === 'select' || r.kind === 'pick') return { cross: false, box: true, badge: n === 'MATCHPROP' && r.kind === 'select' ? 'brush' : n === 'ERASE' ? 'erase' : n === 'LIST' || n === 'AREA' || n.startsWith('MEASURE') && n !== 'MEASURE' ? 'ask' : undefined };
  return { cross: r.kind === 'point', box: false, badge: r.kind === 'point' ? AT_POINT[n] : undefined };
}

export function drawCursor(c: CanvasRenderingContext2D, o: Look & { x: number; y: number; arm: number; half: number; ink: string; bg: string; /** Góc của dấu thập trên màn hình, radian. */ a?: number }) {
  const x = Math.round(o.x) + 0.5, y = Math.round(o.y) + 0.5, g = o.box ? o.half : 0, L = Math.max(o.arm, g + 4);
  c.save(); c.setLineDash([]); c.strokeStyle = o.ink; c.lineWidth = 1; c.beginPath();
  if (o.badge === 'hand') { hand(c, x, y, o.ink, o.bg); c.restore(); return; }
  if (o.cross) { const C = Math.cos(o.a ?? 0), S = -Math.sin(o.a ?? 0), b = g / Math.max(Math.abs(C), Math.abs(S)); for (const [u, v] of [[C, S], [-C, -S], [-S, C], [S, -C]]) { c.moveTo(x + u * b, y + v * b); c.lineTo(x + u * L, y + v * L); } }
  else if (!o.box) { c.moveTo(x - 5, y); c.lineTo(x + 5, y); c.moveTo(x, y - 5); c.lineTo(x, y + 5); } // đang chờ nhập số hoặc chữ
  if (o.box) c.rect(x - g, y - g, g * 2, g * 2);
  c.stroke();
  if (o.badge) badge(c, o.badge, x + g + 6, y - g - 24, o.ink, o.bg);
  c.restore();
}

/** Biểu tượng hệ trục người dùng: ở gốc nếu gốc nằm trong màn hình, không thì ở góc dưới bên trái. a: góc trục X trên màn hình. */
export function drawUcs(c: CanvasRenderingContext2D, o: { x: number; y: number }, a: number, v: { w: number; h: number }, t: { ax: string; ay: string; ink: string; bg: string }, name: string) {
  const L = 46, on = o.x > 8 && o.y > 8 && o.x < v.w - 8 && o.y < v.h - 8, x = on ? o.x : 64, y = on ? o.y : v.h - 150; // chừa chỗ cho dòng lệnh nổi
  c.save(); c.setLineDash([]); c.font = '600 12px "Segoe UI", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineCap = 'round';
  for (const [k, col, s] of [[a, t.ax, 'X'], [a + Math.PI / 2, t.ay, 'Y']] as const) {
    const u = Math.cos(k), w = -Math.sin(k), e = { x: x + u * L, y: y + w * L }; c.beginPath(); c.moveTo(x, y); c.lineTo(e.x, e.y); c.moveTo(e.x - u * 8 - w * 4, e.y - w * 8 + u * 4); c.lineTo(e.x, e.y); c.lineTo(e.x - u * 8 + w * 4, e.y - w * 8 - u * 4);
    c.strokeStyle = t.bg; c.lineWidth = 5; c.stroke(); c.strokeStyle = col; c.lineWidth = 2; c.stroke(); c.lineWidth = 3; c.strokeStyle = t.bg; c.strokeText(s, e.x + u * 11, e.y + w * 11); c.fillStyle = t.ink; c.fillText(s, e.x + u * 11, e.y + w * 11);
  }
  c.strokeStyle = t.ink; c.lineWidth = 1.5; if (on) c.strokeRect(x - 4, y - 4, 8, 8);
  if (name) { c.font = '12px "Segoe UI", sans-serif'; c.lineWidth = 3; c.strokeStyle = t.bg; c.strokeText(name, x, y + 16); c.fillStyle = t.ink; c.fillText(name, x, y + 16); }
  c.restore();
}

/** Ký hiệu 20x20 có viền nền để đọc được trên nét vẽ. */
export function badge(c: CanvasRenderingContext2D, b: Badge, x: number, y: number, ink: string, bg: string) {
  c.save(); c.translate(x, y); c.lineCap = c.lineJoin = 'round';
  const line = (s: string, col = ink, w = 1.6) => { const p = new Path2D(s); c.strokeStyle = bg; c.lineWidth = w + 3; c.stroke(p); c.strokeStyle = col; c.lineWidth = w; c.stroke(p); };
  const fill = (s: string, col: string) => { const p = new Path2D(s); c.strokeStyle = bg; c.lineWidth = 3; c.stroke(p); c.fillStyle = col; c.fill(p); };
  switch (b) {
    case 'brush': fill('M18.500 1.500 20 3 12 12.500 9.500 10z', '#d9a066'); fill('M9 10.500 11.500 13 9.500 15 7 12.500z', '#c3ccd3'); fill('M6.500 13 9 15.500C8.500 18.500 5 20 1 19.500 3 18 2.500 14 6.500 13z', '#4b9be8'); break;
    case 'erase': line('M4 4 16 16M16 4 4 16', '#e5484d', 2.6); break;
    case 'move': line('M10 2v16M2 10h16M7.500 4.500 10 2l2.500 2.500M7.500 15.500 10 18l2.500-2.500M4.500 7.500 2 10l2.500 2.500M15.500 7.500 18 10l-2.500 2.500'); break;
    case 'copy': line('M3 3h9v9H3z'); line('M8 8h9v9H8z'); break;
    case 'rotate': line('M16.500 7A7.500 7.500 0 1 0 17.500 11.500M17 2.500V7h-4.500'); break;
    case 'scale': line('M3 10h7v7H3zM3 6V3h14v14h-3M10 10l4-4M10.800 6H14v3.200'); break;
    case 'zoom': line('M13.500 8A5.500 5.500 0 1 1 2.500 8a5.500 5.500 0 0 1 11 0M12 12l6 6', ink, 1.8); break;
    case 'ask': line('M6 6.500C6 1.500 14 1.500 14 6.500 14 9.500 10 9.500 10 13M10 17v.200', '#4b9be8', 2.4); break;
    case 'stack': line('M3 3h9v9H3z', '#4b9be8'); line('M8 8h9v9H8z', '#4b9be8'); break;
    case 'lock': line('M6 9V6.500a4 4 0 0 1 8 0V9', '#e0a030', 2); fill('M4 9h12v9H4z', '#e0a030'); break;
  }
  c.restore();
}
function hand(c: CanvasRenderingContext2D, x: number, y: number, ink: string, bg: string) {
  const p = new Path2D('M7 12V5.500a1.500 1.500 0 0 1 3 0V10 4a1.500 1.500 0 0 1 3 0v6-5a1.500 1.500 0 0 1 3 0v6-3.500a1.500 1.500 0 0 1 3 0V15c0 4-2.500 6.500-6 6.500-3.200 0-4.600-1.200-6.200-3.800L3.500 13.500C2.600 12 4.600 10.800 5.700 12.100L7 13.700z');
  c.translate(x - 12, y - 12); c.lineJoin = 'round'; c.fillStyle = bg; c.fill(p); c.strokeStyle = ink; c.lineWidth = 1.5; c.stroke(p);
}
