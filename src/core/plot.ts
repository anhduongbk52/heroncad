/** Dàn trang in: chuyển bản vẽ thành SVG theo milimét trên giấy. */
import { Box, Pt, Prim, ang, len, clipSeg, overlap, primAt, pt } from './geom';
import { PolyS, Entity, LINE_GAP, Shape, metrics, TextS, bbox, dimGeo, flat, prims, textBox } from './entities';
import { bands, evenWidth, isWide, thin } from './width';
import { Doc, printable } from './doc';
import { faceOf } from './style';
import { hatchSegs } from './hatch';
import { boundsOf } from './ops';
import { cssColor } from './color';

/** Khổ giấy đứng, mm. */
export const PAPERS: Record<string, [number, number]> = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189] };
/** Tỷ lệ chuẩn: mm trên giấy cho mỗi đơn vị bản vẽ (1 đơn vị = 1 mm). */
export const SCALES: [string, number][] = [['10:1', 10], ['5:1', 5], ['2:1', 2], ['1:1', 1], ...[2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].map((n): [string, number] => [`1:${n}`, 1 / n])];
export interface PlotOpts {
  paper: string; landscape: boolean; margin: number;
  /** null = toàn bộ bản vẽ; ngược lại chỉ in phần trong khung. */
  window: Box | null;
  /** null = vừa khổ giấy. */
  scale: number | null;
  mono: boolean;
}
export interface Plot { svg: string; w: number; h: number; scale: number; clipped: boolean }

const LW = 0.25; // bề dày mặc định, mm
const n = (v: number) => String(Number(v.toFixed(4)));
const xml = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');

/** Trả về null khi không có gì để in. */
export function plot(doc: Doc, o: PlotOpts): Plot | null {
  const [a, b] = PAPERS[o.paper], w = o.landscape ? b : a, h = o.landscape ? a : b;
  const area = o.window ?? boundsOf(doc.visible());
  if (!area) return null;
  const aw = w - 2 * o.margin, ah = h - 2 * o.margin, bw = area.x1 - area.x0, bh = area.y1 - area.y0;
  const fit = Math.min(bw > 0 ? aw / bw : Infinity, bh > 0 ? ah / bh : Infinity);
  const k = o.scale ?? (Number.isFinite(fit) ? fit : 1);
  const ox = w / 2 - ((area.x0 + area.x1) / 2) * k, oy = h / 2 + ((area.y0 + area.y1) / 2) * k;
  const T = (p: Pt) => pt(ox + p.x * k, oy - p.y * k), P = (p: Pt) => { const q = T(p); return `${n(q.x)} ${n(q.y)}`; };

  // Vùng in: trong lề, và trong khung chọn nếu có
  const cw = Math.min(aw, o.window ? bw * k : aw), ch = Math.min(ah, o.window ? bh * k : ah);
  const seen: Box = { x0: ((w - cw) / 2 - ox) / k, x1: ((w + cw) / 2 - ox) / k, y0: (oy - (h + ch) / 2) / k, y1: (oy - (h - ch) / 2) / k };

  const curve = (p: Prim, move: boolean): string => {
    let s = move ? `M${P(primAt(p, 0))}` : '';
    if (p.k === 's') return s + `L${P(p.b)}`;
    if (p.k === 'b') return s + (p.w || p.c.length !== 4 ? Array.from({ length: 48 }, (_, i) => `L${P(primAt(p, (i + 1) / 48))}`).join('') : `C${p.c.slice(1).map(P).join(' ')}`);
    // Chia đôi cung lớn để SVG không nhập nhằng giữa hai nửa
    const parts = Math.abs(p.sw) > 3 ? 2 : 1, r = p.k === 'a' ? p.r : len(p.mj), r2 = p.k === 'a' ? r : r * p.ratio, rot = p.k === 'a' ? 0 : (-ang(p.mj) * 180) / Math.PI;
    for (let i = 1; i <= parts; i++) s += `A${n(r * k)} ${n(r2 * k)} ${n(rot)} ${Math.abs(p.sw) / parts > Math.PI ? 1 : 0} ${p.sw > 0 ? 0 : 1} ${P(primAt(p, i / parts))}`;
    return s;
  };
  const text = (t: TextS, col: string) => {
    const top = textBox(t).y1 * k, size = t.h * k, at = T(t.p);
    const fc = faceOf(t), sx = (t.wf ?? 1) * fc.sx, skew = -Math.tan(((t.ob ?? 0) * Math.PI) / 180), flat = sx === 1 && !skew;
    const ls = t.s.split('\n').map((l, i) => { const y = n(-top + size + i * size * LINE_GAP); return `<text ${flat ? `y="${y}"` : `transform="matrix(${sx.toFixed(5)} 0 ${skew.toFixed(5)} 1 0 ${y})"`}>${xml(l)}</text>`; }).join('');
    return `<g transform="translate(${n(at.x)} ${n(at.y)}) rotate(${n((-t.rot * 180) / Math.PI)})" font-family="${fc.css}"${fc.bold ? ' font-weight="bold"' : ''}${fc.italic ? ' font-style="italic"' : ''} font-size="${n(size / metrics.cap(t))}" text-anchor="${['start', 'middle', 'end'][t.ha]}" fill="${col}">${ls}</g>`;
  };
  const layers = new Map(doc.layers.map(l => [l.name, l]));
  const draw = (e: Entity): string => {
    const l = layers.get(e.layer) ?? doc.layers[0], css = cssColor(doc.colorOf(e));
    const col = o.mono || css === '#ffffff' ? '#000000' : css, lw = l.lw > 0 ? l.lw / 100 : LW; // trắng thành đen trên giấy
    const pat = (doc.ltypes[doc.ltypeOf(e)] ?? []).map(v => (v === 0 ? lw : Math.abs(v) * doc.ltscale * k));
    const dash = pat.reduce((x, y) => x + y, 0) >= 0.8 ? ` stroke-dasharray="${pat.map(n).join(' ')}"` : '';
    const path = (d: string, extra = '') => `<path d="${d}" stroke="${col}" stroke-width="${n(lw)}"${extra}/>`;
    if (e.type === 'text') return text(e.tag ? { ...e, s: e.tag } : e, col);
    if (e.type === 'hatch') {
      const segs = e.pattern === 'SOLID' ? null : hatchSegs(e);
      if (segs) return path(segs.map(([x, y]) => `M${P(x)}L${P(y)}`).join(''));
      const d = e.loops.map(v => prims({ type: 'poly', closed: true, v }).map((p, i) => curve(p, !i)).join('') + 'Z').join('');
      return `<path d="${d}" fill="${col}" fill-rule="evenodd"${e.pattern === 'SOLID' ? '' : ' fill-opacity="0.25"'}/>`;
    }
    if (e.type === 'point') { const q = T(e.p); return path(`M${n(q.x - 1)} ${n(q.y)}h2M${n(q.x)} ${n(q.y - 1)}v2`); }
    if (e.type === 'dim') {
      const g = dimGeo(e);
      return path(g.segs.map(([x, y]) => `M${P(x)}L${P(y)}`).join('') + (g.arc ? curve(g.arc, true) : '')) + `<path d="${g.tris.map(t => `M${t.map(P).join('L')}Z`).join('')}" fill="${col}"/>` + text(g.text, col);
    }
    if (e.type === 'xline') { const s = prims(e)[0] as { a: Pt; b: Pt }, c = clipSeg(s.a, s.b, seen); return c ? path(`M${P(c[0])}L${P(c[1])}`, dash) : ''; }
    if (isWide(e)) { // như AutoCAD: đã có bề rộng thì bỏ qua bề dày nét của layer
      const w = evenWidth(e), ring = (r: Pt[]) => `M${r.map(P).join('L')}Z`;
      if (w) return `<path d="${prims(e).map((p, i) => curve(p, !i)).join('')}${e.closed ? 'Z' : ''}" stroke="${col}" stroke-width="${n(Math.max(0.05, w * k))}" stroke-linejoin="miter" stroke-miterlimit="4.1"${dash}/>`;
      const t = thin(e).map(p => curve(p, true)).join('');
      return (t ? path(t, dash) : '') + `<path d="${bands(e).map(ring).join('')}" fill="${col}" stroke="${col}" stroke-width="0.03"/>`;
    }
    return path(prims(e as Shape).map((p, i) => curve(p, !i)).join('') + (((e as Shape).type === 'poly' || e.type === 'spline') && (e as unknown as PolyS).closed ? 'Z' : ''), dash);
  };
  const es = flat(doc.visible()).filter(e => doc.isVisible(e) && printable(doc.layer(e.layer)) && overlap(bbox(e), seen, 1 / k));
  const body = es.map(draw).join('\n');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" fill="none" stroke-linejoin="round" font-family="Arial, 'Liberation Sans', sans-serif" style="white-space:pre"><clipPath id="area"><rect x="${n((w - cw) / 2 - 0.5)}" y="${n((h - ch) / 2 - 0.5)}" width="${n(cw + 1)}" height="${n(ch + 1)}"/></clipPath><g clip-path="url(#area)">${body}</g></svg>`;
  return { svg, w, h, scale: k, clipped: bw * k > aw + 0.01 || bh * k > ah + 0.01 };
}
export const scaleText = (k: number) => { const s = SCALES.find(([, v]) => Math.abs(v / k - 1) < 1e-6); return s ? s[0] : k >= 1 ? `${Number(k.toFixed(2))}:1` : `1:${Number((1 / k).toFixed(2))}`; };
export const plotHtml = (p: Plot, title: string) => `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${xml(title)}</title><style>@page{size:${p.w}mm ${p.h}mm;margin:0}html,body{margin:0;background:#fff}svg{display:block}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}</style></head><body>${p.svg}</body></html>`;
