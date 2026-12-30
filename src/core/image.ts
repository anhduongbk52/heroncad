/** Ảnh chèn theo đường dẫn: khung, vùng cắt, kích cỡ đọc từ đầu file. Điểm ảnh do giao diện nạp. */
import { Pt, add, cross, dist, mul, pt, sub } from './geom';
import type { Ole } from './ole';
import type { Ref } from './refs';

export interface ImgDef extends Ref { name: string; /** Số điểm ảnh. */ w: number; h: number; state: 'ok' | 'missing' | 'unloaded' | 'bad'; why?: string; /** Đối tượng OLE: dữ liệu gốc để ghi lại. */ ole?: Ole }
/** o: góc dưới trái; u, v: vectơ cạnh ngang, cạnh đứng của cả tấm ảnh. Vùng cắt tính theo phần của ảnh, 0..1, trục đứng hướng lên. */
export interface ImageS { type: 'image'; def: ImgDef; o: Pt; u: Pt; v: Pt; clip?: Pt[]; /** Có vùng cắt nhưng đang tắt. */ uncut?: boolean; /** Độ sáng, tương phản 0..100, mặc định 50; độ mờ 0..100. */ bri?: number; con?: number; fade?: number; /** Cờ nền trong suốt của AutoCAD. */ clear?: boolean; /** Ẩn hình, chỉ còn khung. */ off?: boolean }
export const UNIT: Pt[] = [pt(0, 0), pt(1, 0), pt(1, 1), pt(0, 1)];
export const cropOf = (e: ImageS) => (e.clip && !e.uncut ? e.clip : UNIT);
export const imgAt = (e: ImageS, p: Pt) => add(e.o, add(mul(e.u, p.x), mul(e.v, p.y)));
/** Vị trí trên ảnh của một điểm bản vẽ. */
export function imgUv(e: ImageS, q: Pt): Pt { const d = sub(q, e.o), k = cross(e.u, e.v) || 1e-300; return pt(cross(d, e.v) / k, cross(e.u, d) / k); }
const frames = new WeakMap<object, Pt[]>();
/** Đường bao phần đang thấy. */
export function imgFrame(e: ImageS): Pt[] { let f = frames.get(e); if (!f) frames.set(e, (f = cropOf(e).map(p => imgAt(e, p)))); return f; }
/** Vùng cắt chữ nhật song song cạnh ảnh. */
export const boxy = (v: readonly Pt[]) => v.length === 4 && v.every((p, i) => { const q = v[(i + 1) % 4]; return i % 2 === (Math.abs(v[0].y - v[1].y) < 1e-9 ? 0 : 1) ? Math.abs(p.y - q.y) < 1e-9 : Math.abs(p.x - q.x) < 1e-9; });
/** Kéo một nút: góc ảnh thì phóng đều quanh góc đối diện, nút của vùng cắt thì sửa vùng cắt. */
export function moveImgGrip(e: ImageS, i: number, p: Pt): ImageS {
  if (e.clip && !e.uncut) {
    const q = imgUv(e, p), c = e.clip; if (!boxy(c)) return { ...e, clip: c.map((v, k) => (k === i ? q : v)) };
    const o = c[(i + 2) % 4], n = c[(i + 1) % 4], flat = Math.abs(n.y - c[i].y) < 1e-9; if (Math.abs(q.x - o.x) < 1e-6 || Math.abs(q.y - o.y) < 1e-6) return e;
    return { ...e, clip: c.map((v, k) => (k === i ? q : k === (i + 2) % 4 ? o : (k === (i + 1) % 4) === flat ? pt(o.x, q.y) : pt(q.x, o.y))) };
  }
  const f = UNIT.map(u => imgAt(e, u)), at = f[(i + 2) % 4], k = dist(at, p) / (dist(at, f[i]) || 1); if (!(k > 1e-6)) return e;
  return { ...e, o: add(at, mul(sub(e.o, at), k)), u: mul(e.u, k), v: mul(e.v, k) };
}
export const imgKey = (d: ImgDef) => `${d.name}\n${d.path}\n${d.home ?? ''}`.toLowerCase();
/** Cỡ điểm ảnh và mật độ (điểm mỗi inch) đọc từ phần đầu file; null nếu không phải ảnh dùng được. */
export function imgSize(b: Uint8Array): { w: number; h: number; dpi?: number } | null {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), s = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n)), ok = (w: number, h: number, dpi?: number) => (w > 0 && h > 0 ? { w, h, ...(dpi && dpi > 1 && dpi < 1e5 && { dpi }) } : null);
  try {
    if (s(1, 3) === 'PNG') { let dpi; for (let i = 8; i + 12 < b.length; ) { const n = d.getUint32(i), t = s(i + 4, 4); if (t === 'pHYs' && b[i + 16] === 1) dpi = d.getUint32(i + 8) * 0.0254; if (t === 'IDAT' || t === 'IEND') break; i += n + 12; } return ok(d.getUint32(16), d.getUint32(20), dpi); }
    if (b[0] === 0xff && b[1] === 0xd8) {
      let dpi;
      for (let i = 2; i + 9 < b.length; ) {
        if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1]; if (m === 0xff || m === 0 || (m >= 0xd0 && m <= 0xd9)) { i += m === 0xff ? 1 : 2; continue; }
        if (m === 0xe0 && s(i + 4, 4) === 'JFIF' && b[i + 11]) dpi = d.getUint16(i + 12) * (b[i + 11] === 2 ? 2.54 : 1);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return ok(d.getUint16(i + 7), d.getUint16(i + 5), dpi);
        i += 2 + d.getUint16(i + 2);
      }
      return null;
    }
    if (s(0, 3) === 'GIF') return ok(d.getUint16(6, true), d.getUint16(8, true));
    if (s(0, 2) === 'BM') return ok(d.getInt32(18, true), Math.abs(d.getInt32(22, true)), d.getInt32(38, true) * 0.0254);
    if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') {
      const t = s(12, 4); if (t === 'VP8X') return ok(1 + b[24] + (b[25] << 8) + (b[26] << 16), 1 + b[27] + (b[28] << 8) + (b[29] << 16));
      if (t === 'VP8L') { const v = d.getUint32(21, true); return ok(1 + (v & 0x3fff), 1 + ((v >>> 14) & 0x3fff)); } if (t === 'VP8 ') return ok(d.getUint16(26, true) & 0x3fff, d.getUint16(28, true) & 0x3fff);
    }
  } catch { /* file cụt */ }
  return null;
}
/** Bộ lọc CSS của độ sáng và tương phản. */
export const imgFilter = (e: ImageS) => ((e.bri ?? 50) === 50 && (e.con ?? 50) === 50 ? '' : `brightness(${(e.bri ?? 50) / 50}) contrast(${(e.con ?? 50) / 50})`);
/** Nội dung ảnh dưới dạng địa chỉ data: cho trang in; giao diện gắn vào. */
export const pictures: { href(file: string): string | undefined } = { href: () => undefined };
