/** Đối tượng dán từ chương trình khác (OLE2FRAME): giữ nguyên dữ liệu gốc để ghi lại, lấy ảnh bitmap bên trong để hiện. */
import { Pt, dist, pt } from './geom';
import { ImageS, ImgDef, UNIT, imgAt, imgSize } from './image';

/** head, tail: các mã trước và sau phần dữ liệu; at: góc trên trái và dưới phải lúc đọc. */
export interface Ole { head: [number, string][]; tail: [number, string][]; data: Uint8Array; at: [Pt, Pt]; bmp?: Uint8Array }
type Hex = { fromHex?(s: string): Uint8Array }; type Hexed = Uint8Array & { toHex?(): string };
const DIGIT = Uint8Array.from({ length: 128 }, (_, i) => parseInt(String.fromCharCode(i), 16) || 0);
const fromHex = (s: string): Uint8Array => {
  const f = (Uint8Array as Hex).fromHex; if (f) try { return f.call(Uint8Array, s); } catch { /* chuỗi hỏng: đọc phần đọc được */ }
  const b = new Uint8Array(s.length >> 1); for (let i = 0; i < b.length; i++) b[i] = (DIGIT[s.charCodeAt(i * 2) & 127] << 4) | DIGIT[s.charCodeAt(i * 2 + 1) & 127]; return b;
};
const HEX = new TextEncoder().encode('0123456789ABCDEF');
const toHex = (b: Uint8Array): string => { const f = (b as Hexed).toHex; if (f) return f.call(b).toUpperCase(); const s = new Uint8Array(b.length * 2); for (let i = 0; i < b.length; i++) { s[i * 2] = HEX[b[i] >> 4]; s[i * 2 + 1] = HEX[b[i] & 15]; } return new TextDecoder().decode(s); };
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Ảnh BMP mà Paint để trong tệp ghép (compound file) của OLE; undefined nếu không có. */
export function bitmapOf(b: Uint8Array): Uint8Array | undefined {
  try {
    const sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]; let o = 0; while (o < 1024 && !sig.every((x, i) => b[o + i] === x)) o++; if (o === 1024) return undefined;
    const f = b.subarray(o), d = view(f), size = 1 << d.getUint16(30, true), END = 0xfffffff0, per = size / 4, sec = (n: number) => (n + 1) * size;
    if (size !== 512 && size !== 4096) return undefined;
    const fats: number[] = []; for (let i = 0; i < 109; i++) { const n = d.getUint32(76 + i * 4, true); if (n < END) fats.push(n); }
    for (let n = d.getUint32(68, true), g = 0; n < END && g < 4096; g++) { for (let i = 0; i < per - 1; i++) { const k = d.getUint32(sec(n) + i * 4, true); if (k < END) fats.push(k); } n = d.getUint32(sec(n) + size - 4, true); }
    const next = (n: number) => d.getUint32(sec(fats[Math.floor(n / per)]) + (n % per) * 4, true);
    const chain = (n: number, len = Infinity): Uint8Array => { const l: Uint8Array[] = []; let t = 0; for (let g = 0; n < END && t < len && g * size < f.length; g++) { l.push(f.subarray(sec(n), sec(n) + size)); t += size; n = next(n); } const r = new Uint8Array(Math.min(len, l.reduce((s, x) => s + x.length, 0))); let p = 0; for (const x of l) { r.set(x.subarray(0, r.length - p), p); p += x.length; if (p >= r.length) break; } return r; };
    const dir = chain(d.getUint32(48, true)), dd = view(dir), least = d.getUint32(56, true);
    for (let i = 0; i + 128 <= dir.length; i += 128) {
      const name = String.fromCharCode(...Array.from({ length: Math.max(0, dd.getUint16(i + 64, true) / 2 - 1) }, (_, k) => dd.getUint16(i + k * 2, true))), len = dd.getUint32(i + 120, true); if (dir[i + 66] !== 2 || len < least || !/^(\x01Ole10Native|CONTENTS)$/i.test(name)) continue;
      const s = chain(dd.getUint32(i + 116, true), len); for (const at of [4, 0]) if (s[at] === 0x42 && s[at + 1] === 0x4d && imgSize(s.subarray(at))) return s.slice(at);
    }
  } catch { /* dữ liệu cụt */ }
  return undefined;
}
const sum = (b: Uint8Array) => { let h = 2166136261; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619); return (h >>> 0).toString(16) + b.length.toString(16); };
/** Dựng từ các cặp mã đứng sau AcDbOle2Frame; null nếu không đủ để giữ. */
export function readOle(c: readonly (readonly [number, string])[]): ImageS | null {
  const i = c.findIndex(p => p[0] === 100 && p[1].trim() === 'AcDbOle2Frame'), x = c.findIndex(p => p[0] === 310); if (i < 0 || x < i) return null;
  let z = x; while (c[z]?.[0] === 310) z++;
  // Chép chuỗi ra riêng, để không giữ cả nội dung file trong bộ nhớ
  const copy = (l: readonly (readonly [number, string])[]) => JSON.parse(JSON.stringify(l)) as [number, string][], rest = c.slice(z), k = rest.findIndex(p => p[0] === 1001), own = k < 0 ? [] : rest.slice(k), stop = own.findIndex((p, n) => n > 0 && p[0] === 1001);
  const tail = copy([...(k < 0 ? rest : rest.slice(0, k)), ...(own[0]?.[1].trim() === 'ACAD' ? (stop < 0 ? own : own.slice(0, stop)) : [])].filter(p => p[0] !== 1005)), head = copy(c.slice(i + 1, x));
  const n = (code: number) => parseFloat(head.find(p => p[0] === code)?.[1] ?? ''), a = pt(n(10), n(20)), b = pt(n(11), n(21)); if (![a.x, a.y, b.x, b.y].every(Number.isFinite) || Math.abs(b.x - a.x) < 1e-12 || Math.abs(a.y - b.y) < 1e-12) return null;
  const data = fromHex(c.slice(x, z).map(p => p[1].trim()).join('')), bmp = bitmapOf(data), s = bmp && imgSize(bmp);
  const ole: Ole = { head, tail, data, at: [a, b], ...(bmp && { bmp }) }, key = `OLE_${sum(bmp ?? data)}`;
  const def: ImgDef = { name: key, path: 'OLE', w: s?.w ?? 1, h: s?.h ?? 1, state: 'ok', ole, ...(bmp && { file: `ole:${key}.bmp` }) };
  return boxed({ type: 'image', def, o: pt(Math.min(a.x, b.x), Math.min(a.y, b.y)), u: pt(Math.abs(b.x - a.x), 0), v: pt(0, Math.abs(a.y - b.y)) });
}
/** Khung OLE luôn nằm ngang như trong AutoCAD: xoay hay lật thì lấy hình chữ nhật bao quanh. */
export function boxed(e: ImageS): ImageS {
  const f = UNIT.map(p => imgAt(e, p)), x = f.map(p => p.x), y = f.map(p => p.y), x0 = Math.min(...x), y0 = Math.min(...y);
  return { ...e, o: pt(x0, y0), u: pt(Math.max(...x) - x0, 0), v: pt(0, Math.max(...y) - y0) };
}
/** Các cặp mã để ghi lại, vị trí theo khung hiện tại. */
export function oleCodes(e: ImageS): (number | string)[] {
  const o = e.def.ole!, a = pt(e.o.x, e.o.y + e.v.y), b = pt(e.o.x + e.u.x, e.o.y), tol = 1e-9 * Math.max(1, Math.abs(a.x), Math.abs(a.y), Math.abs(b.x), Math.abs(b.y)), still = dist(a, o.at[0]) <= tol && dist(b, o.at[1]) <= tol;
  let data = o.data; const at: Record<number, number> = { 10: a.x, 20: a.y, 11: b.x, 21: b.y };
  // Bốn góc còn nằm ở đầu phần dữ liệu, AutoCAD đọc ở đó
  if (!still && data[0] === 0x80 && data[1] === 0x55 && data.length >= 98) { data = data.slice(); const d = view(data); [a, pt(b.x, a.y), b, pt(a.x, b.y)].forEach((p, i) => { d.setFloat64(2 + i * 24, p.x, true); d.setFloat64(10 + i * 24, p.y, true); }); }
  const hex = toHex(data), out: (number | string)[] = [];
  for (const [c, v] of o.head) out.push(c, !still && at[c] !== undefined ? String(at[c]) : v.trim());
  for (let i = 0; i < hex.length; i += 254) out.push(310, hex.slice(i, i + 254));
  for (const [c, v] of o.tail) out.push(c, v.trim()); return out;
}
