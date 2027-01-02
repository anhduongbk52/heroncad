/** Khung nhìn và vẽ bản vẽ lên canvas. */
import { type Ucs, WORLD, isWorld, toUcs } from '../core/ucs';
import { type Cam, turned } from '../core/tiles';
import { ImageS, imgFilter, imgFrame } from '../core/image';
import { baseOf } from '../core/refs';
import { picture } from './images';
import { bands, evenWidth, isWide, maxWidth, thin } from '../core/width';
import { Box, Prim, Pt, add, clipSeg, primAt, overlap, pt, ang, len, boxOf } from '../core/geom';
import { InsertS, PolyS, DimGeo, Entity, Shape, TextS, bbox, dimGeo, metrics, ownLw, prims, textBack, textBox } from '../core/entities';
import { expand } from '../core/blocks';
import { fldMarks, tabShown } from '../core/fldmark';
import { type Fld, fldOf } from '../core/field';
import { dimTxt } from '../core/table';
import { leadEnts, leadParts } from '../core/leader';
import { filled, gradFill, hatchSegs, spacing } from '../core/hatch';
import { HatchS } from '../core/entities';
import { FONTS, Face, faceOf } from '../core/style';
import { type Ink, setText } from '../core/glyphs';
import { bars, layout } from '../core/mtext';
import { type Vis, partOn } from '../core/blocks';
import { type Doc, type Vp } from '../core/doc';
import { Mat, transform } from '../core/ops';
import { sheetOf, vpBox, vpLoop, vpSees } from '../core/vport';
import { cssColor } from '../core/color';
import type { Color } from '../core/entities';
import type { Ghost } from '../core/runner';
import { Look } from '../core/mesh';
import { Gpu, Pen, Scene, newScene, theGpu } from './gpu';

export const THEMES = {
  dark: { light: false, bg: '#15191d', minor: '#1c2126', major: '#272e34', ax: '#6b3a3a', ay: '#38603f', ink: '#e4e8eb', acc: '#f2b84b', sel: '#6fb7ff', hover: '#9fcfff', cut: '#ff6b5e', tip: '#2b3238e6', guide: '#6f8f6f' },
  light: { light: true, bg: '#fbfcfc', minor: '#eef1f3', major: '#dbe1e5', ax: '#dba3a3', ay: '#9cc5a5', ink: '#1d2429', acc: '#b46a00', sel: '#1672d0', hover: '#4b9be8', cut: '#d3321f', tip: '#ffffffee', guide: '#6f8f6f' },
};
/** Trang giấy luôn trắng trên nền xám, dù giao diện sáng hay tối. */
export const SHEET = { ...THEMES.light, bg: '#ffffff' }, DESK = '#7c868d';
export type Theme = (typeof THEMES)['dark'];
/** Bộ màu khung vẽ; nền tự chọn thì mực, lưới và trục đổi theo độ sáng của nền. */
export function canvasTheme(base: 'dark' | 'light', bg: string): Theme {
  if (!bg) return THEMES[base];
  const n = [1, 3, 5].map(i => parseInt(bg.slice(i, i + 2), 16)), light = n[0] * 0.299 + n[1] * 0.587 + n[2] * 0.114 > 140;
  const mix = (k: number) => '#' + n.map(v => Math.round(v + ((light ? 0 : 255) - v) * k).toString(16).padStart(2, '0')).join('');
  return { ...THEMES[light ? 'light' : 'dark'], bg, minor: mix(0.05), major: mix(0.12) };
}

type Map3 = { scale: number; ox: number; oy: number; tw?: number };
/** Bản đồ m khi hình dời dx, dy điểm ảnh trên màn hình. */
const nudge = <T extends Map3>(m: T, dx: number, dy: number): T => { const d = turned(pt(dx, dy), m.tw ?? 0); return { ...m, ox: m.ox + d.x, oy: m.oy + d.y }; };
/** Chỗ đang nhìn của khung vẽ cỡ w, h có bản đồ m. */
export const camOf = (m: Map3, w: number, h: number): Cam => { const p = turned(pt(w / 2, h / 2), m.tw ?? 0); return { c: pt((p.x - m.ox) / m.scale, (m.oy - p.y) / m.scale), h: h / m.scale, k: w / h, ...(m.tw && { tw: m.tw }) }; };
const mctx = document.createElement('canvas').getContext('2d')!;
const cssFont = (f: Face, px: number) => `${f.italic ? 'italic ' : ''}${f.bold ? 'bold ' : ''}${px}px ${f.css}`;
/** Phông của chữ t ở cỡ px, kèm khoảng trên và dưới đường chân; dùng cho ô sửa chữ. */
export function fontOf(t: TextS, px: number) { const f = faceOf(t), css = cssFont(f, px); mctx.font = css; const m = mctx.measureText('H'); return { css, sx: (t.wf ?? 1) * f.sx, up: m.fontBoundingBoxAscent, down: m.fontBoundingBoxDescent }; }
/** Bản vẽ ít nét hơn số này thì canvas vẽ đủ nhanh. */
const HEAVY = 1500;
const rgbs = new Map<string, [number, number, number]>();
const rgb = (css: string) => { let c = rgbs.get(css); if (!c) { mctx.fillStyle = css; const h = mctx.fillStyle; rgbs.set(css, (c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number])); } return c; };
const blends = new Map<string, string>();
/** Pha a về phía b một phần k. */
function blend(a: string, b: string, k: number): string { const key = `${a}${b}${k}`; let c = blends.get(key); if (!c) { const p = rgb(a), q = rgb(b); blends.set(key, (c = '#' + p.map((v, i) => Math.round((v + (q[i] - v) * k) * 255).toString(16).padStart(2, '0')).join(''))); } return c; }
let scenes = new WeakMap<Doc, Map<number, Scene>>(), marks = new WeakMap<readonly Entity[], Scene>(); FONTS.reset.push(() => { scenes = new WeakMap(); marks = new WeakMap(); });
/** Cảnh của một danh sách không đổi; chọn hết thì dùng lại cảnh của cả bản vẽ. */
function markScene(g: Gpu, es: readonly Entity[], doc?: Doc): Scene {
  const s = doc && scenes.get(doc)?.get(doc.space);
  if (s && es.length === doc.list().length) { g.sync(s, doc.slots(), doc.version); return s; }
  let m = marks.get(es); if (!m) marks.set(es, (m = newScene()));
  g.sync(m, es, 0); return m;
}
const caps = new Map<string, number>(), widths = new Map<string, Ink>(); FONTS.reset.push(() => { caps.clear(); widths.clear(); });
// AutoCAD lấy chiều cao chữ hoa làm chiều cao chữ, tỷ lệ này mỗi font một khác
metrics.capOf = f => {
  const k = `${f.css}${f.bold}${f.italic}`; let c = caps.get(k);
  if (c === undefined) { mctx.font = cssFont(f, 1000); c = mctx.measureText('H').actualBoundingBoxAscent / 1000; if (!(c > 0.2)) c = 0.716; caps.set(k, c); }
  return c;
};
metrics.raw = (s, f) => {
  const key = `${f.css}${f.bold}${f.italic}${f.sx}\n${s}`; let w = widths.get(key);
  if (w === undefined) { if (widths.size > 20000) widths.clear(); const cap = metrics.capOf(f); mctx.font = cssFont(f, 100); const m = mctx.measureText(s); widths.set(key, (w = { w: (m.width * f.sx) / (100 * cap), top: m.actualBoundingBoxAscent / (100 * cap), low: Math.max(0, m.actualBoundingBoxDescent / (100 * cap)), lead: (-m.actualBoundingBoxLeft * f.sx) / (100 * cap), trail: ((m.width - m.actualBoundingBoxRight) * f.sx) / (100 * cap) })); }
  return w;
};

/** Những ảnh nằm dưới cùng, theo phiên bản của bản vẽ. */
const under = new WeakMap<Doc, { v: number; by: Map<number, Set<Entity>> }>();
export class View {
  /** Cho phép dùng card đồ họa. */
  static gpu = true;
  /** Độ mờ của layer khóa, %. */
  static fade = 50;
  /** Đối tượng đang được sửa chữ tại chỗ: ô sửa hiện thay nó. */
  static editing?: number;
  theme: Theme = THEMES.dark;
  /** Tô nền xám dưới chữ của trường (FIELDDISPLAY). Chỉ khung vẽ chính bật: ảnh xuất ra không có. */
  shade = false;
  scale = 4; ox = 60; oy = 0; w = 1; h = 1;
  /** Góc trên bên trái của khung vẽ trong cửa sổ. */
  private x = 0; private y = 0;
  private past: number[][] = [];
  /** Góc xoay màn hình của tab Model, radian, ngược chiều kim đồng hồ. Mọi nét vẽ theo raw trên khung vẽ đã xoay quanh góc trên bên trái; toS và toW tính cả phép xoay. */
  tw = 0;
  /** Hệ trục đang dùng, để kẻ lưới theo nó. */
  axes: Ucs = WORLD;
  private raw = (p: Pt) => pt(p.x * this.scale + this.ox, this.oy - p.y * this.scale);
  toS = (p: Pt) => turned(this.raw(p), -this.tw);
  toW = (q: Pt) => { const p = turned(q, this.tw); return pt((p.x - this.ox) / this.scale, (this.oy - p.y) / this.scale); };
  /** Chạy f khi khung vẽ c đã xoay theo màn hình: dùng khi gọi trace, hatch, shape từ bên ngoài. */
  tilt(c: CanvasRenderingContext2D, f: () => void) { if (!this.tw) return f(); c.save(); c.rotate(-this.tw); f(); c.restore(); }
  /** Dời hình trên màn hình một đoạn d điểm ảnh. */
  shift(d: Pt) { this.map = nudge(this.map, d.x, d.y); }
  /** Đặt sao cho điểm w của bản vẽ nằm ở chỗ q trên màn hình. */
  private pin(w: Pt, q: Pt) { const p = turned(q, this.tw); this.ox = p.x - w.x * this.scale; this.oy = p.y + w.y * this.scale; }
  /** Tab và khung nhìn mà khung vẽ đang theo. Khi làm việc trong khung nhìn, scale/ox/oy là của mô hình còn paper là của tờ giấy. */
  private tab = 0; private port?: Vp; private paper: Map3 | null = null;
  private tabs = new Map<number, Map3 & { x: number; y: number }>();
  /** Giới hạn phần cần vẽ, dùng cho hình bên trong khung nhìn. */
  private lim?: Box;
  private get map(): Map3 { return { scale: this.scale, ox: this.ox, oy: this.oy, tw: this.tw }; }
  private set map(m: Map3) { this.scale = m.scale; this.ox = m.ox; this.oy = m.oy; this.tw = m.tw ?? 0; }
  private using(m: Map3): View { const v = new View(); v.theme = this.theme; v.w = this.w; v.h = this.h; v.map = m; v.shade = this.shade; return v; }
  /** Khung vẽ theo tọa độ tờ giấy. */
  get sheet(): View { return this.paper ? this.using(this.paper) : this; }
  /** Hình trong khung e trên tờ giấy s. tw = 0: bỏ góc xoay, khi nơi gọi tự xoay quanh tâm khung. */
  private inside(e: Vp, s: Map3 = this.paper!, tw = e.tw ?? 0): Map3 { const k = s.scale * e.k, q = turned(pt(s.ox + e.c.x * s.scale, s.oy - e.c.y * s.scale), tw); return { scale: k, ox: q.x - e.vc.x * k, oy: q.y + e.vc.y * k, tw }; }
  /** Theo tab và khung nhìn của bản vẽ. Trả về true khi tab này được mở lần đầu, cần thu phóng cho vừa. */
  sync(doc: Doc): boolean {
    const e = doc.port;
    let first = false;
    if (doc.tab !== this.tab) {
      this.tabs.set(this.tab, { ...(this.paper ?? this.map), x: this.x, y: this.y }); this.tab = doc.tab; this.port = undefined; this.paper = null; this.past = [];
      const m = this.tabs.get(doc.tab);
      if (m) this.map = nudge(m, m.x - this.x, m.y - this.y); else { first = true; this.tw = 0; }
      if (first && doc.layout) this.fit(sheetOf(doc.layout), 0.94);
    }
    if (e !== this.port) {
      if (e?.id !== this.port?.id) this.past = [];
      if (e) { this.paper ??= this.map; this.map = this.inside(e); } else { this.map = this.paper!; this.paper = null; }
      this.port = e;
    }
    return first;
  }
  /** Thu phóng, kéo. Trong khung nhìn chưa khóa thì đổi hình trong khung; đã khóa thì cả tờ giấy di chuyển theo. */
  nav(doc: Doc, f: (region?: Box) => void) {
    const e = this.port, p = this.paper;
    if (!e || !p) return f();
    if (!e.lock) {
      const s = this.sheet, b = vpBox(e), a = s.toS(pt(b.x0, b.y1)), z = s.toS(pt(b.x1, b.y0));
      f({ x0: a.x, y0: a.y, x1: z.x, y1: z.y });
      const k = this.scale / p.scale, { tw: _, ...g } = e;
      doc.look(e.id, { ...g, k, vc: this.toW(pt(p.ox + e.c.x * p.scale, p.oy - e.c.y * p.scale)), ...(this.tw && { tw: this.tw }) }); this.port = doc.port;
    } else { f(); const s = this.scale / e.k, q = this.toS(e.vc); this.paper = { scale: s, ox: q.x - e.c.x * s, oy: q.y + e.c.y * s }; }
  }
  /** Khung nhìn chưa khóa đang làm việc, và vị trí tờ giấy: để dời ảnh cũ cho đúng phần khi kéo. */
  get spot() { return { sheet: this.paper ?? this.map, port: this.port, map: this.map }; }
  /** x, y: góc trên bên trái của khung vẽ trong cửa sổ. Khung vẽ đổi cỡ thì hình vẫn đứng yên trên màn hình. */
  resize(w: number, h: number, keep: boolean, x = 0, y = 0) { const dx = this.x - x, dy = this.y - y; if (keep) { this.shift(pt(dx, dy)); if (this.paper) this.paper = { ...this.paper, ox: this.paper.ox + dx, oy: this.paper.oy + dy }; } this.w = w; this.h = h; this.x = x; this.y = y; }
  /** Chỗ đang nhìn, không phụ thuộc cỡ và vị trí khung vẽ. */
  get cam(): Cam { return { c: this.toW(pt(this.w / 2, this.h / 2)), h: this.h / this.scale, k: this.w / this.h, ...(this.tw && { tw: this.tw }) }; }
  /** Nhìn vào chỗ c, thấy trọn phần c đã thấy. */
  look(c: Cam, r: Box = { x0: 0, y0: 0, x1: this.w, y1: this.h }) { this.scale = Math.min(1e7, Math.max(1e-7, Math.min((r.y1 - r.y0) / c.h, (r.x1 - r.x0) / (c.h * c.k)))); this.tw = c.tw ?? 0; this.pin(c.c, pt((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2)); }
  /** Các lần nhìn trước, để mỗi ô của tab Model giữ riêng. */
  get trail() { return this.past; }
  set trail(p: number[][]) { this.past = p; }
  /** Về tab Model của một bản vẽ mới. */
  blank() { this.tab = 0; this.port = undefined; this.paper = null; this.tabs = new Map(); this.past = []; this.tw = 0; }
  get box(): Box { if (this.lim) return this.lim; if (this.tw) return boxOf([pt(0, 0), pt(this.w, 0), pt(0, this.h), pt(this.w, this.h)].map(this.toW)); const a = this.toW(pt(0, this.h)), b = this.toW(pt(this.w, 0)); return { x0: a.x, y0: a.y, x1: b.x, y1: b.y }; }
  /** Trạng thái khung nhìn của một bản vẽ, kèm vị trí khung vẽ lúc rời đi để bù khi khung đổi chỗ. */
  save() { return { ...this.map, x: this.x, y: this.y, past: this.past, tab: this.tab, port: this.port, paper: this.paper, tabs: this.tabs }; }
  restore(s: ReturnType<View['save']>) { const dx = s.x - this.x, dy = s.y - this.y; this.map = nudge(s, dx, dy); this.past = s.past; this.tab = s.tab; this.port = s.port; this.tabs = s.tabs; this.paper = s.paper && { ...s.paper, ox: s.paper.ox + dx, oy: s.paper.oy + dy }; }
  remember() { this.past.push([this.scale, this.ox, this.oy, this.tw]); if (this.past.length > 50) this.past.shift(); }
  previous() { const p = this.past.pop(); if (p) { [this.scale, this.ox, this.oy] = p; this.tw = p[3] ?? 0; } }
  zoom(at: Pt, k: number) {
    const s = Math.min(1e7, Math.max(1e-7, this.scale * k)), w = this.toW(at);
    this.scale = s; this.pin(w, at);
  }
  /** region: vùng trên màn hình cần lấp đầy, mặc định là cả khung vẽ. */
  fit(b: Box, margin = 0.9, region: Box = { x0: 0, y0: 0, x1: this.w, y1: this.h }) {
    this.remember();
    const c = pt((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2), v = this.tw ? boxOf([pt(b.x0, b.y0), pt(b.x1, b.y0), pt(b.x0, b.y1), pt(b.x1, b.y1)].map(p => turned(p, this.tw))) : b, bw = v.x1 - v.x0, bh = v.y1 - v.y0;
    const s = Math.min(bw > 0 ? (region.x1 - region.x0) / bw : Infinity, bh > 0 ? (region.y1 - region.y0) / bh : Infinity) * margin;
    this.scale = Number.isFinite(s) ? Math.min(1e7, Math.max(1e-7, s)) : this.scale;
    this.pin(c, pt((region.x0 + region.x1) / 2, (region.y0 + region.y1) / 2));
  }
  /** Phóng to khung có hai góc a, b chỉ trên màn hình. */
  frame(a: Pt, b: Pt, region?: Box) {
    if (!this.tw) return this.fit(boxOf([a, b]), 1, region);
    this.remember(); const p = turned(a, this.tw), q = turned(b, this.tw), r = region ?? { x0: 0, y0: 0, x1: this.w, y1: this.h }, w = Math.abs(p.x - q.x), t = Math.abs(p.y - q.y), k = Math.min(w > 0 ? (r.x1 - r.x0) / w : Infinity, t > 0 ? (r.y1 - r.y0) / t : Infinity);
    if (Number.isFinite(k)) this.scale = Math.min(1e7, Math.max(1e-7, k)); this.pin(pt((a.x + b.x) / 2, (a.y + b.y) / 2), pt((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2));
  }
  /** Bước lưới 1-2-5 sao cho các đường cách nhau ít nhất 14 px. */
  get grid() { const raw = 14 / this.scale, e = 10 ** Math.floor(Math.log10(raw)), m = raw / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e; }

  trace(c: CanvasRenderingContext2D, p: Prim, move = true) {
    const S = this.scale;
    if (p.k === 's') { const a = this.raw(p.a), b = this.raw(p.b); if (move) c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); return; }
    if (p.k === 'b') {
      const q = p.c.map(this.raw);
      if (move) c.moveTo(q[0].x, q[0].y);
      if (q.length === 4 && !p.w) c.bezierCurveTo(q[1].x, q[1].y, q[2].x, q[2].y, q[3].x, q[3].y);
      else for (let i = 1; i <= 48; i++) { const s = this.raw(primAt(p, i / 48)); c.lineTo(s.x, s.y); }
      return;
    }
    const o = this.raw(p.c), end = p.a0 + p.sw;
    if (p.k === 'a') {
      if (move) c.moveTo(o.x + p.r * S * Math.cos(p.a0), o.y - p.r * S * Math.sin(p.a0));
      c.arc(o.x, o.y, p.r * S, -p.a0, -end, p.sw > 0);
    } else {
      const r = -ang(p.mj), rx = len(p.mj) * S, ry = rx * p.ratio;
      const x = rx * Math.cos(p.a0), y = -ry * Math.sin(p.a0);
      if (move) c.moveTo(o.x + x * Math.cos(r) - y * Math.sin(r), o.y + x * Math.sin(r) + y * Math.cos(r));
      c.ellipse(o.x, o.y, rx, ry, r, -p.a0, -end, p.sw > 0);
    }
  }
  path(c: CanvasRenderingContext2D, e: Shape) {
    if (e.type === 'point') { const s = this.raw(e.p); c.moveTo(s.x - 4, s.y); c.lineTo(s.x + 4, s.y); c.moveTo(s.x, s.y - 4); c.lineTo(s.x, s.y + 4); return; }
    if (e.type === 'xline') { // cắt theo khung nhìn, canvas không vẽ được nét quá dài
      const s = prims(e)[0] as { a: Pt; b: Pt }, m = 20 / this.scale, v = this.box, r = clipSeg(s.a, s.b, { x0: v.x0 - m, y0: v.y0 - m, x1: v.x1 + m, y1: v.y1 + m });
      if (r) this.trace(c, { k: 's', a: r[0], b: r[1] });
      return;
    }
    prims(e).forEach((p, i) => this.trace(c, p, !i));
    if ((e.type === 'poly' || e.type === 'spline') && e.closed) c.closePath();
  }
  /** tone: màu của đoạn chữ có màu riêng; không có thì vẽ cả khối bằng màu đang đặt. */
  text(c: CanvasRenderingContext2D, t: TextS, tone?: (x: Color) => string) {
    const s = this.raw(t.p), px = t.h * this.scale;
    if (px < 1.5) { // chữ quá nhỏ: vẽ vạch thay thế
      const b = textBox(t);
      c.save(); c.translate(s.x, s.y); c.rotate(-t.rot); c.globalAlpha = 0.5; c.fillRect(b.x0 * this.scale, -b.y1 * this.scale, (b.x1 - b.x0) * this.scale, Math.max(0.5, (b.y1 - b.y0) * this.scale)); c.restore();
      return;
    }
    c.save(); c.translate(s.x, s.y); c.rotate(-t.rot);
    const k = this.scale, y1 = textBox(t).y1, own = c.fillStyle; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.setLineDash([]);
    for (const l of layout(t)) for (const r of l.runs) {
      const x = (l.x + r.x) * k, y = (l.y - y1) * k, z = r.h * k, lean = Math.tan((r.ob * Math.PI) / 180), word = setText(r.s, r.look); c.fillStyle = tone && r.color !== undefined ? tone(r.color) : own;
      if (word.pen) { c.strokeStyle = c.fillStyle; c.beginPath(); }
      for (const b of word.bits) {
        const bx = x + b.x * z * r.wf;
        if (b.g) for (const v of b.g.lines) { c.moveTo(bx + (v[0] * r.wf + v[1] * lean) * z, y - v[1] * z); for (let i = 2; i < v.length; i += 2) c.lineTo(bx + (v[i] * r.wf + v[i + 1] * lean) * z, y - v[i + 1] * z); }
        else if (b.s!.trim()) { c.save(); c.translate(bx, y); c.transform(r.wf * b.face.sx, 0, -lean, 1, 0, 0); c.font = cssFont(b.face, z / metrics.capOf(b.face)); c.fillText(b.s!, 0, 0); c.restore(); }
      }
      if (word.pen) c.stroke();
      for (const at of bars(r)) c.fillRect(x, y - at * z, r.w * k, Math.max(0.5, z * 0.06));
    }
    c.restore();
  }
  /** Nền và khung của MTEXT. */
  private mask(c: CanvasRenderingContext2D, t: TextS, tone: (x: Color) => string) {
    const { on, c: col } = t.bg!, own = c.fillStyle; c.beginPath(); this.path(c, { type: 'wipe', v: textBack(t)! }); c.closePath();
    if (on & 3) { c.fillStyle = on & 2 ? this.theme.bg : tone(col ?? 7); c.fill(); c.fillStyle = own; }
    if (on & 16) c.stroke();
  }
  /** Nền xám dưới phần chữ do trường f sinh ra. */
  private back(c: CanvasRenderingContext2D, t: TextS, f: Fld | undefined) {
    if (!f || t.h * this.scale < 1.5) return;
    const s = this.raw(t.p), k = this.scale, own = c.fillStyle;
    c.save(); c.translate(s.x, s.y); c.rotate(-t.rot); c.fillStyle = this.theme.light ? '#d3d6d9' : blend(this.theme.bg, '#9aa3ab', 0.34);
    for (const m of fldMarks(t, f)) c.fillRect(m.x0 * k, -m.y1 * k, (m.x1 - m.x0) * k, (m.y1 - m.y0) * k);
    c.restore(); c.fillStyle = own;
  }
  /** part: màu ghi trong chữ gõ. tone: màu của từng phần theo mã trong kiểu kích thước; không có thì vẽ một màu đang đặt. */
  dim(c: CanvasRenderingContext2D, g: DimGeo, tone?: (n: number) => string, part?: (x: Color) => string) {
    const ink = (i: number) => { if (tone) c.strokeStyle = c.fillStyle = tone(g.clr[i]); }, segs = (v: [Pt, Pt][]) => { for (const [a, b] of v) this.trace(c, { k: 's', a, b }); };
    if (g.ne) { ink(1); c.beginPath(); segs(g.segs.slice(0, g.ne)); c.stroke(); }
    ink(0); c.beginPath(); segs(g.segs.slice(g.ne)); segs(g.deco); for (const a of g.arcs) this.trace(c, a); c.stroke();
    c.beginPath(); for (const t of g.tris) { t.forEach((p, i) => { const s = this.raw(p); if (i) c.lineTo(s.x, s.y); else c.moveTo(s.x, s.y); }); c.closePath(); } c.fill();
    ink(2); this.text(c, g.text, part); for (const t of g.more) this.text(c, t);
  }
  private loops(c: CanvasRenderingContext2D, e: HatchS) { for (const v of filled(e)) this.path(c, { type: 'poly', closed: true, v }); }
  /** tone: màu của vùng chuyển màu sau khi làm mờ layer khóa. */
  hatch(c: CanvasRenderingContext2D, e: HatchS, tone = (x: Color) => cssColor(x)) {
    if (e.grad) {
      const g = gradFill({ ...e, grad: e.grad }), a = this.raw(g.a), b = this.raw(g.b), own = c.fillStyle, r = Math.hypot(b.x - a.x, b.y - a.y), f = g.round ? c.createRadialGradient(a.x, a.y, 0, a.x, a.y, r) : c.createLinearGradient(a.x, a.y, b.x, b.y);
      for (const [t, x] of g.stops) f.addColorStop(t, tone(x));
      c.fillStyle = f; c.beginPath(); this.loops(c, e); c.fill('evenodd'); c.fillStyle = own; return;
    }
    const solid = e.pattern === 'SOLID', segs = solid || spacing(e) * this.scale < 2.5 ? null : hatchSegs(e);
    if (!segs) { c.beginPath(); this.loops(c, e); if (!solid) c.globalAlpha = 0.3; c.fill('evenodd'); c.globalAlpha = 1; return; }
    c.beginPath(); for (const [a, b] of segs) this.trace(c, { k: 's', a, b }); c.stroke();
  }
  /** Vẽ một hình với nét/màu đang đặt sẵn trên c. */
  shape(c: CanvasRenderingContext2D, e: Shape) {
    if (e.type === 'text') this.text(c, e.tag ? { ...e, s: e.tag } : e);
    else if (e.type === 'hatch') { c.beginPath(); this.loops(c, e); c.stroke(); }
    else if (e.type === 'leader') for (const k of leadParts(e)) this.shape(c, k);
    else if (e.type === 'insert') for (const k of expand(e)) this.shape(c, k);
    else if (e.type === 'dim') this.dim(c, dimGeo(e));
    else { c.beginPath(); this.path(c, e); if (isWide(e) && maxWidth(e) * this.scale > 2) this.rings(c, e); c.stroke(); }
  }
  private rings(c: CanvasRenderingContext2D, e: PolyS) { for (const r of bands(e)) { r.forEach((p, i) => { const s = this.raw(p); if (i) c.lineTo(s.x, s.y); else c.moveTo(s.x, s.y); }); c.closePath(); } }
  /** Đa tuyến có bề rộng: bề rộng đều thì tô bằng nét to (giữ được kiểu nét đứt), thay đổi thì tô từng cạnh. */
  private wide(c: CanvasRenderingContext2D, e: PolyS) {
    const w = evenWidth(e), lw = c.lineWidth;
    if (w) { c.lineWidth = w * this.scale; c.lineJoin = 'miter'; c.miterLimit = 4.1; c.beginPath(); this.path(c, e); c.stroke(); c.lineJoin = 'round'; c.lineWidth = lw; return; }
    c.beginPath(); for (const p of thin(e)) this.trace(c, p); c.stroke();
    c.setLineDash([]); c.lineWidth = 1; c.beginPath(); this.rings(c, e); c.fill(); c.stroke();
  }
  /** k: số điểm ảnh của một đơn vị mẫu nét. */
  private dash(pat: number[] | undefined, k: number): number[] {
    if (!pat?.length) return [];
    const d = pat.map(v => Math.abs(v) * k), total = d.reduce((a, b) => a + b, 0);
    return total < 5 ? [] : d.map((v, i) => (pat[i] === 0 ? 1.2 : v));
  }

  /** Ảnh nằm dưới mọi thứ chạm vào nó: vẽ trước rồi để card đồ họa vẽ nét lên trên, khỏi phải vẽ lại phần đè lên. */
  private flats(doc: Doc, k0: number): Set<Entity> {
    let m = under.get(doc); if (!m || m.v !== doc.version) under.set(doc, (m = { v: doc.version, by: new Map() }));
    let s = m.by.get(k0); if (s) return s; m.by.set(k0, (s = new Set()));
    const es = doc.slots(k0), at: number[] = []; es.forEach((e, i) => { if (e?.type === 'image') at.push(i); });
    for (const i of at) { const b = bbox(es[i]!); let ok = true; for (let j = 0; j < i && ok; j++) { const o = es[j]; if (o && !s.has(o) && overlap(bbox(o), b)) ok = false; } if (ok) s.add(es[i]!); }
    return s;
  }
  /** Phần hình của ảnh; chưa có thì ghi tên file vào giữa khung. */
  private image(c: CanvasRenderingContext2D, e: ImageS) {
    if (e.off) return; const f = imgFrame(e).map(this.raw), p = picture(e.def);
    c.save(); c.setLineDash([]); c.beginPath(); f.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); c.closePath();
    if (p?.bmp) {
      const S = this.scale, o = this.raw(add(e.o, e.v)); c.clip(); if (e.fade) c.globalAlpha = 1 - e.fade / 100; const fl = imgFilter(e); if (fl) c.filter = fl;
      c.imageSmoothingQuality = 'medium'; c.transform(e.u.x * S, -e.u.y * S, -e.v.x * S, e.v.y * S, o.x, o.y); c.drawImage(p.bmp, 0, 0, 1, 1);
    } else {
      const x = f.map(q => q.x), y = f.map(q => q.y), w = Math.max(...x) - Math.min(...x); c.globalAlpha = 0.12; c.fillStyle = this.theme.light ? '#000' : '#fff'; c.fill(); c.globalAlpha = 0.8; c.clip();
      const t = baseOf(e.def.path), px = Math.min(14, (w / Math.max(8, t.length)) * 1.5); if (px >= 5) { c.font = `${px}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, (Math.max(...x) + Math.min(...x)) / 2, (Math.max(...y) + Math.min(...y)) / 2); }
    }
    c.restore();
  }
  /** Trả về số đối tượng đã vẽ. */
  render(c: CanvasRenderingContext2D, doc: Doc, o: { grid: boolean; lw: boolean; bare?: boolean }): number {
    const l = doc.layout;
    if (!l && this.tw) {
      if (!o.bare) { c.setLineDash([]); c.globalAlpha = 1; c.fillStyle = this.theme.bg; c.fillRect(0, 0, this.w, this.h); }
      let n = 0; this.tilt(c, () => { if (!o.bare && o.grid) this.drawGrid(c); n = this.space(c, doc, { ...o, bare: true }, 0, doc.ltscale * this.scale); }); return n;
    }
    if (!l) return this.space(c, doc, o, 0, doc.ltscale * this.scale);
    if (this.paper) return this.sheet.render(c, doc, o);
    const b = sheetOf(l), a = this.raw(pt(b.x0, b.y1)), z = this.raw(pt(b.x1, b.y0)), es = doc.viewports(l.id);
    c.setLineDash([]); c.globalAlpha = 1; c.fillStyle = DESK; c.fillRect(0, 0, this.w, this.h);
    c.fillStyle = '#0004'; c.fillRect(a.x + 5, a.y + 5, z.x - a.x, z.y - a.y); c.fillStyle = '#ffffff'; c.fillRect(a.x, a.y, z.x - a.x, z.y - a.y);
    let n = 0;
    const at = this.box;
    for (const e of es) {
      if (e.off || !overlap(vpBox(e), at)) continue;
      const v = this.using(this.inside(e, this.map, 0)), m = this.raw(e.c), sees = vpSees(e), s = v.box;
      // Hình không xoay thì chỉ cần phần vừa nằm trong khung vừa nằm trên màn hình
      v.lim = e.tw ? sees : { x0: Math.max(sees.x0, s.x0), y0: Math.max(sees.y0, s.y0), x1: Math.min(sees.x1, s.x1), y1: Math.min(sees.y1, s.y1) };
      c.save(); c.beginPath(); this.path(c, { type: 'poly', closed: true, v: vpLoop(e) }); c.clip();
      if (e.tw) { c.translate(m.x, m.y); c.rotate(-e.tw); c.translate(-m.x, -m.y); }
      n += v.space(c, doc, { ...o, bare: true }, 0, doc.ltscale * (doc.pslt ? this.scale : v.scale), doc.vis(e.frz));
      c.restore();
    }
    return n + this.space(c, doc, { ...o, bare: true }, l.id, doc.ltscale * this.scale, doc.vis());
  }
  /** Vẽ nét của một cảnh bằng card đồ họa rồi chép vào c, theo đúng vùng cắt và phép xoay đang đặt trên c. */
  private strokes(g: Gpu, c: CanvasRenderingContext2D, s: Scene, pen: (l: Look) => Pen | undefined, over?: Pen, by?: Mat) {
    const t = c.getTransform(), m = new DOMMatrix([t.a, t.b, t.c, t.d, t.e, t.f]).multiplySelf(new DOMMatrix([this.scale, 0, 0, -this.scale, this.ox, this.oy]));
    if (by) m.multiplySelf(new DOMMatrix([by.a, by.b, by.c, by.d, by.e, by.f]));
    g.draw(s, c.canvas.width, c.canvas.height, m, by ? null : this.box, pen, over);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.drawImage(g.canvas, 0, 0); c.restore();
  }
  /** Vẽ một không gian. bare: không tô nền, không lưới; dk: số điểm ảnh của một đơn vị mẫu nét. */
  private space(c: CanvasRenderingContext2D, doc: Doc, o: { grid: boolean; lw: boolean; bare?: boolean }, k0: number, dk: number, on: Vis = doc.vis(k0 ? undefined : doc.port?.frz)): number {
    c.setLineDash([]); c.globalAlpha = 1;
    if (!o.bare) { c.fillStyle = this.theme.bg; c.fillRect(0, 0, this.w, this.h); if (o.grid) this.drawGrid(c); }
    const vb = this.box, layers = new Map(doc.layers.map(l => [l.name, l]));
    const seen = (e: Pick<Look, 'layer' | 'under'>) => partOn(e, on);
    const g = doc.slots(k0).length > HEAVY ? theGpu(View.gpu) : null;
    const pen = (v: number) => (o.lw && v > 0 ? Math.max(1, v * 0.0378) : 1);
    let key = '', open = false;
    const flush = () => { if (open) { c.stroke(); open = false; } };
    c.lineCap = 'butt'; c.lineJoin = 'round';
    let items: Entity[] = [];
    // Đối tượng nhỏ hơn một điểm ảnh chỉ còn là một chấm; mỗi điểm ảnh chấm một lần là đủ
    const rx = this.tw ? Math.floor(vb.x0 * this.scale + this.ox) : 0, ry = this.tw ? Math.floor(this.oy - vb.y1 * this.scale) : 0; // khung vẽ xoay thì phủ cả vùng bao
    const W = Math.ceil(this.tw ? (vb.x1 - vb.x0) * this.scale : this.w) + 12, hit = new Uint8Array(W * (Math.ceil(this.tw ? (vb.y1 - vb.y0) * this.scale : this.h) + 12)), dots = new Map<string, number[]>();
    const ink = (e: Look) => { const css = cssColor(e.color === 0 ? 7 : e.color ?? (layers.get(e.cl ?? e.layer) ?? layers.get(e.layer) ?? doc.layers[0]).color); return this.theme.light ? (css === '#ffffff' ? '#1d2429' : css) : css === '#000000' ? '#5b646c' : css; };
    const look = (lt: string | undefined, tl: string | undefined, l: { ltype: string }) => (lt === 'BYBLOCK' ? 'CONTINUOUS' : lt ?? (layers.get(tl ?? '') ?? l).ltype);
    const faded = (e: Look, css: string) => (View.fade > 0 && (layers.get(e.layer) ?? doc.layers[0]).locked ? blend(css, this.theme.bg, View.fade / 100) : css), tone = (e: Look) => faded(e, ink(e));
    const take = (e: Entity, size: number) => {
      if (e.id === View.editing && e.type === 'text') return;
      if (e.type === 'insert' && size * this.scale >= 1) { for (const k of expand(this.shade ? tabShown(e) : e)) { const b = bbox(k); if (seen(k) && overlap(b, vb, 5 / this.scale)) take(k, Math.max(b.x1 - b.x0, b.y1 - b.y0)); } return; }
      if (e.type === 'leader' && size * this.scale >= 1) { for (const k of leadEnts(e)) { const b = bbox(k); take(k, Math.max(b.x1 - b.x0, b.y1 - b.y0)); } return; }
      if (e.type === 'point' || size * this.scale >= 1) { items.push(e); return; }
      const b = bbox(e), x = Math.floor(b.x0 * this.scale + this.ox), y = Math.floor(this.oy - b.y0 * this.scale), i = (y - ry + 6) * W + x - rx + 6;
      if (x - rx < -6 || x - rx >= W - 6 || !(i >= 0 && i < hit.length) || hit[i]) return;
      hit[i] = 1; const t = tone(e), d = dots.get(t); if (d) d.push(x, y); else dots.set(t, [x, y]);
    };
    let masks: Entity[] = [], n0 = 0;
    if (g) { // card đồ họa vẽ nét; canvas chỉ còn mảng tô (nằm dưới), chữ, kích thước và vài loại lẻ (nằm trên)
      let all = scenes.get(doc); if (!all) scenes.set(doc, (all = new Map()));
      let s = all.get(k0); if (!s) all.set(k0, (s = newScene()));
      g.sync(s, doc.slots(k0), doc.version);
      const near = s.rest.filter(e => seen(e) && overlap(bbox(e), vb, 5 / this.scale)), kr = Math.hypot(c.getTransform().a, c.getTransform().b);
      const flats = this.flats(doc, k0);
      for (const e of near) if (flats.has(e)) { this.image(c, e as ImageS); n0++; }
      masks = near.filter(e => (e.type === 'wipe' || (e.type === 'image' && !flats.has(e)) || (e.type === 'text' && !e.tag && (e.bg?.on ?? 0) & 3)) && Math.max(bbox(e).x1 - bbox(e).x0, bbox(e).y1 - bbox(e).y0) * this.scale >= 1);
      for (const e of near) if (e.type === 'hatch') { const b = bbox(e), size = Math.max(b.x1 - b.x0, b.y1 - b.y0); if (size * this.scale < 1) take(e, size); else if (e.pattern === 'SOLID' || spacing(e) * this.scale < 2.5 || !hatchSegs(e)) { c.fillStyle = tone(e); this.hatch(c, e, x => faded(e, cssColor(x))); } }
      this.strokes(g, c, s, l => {
        if (!seen(l) || (l.wipe && !(l.wipe === 'image' ? doc.imageFrame : doc.wipeFrame)) || (l.gap && l.gap * this.scale < 2.5)) return undefined;
        const y = layers.get(l.layer) ?? doc.layers[0], lt = l.gap ? 'CONTINUOUS' : look(l.ltype, l.tl, y);
        return { rgb: rgb(tone(l)), w: pen(ownLw(l) ?? (layers.get(l.wl ?? '') ?? y).lw) * kr, dash: this.dash(doc.ltypes[lt], dk * (l.lts ?? 1)).map(v => v * kr) };
      });
      for (const e of near) if (e.type !== 'hatch' && e.type !== 'wipe' && e.type !== 'image') { const b = bbox(e); take(e, Math.max(b.x1 - b.x0, b.y1 - b.y0)); }
    } else doc.scan(vb, 5 / this.scale, take, k0, on);
    for (const [t, d] of dots) { c.fillStyle = t; for (let i = 0; i < d.length; i += 2) c.fillRect(d[i], d[i + 1], 1, 1); }
    const paint = (es: Entity[]) => { for (const e of es) {
      const l = layers.get(e.layer) ?? doc.layers[0];
      const lt = look(e.ltype, e.tl, l), col = e.color === 0 ? 7 : e.color ?? (e.cl === undefined ? l : layers.get(e.cl) ?? l).color, lw = pen(ownLw(e) ?? (layers.get(e.wl ?? '') ?? l).lw), k = `${col}|${lt}|${lw}|${e.lts ?? 1}|${l.locked}`;
      if (k !== key) {
        flush(); key = k;
        c.strokeStyle = c.fillStyle = tone(e);
        c.lineWidth = lw; c.setLineDash(this.dash(doc.ltypes[lt], dk * (e.lts ?? 1)));
      }
      if (e.type === 'text') { flush(); if (e.bg && !e.tag) { c.setLineDash([]); key = ''; this.mask(c, e, x => tone({ ...e, color: x })); } if (this.shade && !e.tag) this.back(c, e, fldOf(e)); this.text(c, e.tag ? { ...e, s: e.tag } : e, x => tone({ ...e, color: x })); }
      else if (e.type === 'hatch') { flush(); c.setLineDash([]); this.hatch(c, e, x => faded(e, cssColor(x))); key = ''; }
      else if (e.type === 'wipe') { flush(); c.beginPath(); this.path(c, e); c.closePath(); const s = c.fillStyle; c.fillStyle = this.theme.bg; c.fill(); c.fillStyle = s; if (doc.wipeFrame) c.stroke(); }
      else if (e.type === 'image') { flush(); const s = c.fillStyle; this.image(c, e); c.fillStyle = s; if (doc.imageFrame) { c.beginPath(); this.path(c, e); c.closePath(); c.stroke(); } }
      else if (e.type === 'dim') { flush(); c.setLineDash([]); { let g = dimGeo(e); if (e.id === View.editing) g = { ...g, text: { ...g.text, s: '' } }; else if (this.shade) this.back(c, g.text, fldOf(dimTxt(e))); this.dim(c, g, g.clr.some(x => x) ? x => tone({ ...e, color: x === 256 ? undefined : x || e.color }) : undefined, x => tone({ ...e, color: x })); } key = ''; }
      else {
        if (!open) { c.beginPath(); open = true; }
        if (isWide(e) && maxWidth(e) * this.scale > lw) { flush(); this.wide(c, e); key = ''; }
        else this.path(c, e);
      }
    } flush(); };
    paint(items); let n = items.length + n0;
    // Card đồ họa vẽ mọi nét cùng lúc nên chưa che được gì: với mỗi vùng che, tô nền rồi vẽ lại phần nằm trên nó
    for (const w of masks) {
      const b = bbox(w); items = [];
      doc.scan(b, 0, take, k0, on);
      const i = items.indexOf(w); if (i < 0) continue;
      c.save(); c.setLineDash([]); c.beginPath(); this.path(c, w.type === 'text' ? { type: 'wipe', v: textBack(w)! } : w); c.closePath(); c.clip(); key = ''; paint(items.slice(i)); c.restore(); key = ''; n += items.length - i;
    }
    return n;
  }
  private drawGrid(c: CanvasRenderingContext2D) {
    const u = this.axes, g = this.grid, own = !isWorld(u), b = own ? boxOf([pt(0, 0), pt(this.w, 0), pt(0, this.h), pt(this.w, this.h)].map(q => toUcs(u, this.toW(q)))) : this.box;
    const all = own || this.tw, l = all ? b.x0 * this.scale + this.ox : 0, t = all ? this.oy - b.y1 * this.scale : 0, R = all ? b.x1 * this.scale + this.ox : this.w, B = all ? this.oy - b.y0 * this.scale : this.h;
    c.save(); if (own) { const s = this.raw(u.o); c.translate(s.x, s.y); c.rotate(-u.a); c.translate(-this.ox, -this.oy); } // lưới theo hệ trục đang dùng
    c.lineWidth = 1;
    for (const major of [false, true]) {
      c.strokeStyle = major ? this.theme.major : this.theme.minor; c.beginPath();
      for (const ax of ['x', 'y'] as const) {
        const [lo, hi] = ax === 'x' ? [b.x0, b.x1] : [b.y0, b.y1];
        for (let i = Math.ceil(lo / g); i <= hi / g; i++) {
          if ((i % 10 === 0) !== major || i === 0) continue;
          if (ax === 'x') { const x = Math.round(i * g * this.scale + this.ox) + 0.5; c.moveTo(x, t); c.lineTo(x, B); }
          else { const y = Math.round(this.oy - i * g * this.scale) + 0.5; c.moveTo(l, y); c.lineTo(R, y); }
        }
      }
      c.stroke();
    }
    const o = pt(Math.round(this.ox) + 0.5, Math.round(this.oy) + 0.5);
    c.strokeStyle = this.theme.ax; c.beginPath(); c.moveTo(l, o.y); c.lineTo(R, o.y); c.stroke();
    c.strokeStyle = this.theme.ay; c.beginPath(); c.moveTo(o.x, t); c.lineTo(o.x, B); c.stroke();
    c.restore();
  }
  /** Nét đứt của một đối tượng trên màn hình, để phần phủ màu không biến nét đứt thành nét liền. */
  private dashFor(doc: Doc): (e: Partial<Look>) => number[] {
    const layers = new Map(doc.layers.map(l => [l.name, l])), k = doc.ltscale * (doc.port && doc.pslt ? this.sheet.scale : this.scale);
    return e => { const n = e.ltype === 'BYBLOCK' ? '' : e.ltype ?? layers.get(e.tl ?? e.layer ?? '')?.ltype ?? ''; return this.dash(doc.ltypes[n], k * (e.lts ?? 1)); };
  }
  /** Phủ màu các đối tượng (đang chọn, xem trước...). doc: bản vẽ chứa chúng, để giữ kiểu nét. */
  highlight(c: CanvasRenderingContext2D, es: readonly (Entity | Shape | Ghost)[], color: string, width: number, dash: number[] = [], doc?: Doc) { this.tilt(c, () => this.glow(c, es, color, width, dash, doc)); }
  private glow(c: CanvasRenderingContext2D, es: readonly (Entity | Shape | Ghost)[], color: string, width: number, dash: number[], doc?: Doc) {
    c.strokeStyle = c.fillStyle = color; c.lineWidth = width;
    const g = es.length > 400 || es.some(e => e.type === 'ghost') ? theGpu(View.gpu) : null;
    if (g && es.length > 400) { this.crowd(g, c, es as Entity[], color, width, doc); return; }
    if (doc) es = es.map(e => (e.type === 'insert' && 'id' in e ? doc.face(e) : e)); // hình ẩn trong khối thì không tô sáng
    const of = doc && this.dashFor(doc), put = (e: Entity | Shape) => {
      const d = of && e.type !== 'text' && e.type !== 'hatch' && e.type !== 'dim' ? of(e as Partial<Look>) : dash; c.setLineDash(d);
      if (e.type === 'insert' && of && !e.def.tab) for (const x of expand(e as Entity & InsertS)) { c.setLineDash(x.type === 'text' || x.type === 'hatch' || x.type === 'dim' ? [] : of(x)); this.shape(c, x); } else this.shape(c, e);
    };
    for (const e of es) {
      if (e.type === 'ghost') { if (g) this.crowd(g, c, e.es, color, width, doc, e.m); else for (const k of e.es.slice(0, 400)) this.shape(c, transform(k as Shape, e.m)); continue; }
      if (!overlap(bbox(e), this.box, 5 / this.scale)) continue; put(e);
    }
    c.setLineDash([]);
  }
  /** Phủ màu rất nhiều đối tượng: nét do card đồ họa vẽ, chữ và mảng tô vẽ bằng canvas như thường. by: phép biến đổi của hình xem trước. */
  private crowd(g: Gpu, c: CanvasRenderingContext2D, es: Entity[], color: string, width: number, doc?: Doc, by?: Mat) {
    const s = markScene(g, es, doc), kr = Math.hypot(c.getTransform().a, c.getTransform().b), over: Pen = { rgb: rgb(color), w: width * kr, dash: [] }, of = doc && this.dashFor(doc), v = by ? undefined : doc?.vis(doc.space ? undefined : doc.port?.frz);
    this.strokes(g, c, s, l => ((l.gap && l.gap * this.scale < 2.5) || (v && !partOn(l, v)) ? undefined : of && !l.gap ? { ...over, dash: of(l).map(v => v * kr) } : over), of ? undefined : over, by);
    const at = this.box, m = 1 / this.scale; let n = 0;
    c.setLineDash([]);
    for (const e of s.rest) {
      if (v && !partOn(e, v)) continue;
      const k = by ? undefined : bbox(e);
      if (k && (!overlap(k, at, 5 * m) || (k.x1 - k.x0 < m && k.y1 - k.y0 < m))) continue;
      if (by && ++n > 400) break;
      this.shape(c, by ? transform(e as Shape, by) : e);
    }
  }
}
