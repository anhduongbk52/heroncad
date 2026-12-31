/** Khung nhìn có tên (VIEW) và hệ trục có tên (UCS) của bản vẽ. */
import { setUcs } from './ucscmd';
import { isWorld, readUcs, ucsName, ucsOf, ucsRec } from './ucs';
import { tr } from './lang';
import { askOpt, askPt, askText, isPt } from './ask';
import { same } from './blocks';
import { Box, add, ang, boxOf, norm, pt } from './geom';
import { type Cam, turned } from './tiles';
import { OpError } from './ops';
import type { Cmd, Runner } from './runner';
import { badSet, tileDoc } from './vports';
import type { Doc } from './doc';

/** Giữ nguyên các cặp mã đọc từ file để ghi lại không mất gì. ucs: tên hệ trục đi kèm; tab: layout của khung nhìn trên giấy; snap: bộ thiết lập layer được trả lại khi mở. */
export interface NamedView { name: string; rec: [number, string][]; ucs?: string; tab?: number; snap?: string; /** Danh mục của khung nhìn trong Sheet Set, và cờ 294 đi kèm: giữ nguyên để ghi lại. */ cat?: string; mark?: true; /** Liên kết tới nền, mặt cắt, kiểu hiển thị, mặt trời trong Doc.held: mã nhóm và handle cũ. */ link?: [number, string][] }
export interface NamedUcs { name: string; rec: [number, string][] }

const err = (s: string): never => { throw new OpError(s); };
const val = (rec: readonly [number, string][], k: number, d = 0) => { const p = rec.find(p => p[0] === k), v = p ? parseFloat(p[1]) : d; return Number.isFinite(v) ? v : d; };
export const onPaper = (v: NamedView) => (val(v.rec, 70) & 1) === 1;
/** Khung nhìn nghiêng trong không gian 3D, hoặc nhìn phối cảnh. */
export const tilted = (v: NamedView) => { const n = (k: number, d = 0) => val(v.rec, k, d), z = n(31, 1); return !(z > 0) || Math.hypot(n(11), n(21)) > 1e-6 * z || !!(n(71) & 1); };
/** Chỗ nhìn của khung; null nếu dữ liệu hỏng. Hướng nhìn nghiêng thì trả về chỗ đó nhìn thẳng từ trên xuống, giữ chiều ngang của màn hình. */
export function viewCam(v: NamedView): Cam | null {
  const n = (k: number, d = 0) => val(v.rec, k, d), h = n(40), w = n(41), z = n(31, 1), a = (n(50) * Math.PI) / 180, tw = Math.abs(Math.sin(a)) < 1e-9 && Math.cos(a) > 0 ? 0 : a;
  if (!(h > 0 && w > 0)) return null;
  if (tilted(v)) {
    const L = Math.hypot(n(11), n(21), z); if (!(L > 0)) return null;
    // Trục màn hình của AutoCAD: x nằm ngang trong không gian, y vuông góc với x và hướng nhìn
    const e = { x: n(11) / L, y: n(21) / L, z: z / L }, m = Math.hypot(e.x, e.y), r = m > 1e-9 ? pt(-e.y / m, e.x / m) : pt(e.z < 0 ? -1 : 1, 0), u = { x: -e.z * r.y, y: e.z * r.x, z: e.x * r.y - e.y * r.x }, q = turned(pt(n(10), n(20)), -tw);
    const P = pt(n(12) + q.x * r.x + q.y * u.x, n(22) + q.x * r.y + q.y * u.y), down = Math.abs(e.z) > 0.1 ? (n(32) + q.y * u.z) / e.z : 0, tall = h / Math.max(Math.abs(e.z), 0.3), t = norm(tw - ang(r)); // chỗ tia nhìn chạm mặt bản vẽ
    return { c: pt(P.x - e.x * down, P.y - e.y * down), h: tall, k: w / tall, ...(t > 1e-9 && t < 2 * Math.PI - 1e-9 && { tw: t }) };
  }
  // Tâm ghi theo trục màn hình: xoay ngược lại để ra tọa độ bản vẽ
  return { c: add(pt(n(12), n(22)), turned(pt(n(10), n(20)), -tw)), h, k: w / h, ...(tw && { tw }) };
}
/** Vùng bản vẽ bao lấy chỗ nhìn c. */
export const camBox = (c: Cam): Box => boxOf([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => add(c.c, turned(pt((x * c.h * c.k) / 2, (y * c.h) / 2), -(c.tw ?? 0)))));
/** Tên bộ thiết lập layer mà AutoCAD đặt cho khung nhìn; không hiện trong danh sách chung. */
const SNAP = 'ACAD_VIEWS_';
export const ownState = (n: string) => n.toUpperCase().startsWith(SNAP);
export const viewNamed = (d: Doc, n: string) => d.views.find(v => same(v.name, n));
/** Lưu chỗ nhìn c thành khung nhìn tên n, thay khung cùng tên. layers: kèm trạng thái layer. */
export function storeView(h: Runner, n: string, c: Cam, layers = false) {
  const d = tileDoc(h), paper = !!h.doc.tab && !h.doc.port, f = (v: number) => String(+v.toPrecision(15)), m = turned(c.c, c.tw ?? 0), deg = ((((c.tw ?? 0) * 180) / Math.PI) % 360 + 360) % 360;
  const rec: [number, string][] = [[70, paper ? '1' : '0'], [40, f(c.h)], [10, f(m.x)], [20, f(m.y)], [41, f(c.h * c.k)], [11, '0.0'], [21, '0.0'], [31, '1.0'], [12, '0.0'], [22, '0.0'], [32, '0.0'], [42, '50.0'], [43, '0.0'], [44, '0.0'], [50, f(deg)], [71, '0'], [281, '0'], [72, '1'], ...ucsRec(h.ucs, [110, 111, 112]), [79, '0'], [146, '0.0'], [73, '0']], own = ucsName(d);
  const i = d.views.findIndex(x => same(x.name, n)), snap = layers ? SNAP + n : ''; if (i >= 0) forget(d, d.views[i]);
  if (snap) d.saveLayers(snap);
  const v: NamedView = { name: n, rec, ...(own && d.ucss.some(x => same(x.name, own)) && { ucs: own }), ...(paper && { tab: h.doc.tab }), ...(snap && { snap }) };
  d.views = i < 0 ? [...d.views, v] : d.views.map((x, j) => (j === i ? v : x));
}
/** Bỏ bộ thiết lập layer chỉ khung nhìn v dùng. */
function forget(d: Doc, v: NamedView) { if (v.snap && ownState(v.snap) && !d.views.some(x => x !== v && x.snap && same(x.snap, v.snap!))) d.setStates(d.states.filter(s => !same(s.name, v.snap!))); }
export function dropView(d: Doc, v: NamedView) { forget(d, v); d.views = d.views.filter(x => x !== v); }
/** Chỗ đang nhìn, để lưu. */
export function nowCam(h: Runner): Cam { const b = h.view.box(); return h.view.cam?.() ?? { c: pt((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2), h: b.y1 - b.y0, k: (b.x1 - b.x0) / (b.y1 - b.y0) }; }
/** Mở khung nhìn: chuyển sang tab của nó, phóng tới vùng đã lưu và trả lại trạng thái layer. */
export function openView(h: Runner, v: NamedView) {
  const s = viewCam(v) ?? err(tr`Dữ liệu của khung nhìn "${v.name}" bị hỏng.`), d = tileDoc(h);
  if (tilted(v)) h.log(tr`Khung nhìn "${v.name}" nhìn nghiêng trong không gian 3D. HeronCAD hiện đúng chỗ đó nhưng nhìn thẳng từ trên xuống.`, true);
  if (onPaper(v)) { const to = h.doc.layouts.find(l => l.id === v.tab)?.id ?? (h.doc.tab || h.doc.layouts[0].id); if (h.doc.tab !== to || h.doc.port) h.go(to); }
  else if (h.doc.tab && !h.doc.port) h.go(0);
  if (v.snap && d.restoreLayers(v.snap)) h.prune();
  if (val(v.rec, 72) === 1) { // khung nhìn mang theo hệ trục của nó
    const u = readUcs(v.rec, v.rec, v.rec, [110, 111, 112]); if (u) { if (!isWorld(u) || !isWorld(ucsOf(d))) setUcs(h, u, v.ucs ?? ''); } else h.log(tr`Hệ trục đi kèm khung nhìn "${v.name}" nghiêng trong không gian 3D nên không được dùng.`, true);
  }
  if ((!h.doc.tab || h.doc.port) && h.view.look) {
    if (h.doc.port?.lock) return h.log(tr('Khung nhìn trên layout đang khóa tỷ lệ nên không đổi chỗ nhìn được. Mở khóa trước.'), true);
    return h.view.look(s);
  }
  const b = camBox(s); h.view.window(pt(b.x0, b.y0), pt(b.x1, b.y1));
  if (s.tw) h.log(tr`Khung nhìn "${v.name}" xoay màn hình ${+((s.tw * 180) / Math.PI).toFixed(2)}°. Tờ giấy trên layout luôn nằm thẳng nên chỉ hiện đúng vùng đó.`, true);
}
export const whereOf = (d: Doc, v: NamedView) => (onPaper(v) ? d.layouts.find(l => l.id === v.tab)?.name ?? tr('Trên giấy') : 'Model');
export function* cView(h: Runner): Cmd {
  const d = tileDoc(h), o = yield* askOpt(tr('Khung nhìn có tên'), { R: tr('Mở', 'khung nhìn'), S: tr('Lưu chỗ đang nhìn'), W: tr('Lưu một vùng'), D: tr('Xóa', 'khung nhìn'), N: tr('Đổi tên'), L: tr('Liệt kê') }, 'R');
  if (o === 'S' || o === 'W') {
    const n = (yield* askText(tr('Tên khung nhìn')))?.trim(); if (!n) return; const bad = badSet(n); if (bad) err(bad);
    if (viewNamed(d, n) && (yield* askOpt(tr`Đã có khung nhìn "${n}". Ghi đè?`, { Y: tr('Có'), N: tr('Không') }, 'N')) !== 'Y') return;
    let c = nowCam(h);
    if (o === 'W') { const p = yield* askPt(tr('Góc thứ nhất')); if (!isPt(p)) return; const q = yield* askPt(tr('Góc đối diện'), { base: p }); if (!isPt(q)) return; if (Math.abs(p.x - q.x) < 1e-9 || Math.abs(p.y - q.y) < 1e-9) err(tr('Vùng chọn quá nhỏ.')); const z = h.zone(p, q); c = { c: turned(pt((z.x0 + z.x1) / 2, (z.y0 + z.y1) / 2), -(z.tw ?? 0)), h: z.y1 - z.y0, k: (z.x1 - z.x0) / (z.y1 - z.y0), ...(z.tw && { tw: z.tw }) }; }
    storeView(h, n, c); return h.log(tr`Đã lưu khung nhìn "${n}".`);
  }
  if (!d.views.length) return h.log(tr('Bản vẽ chưa có khung nhìn nào được lưu.'), true);
  if (o === 'L') { for (const v of d.views) h.log(`${v.name}: ${whereOf(d, v)}`); return; }
  const n = (yield* askText(tr`Tên khung nhìn (${d.views.map(v => v.name).join(', ')})`, d.views.length === 1 ? d.views[0].name : undefined))?.trim(); if (!n) return; const v = viewNamed(d, n) ?? err(tr`Không có khung nhìn "${n}".`);
  if (o === 'R') return openView(h, v);
  if (o === 'D') { dropView(d, v); return h.log(tr`Đã xóa khung nhìn "${v.name}".`); }
  const m = (yield* askText(tr('Tên mới'), v.name))?.trim(); if (!m || m === v.name) return; const bad = badView(d, m, v); if (bad) err(bad); renameView(d, v, m);
}
export const badView = (d: Doc, n: string, old?: NamedView) => badSet(n) ?? (viewNamed(d, n) && viewNamed(d, n) !== old ? tr`Đã có khung nhìn "${n}".` : null);
export const renameView = (d: Doc, v: NamedView, name: string) => { d.views = d.views.map(x => (x === v ? { ...x, name } : x)); };
