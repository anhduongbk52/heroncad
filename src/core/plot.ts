/** Dàn trang in: chuyển bản vẽ thành SVG theo milimét trên giấy. */
import { Box, Pt, Prim, add, ang, len, clipSeg, overlap, primAt, pt } from './geom';
import { PolyS, Entity, Shape, metrics, TextS, bbox, dimGeo, flat, prims, textBack, textBox } from './entities';
import { bands, evenWidth, isWide, thin } from './width';
import { Doc, printable } from './doc';
import { faceIn, partOn, topOn } from './blocks';
import { FONTS, type Face } from './style';
import { setText } from './glyphs';
import { bars, layout } from './mtext';
import { imgFilter, imgFrame, pictures } from './image';
import { filled, gradFill, hatchSegs } from './hatch';
import { boundsOf } from './ops';
import { Ink, inkOf, penDash } from './ctb';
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
  /** Bảng CTB hoặc cách tô mực; có thì thay cho mono. */
  ink?: Ink;
  /** Cỡ trang tự đặt, mm; có thì thay cho paper. */
  size?: [number, number];
  /** Màu nền; mặc định là giấy trắng. */
  bg?: string;
}
export interface Plot { svg: string; w: number; h: number; scale: number; clipped: boolean }

const LW = 0.25; // bề dày mặc định, mm
const n = (v: number) => String(Number(v.toFixed(4)));
const xml = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');

/** Số thứ tự vùng cắt ảnh, để không trùng tên trong trang in. */
let clips = 0;
interface Fit { ox: number; oy: number; k: number }
/** Bộ vẽ một không gian ra SVG. dk: mm trên giấy của một đơn vị mẫu nét; frz: layer ẩn riêng trong khung nhìn. */
function pen(doc: Doc, ink: Ink, { ox, oy, k }: Fit, seen: Box, dk: number, frz?: string[], bg = '#ffffff') {
  const light = parseInt(bg.slice(3, 5), 16) > 127, table = typeof ink === 'object';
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
  /** line: thuộc tính nét vẽ của phông SHX. */
  const text = (t: TextS, col: string, line: string) => {
    const top = textBox(t).y1 * k, at = T(t.p), css = (c: Face) => `font-family="${c.css}"${c.bold ? ' font-weight="bold"' : ''}${c.italic ? ' font-style="italic"' : ''}`;
    const body = layout(t).flatMap(l => l.runs.map(r => {
      const x = (l.x + r.x) * k, y = l.y * k - top, z = r.h * k, lean = Math.tan((r.ob * Math.PI) / 180), it = r.color === undefined ? null : inkOf(ink, r.color, light), own = it ? ` fill="${it.col}"` : '', word = setText(r.s, r.look); let d = '', out = '';
      for (const b of word.bits) {
        const bx = x + b.x * z * r.wf;
        if (b.g) for (const v of b.g.lines) for (let i = 0; i < v.length; i += 2) d += `${i ? 'L' : 'M'}${n(bx + (v[i] * r.wf + v[i + 1] * lean) * z)} ${n(y - v[i + 1] * z)}`;
        else if (b.s!.trim()) out += `<text transform="matrix(${(r.wf * b.face.sx).toFixed(5)} 0 ${(-lean).toFixed(5)} 1 ${n(bx)} ${n(y)})" ${css(b.face)} font-size="${n(z / metrics.capOf(b.face))}"${own}>${xml(b.s!)}</text>`;
      }
      if (d) out += `<path d="${d}" stroke="${it?.col ?? col}" fill="none"${line}/>`;
      return out + bars(r).map(b => `<rect x="${n(x)}" y="${n(y - b * z)}" width="${n(r.w * k)}" height="${n(z * 0.06)}"${own}/>`).join('');
    })).join('');
    return `<g transform="translate(${n(at.x)} ${n(at.y)}) rotate(${n((-t.rot * 180) / Math.PI)})" fill="${col}">${body}</g>`;
  };
  const layers = new Map(doc.layers.map(l => [l.name, l]));
  const draw = (e: Entity): string => {
    const l = layers.get(e.layer) ?? doc.layers[0], at = inkOf(ink, doc.colorOf(e), light), col = at.col, wt = doc.lwOf(e), wide = (p = at.pen) => (p?.lw !== undefined ? Math.max(p.lw, 0.05) : wt > 0 ? wt / 100 : wt === 0 ? 0.05 /* nét mảnh nhất */ : LW), lw = wide();
    const ends = (p = at.pen) => (p?.cap ? ` stroke-linecap="${p.cap === 1 ? 'square' : 'round'}"` : '') + (p?.join === undefined ? '' : ` stroke-linejoin="${['miter', 'bevel', 'round', 'round'][p.join]}"`);
    const pat = penDash(at.pen, lw) ?? (doc.ltypes[doc.ltypeOf(e)] ?? []).map(v => (v === 0 ? lw : Math.abs(v) * dk * (e.lts ?? 1) * (table ? ink.lts ?? 1 : 1)));
    const dash = pat.reduce((x, y) => x + y, 0) >= 0.8 ? ` stroke-dasharray="${pat.map(n).join(' ')}"` : '';
    const path = (d: string, extra = '') => `<path d="${d}" stroke="${col}" stroke-width="${n(lw)}"${ends()}${extra}/>`;
    const back = e.type === 'text' && !e.tag ? textBack(e) : null, edge = back && `M${back.map(P).join('L')}Z`, on = e.type === 'text' ? e.bg?.on ?? 0 : 0;
    if (e.type === 'text') return (edge && on & 3 ? `<path d="${edge}" fill="${on & 2 ? bg : inkOf(ink, e.bg!.c ?? 7, light).col}"/>` : '') + (edge && on & 16 ? path(edge) : '') + text(e.tag ? { ...e, s: e.tag } : e, col, ` stroke-width="${n(wide())}"${ends()}`);
    if (e.type === 'hatch') {
      const segs = e.pattern === 'SOLID' ? null : hatchSegs(e);
      if (segs) return path(segs.map(([x, y]) => `M${P(x)}L${P(y)}`).join(''));
      const d = filled(e).map(v => prims({ type: 'poly', closed: true, v }).map((p, i) => curve(p, !i)).join('') + 'Z').join('');
      if (e.grad) {
        const g = gradFill({ ...e, grad: e.grad }), id = `g${++clips}`, a = T(g.a), b = T(g.b), tag = g.round ? 'radialGradient' : 'linearGradient';
        const at = g.round ? `cx="${n(a.x)}" cy="${n(a.y)}" r="${n(Math.hypot(b.x - a.x, b.y - a.y))}"` : `x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}"`;
        return `<${tag} id="${id}" gradientUnits="userSpaceOnUse" ${at}>${g.stops.map(([t, c]) => `<stop offset="${n(t)}" stop-color="${inkOf(ink, c, false).col}"/>`).join('')}</${tag}><path d="${d}" fill="url(#${id})" fill-rule="evenodd"/>`;
      }
      return `<path d="${d}" fill="${col}" fill-rule="evenodd"${e.pattern === 'SOLID' ? '' : ' fill-opacity="0.25"'}/>`;
    }
    if (e.type === 'wipe') { const d = `M${e.v.map(P).join('L')}Z`; return `<path d="${d}" fill="${bg}"/>` + (doc.wipeFrame === 1 ? path(d, dash) : ''); }
    if (e.type === 'image') {
      const f = `M${imgFrame(e).map(P).join('L')}Z`, src = e.def.file && !e.off && e.def.state === 'ok' ? pictures.href(e.def.file) : undefined, edge = doc.imageFrame === 1 ? path(f, dash) : ''; if (!src) return edge;
      const at = T(add(e.o, e.v)), id = `i${++clips}`, fl = imgFilter(e), m = [e.u.x * k, -e.u.y * k, -e.v.x * k, e.v.y * k, at.x, at.y].map(v => String(Number(v.toFixed(6))));
      return `<clipPath id="${id}"><path d="${f}"/></clipPath><g clip-path="url(#${id})"${e.fade ? ` opacity="${1 - e.fade / 100}"` : ''}><image width="1" height="1" preserveAspectRatio="none" transform="matrix(${m.join(' ')})" href="${src}"${fl ? ` style="filter:${fl}"` : ''}/></g>${edge}`;
    }
    if (e.type === 'point') { const q = T(e.p); return path(`M${n(q.x - 1)} ${n(q.y)}h2M${n(q.x)} ${n(q.y - 1)}v2`); }
    if (e.type === 'dim') {
      const g = dimGeo(e), tint = (c: number) => (c ? inkOf(ink, c === 256 ? l.color : c, light) : at), [cd, ce, ct] = g.clr.map(tint), stroke = (d: string, c: typeof at) => (d ? `<path d="${d}" stroke="${c.col}" stroke-width="${n(wide(c.pen))}"${ends(c.pen)}/>` : ''), segs = (v: [Pt, Pt][]) => v.map(([x, y]) => `M${P(x)}L${P(y)}`).join('');
      return stroke(segs(g.segs.slice(0, g.ne)), ce) + stroke(segs([...g.segs.slice(g.ne), ...g.deco]) + g.arcs.map(a => curve(a, true)).join(''), cd) + (g.tris.length ? `<path d="${g.tris.map(t => `M${t.map(P).join('L')}Z`).join('')}" fill="${cd.col}"/>` : '') + [g.text, ...g.more].map(t => text(t, ct.col, ` stroke-width="${n(wide(ct.pen))}"${ends(ct.pen)}`)).join('');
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
  const vis = doc.vis(frz);
  return (es: Entity[]) => flat(es.filter(e => topOn(e, vis) && !doc.hidden.has(e.id)).map(e => faceIn(e, vis))).filter(e => partOn(e, vis) && printable(doc.layer(e.layer)) && overlap(bbox(e), seen, 1 / k)).map(draw).join('\n');
}
/** Phông nạp thêm phải đi kèm trang in vì máy không cài. */
const fontCss = (body: string) => { if (!FONTS.embed.size) return ''; const low = body.toLowerCase(), l = [...FONTS.embed].filter(([k]) => low.includes(`font-family="'${k}'`)).flatMap(([, v]) => v); return l.length ? `<style>${l.join('')}</style>` : ''; };
const svgOf = (w: number, h: number, id: string, clip: string, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" fill="none" stroke-linejoin="round" font-family="Arial, 'Liberation Sans', sans-serif" style="white-space:pre">${fontCss(body)}<clipPath id="${id}">${clip}</clipPath><g clip-path="url(#${id})">${body}</g></svg>`;

/** Hình của không gian giấy sp, cả trong các khung nhìn, đặt lên giấy theo at. */
function layoutBody(doc: Doc, sp: number, at: Fit, area: Box, ink: Ink, bg: string): string {
  const u = at.k, own = pen(doc, ink, at, area, doc.ltscale * u, undefined, bg);
  const parts: string[] = [], es = doc.list(sp);
  for (const e of es) {
    if (e.type !== 'viewport' || e.off) continue;
    const k = e.k * u, cx = at.ox + e.c.x * u, cy = at.oy - e.c.y * u, sees = vpSees(e), on = doc.vis(e.frz), kids: Entity[] = [], id = `v${sp}_${e.id}`;
    doc.scan(sees, 1 / k, x => { kids.push(x); }, 0, on);
    const loop = prims({ type: 'poly', closed: true, v: vpLoop(e) }).flatMap(p => (p.k === 's' ? [p.a] : Array.from({ length: 64 }, (_, i) => primAt(p, i / 64)))).map(p => `${n(at.ox + p.x * u)},${n(at.oy - p.y * u)}`).join(' ');
    const g = pen(doc, ink, { ox: cx - e.vc.x * k, oy: cy + e.vc.y * k, k }, sees, doc.pslt ? doc.ltscale * u : doc.ltscale * k, e.frz, bg)(kids);
    parts.push(`<clipPath id="${id}"><polygon points="${loop}"/></clipPath><g clip-path="url(#${id})">${e.tw ? `<g transform="rotate(${n((-e.tw * 180) / Math.PI)} ${n(cx)} ${n(cy)})">${g}</g>` : g}</g>`);
  }
  return parts.join('\n') + own(es);
}
/** Trang in của một layout: tờ giấy tỷ lệ 1:1, hình trong mỗi khung nhìn theo tỷ lệ của khung. */
export function plotLayout(doc: Doc, l: Layout, ink: Ink, bg = '#ffffff'): Plot {
  const at: Fit = { ox: -l.o.x * l.u, oy: l.h + l.o.y * l.u, k: l.u }, body = layoutBody(doc, l.id, at, { x0: l.o.x, y0: l.o.y, x1: l.o.x + l.w / l.u, y1: l.o.y + l.h / l.u }, ink, bg);
  const w = Number(l.w.toFixed(2)), h = Number(l.h.toFixed(2));
  return { svg: svgOf(w, h, `p${l.id}`, `<rect width="${w}" height="${h}"/>`, body), w, h, scale: 1, clipped: false };
}

/** Trả về null khi không có gì để in. */
export function plot(doc: Doc, o: PlotOpts): Plot | null {
  const [a, b] = PAPERS[o.paper] ?? PAPERS.A4, [w, h] = o.size ?? (o.landscape ? [b, a] : [a, b]);
  const area = o.window ?? boundsOf(doc.visible());
  if (!area) return null;
  const aw = w - 2 * o.margin, ah = h - 2 * o.margin, bw = area.x1 - area.x0, bh = area.y1 - area.y0;
  const fit = Math.min(bw > 0 ? aw / bw : Infinity, bh > 0 ? ah / bh : Infinity);
  const k = o.scale ?? (Number.isFinite(fit) ? fit : 1);
  const ox = w / 2 - ((area.x0 + area.x1) / 2) * k, oy = h / 2 + ((area.y0 + area.y1) / 2) * k;
  // Vùng in: trong lề, và trong khung chọn nếu có
  const cw = Math.min(aw, o.window ? bw * k : aw), ch = Math.min(ah, o.window ? bh * k : ah);
  const seen: Box = { x0: ((w - cw) / 2 - ox) / k, x1: ((w + cw) / 2 - ox) / k, y0: (oy - (h + ch) / 2) / k, y1: (oy - (h - ch) / 2) / k };

  const body = pen(doc, o.ink ?? o.mono, { ox, oy, k }, seen, doc.ltscale * k, undefined, o.bg)(doc.visible());
  const svg = svgOf(w, h, 'area', `<rect x="${n((w - cw) / 2 - 0.5)}" y="${n((h - ch) / 2 - 0.5)}" width="${n(cw + 1)}" height="${n(ch + 1)}"/>`, body);
  return { svg, w, h, scale: k, clipped: bw * k > aw + 0.01 || bh * k > ah + 0.01 };
}
/** In một tờ đặt ở góc bất kỳ trên bản vẽ: xoay hình để tờ nằm thẳng, cắt theo mép tờ. */
export function plotSheet(doc: Doc, s: { sp: number; c: Pt; rot: number; w: number; h: number }, o: { w: number; h: number; margin: number; k: number; ink: Ink; bg?: string }): Plot {
  const { w, h, k } = o, d = doc.fork(); d.go(s.sp); const at: Fit = { ox: w / 2 - s.c.x * k, oy: h / 2 + s.c.y * k, k }, cw = Math.min(w - 2 * o.margin, s.w * k), ch = Math.min(h - 2 * o.margin, s.h * k);
  // Vùng thấy được trên bản vẽ: hộp bao của phần giấy sau khi xoay
  const c = Math.abs(Math.cos(s.rot)), n1 = Math.abs(Math.sin(s.rot)), hx = ((cw + 1) * c + (ch + 1) * n1) / 2 / k, hy = ((cw + 1) * n1 + (ch + 1) * c) / 2 / k, seen: Box = { x0: s.c.x - hx, x1: s.c.x + hx, y0: s.c.y - hy, y1: s.c.y + hy };
  const g = s.sp ? layoutBody(d, s.sp, at, seen, o.ink, o.bg ?? '#ffffff') : pen(d, o.ink, at, seen, d.ltscale * k, undefined, o.bg)(d.visible()), deg = (s.rot * 180) / Math.PI;
  return { svg: svgOf(w, h, 'area', `<rect x="${n((w - cw) / 2 - 0.5)}" y="${n((h - ch) / 2 - 0.5)}" width="${n(cw + 1)}" height="${n(ch + 1)}"/>`, Math.abs(deg) < 1e-7 ? g : `<g transform="rotate(${Number(deg.toFixed(7))} ${n(w / 2)} ${n(h / 2)})">${g}</g>`), w, h, scale: k, clipped: false };
}
/** Trang nằm nghiêng một phần tư vòng, để máy in nhận mọi trang cùng một hướng giấy. */
export const sideways = (p: Plot): Plot => ({ ...p, w: p.h, h: p.w, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${p.h}mm" height="${p.w}mm" viewBox="0 0 ${p.h} ${p.w}"><g transform="translate(${p.h} 0) rotate(90)">${p.svg.replace(/^<svg([^>]*?) width="([\d.]+)mm" height="([\d.]+)mm"/, '<svg$1 width="$2" height="$3"')}</g></svg>` });
export const plotHtml = (p: Plot | Plot[], title: string) => {
  let ps = Array.isArray(p) ? p : [p];
  // Mỗi trang có thể đến từ một bản vẽ khác: tách riêng tên vùng cắt để trang này không dùng nhầm của trang kia
  if (ps.length > 1) ps = ps.map((q, i) => ({ ...q, svg: q.svg.replace(/(<clipPath id="|clip-path="url\(#)/g, `$1g${i}_`) }));
  if (FONTS.embed.size) { const had = new Set<string>(); ps = ps.map(q => ({ ...q, svg: q.svg.replace(/@font-face\{[^}]*\}/g, m => (had.has(m) ? '' : (had.add(m), m))) })); } // mỗi phông chỉ kèm một lần
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"><title>${xml(title)}</title><style>${ps.length > 1 ? ps.map((q, i) => `@page p${i}{size:${q.w}mm ${q.h}mm;margin:0}.p${i}{page:p${i};break-after:page}.p${i}:last-child{break-after:auto}`).join('') : `@page{size:${ps[0].w}mm ${ps[0].h}mm;margin:0}`}html,body{margin:0;background:#fff}svg{display:block}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}</style></head><body>${ps.length > 1 ? ps.map((q, i) => `<div class="p${i}">${q.svg}</div>`).join('') : ps[0].svg}</body></html>`;
};
