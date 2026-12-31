/** Cấu hình người dùng (lệnh OPTIONS), nhớ giữa các lần mở. */
import { tr } from '../core/lang';
export interface Cfg {
  /** Độ dài tay dấu thập, % bề rộng khung vẽ; 100 là kín màn hình. */ cursor: number;
  /** Nửa cạnh ô chọn, pixel; cũng là vùng bấm trúng. */ pickbox: number;
  /** Nửa cạnh điểm nắm. */ grip: number; grips: boolean; gripMax: number;
  /** Màu nền và màu con trỏ; rỗng là theo giao diện. */ bg: string; cross: string;
  /** SELECTIONCYCLING: 1 báo có đối tượng chồng nhau, 2 thêm danh sách khi bấm; 0 hoặc âm là tắt. */ selCycle: number;
  /** LAYLOCKFADECTL: độ mờ của layer khóa, %; số âm là tắt nhưng nhớ giá trị. */ lockFade: number;
  badge: boolean; hover: boolean; pickAdd: boolean; dblEdit: boolean; /** FIELDDISPLAY: nền xám dưới chữ của trường, chỉ trên màn hình. */ fieldBack: boolean;
  polar: number; snapStep: number; wheel: number; wheelFlip: boolean;
  rclick: 'enter' | 'menu'; saveMin: number; backup: boolean; /** Loại file gợi ý cho bản vẽ mới, và đời DWG khi ghi. */ saveAs: 'dxf' | 'dwg'; dwgVer: string;
  textH: number; dimH: number; dimDec: number; dimCen: number;
  grid: boolean; gsnap: boolean; ortho: boolean; polarOn: boolean; /** Dò từ điểm đã bắt (OTRACK). */ otrack: boolean; dyn: boolean; lw: boolean; /** Vẽ nét bằng card đồ họa. */ gpu: boolean;
  /** Cho trợ lý AI trên máy này đọc và sửa bản vẽ qua MCP. */ mcp: boolean; /** Trợ lý chạy trong khung chat. */ ai: 'claude' | 'codex';
}
export const DEFAULTS: Readonly<Cfg> = {
  cursor: 5, pickbox: 6, grip: 4, grips: true, gripMax: 200, bg: '', cross: '', selCycle: -2, lockFade: 50, badge: true, hover: true, pickAdd: true, dblEdit: true, fieldBack: true,
  polar: 15, snapStep: 0, wheel: 60, wheelFlip: false, rclick: 'enter', saveMin: 10, backup: true, saveAs: 'dxf', dwgVer: '2018', textH: 3.5, dimH: 2.5, dimDec: 2, dimCen: 2.5,
  grid: true, gsnap: false, ortho: false, polarOn: true, otrack: true, dyn: true, lw: false, gpu: true, mcp: true, ai: 'claude',
};
type NumKey = { [K in keyof Cfg]: Cfg[K] extends number ? K : never }[keyof Cfg];
/** Khoảng hợp lệ: nhỏ nhất, lớn nhất, chỉ nhận số nguyên. */
export const RANGE: Record<NumKey, [number, number, boolean]> = {
  cursor: [1, 100, true], pickbox: [2, 20, true], grip: [2, 12, true], selCycle: [-2, 2, true], lockFade: [-90, 90, true], gripMax: [0, 5000, true], polar: [1, 90, false], snapStep: [0, 1e6, false], wheel: [3, 100, true],
  saveMin: [0, 600, true], textH: [1e-4, 1e6, false], dimH: [1e-4, 1e6, false], dimDec: [0, 8, true], dimCen: [-1e6, 1e6, false],
};
export const DWG_VERS = ['2018', '2013', '2010', '2007', '2004', '2000'];
const ENUM = { rclick: ['enter', 'menu'], saveAs: ['dxf', 'dwg'], dwgVer: DWG_VERS, ai: ['claude', 'codex'] };
export const okNum = (k: NumKey, v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= RANGE[k][0] && v <= RANGE[k][1] && (!RANGE[k][2] || Number.isInteger(v));
/** Lấy các giá trị hợp lệ, phần hỏng hoặc thiếu dùng mặc định. */
export function clean(raw: unknown): Cfg {
  const o = { ...DEFAULTS } as Cfg, s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  for (const k of Object.keys(DEFAULTS) as (keyof Cfg)[]) {
    const v = s[k];
    if (typeof v !== typeof DEFAULTS[k] || (k in RANGE && !okNum(k as NumKey, v)) || ((k === 'bg' || k === 'cross') && !/^(#[0-9a-f]{6})?$/i.test(v as string)) || (k in ENUM && !ENUM[k as keyof typeof ENUM].includes(v as string))) continue;
    Object.assign(o, { [k]: v });
  }
  if (o.ortho && o.polarOn) o.polarOn = false; // hai chế độ loại trừ nhau
  return o;
}
const KEY = 'vicad.cfg';
const load = () => { try { return clean(JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { return clean({}); } };
export const cfg: Cfg = load();
/** Đọc lại từ bộ nhớ vì có thể vừa được đổi ở cửa sổ khác. */
export const mcpOn = () => load().mcp;
export const aiOn = () => load().ai;
export function saveCfg(p: Partial<Cfg>) {
  Object.assign(cfg, clean({ ...cfg, ...p }));
  try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* không lưu được thì bỏ qua */ }
}
/** Biến hệ thống gõ được ở dòng lệnh, cùng tên với AutoCAD. */
export const VARS: [string, NumKey | 'pickAdd' | 'dblEdit' | 'grips' | 'backup' | 'fieldBack', string][] = [
  ['CURSORSIZE', 'cursor', tr('Cỡ dấu thập (%)')], ['PICKBOX', 'pickbox', tr('Cỡ ô chọn')], ['GRIPSIZE', 'grip', tr('Cỡ điểm nắm')], ['GRIPS', 'grips', tr('Hiện điểm nắm (0, 1)')], ['GRIPOBJLIMIT', 'gripMax', tr('Số đối tượng tối đa còn hiện điểm nắm')],
  ['POLARANG', 'polar', tr('Bước dò góc (độ)')], ['ZOOMFACTOR', 'wheel', tr('Tốc độ lăn chuột')], ['SAVETIME', 'saveMin', tr('Tự lưu sau mỗi (phút), 0 là tắt')], ['LAYLOCKFADECTL', 'lockFade', tr('Độ mờ của layer khóa (%), 0 hoặc số âm là tắt')], ['PICKADD', 'pickAdd', tr('Bấm thêm vào phần đang chọn (0, 1)')], ['SELECTIONCYCLING', 'selCycle', tr('Chọn đối tượng chồng nhau: 0 tắt, 1 báo hiệu, 2 hiện danh sách')], ['DBLCLKEDIT', 'dblEdit', tr('Bấm đúp để sửa (0, 1)')], ['FIELDDISPLAY', 'fieldBack', tr('Nền xám dưới chữ của trường (0, 1)')], ['ISAVEBAK', 'backup', tr('Giữ bản .bak khi lưu (0, 1)')],
];
