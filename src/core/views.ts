/** Khung nhìn có tên (VIEW) và hệ trục có tên (UCS) của bản vẽ. */
import { tr } from './lang';
import { askOpt, askPt, askText, isPt } from './ask';
import { same } from './blocks';
import { Box, Pt, add, pt } from './geom';
import { OpError } from './ops';
import type { Cmd, Runner } from './runner';
import { badSet, tileDoc } from './vports';
import type { Doc } from './doc';

/** Giữ nguyên các cặp mã đọc từ file để ghi lại không mất gì. ucs: tên hệ trục đi kèm; tab: layout của khung nhìn trên giấy. */
export interface NamedView { name: string; rec: [number, string][]; ucs?: string; tab?: number }
export interface NamedUcs { name: string; rec: [number, string][] }

const err = (s: string): never => { throw new OpError(s); };
const val = (rec: readonly [number, string][], k: number, d = 0) => { const p = rec.find(p => p[0] === k), v = p ? parseFloat(p[1]) : d; return Number.isFinite(v) ? v : d; };
export const onPaper = (v: NamedView) => (val(v.rec, 70) & 1) === 1;
/** Vùng bản vẽ mà khung nhìn thấy; turn: góc xoay màn hình bằng độ. null nếu là hướng nhìn nghiêng của bản vẽ 3D. */
export function viewBox(v: NamedView): { box: Box; turn: number } | null {
  const n = (k: number, d = 0) => val(v.rec, k, d), h = n(40), w = n(41), z = n(31, 1), turn = n(50);
  if (!(h > 0 && w > 0 && z > 0) || Math.hypot(n(11), n(21)) > 1e-6 * z || n(71) & 1) return null;
  // Tâm ghi theo trục màn hình: xoay ngược lại để ra tọa độ bản vẽ
  const a = (-turn * Math.PI) / 180, C = Math.cos(a), S = Math.sin(a), c = add(pt(n(12), n(22)), pt(n(10) * C - n(20) * S, n(10) * S + n(20) * C)), W = (w * Math.abs(C) + h * Math.abs(S)) / 2, H = (w * Math.abs(S) + h * Math.abs(C)) / 2;
  return { box: { x0: c.x - W, y0: c.y - H, x1: c.x + W, y1: c.y + H }, turn: Math.abs(S) < 1e-9 && C > 0 ? 0 : turn };
}
export const viewNamed = (d: Doc, n: string) => d.views.find(v => same(v.name, n));
/** Lưu vùng b thành khung nhìn tên n, thay khung cùng tên. */
export function storeView(h: Runner, n: string, b: Box) {
  const d = tileDoc(h), paper = !!h.doc.tab && !h.doc.port, f = (v: number) => String(+v.toPrecision(15));
  const rec: [number, string][] = [[70, paper ? '1' : '0'], [40, f(b.y1 - b.y0)], [10, f((b.x0 + b.x1) / 2)], [20, f((b.y0 + b.y1) / 2)], [41, f(b.x1 - b.x0)], [11, '0.0'], [21, '0.0'], [31, '1.0'], [12, '0.0'], [22, '0.0'], [32, '0.0'], [42, '50.0'], [43, '0.0'], [44, '0.0'], [50, '0.0'], [71, '0'], [281, '0'], [72, '0'], [73, '0']];
  const v: NamedView = { name: n, rec, ...(paper && { tab: h.doc.tab }) }, i = d.views.findIndex(x => same(x.name, n));
  d.views = i < 0 ? [...d.views, v] : d.views.map((x, j) => (j === i ? v : x));
}
/** Mở khung nhìn: chuyển sang tab của nó rồi phóng tới vùng đã lưu. */
export function openView(h: Runner, v: NamedView) {
  const s = viewBox(v) ?? err(tr`Khung nhìn "${v.name}" nhìn nghiêng trong không gian 3D, HeronCAD không mở được. Dữ liệu của nó vẫn được giữ trong file.`);
  if (onPaper(v)) { const to = h.doc.layouts.find(l => l.id === v.tab)?.id ?? (h.doc.tab || h.doc.layouts[0].id); if (h.doc.tab !== to || h.doc.port) h.go(to); }
  else if (h.doc.tab && !h.doc.port) h.go(0);
  h.view.window(pt(s.box.x0, s.box.y0), pt(s.box.x1, s.box.y1));
  if (s.turn) h.log(tr`Khung nhìn "${v.name}" xoay màn hình ${+s.turn.toFixed(2)}°. HeronCAD hiện đúng vùng đó nhưng không xoay.`, true);
}
export const whereOf = (d: Doc, v: NamedView) => (onPaper(v) ? d.layouts.find(l => l.id === v.tab)?.name ?? tr('Trên giấy') : 'Model');
export function* cView(h: Runner): Cmd {
  const d = tileDoc(h), o = yield* askOpt(tr('Khung nhìn có tên'), { R: tr('Mở', 'khung nhìn'), S: tr('Lưu chỗ đang nhìn'), W: tr('Lưu một vùng'), D: tr('Xóa', 'khung nhìn'), N: tr('Đổi tên'), L: tr('Liệt kê') }, 'R');
  if (o === 'S' || o === 'W') {
    const n = (yield* askText(tr('Tên khung nhìn')))?.trim(); if (!n) return; const bad = badSet(n); if (bad) err(bad);
    if (viewNamed(d, n) && (yield* askOpt(tr`Đã có khung nhìn "${n}". Ghi đè?`, { Y: tr('Có'), N: tr('Không') }, 'N')) !== 'Y') return;
    let b = h.view.box();
    if (o === 'W') { const p = yield* askPt(tr('Góc thứ nhất')); if (!isPt(p)) return; const q = yield* askPt(tr('Góc đối diện'), { base: p }); if (!isPt(q)) return; if (Math.abs(p.x - q.x) < 1e-9 || Math.abs(p.y - q.y) < 1e-9) err(tr('Vùng chọn quá nhỏ.')); b = boxOf2(p, q); }
    storeView(h, n, b); return h.log(tr`Đã lưu khung nhìn "${n}".`);
  }
  if (!d.views.length) return h.log(tr('Bản vẽ chưa có khung nhìn nào được lưu.'), true);
  if (o === 'L') { for (const v of d.views) h.log(`${v.name}: ${whereOf(d, v)}`); return; }
  const n = (yield* askText(tr`Tên khung nhìn (${d.views.map(v => v.name).join(', ')})`, d.views.length === 1 ? d.views[0].name : undefined))?.trim(); if (!n) return; const v = viewNamed(d, n) ?? err(tr`Không có khung nhìn "${n}".`);
  if (o === 'R') return openView(h, v);
  if (o === 'D') { d.views = d.views.filter(x => x !== v); return h.log(tr`Đã xóa khung nhìn "${v.name}".`); }
  const m = (yield* askText(tr('Tên mới'), v.name))?.trim(); if (!m || m === v.name) return; const bad = badView(d, m, v); if (bad) err(bad); renameView(d, v, m);
}
export const badView = (d: Doc, n: string, old?: NamedView) => badSet(n) ?? (viewNamed(d, n) && viewNamed(d, n) !== old ? tr`Đã có khung nhìn "${n}".` : null);
export const renameView = (d: Doc, v: NamedView, name: string) => { d.views = d.views.map(x => (x === v ? { ...x, name } : x)); };
const boxOf2 = (p: Pt, q: Pt): Box => ({ x0: Math.min(p.x, q.x), y0: Math.min(p.y, q.y), x1: Math.max(p.x, q.x), y1: Math.max(p.y, q.y) });
