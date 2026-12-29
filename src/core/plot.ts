/** Dàn trang in: chuyển bản vẽ thành SVG theo milimét trên giấy. */
import { Box, Pt, Prim, add, ang, len, clipSeg, overlap, primAt, pt } from './geom';
import { PolyS, Entity, LINE_GAP, Shape, metrics, TextS, bbox, dimGeo, flat, prims, textBox } from './entities';
import { bands, evenWidth, isWide, thin } from './width';
import { Doc, isOn, printable } from './doc';
import { faceOf } from './style';
import { imgFilter, imgFrame, pictures } from './image';
import { hatchSegs } from './hatch';
import { boundsOf } from './ops';
import { cssColor } from './color';
import { SCALES, scaleText } from './scale';
import { Layout, PAPERS, vpLoop, vpSees } from './vport';

export { PAPERS, SCALES, scaleText };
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

/** Số thứ tự vùng cắt ảnh, để không trùng tên trong trang in. */
let clips = 0;
interface Fit { ox: number; oy: number; k: number }
/** Bộ vẽ một không gian ra SVG. dk: mm trên giấy của một đơn vị mẫu nét; frz: layer ẩn riêng trong khung nhìn. */
function pen(doc: Doc, mono: boolean, { ox, oy, k }: Fit, seen: Box, dk: number, frz?: string[]) {
  const T = (p: Pt) => pt(ox + p.x * k, oy - p.y * k), P = (p: Pt) => { const q = T(p); return `${n(q.x)} ${n(q.y)}`; };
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
    const col = mono || css === '#ffffff' ? '#000000' : css, wt = doc.lwOf(e), lw = wt > 0 ? wt / 100 : LW; // trắng thành đen trên giấy
    const pat = (doc.ltypes[doc.ltypeOf(e)] ?? []).map(v => (v === 0 ? lw : Math.abs(v) * dk));
    const dash = pat.reduce((x, y) => x + y, 0) >= 0.8 ? ` stroke-dasharray="${pat.map(n).join(' ')}"` : '';
    const path = (d: string, extra = '') => `<path d="${d}" stroke="${col}" stroke-width="${n(lw)}"${extra}/>`;
    if (e.type === 'text') return text(e.tag ? { ...e, s: e.tag } : e, col);
    if (e.type === 'hatch') {
      const segs = e.pattern === 'SOLID' ? null : hatchSegs(e);
      if (segs) return path(segs.map(([x, y]) => `M${P(x)}L${P(y)}`).join(''));
      const d = e.loops.map(v => prims({ type: 'poly', closed: true, v }).map((p, i) => curve(p, !i)).join('') + 'Z').join('');
      return `<path d="${d}" fill="${col}" fill-rule="evenodd"${e.pattern === 'SOLID' ? '' : ' fill-opacity="0.25"'}/>`;
    }
    if (e.type === 'wipe') { const d = `M${e.v.map(P).join('L')}Z`; return `<path d="${d}" fill="#ffffff"/>` + (doc.wipeFrame === 1 ? path(d, dash) : ''); }
    if (e.type === 'image') {
      const f = `M${imgFrame(e).map(P).join('L')}Z`, src = e.def.file && !e.off && e.def.state === 'ok' ? pictures.href(e.def.file) : undefined, edge = doc.imageFrame === 1 ? path(f, dash) : ''; if (!src) return edge;
      const at = T(add(e.o, e.v)), id = `i${++clips}`, fl = imgFilter(e), m = [e.u.x * k, -e.u.y * k, -e.v.x * k, e.v.y * k, at.x, at.y].map(v => String(Number(v.toFixed(6))));
      return `<clipPath id="${id}"><path d="${f}"/></clipPath><g clip-path="url(#${id})"${e.fade ? ` opacity="${1 - e.fade / 100}"` : ''}><image width="1" height="1" preserveAspectRatio="none" transform="matrix(${m.join(' ')})" href="${src}"${fl ? ` style="filter:${fl}"` : ''}/></g>${edge}`;
    }
    if (e.type === 'point') { const q = T(e.p); return path(`M${n(q.x - 1)} ${n(q.y)}h2M${n(q.x)} ${n(q.y - 1)}v2`); }
    if (e.type === 'dim') {
      const g = dimGeo(e), tint = (c: number) => { const x = !c || mono ? col : cssColor(c === 256 ? l.color : c); return x === '#ffffff' ? '#000000' : x; }, [cd, ce, ct] = g.clr.map(tint), stroke = (d: string, c: string) => (d ? `<path d="${d}" stroke="${c}" stroke-width="${n(lw)}"/>` : ''), segs = (v: [Pt, Pt][]) => v.map(([x, y]) => `M${P(x)}L${P(y)}`).join('');
      return stroke(segs(g.segs.slice(0, g.ne)), ce) + stroke(segs([...g.segs.slice(g.ne), ...g.deco]) + g.arcs.map(a => curve(a, true)).join(''), cd) + (g.tris.length ? `<path d="${g.tris.map(t => `M${t.map(P).join('L')}Z`).join('')}" fill="${cd}"/>` : '') + [g.text, ...g.more].map(t => text(t, ct)).join('');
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
  return (es: Entity[]) => flat(es).filter(e => doc.isVisible(e) && !frz?.includes(e.layer) && printable(doc.layer(e.layer)) && overlap(bbox(e), seen, 1 / k)).map(draw).join('\n');
}
const svgOf = (w: number, h: number, id: string, clip: string, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" fill="none" stroke-linejoin="round" font-family="Arial, 'Liberation Sans', sans-serif" style="white-space:pre"><clipPath id="${id}">${clip}</clipPath><g clip-path="url(#${id})">${body}</g></svg>`;

/** Trang in của một layout: tờ giấy tỷ lệ 1:1, hình trong mỗi khung nhìn theo tỷ lệ của khung. */
export function plotLayout(doc: Doc, l: Layout, mono: boolean): Plot {
  const at: Fit = { ox: -l.o.x * l.u, oy: l.h + l.o.y * l.u, k: l.u }, own = pen(doc, mono, at, { x0: l.o.x, y0: l.o.y, x1: l.o.x + l.w / l.u, y1: l.o.y + l.h / l.u }, doc.ltscale * l.u);
  const parts: string[] = [], es = doc.list(l.id);
  for (const e of es) {
    if (e.type !== 'viewport' || e.off) continue;
    const k = e.k * l.u, cx = at.ox + e.c.x * l.u, cy = at.oy - e.c.y * l.u, sees = vpSees(e), on = new Map(doc.layers.map(x => [x.name, isOn(x) && !e.frz?.includes(x.name)])), kids: Entity[] = [], id = `v${l.id}_${e.id}`;
    doc.scan(sees, 1 / k, x => { kids.push(x); }, 0, on);
    const loop = prims({ type: 'poly', closed: true, v: vpLoop(e) }).flatMap(p => (p.k === 's' ? [p.a] : Array.from({ length: 64 }, (_, i) => primAt(p, i / 64)))).map(p => `${n(at.ox + p.x * l.u)},${n(at.oy - p.y * l.u)}`).join(' ');
    const g = pen(doc, mono, { ox: cx - e.vc.x * k, oy: cy + e.vc.y * k, k }, sees, doc.pslt ? doc.ltscale * l.u : doc.ltscale * k, e.frz)(kids);
    parts.push(`<clipPath id="${id}"><polygon points="${loop}"/></clipPath><g clip-path="url(#${id})">${e.tw ? `<g transform="rotate(${n((-e.tw * 180) / Math.PI)} ${n(cx)} ${n(cy)})">${g}</g>` : g}</g>`);
  }
  const w = Number(l.w.toFixed(2)), h = Number(l.h.toFixed(2));
  return { svg: svgOf(w, h, `p${l.id}`, `<rect width="${w}" height="${h}"/>`, parts.join('\n') + own(es)), w, h, scale: 1, clipped: false };
}

/** Trả về null khi không có gì để in. */
export function plot(doc: Doc, o: PlotOpts): Plot | null {
  const [a, b] = PAPERS[o.paper], w = o.landscape ? b : a, h = o.landscape ? a : b;
  const area = o.window ?? boundsOf(doc.visible());
  if (!area) return null;
  const aw = w - 2 * o.margin, ah = h - 2 * o.margin, bw = area.x1 - area.x0, bh = area.y1 - area.y0;
  const fit = Math.min(bw > 0 ? aw / bw : Infinity, bh > 0 ? ah / bh : Infinity);
  const k = o.scale ?? (Number.isFinite(fit) ? fit : 1);
  const ox = w / 2 - ((area.x0 + area.x1) / 2) * k, oy = h / 2 + ((area.y0 + area.y1) / 2) * k;
  // Vùng in: trong lề, và trong khung chọn nếu có
  const cw = Math.min(aw, o.window ? bw * k : aw), ch = Math.min(ah, o.window ? bh * k : ah);
  const seen: Box = { x0: ((w - cw) / 2 - ox) / k, x1: ((w + cw) / 2 - ox) / k, y0: (oy - (h + ch) / 2) / k, y1: (oy - (h - ch) / 2) / k };

  const body = pen(doc, o.mono, { ox, oy, k }, seen, doc.ltscale * k)(doc.visible());
  const svg = svgOf(w, h, 'area', `<rect x="${n((w - cw) / 2 - 0.5)}" y="${n((h - ch) / 2 - 0.5)}" width="${n(cw + 1)}" height="${n(ch + 1)}"/>`, body);
  return { svg, w, h, scale: k, clipped: bw * k > aw + 0.01 || bh * k > ah + 0.01 };
}
export const plotHtml = (p: Plot | Plot[], title: string) => {
  const ps = Array.isArray(p) ? p : [p];
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>${xml(title)}</title><style>${ps.length > 1 ? ps.map((q, i) => `@page p${i}{size:${q.w}mm ${q.h}mm;margin:0}.p${i}{page:p${i};break-after:page}.p${i}:last-child{break-after:auto}`).join('') : `@page{size:${ps[0].w}mm ${ps[0].h}mm;margin:0}`}html,body{margin:0;background:#fff}svg{display:block}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}</style></head><body>${ps.length > 1 ? ps.map((q, i) => `<div class="p${i}">${q.svg}</div>`).join('') : ps[0].svg}</body></html>`;
};
