/** Danh sách trang của in hàng loạt, và tính cỡ ảnh khi xuất JPG/PNG. */
import { tr } from './lang';
import type { Doc } from './doc';
import type { Ink } from './ctb';
import { framesIn, valuesOf } from './frame';
import { PAPERS, Plot, plot, plotLayout } from './plot';
import { paperName } from './vport';
import { stem } from './refs';
import { Sheet, SheetOpts, plotFramed } from './multiplot';

export type PageRef = { kind: 'layout' | 'frame'; id: number } | { kind: 'model' } | { kind: 'sheet'; s: Sheet; o: SheetOpts };
export interface PageItem { ref: PageRef; label: string; size: string; on: boolean }
/** Các trang in được của một bản vẽ: layout đã dùng, khung bản vẽ trong Model, hoặc cả Model. */
export function pagesOf(d: Doc): PageItem[] {
  const m = d.fork(); m.go(0); const ls = d.layouts.filter(l => !l.fresh), fs = framesIn(m);
  return [...ls.map((l): PageItem => ({ ref: { kind: 'layout', id: l.id }, label: l.name, size: paperName(l), on: true })),
    ...fs.map(({ e, f }): PageItem => { const v = valuesOf(e); return { ref: { kind: 'frame', id: e.id }, label: `Model: ${v.SO_BAN_VE || v.TEN_BAN_VE || tr`Khung ${f.paper} ${f.scale}`}`, size: f.paper, on: !ls.length }; }),
    ...(m.visible().length ? [{ ref: { kind: 'model' as const }, label: 'Model', size: '', on: !ls.length && !fs.length }] : [])];
}
/** Dựng một trang; báo lỗi khi trang không còn gì để in. paper: khổ cho cả Model. */
export function pageOf(d: Doc, r: PageRef, ink: Ink, paper = 'A3'): Plot {
  if (r.kind === 'sheet') return plotFramed(d, r.s, r.o, ink);
  const none = () => new Error(tr('không có gì để in'));
  if (r.kind === 'layout') { const l = d.layouts.find(l => l.id === r.id); if (!l) throw none(); return plotLayout(d, l, ink); }
  const m = d.fork(); m.go(0); const base = { paper, landscape: true, margin: 10, window: null, scale: null, mono: false, ink };
  if (r.kind === 'frame') { const f = framesIn(m).find(x => x.e.id === r.id)?.f; if (!f) throw none(); return plot(m, { ...base, paper: f.paper, landscape: f.landscape, margin: 0, scale: 1 / f.k, window: f.box })!; }
  const p = plot(m, base); if (!p) throw none(); return p;
}
export const paperNames = Object.keys(PAPERS);
/** Tên file cho từng trang: không trùng nhau, không trùng tên đã có. */
export function pdfNames(l: { file: string; page: string }[], taken: string[] = []): string[] {
  const used = new Set(taken.map(s => s.toLowerCase())), clean = (s: string) => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 100) || '_';
  return l.map(x => { const b = `${clean(stem(x.file))} - ${clean(x.page)}`; let n = b + '.pdf'; for (let i = 2; used.has(n.toLowerCase()); i++) n = `${b} (${i}).pdf`; used.add(n.toLowerCase()); return n; });
}

/** Giới hạn của canvas: vượt quá thì trình duyệt trả về ảnh trắng mà không báo gì. */
export const SIDE_MAX = 16384, AREA_MAX = 150e6;
export const imageLimit = (w: number, h: number): string | null => (!(w >= 1 && h >= 1) ? tr('Cỡ ảnh không hợp lệ.') : w > SIDE_MAX || h > SIDE_MAX ? tr`Ảnh ${w} × ${h} quá lớn: mỗi cạnh tối đa ${SIDE_MAX} điểm ảnh.` : w * h > AREA_MAX ? tr`Ảnh ${w} × ${h} quá lớn: tối đa ${AREA_MAX / 1e6} triệu điểm ảnh.` : null);
const crc = (b: Uint8Array) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
/** Ghi độ phân giải vào ảnh để phần mềm khác đặt đúng cỡ giấy. */
export function withDpi(b: Uint8Array, dpi: number): Uint8Array {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && b[3] === 0xe0 && b[6] === 0x4a) { const o = b.slice(), d = Math.min(65535, Math.round(dpi)); o[13] = 1; o[14] = o[16] = d >> 8; o[15] = o[17] = d & 255; return o; }
  if (b[0] !== 0x89 || b[1] !== 0x50) return b;
  const c = new Uint8Array(21), v = new DataView(c.buffer), ppm = Math.round(dpi / 0.0254); v.setUint32(0, 9); c.set([112, 72, 89, 115], 4); v.setUint32(8, ppm); v.setUint32(12, ppm); c[16] = 1; v.setUint32(17, crc(c.subarray(4, 17)));
  const o = new Uint8Array(b.length + 21); o.set(b.subarray(0, 33)); o.set(c, 33); o.set(b.subarray(33), 54); return o; // sau IHDR
}
