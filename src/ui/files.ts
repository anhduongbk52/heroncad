/** Mở/lưu file: qua Electron nếu có, ngược lại dùng API của trình duyệt. */
import type { FontFile, FontPlace } from './fonts';
import { tr } from '../core/lang';
/** File đã chọn, chưa đọc. by: chương trình đã đổi DWG sang DXF. */
export interface Picked { name: string; path?: string; handle?: FileHandle; dwg: boolean; /** soft: DWG đổi dở dang cũng nhận. */ read(soft?: boolean): Promise<{ data: ArrayBuffer; by?: string }> }
interface FileHandle { name: string; getFile(): Promise<File>; createWritable(): Promise<{ write(s: string): Promise<void>; close(): Promise<void> }> }
export interface PlotJob { html: string; w: number; h: number; name: string; mode: 'pdf' | 'print' }
/** Bản tự lưu còn lại từ lần chạy bị tắt đột ngột. */
export interface Rescue { id: string; name: string; time: number; text: string; /** File gốc của bản vẽ. */ path?: string }
/** Loại file được bản vẽ tham chiếu. */
export type RefKind = 'dwg' | 'img';
/** Việc đóng gói: files có data là file đã sửa đường dẫn, không thì chép thẳng từ máy. */
export interface TransmitJob { to: string; main: { name: string; text: string; ver: string; count: number }; files: { name: string; from: string; data?: Uint8Array }[]; fonts: string[]; host: string; note: string }
/** Ghi PDF hàng loạt: name có khi to là thư mục. */
export interface PublishJob { to: string; name?: string; html: string; over?: boolean }
interface Desktop { errInit(a: { templates: [string, string][]; commands: string[] }): void; errAdd(a: { kind: string; error: object; cmds: string[]; n: number }): Promise<{ fresh: boolean; bug: boolean } | null>; errReport(): Promise<{ text: string; count: number; version: string; crash: boolean }>; errClear(): Promise<void>; errFolder(): Promise<void>; errCopy(s: string): Promise<void>; errIssue(url: string): Promise<boolean>; /** Báo vì sao chưa đóng được cửa sổ: có thay đổi chưa lưu, tên các khối đang sửa. */ closeState(s: { dirty: boolean; blocks: string[] }): void; /** File .ctb trong thư mục Plot Styles của AutoCAD trên máy. */ ctbFind(): Promise<{ name: string; data: Uint8Array }[]>; publishTo(a: { many: boolean; name: string }): Promise<string | null>; publishExist(a: { dir: string; names: string[] }): Promise<string[]>; publishWrite(a: PublishJob): Promise<boolean>; publishStop(): void; libRoots(): Promise<string[]>; libPick(): Promise<string | null>; libDrop(dir: string): Promise<void>; libIndex(dir: string): Promise<{ files: string[]; more: boolean }>; libRead(a: { dir: string; rel: string }): Promise<ArrayBuffer>; libThumb(a: { dir: string; rel: string }): Promise<{ size: number; img: string | null }>; libKeep(a: { dir: string; rel: string; img: string }): Promise<void>; sheetTo(name: string): Promise<{ path: string; comma: boolean } | null>; sheetWrite(a: { to: string; parts?: { name: string; text: string }[]; text?: string }): Promise<string>; imageTo(name: string): Promise<string | null>; imageWrite(a: { to: string; data: Uint8Array }): Promise<string>; fontsFind(a: { host: string; names: string[] }): Promise<boolean[]>; /** Tìm và đọc phông theo tên file, tên họ. */ fontsGet(a: { host: string; files: string[]; families: string[] }): Promise<FontFile[]>; fontsState(): Promise<FontPlace[]>; /** Tên mọi file SHX có trên máy. */ fontsShx(): Promise<string[]>; fontsAdd(dir: boolean): Promise<FontPlace[] | null>; fontsDrop(path: string): Promise<FontPlace[]>; transmit(a: TransmitJob): Promise<{ name: string; size: number; files: number }>; setLang(l: string): void; reload(): void; refFind(a: { host: string; paths: string[]; kind: RefKind; again?: boolean }): Promise<(string | null)[]>; refRead(file: string): Promise<ArrayBuffer>; refPick(kind: RefKind): Promise<string | null>; refOpen(file: string): Promise<void>; autoWrite(a: { tab: number; name: string; text: string; path?: string }): Promise<void>; autoClear(tab: number): Promise<void>; autoFind(skip: string[]): Promise<Rescue | null>; autoDrop(id: string): Promise<void>; clipWrite(s: string): Promise<void>; clipRead(): Promise<string | null>; plot(j: PlotJob): Promise<{ name: string } | null>; open(): Promise<{ path: string; name: string }[]>; /** File Windows gửi sang khi nhấp đúp, mỗi file chỉ lấy được một lần. */ openArgs(): Promise<{ path: string; name: string }[]>; onOpenArgs(f: () => void): void; defaultApps(): Promise<void>; read(path: string, soft?: boolean): Promise<{ data: ArrayBuffer; by?: string }>; onSaveAll(f: () => void): void; savePath(name: string): Promise<{ path: string; name: string } | null>; save(a: { path: string; text: string; backup: boolean; ver: string; count: number }): Promise<{ path: string; name: string; by?: string }> }
type W = Window & { desktop?: Desktop; showOpenFilePicker?: (o: object) => Promise<FileHandle[]>; showSaveFilePicker?: (o: object) => Promise<FileHandle> };
const w = window as W;
const types = [{ description: tr('Bản vẽ DXF'), accept: { 'application/dxf': ['.dxf'] } }];
/** Bộ nhớ tạm chung giữa các cửa sổ, chỉ có khi chạy bản desktop. */
export const clipOut = async (s: () => string) => { if (w.desktop) await w.desktop.clipWrite(s()); };
export const clipIn = async () => (w.desktop ? w.desktop.clipRead() : null);
export const hasDesktop = !!w.desktop;
export const autosave = w.desktop;
/** Tìm, đọc, chọn file được bản vẽ tham chiếu; chỉ có ở bản desktop. again: hỏi lại cả những thư mục người dùng đã từ chối. */
export const refFind = async (host: string, paths: string[], kind: RefKind, again = false) => (w.desktop && paths.length ? w.desktop.refFind({ host, paths, kind, again }) : paths.map(() => null));
export const refRead = (f: string) => w.desktop!.refRead(f);
export const refPick = async (k: RefKind) => (w.desktop ? w.desktop.refPick(k) : null);
export const refOpen = (f: string) => w.desktop!.refOpen(f);
/** Đọc file mà tiến trình chính đã cho phép (yêu cầu mở file từ MCP). */
export const readPath = (p: string) => w.desktop!.read(p);
const aborted = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

/** Gọi f khi người dùng chọn Lưu lúc đóng cửa sổ. */
export const onSaveAll = (f: () => void) => w.desktop?.onSaveAll(f);
export const isDwg = (n: string) => /\.dwg$/i.test(n);
const onDisk = (f: { path: string; name: string }): Picked => ({ ...f, dwg: isDwg(f.name), read: soft => w.desktop!.read(f.path, soft) });
/** File người dùng nhấp đúp ngoài Windows. */
export const argFiles = async () => (w.desktop ? (await w.desktop.openArgs()).map(onDisk) : []);
export const onArgFiles = (f: () => void) => w.desktop?.onOpenArgs(f);
export const defaultApps = () => w.desktop?.defaultApps();
export async function pickFiles(): Promise<Picked[]> {
  const d = w.desktop;
  if (d) return (await d.open()).map(onDisk);
  if (w.showOpenFilePicker) {
    try { return (await w.showOpenFilePicker({ types, multiple: true })).map(h => ({ name: h.name, handle: h, dwg: false, read: async () => ({ data: await (await h.getFile()).arrayBuffer() }) })); }
    catch (e) { if (aborted(e)) return []; throw e; }
  }
  return new Promise(res => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.dxf'; i.multiple = true;
    i.onchange = () => res([...(i.files ?? [])].map(f => ({ name: f.name, dwg: false, read: async () => ({ data: await f.arrayBuffer() }) })));
    i.oncancel = () => res([]); i.click();
  });
}
export interface SaveOpts { /** Rỗng nghĩa là hỏi nơi lưu. */ target?: Target; backup?: boolean; /** Đời DWG và số đối tượng để kiểm tra sau khi đổi. */ ver: string; count: number; converting?: (name: string) => void | Promise<void>; /** Hỏi lại sau khi người dùng chọn nơi lưu; false thì chọn lại. */ sure?: (path: string) => Promise<boolean> }
/** Trả về null nếu người dùng hủy. */
export async function saveFile(text: (path: string) => string, name: string, o: SaveOpts): Promise<{ name: string; path?: string; handle?: FileHandle; by?: string } | null> {
  if (w.desktop) {
    let to = o.target?.path ? { path: o.target.path, name } : await w.desktop.savePath(name);
    while (to && !o.target?.path && o.sure && !(await o.sure(to.path))) to = await w.desktop.savePath(name);
    if (!to) return null;
    if (isDwg(to.path)) await o.converting?.(to.name);
    return w.desktop.save({ path: to.path, text: text(to.path), backup: !!o.backup, ver: o.ver, count: o.count });
  }
  name = name.replace(/\.dwg$/i, '.dxf'); // trình duyệt không đổi được sang DWG
  if (w.showSaveFilePicker) {
    try {
      const h = o.target?.handle ?? (await w.showSaveFilePicker({ types, suggestedName: name }));
      const s = await h.createWritable(); await s.write(text(name)); await s.close();
      return { name: h.name, handle: h };
    } catch (e) { if (aborted(e)) return null; throw e; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text(name)], { type: 'application/dxf' })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return { name };
}
export type Target = { path?: string; handle?: FileHandle };

/** In hoặc xuất PDF. Trên trình duyệt, hộp thoại in của trình duyệt đảm nhận cả hai. */
export async function plotOut(j: PlotJob): Promise<{ name: string } | null> {
  if (w.desktop) return w.desktop.plot(j);
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;width:0;height:0;border:0';
  f.srcdoc = j.html;
  await new Promise(res => { f.onload = res; document.body.append(f); });
  f.contentWindow!.onafterprint = () => setTimeout(() => f.remove(), 1000);
  f.contentWindow!.print();
  return { name: j.name };
}
