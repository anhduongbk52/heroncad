/** Đường dẫn của file được tham chiếu (bản vẽ, ảnh): tương đối, tuyệt đối và cách ghi lại khi bản vẽ đổi chỗ. */
export interface Ref {
  /** Đúng như ghi trong bản vẽ. */ path: string;
  /** File tìm thấy trên máy. */ file?: string;
  /** Thư mục của bản vẽ lúc đọc path; path tương đối tính từ đây. */ home?: string;
  /** Ghi thành đường dẫn tương đối ngay khi bản vẽ có chỗ lưu. */ rel?: boolean;
}
export const isAbs = (p: string) => /^(?:[a-z]:[\\/]|[\\/])/i.test(p);
export const isNet = (p: string) => /^[\\/]{2}/.test(p);
export const dirOf = (p: string) => { const i = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/')); return i < 0 ? '' : p.slice(0, i); };
export const baseOf = (p: string) => p.slice(Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/')) + 1);
export const stem = (p: string) => baseOf(p).replace(/\.[^.]*$/, '');
const sepOf = (p: string) => (p.includes('\\') || /^[a-z]:/i.test(p) || !p.includes('/') ? '\\' : '/');
const samePart = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** Nối thư mục với đường dẫn tương đối, bỏ các đoạn . và .. */
export function joinPath(dir: string, rel: string): string {
  if (isAbs(rel)) return rel;
  const net = isNet(dir), root = net ? 2 : 1, out = dir.replace(/^[\\/]{2}/, '').split(/[\\/]/);
  for (const s of rel.split(/[\\/]/)) if (s === '..') { if (out.length > root) out.pop(); } else if (s && s !== '.') out.push(s);
  return (net ? '\\\\' : '') + out.join(sepOf(dir));
}
/** Đường dẫn từ thư mục dir tới file theo kiểu AutoCAD (.\a.dwg, ..\b\a.dwg); null nếu khác ổ đĩa hay khác máy. */
export function relPath(dir: string, file: string): string | null {
  const cut = (p: string) => (isNet(p) ? (([a, b, ...r]) => [`\\\\${a}\\${b}`, ...r])(p.slice(2).split(/[\\/]/)) : p.split(/[\\/]/));
  const a = cut(dir.replace(/[\\/]+$/, '')), b = cut(file), sep = sepOf(dir); if (!samePart(a[0], b[0])) return null;
  let i = 1; while (i < a.length && i < b.length - 1 && samePart(a[i], b[i])) i++;
  const up = a.length - i; return [...(up ? Array<string>(up).fill('..') : ['.']), ...b.slice(i)].join(sep);
}
/** Đường dẫn cần ghi khi bản vẽ nằm ở host: bản vẽ chuyển thư mục thì đường dẫn tương đối được tính lại để vẫn trỏ đúng file. */
export function refPath(x: Ref, host: string): string {
  if (!isAbs(host)) return x.file && x.home ? x.file : x.path; // bản vẽ chưa có chỗ lưu thì chưa có gì để tính tương đối
  const dir = dirOf(host);
  if (x.rel) return relPath(dir, x.file ?? x.path) ?? x.path;
  if (isAbs(x.path) || !x.home || samePart(x.home, dir)) return x.path;
  const to = x.file ?? joinPath(x.home, x.path); return relPath(dir, to) ?? to;
}
/** Tên thuộc bản vẽ tham chiếu, dạng TEN|LAYER. */
export const isDep = (n: string) => n.includes('|');
export const depOf = (n: string) => n.slice(0, Math.max(0, n.indexOf('|')));
/** AutoCAD chỉ nạp xref là DWG; HeronCAD đọc được cả DXF nên phải báo trước. */
export const isDxf = (f: string) => /\.dxf$/i.test(f.trim());
