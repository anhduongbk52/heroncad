/** Trang chạy trong cửa sổ ẩn của electron/reader.cjs: đổi ảnh và trang PDF thành ảnh vừa cỡ cho AI, kèm chữ của trang. */
import * as pdf from 'pdfjs-dist';
// @ts-expect-error gói không kèm kiểu cho file này
import * as worker from 'pdfjs-dist/build/pdf.worker.mjs';

type Area = [number, number, number, number];
interface Opt { area?: Area; from?: number; count?: number }
const host = (globalThis as unknown as { reader: { asset(kind: string, name: string): Promise<Uint8Array>; onJob(f: (op: string, bytes: Uint8Array, opt: Opt) => Promise<unknown>): void } }).reader;
(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker; // chạy ngay trong trang ẩn này, không cần luồng riêng

/** Cạnh dài của ảnh gửi đi, pixel; và cỡ PNG tối đa trước khi chuyển sang JPEG. */
const SIDE = 1568, HEAVY = 700e3;
class Data { fetch({ kind, filename }: { kind: string; filename: string }) { return host.asset(kind, filename); } }
const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return { c, g }; };
async function encode(c: HTMLCanvasElement) {
  const to = (t: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('encode'))), t, q));
  let b = await to('image/png'); if (b.size > HEAVY) b = await to('image/jpeg', 0.85);
  const s = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
  c.width = c.height = 0; return { mime: b.type, data: s.slice(s.indexOf(',') + 1) };
}
async function image(bytes: Uint8Array, { area }: Opt) {
  const m = await createImageBitmap(new Blob([bytes as BlobPart])), [x0, y0, x1, y1] = area ?? [0, 0, 1, 1], w = (x1 - x0) * m.width, h = (y1 - y0) * m.height, k = Math.min(area ? 4 : 1, SIDE / Math.max(w, h)), { c, g } = canvasOf(w * k, h * k);
  g.imageSmoothingQuality = 'high'; g.drawImage(m, x0 * m.width, y0 * m.height, w, h, 0, 0, c.width, c.height);
  const size = { width: m.width, height: m.height }; m.close(); return { ...size, ...(await encode(c)) };
}
async function pages(bytes: Uint8Array, { from = 1, count = 1, area }: Opt) {
  const task = pdf.getDocument({ data: new Uint8Array(bytes), BinaryDataFactory: Data, cMapUrl: 'x/', standardFontDataUrl: 'x/', wasmUrl: 'x/', useWorkerFetch: false, disableWorkerRendering: true, verbosity: 0 } as Parameters<typeof pdf.getDocument>[0]);
  try {
    const doc = await task.promise, out = [];
    for (let n = from; n < from + count && n <= doc.numPages; n++) {
      const p = await doc.getPage(n), one = p.getViewport({ scale: 1 }), [x0, y0, x1, y1] = area ?? [0, 0, 1, 1], w = (x1 - x0) * one.width, h = (y1 - y0) * one.height, scale = SIDE / Math.max(w, h), { c } = canvasOf(w * scale, h * scale);
      const text = (await p.getTextContent()).items.map(i => ('str' in i ? i.str + (i.hasEOL ? '\n' : ' ') : '')).join('').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
      // 'print' vẽ liền một mạch; 'display' chờ khung hình, mà cửa sổ ẩn thì không có
      await p.render({ canvas: c, viewport: p.getViewport({ scale, offsetX: -x0 * one.width * scale, offsetY: -y0 * one.height * scale }), intent: 'print' }).promise;
      out.push({ page: n, size: [one.width, one.height].map(v => Math.round((v * 25.4) / 72)), text, ...(await encode(c)) }); p.cleanup();
    }
    return { total: doc.numPages, pages: out };
  } finally { await task.destroy(); }
}
host.onJob((op, bytes, opt) => (op === 'pdf' ? pages(bytes, opt) : image(bytes, opt)));
