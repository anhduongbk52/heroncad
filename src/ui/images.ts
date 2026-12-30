/** Nạp điểm ảnh của các ảnh được chèn: đọc dần ở nền, ảnh lớn thu nhỏ lại để vẽ không giật. */
import { ImgDef, imgSize, pictures } from '../core/image';
import { refRead } from './files';

/** Cạnh dài nhất giữ trong bộ nhớ để vẽ ra màn hình, và số điểm ảnh tối đa chịu mở. */
const SIDE = 4096, MOST = 400e6;
interface Pic { bmp?: ImageBitmap; bytes?: number; why?: string; full?: string; small?: string }
const cache = new Map<string, Pic>();
let changed = () => {}, chain: Promise<unknown> = Promise.resolve();
export const onPicture = (f: () => void) => { changed = f; };
const key = (f: string) => f.toLowerCase(), extOf = (f: string) => ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', bmp: 'image/bmp', gif: 'image/gif', webp: 'image/webp' })[/[^.]*$/.exec(f)![0].toLowerCase()] ?? 'application/octet-stream';
/** Đọc kích cỡ để gắn ảnh mới. */
export async function measure(file: string) { const b = new Uint8Array(await refRead(file)), s = imgSize(b); return s && s.w * s.h <= MOST ? s : null; }
/** Dữ liệu của ảnh: ảnh dán nằm ngay trong bản vẽ, ảnh khác đọc từ file. */
const load = async (d: ImgDef): Promise<BlobPart> => (d.ole?.bmp ? d.ole.bmp as Uint8Array<ArrayBuffer> : refRead(d.file!));
async function read(d: ImgDef, p: Pic) {
  try {
    const file = d.file!, data = await load(d), b = data instanceof Uint8Array ? data : new Uint8Array(data as ArrayBuffer), s = imgSize(b); if (!s) throw new Error('format'); if (s.w * s.h > MOST) throw new Error('size');
    // AutoCAD không xoay ảnh theo thẻ EXIF; trình duyệt thì có, nên làm mờ thẻ đó đi
    if (b[0] === 0xff && b[1] === 0xd8) for (let i = 2; i + 10 < b.length && b[i] === 0xff && b[i + 1] !== 0xda; i += 2 + b[i + 2] * 256 + b[i + 3]) if (b[i + 1] === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78) b[i + 4] = 0x58;
    const blob = new Blob([data], { type: extOf(file) }), k = Math.min(1, SIDE / Math.max(s.w, s.h));
    p.bytes = b.byteLength; p.bmp = await createImageBitmap(blob, { imageOrientation: 'none', ...(k < 1 && { resizeWidth: Math.max(1, Math.round(s.w * k)), resizeHeight: Math.max(1, Math.round(s.h * k)), resizeQuality: 'medium' as const }) });
  } catch (e) { p.why = (e as Error).message; }
  changed();
}
/** Hình để vẽ; chưa có thì bắt đầu nạp và vẽ lại khi xong. Mỗi lúc chỉ giải nén một ảnh cho khỏi hết bộ nhớ. */
export function picture(d: ImgDef): Pic | null {
  if (!d.file || d.state !== 'ok') return null; const k = key(d.file); let p = cache.get(k);
  if (!p) { const n: Pic = p = {}; cache.set(k, n); chain = chain.then(() => (cache.get(k) === n ? read(d, n) : undefined)); }
  return p;
}
/** Đợi các ảnh nạp xong. */
export async function settled(defs: ImgDef[]) { defs.forEach(picture); await chain; }
export function forget(files: (string | undefined)[]) { for (const f of files) if (f) { const p = cache.get(key(f)); p?.bmp?.close(); cache.delete(key(f)); } }
const url = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
async function shrink(b: ImageBitmap, side: number, type: string) { const k = Math.min(1, side / Math.max(b.width, b.height)), c = new OffscreenCanvas(Math.max(1, Math.round(b.width * k)), Math.max(1, Math.round(b.height * k))), g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height); return url(await c.convertToBlob({ type, quality: 0.9 })); }
let sharp = false;
pictures.href = f => { const p = cache.get(key(f)); return sharp ? p?.full ?? p?.small : p?.small; };
/** Chuẩn bị ảnh cho trang in. full: bản in thật, dùng đúng file gốc nếu không quá lớn; ngược lại chỉ để xem trước. */
export async function preparePlot(defs: ImgDef[], full: boolean) {
  await settled(defs); sharp = full;
  for (const d of defs) {
    const p = d.file && cache.get(key(d.file)); if (!p || !p.bmp) continue; const type = /\.jpe?g$/i.test(d.file!) ? 'image/jpeg' : 'image/png';
    p.small ??= await shrink(p.bmp, 900, type);
    if (full) p.full ??= p.bytes! < 24e6 && !/\.jpe?g$/i.test(d.file!) ? await url(new Blob([await load(d)], { type: extOf(d.file!) })) : await shrink(p.bmp, SIDE, type);
  }
}
/** Xong việc in: bỏ bản lớn cho nhẹ bộ nhớ. */
export function donePlot() { sharp = false; for (const p of cache.values()) p.full = undefined; }
