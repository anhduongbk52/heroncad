/**
 * Phần lõi của máy chủ MCP: trợ lý AI đọc, vẽ và sửa bản vẽ qua JSON. Không phụ thuộc giao diện.
 * Mỗi lần gọi dùng một Runner riêng nên không đụng tới lệnh, phần chọn hay con trỏ của người dùng,
 * và gộp thành đúng một bước hoàn tác; có lỗi thì trả bản vẽ về như cũ.
 */
import { trueArea, trueLen } from './true3';
import { netArea } from './bool';
import { imgFrame } from './image';
import { refPath } from './refs';
import { STD } from './dwgprops';
import { Arm, LeadS, mkLead, retext, sizeLead } from './leader';
import { tr } from './lang';
import { evenWidth, isWide, wid } from './width';
import { Pt, ang, len, pt, unit } from './geom';
import { Color, DimS, Entity, InsertS, Props, Shape, TextS, Vtx, area, bbox, curveLen, inWindow, line } from './entities';
import { Doc, isOn, mkLayer, nearLw } from './doc';
import { dressed, styleOf } from './dimgeo';
import { Runner } from './runner';
import { COMMANDS } from './commands';
import { dimValue } from './entities';
import { PATTERNS, mkHatch } from './hatch';
import { fitSpline } from './spline';
import { makeAtts, nameOf } from './blocks';
import { dynOf, place, setDyn } from './dyneval';
import { coded, retyped, symbols } from './mtext';
import { TableData, tableCmd, tableOf } from './table';
import { boundsOf } from './ops';
import { paperName } from './vport';
import { scaleText } from './scale';
import { tieDim } from './dimbond';

export class McpError extends Error {}
type J = Record<string, unknown>;
const bad = (m: string): never => { throw new McpError(m); };
const deg = Math.PI / 180, r6 = (v: number) => Number(v.toFixed(6)), P = (p: Pt) => [r6(p.x), r6(p.y)], D = (a: number) => r6(a / deg);

// ---------- Đọc tham số ----------
const has = (o: J, k: string) => o[k] !== undefined && o[k] !== null;
function numOf(o: J, k: string, def?: number): number { const v = has(o, k) ? o[k] : def; return typeof v === 'number' && Number.isFinite(v) ? v : bad(tr`"${k}" phải là số.`); }
const posOf = (o: J, k: string, def?: number) => { const v = numOf(o, k, def); return v > 0 ? v : bad(tr`"${k}" phải lớn hơn 0.`); };
function strOf(o: J, k: string, def?: string): string { const v = has(o, k) ? o[k] : def; return typeof v === 'string' ? v : bad(tr`"${k}" phải là chuỗi.`); }
const toPt = (v: unknown, k: string): Pt => (Array.isArray(v) && v.length >= 2 && v.slice(0, 2).every(n => typeof n === 'number' && Number.isFinite(n)) ? pt(v[0], v[1]) : bad(tr`"${k}" phải là điểm dạng [x, y].`));
const ptOf = (o: J, k: string) => toPt(o[k], k);
const ptsOf = (v: unknown, k: string, min: number): Vtx[] => (Array.isArray(v) && v.length >= min ? v.map((p, i) => ({ ...toPt(p, `${k}[${i}]`), b: typeof p[2] === 'number' && Number.isFinite(p[2]) ? p[2] : 0 })) : bad(tr`"${k}" cần ít nhất ${min} điểm.`));
const oneOf = <T extends string>(v: string, l: readonly T[], k: string): T => (l.includes(v as T) ? (v as T) : bad(tr`"${k}" phải là một trong: ${l.join(', ')}.`));
function idsOf(o: J, d: Doc, edit = true): number[] {
  const l = Array.isArray(o.ids) && o.ids.length ? o.ids : bad(tr('"ids" phải là danh sách id, ít nhất một.'));
  return (l as unknown[]).map(i => { const e = d.get(i as number) ?? bad(tr`Không có đối tượng id ${i}.`); if (edit && !d.isEditable(e)) bad(tr`Đối tượng ${i} nằm trên layer "${e.layer}" đang khóa hoặc ẩn.`); return e.id; });
}
function colorOf(v: unknown): Color | undefined {
  if (v === null || v === 'bylayer') return undefined;
  if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 255) return v;
  return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : bad(tr('"color" là số màu AutoCAD 1-255, chuỗi "#rrggbb" hoặc "bylayer".'));
}

// ---------- Đối tượng sang JSON và ngược lại ----------
const HA = ['left', 'center', 'right'] as const, VA = ['baseline', 'bottom', 'middle', 'top'] as const;
const vs = (v: Vtx[]) => v.map(p => (p.b ? [...P(p), r6(p.b)] : P(p)));
/** Tên loại dùng với bên ngoài. */
const kindOf = (e: Entity) => (e.type === 'poly' ? 'polyline' : e.type === 'wipe' ? 'wipeout' : e.type);
export function toJson(e: Entity, d?: Doc): J {
  const o: J = { id: e.id, type: kindOf(e), layer: e.layer, ...(e.color !== undefined && { color: e.color }), ...(e.ltype !== undefined && { ltype: e.ltype }), ...(e.lw !== undefined && e.lw >= 0 && { lineweight: e.lw / 100 }), ...(e.lts !== undefined && { ltscale: e.lts }), ...(e.inv && { invisible: true }), ...(d?.groupsOf(e.id).length && { groups: d.groupsOf(e.id).map(g => g.name) }) };
  switch (e.type) {
    case 'line': return { ...o, from: P(e.a), to: P(e.b), length: r6(trueLen(e as Shape)) };
    case 'circle': return { ...o, center: P(e.c), radius: r6(e.r) };
    case 'arc': return { ...o, center: P(e.c), radius: r6(e.r), start: D(e.a0), end: D(e.a1) };
    case 'ellipse': return { ...o, center: P(e.c), major: P(e.mj), ratio: r6(e.ratio), start: D(e.a0), end: D(e.a1) };
    case 'poly': return { ...o, points: vs(e.v), closed: e.closed, ...(isWide(e) && (evenWidth(e) === null ? { widths: e.v.map(v => [r6(v.w0 ?? 0), r6(v.w1 ?? 0)]) } : { width: r6(evenWidth(e)!) })), length: r6(trueLen(e as Shape)), ...(e.closed && { area: trueArea(e as Shape) === null ? null : r6(trueArea(e as Shape)!) }) };
    case 'wipe': return { ...o, points: e.v.map(P), area: r6(netArea(e) ?? 0) };
    case 'image': return { ...o, path: e.def.path, status: e.def.state, at: P(e.o), width: r6(len(e.u)), height: r6(len(e.v)), rotation: D(ang(e.u)), pixels: [e.def.w, e.def.h], ...(e.clip && !e.uncut && { clip: imgFrame(e).map(P) }) };
    case 'spline': return { ...o, points: (e.fit ?? e.c).map(P), closed: e.closed, ...(!e.fit && { controlPoints: true }) };
    case 'xline': return { ...o, at: P(e.p), direction: P(e.u), ray: e.ray };
    case 'point': return { ...o, at: P(e.p) };
    case 'text': return { ...o, at: P(e.p), text: e.s, height: r6(e.h), rotation: D(e.rot), align: HA[e.ha], valign: VA[e.va], ...(e.tag && { tag: e.tag }) };
    case 'dim': return { ...o, kind: e.kind, p1: P(e.p1), p2: P(e.p2), at: P(e.p3), ...(e.p4 && { p4: P(e.p4) }), rotation: D(e.rot), ...(e.arc && { arcLength: true }), ...(e.tp && { textAt: P(e.tp) }), height: r6(e.h), decimals: e.dec, value: r6(dimValue(e)), ...(e.ds && { style: e.ds.name }), ...(e.text && { text: e.text }) };
    case 'viewport': return { ...o, center: P(e.c), width: r6(e.w), height: r6(e.h), viewCenter: P(e.vc), scale: r6(e.k), ...(e.lock && { locked: true }), ...(e.off && { off: true }), ...(e.frz?.length && { frozenLayers: e.frz }) };
    case 'leader': return { ...o, points: P2(e.arms[0], 0), ...(e.arms.flatMap(a => a.lines).length > 1 && { more: e.arms.flatMap((a, i) => a.lines.map((_, j) => (i || j ? P2(a, j) : null)).filter(v => v)) }), text: e.text?.s ?? '', height: r6(e.text?.h ?? e.z), arrow: r6(e.z) };
    case 'hatch': return { ...o, loops: e.loops.map(vs), pattern: e.pattern, scale: r6(e.scale), angle: r6(e.angle), ...(e.isl && { islands: e.isl === 1 ? 'outer' : 'ignore' }), ...(e.grad && { gradient: e.grad.name }) };
    case 'insert': { const t = tableOf(e), b = d && bbox(e); return { ...o, block: nameOf(e.def), ...(e.def.xref && { xref: e.def.xref.path }), at: P(e.p), scale: r6(e.sx), ...(e.sy !== e.sx && { scaleY: r6(e.sy) }), rotation: D(e.rot), ...(e.att?.length && { attributes: Object.fromEntries(e.att.map(a => [a.tag, a.s])) }), ...dynJson(e), ...(b && { box: [r6(b.x0), r6(b.y0), r6(b.x1), r6(b.y1)] }), ...(t && { table: { title: t.title, rows: t.rows } }) }; }
  }
}
const dynJson = (e: InsertS) => { const d = dynOf(e); return d?.props.length ? { dynamic: Object.fromEntries(d.props.map(p => [p.label, typeof p.v === 'number' ? (p.angle ? D(p.v) : r6(p.v)) : p.v])), ...(d.props.some(p => p.opts) && { choices: Object.fromEntries(d.props.flatMap(p => (p.opts ? [[p.label, p.opts]] : []))) }) } : {}; };
/** Đổi tham số của khối động theo tên hiện trong bảng Thuộc tính. */
function setDynamic(e: InsertS, o: J): InsertS { for (const [k, v] of Object.entries(o)) { const p = dynOf(e)?.props.find(p => p.label.toLowerCase() === k.toLowerCase()); if (!p) return bad(tr`Khối này không có tham số động "${k}".`); if (p.ro) return bad(tr`"${p.label}" chỉ đọc: giá trị do bảng tra tính ra.`); const n = setDyn(e, p.id, p.key, p.angle ? Number(v) * deg : typeof v === 'number' ? v : String(v)); if (!n) return bad(tr`Giá trị "${String(v)}" không hợp lệ cho ${p.label}.${p.opts ? ` (${p.opts.join(', ')})` : ''}`); e = n; } return e; }
const P2 = (a: Arm, j: number) => [...a.lines[j], a.p].map(P);
export const TYPES = ['line', 'circle', 'arc', 'ellipse', 'polyline', 'rect', 'spline', 'point', 'text', 'dim', 'leader', 'hatch', 'insert', 'table', 'wipeout'] as const;
/** Kiểu kích thước, cỡ chữ, số lẻ. height co giãn cả mũi tên và khoảng hở theo chữ. was: kích thước đang sửa. */
function dimLook(d: Doc, o: J, kind: DimS['kind'], was?: DimS): Pick<DimS, 'ds' | 'ov' | 'h' | 'dec' | 'st' | 'lf'> {
  const s = has(o, 'style') ? d.findDim(strOf(o, 'style')) ?? bad(tr`Không có kiểu kích thước "${strOf(o, 'style')}". Đang có: ${d.dimStyles.map(x => x.name).join(', ')}.`) : undefined;
  const p = was && (!s || s === was.ds) ? { ds: was.ds, ov: was.ov, h: was.h, dec: was.dec, ...(was.st && { st: was.st }), ...(was.lf !== undefined && { lf: was.lf }) } : s ? dressed(s, kind) : d.dimProps(kind);
  const h = posOf(o, 'height', p.h), dec = Math.min(8, Math.max(0, Math.round(numOf(o, 'decimals', p.dec)))), k = h / p.h;
  const { ov, ...g } = p, now = Math.abs(k - 1) > 1e-9 && p.ds ? { ...ov, scale: styleOf({ ...p, type: 'dim' } as DimS).k * k } : ov;
  return { ...g, h, dec, ...(now && { ov: now }) };
}
function fromJson(o: J, d: Doc, h: Runner, was?: DimS): Shape {
  const t = oneOf(strOf(o, 'type'), TYPES, 'type');
  switch (t) {
    case 'line': { const a = ptOf(o, 'from'), b = ptOf(o, 'to'); return a.x === b.x && a.y === b.y ? bad(tr('Đoạn thẳng có hai đầu trùng nhau.')) : line(a, b); }
    case 'circle': return { type: 'circle', c: ptOf(o, 'center'), r: posOf(o, 'radius') };
    case 'arc': return { type: 'arc', c: ptOf(o, 'center'), r: posOf(o, 'radius'), a0: numOf(o, 'start') * deg, a1: numOf(o, 'end') * deg };
    case 'ellipse': { const mj = ptOf(o, 'major'); if (!mj.x && !mj.y) bad(tr('"major" không được bằng [0, 0].')); return { type: 'ellipse', c: ptOf(o, 'center'), mj, ratio: Math.min(1, posOf(o, 'ratio')), a0: numOf(o, 'start', 0) * deg, a1: numOf(o, 'end', 360) * deg }; }
    case 'polyline': { const closed = o.closed === true; const ws = has(o, 'width') ? null : (o.widths as number[][] | undefined), w = numOf(o, 'width', 0); if (w < 0) bad(tr('"width" không được âm.')); return { type: 'poly', v: ptsOf(o.points, 'points', 2).map((v, i) => ({ ...v, ...(Array.isArray(ws) ? wid(+ws[i]?.[0] || 0, +ws[i]?.[1] || 0) : wid(w)) })), closed }; }
    case 'rect': { const a = ptOf(o, 'from'), b = ptOf(o, 'to'); return a.x === b.x || a.y === b.y ? bad(tr('Hình chữ nhật có cạnh bằng 0.')) : { type: 'poly', closed: true, v: [a, pt(b.x, a.y), b, pt(a.x, b.y)].map(p => ({ ...p, b: 0 })) }; }
    case 'wipeout': return { type: 'wipe', v: ptsOf(o.points, 'points', 3).map(p => pt(p.x, p.y)) };
    case 'spline': return fitSpline(ptsOf(o.points, 'points', 2).map(p => pt(p.x, p.y)), o.closed === true) ?? bad(tr('Không dựng được đường cong qua các điểm này.'));
    case 'point': return { type: 'point', p: ptOf(o, 'at') };
    case 'text': { const s = strOf(o, 'text'); if (!s.trim()) bad(tr('"text" không được trống.')); return { type: 'text', p: ptOf(o, 'at'), ...(s.includes('\n') ? { s: symbols(s) } : coded(s)), h: posOf(o, 'height', h.mem.textH), rot: numOf(o, 'rotation', 0) * deg, ha: HA.indexOf(oneOf(strOf(o, 'align', 'left'), HA, 'align')) as TextS['ha'], va: VA.indexOf(oneOf(strOf(o, 'valign', 'baseline'), VA, 'valign')) as TextS['va'] }; }
    case 'dim': { const kind = oneOf(strOf(o, 'kind', 'aligned'), ['linear', 'aligned', 'radius', 'diameter'] as const, 'kind'); return { type: 'dim', kind, p1: ptOf(o, 'p1'), p2: ptOf(o, 'p2'), p3: ptOf(o, 'at'), rot: numOf(o, 'rotation', 0) * deg, ...dimLook(d, o, kind, was), ...(has(o, 'text') && { text: strOf(o, 'text') }) } as DimS; }
    case 'leader': { const ps = ptsOf(o.points, 'points', 2).map(p => pt(p.x, p.y)); return mkLead(ps, posOf(o, 'height', h.dimH), { s: has(o, 'text') ? strOf(o, 'text') : '' }); }
    case 'hatch': { const l = Array.isArray(o.loops) && o.loops.length ? o.loops : bad(tr('"loops" phải là danh sách vòng kín, mỗi vòng là danh sách điểm.')); return mkHatch((l as unknown[]).map((v, i) => ptsOf(v, `loops[${i}]`, 2)), oneOf(strOf(o, 'pattern', 'ANSI31').toUpperCase(), Object.keys(PATTERNS), 'pattern'), posOf(o, 'scale', 1), numOf(o, 'angle', 0)); }
    case 'insert': {
      const n = strOf(o, 'block'), def = d.block(n) ?? bad(tr`Không có khối "${n}". Khối đang có: ${d.blocks.map(b => b.name).slice(0, 50).join(', ') || tr('chưa có khối nào')}.`), s = numOf(o, 'scale', 1), sy = numOf(o, 'scaleY', s);
      if (!s || !sy) bad(tr('"scale" phải khác 0.'));
      const e: InsertS = { type: 'insert', def, p: ptOf(o, 'at'), sx: s, sy, rot: numOf(o, 'rotation', 0) * deg }, at = (has(o, 'attributes') ? o.attributes : {}) as J;
      const att = makeAtts(e, (tag, def) => { const k = Object.keys(at).find(k => k.toUpperCase() === tag.toUpperCase()); return k ? coded(String(at[k])) : def; });
      return att ? { ...e, att } : e;
    }
    default: return bad(tr('Bảng được thêm bằng đường riêng.'));
  }
}
function tableJson(o: J, h: Runner): TableData {
  const rows = Array.isArray(o.rows) && o.rows.length && o.rows.every(Array.isArray) ? (o.rows as unknown[][]).map(r => r.map(c => (c === null || c === undefined ? '' : String(c)))) : bad(tr('"rows" phải là danh sách hàng, hàng đầu là tiêu đề cột.'));
  const n = Math.max(...rows.map(r => r.length));
  if (!n) bad(tr('Bảng chưa có cột nào.'));
  return { title: strOf(o, 'title', ''), h: posOf(o, 'height', h.mem.textH), rows: rows.map(r => Array.from({ length: n }, (_, j) => r[j] ?? '')), cols: Array.from({ length: n }, () => ({ w: null, al: 0 as const })) };
}

// ---------- Công cụ ----------
/** Giá trị nhớ của lệnh (cỡ chữ, bán kính bo...) giữa các lần AI gọi, tách khỏi của người dùng. */
let mem: Runner['mem'] | null = null;
export interface Ctx { doc: Doc; /** Giá trị mặc định của người dùng, chỉ lấy lần đầu. */ mem?: Runner['mem']; /** Cho mã chạy trong ứng dụng: query trả hết, không chia trang. */ all?: boolean }
function runner(c: Ctx) {
  const h = new Runner(c.doc), notes: { s: string; err: boolean }[] = []; h.wcs = true;
  h.register(COMMANDS);
  if (mem) h.mem = mem; else { if (c.mem) h.mem = { ...c.mem }; mem = h.mem; }
  h.log = (s, err = false) => notes.push({ s, err });
  const b = boundsOf(c.doc.visible()); if (b) h.view.box = () => b;
  return { h, notes };
}
/** Chạy f như một bước hoàn tác; lỗi thì trả bản vẽ về trước khi gọi. */
function once<T>(d: Doc, f: () => T): T {
  const n = d.depth;
  try { const r = f(); d.squash(n); return r; }
  catch (e) { d.abandon(n); throw e; }
}
const LTYPES = (d: Doc) => Object.keys(d.ltypes);
function propsOf(o: J, d: Doc, made: Set<string>, base?: Props): Props {
  let layer = base?.layer ?? d.current;
  if (has(o, 'layer')) {
    const n = strOf(o, 'layer').trim(), old = d.layers.find(l => l.name.toLowerCase() === n.toLowerCase());
    if (!n || /[<>/\\":;?*|=`]/.test(n)) bad(tr`Tên layer "${n}" không hợp lệ.`);
    if (!old) { d.addLayer(mkLayer(n)); made.add(n); }
    layer = old?.name ?? n;
  }
  const l = d.layer(layer);
  if (l.locked || !isOn(l)) bad(tr`Layer "${layer}" đang ${l.locked ? tr('khóa') : tr('ẩn')}.`);
  const color = o.color !== undefined ? colorOf(o.color) : base?.color, lt = o.ltype === undefined ? base?.ltype : o.ltype === null || o.ltype === 'bylayer' ? undefined : (LTYPES(d).find(k => k.toUpperCase() === strOf(o, 'ltype').toUpperCase()) ?? bad(tr`Không có kiểu nét "${o.ltype}". Đang có: ${LTYPES(d).join(', ')}.`));
  const lw = o.lineweight === undefined ? base?.lw : o.lineweight === null || o.lineweight === 'bylayer' ? undefined : nearLw(numOf(o, 'lineweight') * 100), lts = o.ltscale === undefined ? base?.lts : posOf(o, 'ltscale');
  return { layer, ...(color !== undefined && { color }), ...(lt !== undefined && { ltype: lt }), ...(lw !== undefined && { lw }), ...(lts !== undefined && { lts }) };
}

function draw(c: Ctx, a: J) {
  const d = c.doc, l = Array.isArray(a.entities) && a.entities.length ? (a.entities as J[]) : bad(tr('"entities" phải là danh sách đối tượng, ít nhất một.')), { h } = runner(c), made = new Set<string>();
  if (l.length > 5000) bad(tr('Mỗi lần vẽ tối đa 5000 đối tượng.'));
  const ids = once(d, () => { const ids = l.map((o, i) => {
    try {
      if (!o || typeof o !== 'object') bad(tr('phải là một đối tượng JSON.'));
      const p = propsOf(o, d, made);
      if (o.type !== 'table') return d.add(fromJson(o, d, h), p); // kích thước bám vào hình sau khi vẽ đủ, vì hình có thể nằm sau trong danh sách
      const at = ptOf(o, 'at'); h.exec({ name: 'TABLE', aliases: [], label: '', group: '' }, tableCmd(h, tableJson(o, h))); h.point(at);
      const id = d.list().at(-1)!.id; d.setProps([id], p); return id;
    } catch (e) { return e instanceof McpError ? bad(tr`entities[${i}]: ${e.message} Chưa vẽ đối tượng nào.`) : bad(`entities[${i}]: ${(e as Error).message}`); }
  }); ids.forEach(i => tieDim(d, i)); return ids; });
  const b = boundsOf(ids.map(i => d.get(i)!));
  return { ids, ...(b && { box: [b.x0, b.y0, b.x1, b.y1].map(r6) }), ...(made.size && { newLayers: [...made] }) };
}
function update(c: Ctx, a: J) {
  const d = c.doc, l = Array.isArray(a.changes) && a.changes.length ? (a.changes as J[]) : bad(tr('"changes" phải là danh sách, mỗi phần tử có "id" và các trường cần đổi.')), { h } = runner(c), made = new Set<string>();
  once(d, () => l.forEach((o, i) => {
    try {
      const [id] = idsOf({ ids: [o?.id] }, d), e = d.get(id)!, old = toJson(e), { id: _, layer, color, ltype, lineweight, ltscale, ...geo } = o, keys = Object.keys(geo).filter(k => k !== 'type');
      if (geo.type !== undefined && geo.type !== old.type) bad(tr('Không đổi được loại đối tượng. Hãy xóa rồi vẽ lại.'));
      const unknown = keys.filter(k => !(k in old) && !['text', 'scaleY', 'attributes'].includes(k) && !(e.type === 'poly' && k === 'width'));
      if (unknown.length) bad(tr`Trường không dùng được cho ${old.type}: ${unknown.join(', ')}.`);
      if (keys.length) {
        let s: Shape;
        if (e.type === 'text') { const n = fromJson({ ...old, ...geo }, d, h) as TextS; s = { ...(has(geo, 'text') ? retyped(e, strOf(geo, 'text')) : e), p: n.p, h: n.h, rot: n.rot, ha: n.ha, va: n.va }; }
        else if (e.type === 'dim') s = e.kind === 'angular' || e.kind === 'ordinate' ? (keys.every(k => ['text', 'height', 'decimals', 'at', 'style'].includes(k)) ? { ...e, ...(has(geo, 'text') && { text: strOf(geo, 'text') || undefined }), ...dimLook(d, geo, e.kind, e), ...(has(geo, 'at') && { p3: ptOf(geo, 'at') }) } : bad(tr('Kích thước góc và tọa độ chỉ đổi được text, height, decimals, style, at.'))) : (() => { const { ds, ov, st, lf, ...g } = e, { height, decimals, style, ...o } = old; return { ...g, ...(fromJson({ ...o, ...geo }, d, h, e) as DimS) }; })();
        else if (e.type === 'leader') { if (!keys.every(k => k === 'text' || k === 'height')) bad(tr('Đường dẫn chỉ đổi được text, height. Muốn dời thì dùng heroncad_run.')); let n: LeadS = e; if (has(geo, 'text')) n = retext(n, strOf(geo, 'text') ? { ...(e.text ?? mkLead([pt(0, 0), e.arms[0].p], e.z, { s: ' ' }).text!), s: strOf(geo, 'text') } : undefined); if (has(geo, 'height')) n = sizeLead(n, posOf(geo, 'height')); s = n; }
        else if (e.type === 'viewport') bad(tr('Khung nhìn không sửa được bằng heroncad_update. Hãy dùng heroncad_run với MVIEW, VPSCALE hoặc MOVE.'));
        else if (e.type === 'xline') s = { ...e, p: has(geo, 'at') ? ptOf(geo, 'at') : e.p, u: has(geo, 'direction') ? unit(ptOf(geo, 'direction')) : e.u };
        else if (e.type === 'spline' && !has(geo, 'points')) s = { ...e };
        else if (e.type === 'insert' && has(geo, 'table')) bad(tr('Hãy xóa bảng rồi vẽ lại bằng heroncad_draw.'));
        else s = fromJson({ ...old, ...geo, ...(e.type === 'insert' && has(geo, 'attributes') && { attributes: { ...(old.attributes as J), ...(geo.attributes as J) } }) }, d, h);
        if (e.type === 'insert' && s!.type === 'insert' && !has(geo, 'block') && (e.def.of || e.rep)) { const was = e.att, now = s!.att; s = { ...s!, def: e.def, ...(e.rep && { rep: e.rep }) }; if (was?.length) s.att = makeAtts(s, (t, v) => now?.find(a => a.tag === t)?.s ?? v); }
        if (has(geo, 'dynamic')) { if (s!.type !== 'insert') bad(tr('Chỉ khối động mới có "dynamic".')); s = setDynamic(s! as InsertS, geo.dynamic as J); }
        if (e.type === 'insert' && e.cut && s!.type === 'insert' && s!.def === e.def) s = { ...s!, cut: e.cut };
        place(d, id, s!);
      }
      if (layer !== undefined || color !== undefined || ltype !== undefined || lineweight !== undefined || ltscale !== undefined) { const p = propsOf({ ...(layer !== undefined && { layer }), ...(color !== undefined && { color }), ...(ltype !== undefined && { ltype }), ...(lineweight !== undefined && { lineweight }), ...(ltscale !== undefined && { ltscale }) }, d, made, e); d.setProps([id], { layer: p.layer, color: p.color, ltype: p.ltype, lw: p.lw, lts: p.lts }); }
    } catch (e) { bad(tr`changes[${i}]: ${(e as Error).message} Chưa đổi đối tượng nào.`); }
  }));
  return { changed: l.length, ...(made.size && { newLayers: [...made] }) };
}
function remove(c: Ctx, a: J) { const ids = idsOf(a, c.doc); once(c.doc, () => c.doc.remove(ids)); return { deleted: new Set(ids).size }; }
function query(c: Ctx, a: J) {
  const d = c.doc, want = has(a, 'types') ? (Array.isArray(a.types) ? a.types.map(String) : bad(tr('"types" phải là danh sách.'))) : null, layer = has(a, 'layer') ? strOf(a, 'layer').toLowerCase() : null, text = has(a, 'text') ? strOf(a, 'text').toLowerCase() : null, block = has(a, 'block') ? strOf(a, 'block').toLowerCase() : null;
  const w = has(a, 'window') ? (Array.isArray(a.window) && a.window.length === 4 && a.window.every(n => typeof n === 'number') ? (a.window as number[]) : bad(tr('"window" có dạng [x0, y0, x1, y1].'))) : null, box = w && { x0: Math.min(w[0], w[2]), y0: Math.min(w[1], w[3]), x1: Math.max(w[0], w[2]), y1: Math.max(w[1], w[3]) };
  const says = (e: Entity) => (e.type === 'text' ? e.s : e.type === 'dim' ? e.text ?? '' : e.type === 'leader' ? e.text?.s ?? '' : e.type === 'insert' ? [...(e.att ?? []).map(x => x.s), ...e.def.ents.flatMap(x => (x.type === 'text' ? [x.s] : []))].join('\n') : '').toLowerCase();
  const src = has(a, 'ids') ? idsOf(a, d, false).map(i => d.get(i)!) : d.list();
  const es = src.filter(e => (!want || want.includes(kindOf(e))) && (!layer || e.layer.toLowerCase() === layer) && (!block || (e.type === 'insert' && nameOf(e.def).toLowerCase() === block)) && (!text || says(e).includes(text)) && (!box || inWindow(e, box, a.crossing !== false)));
  const n = (f: (e: Entity) => string) => es.reduce<Record<string, number>>((m, e) => { const k = f(e); m[k] = (m[k] ?? 0) + 1; return m; }, {}), b = boundsOf(es);
  const head = { total: es.length, byType: n(kindOf), byLayer: n(e => e.layer), ...(b && { box: [b.x0, b.y0, b.x1, b.y1].map(r6) }) };
  if (a.summary === true) return head;
  const from = Math.max(0, Math.floor(numOf(a, 'offset', 0))), lim = c.all ? (has(a, 'limit') ? Math.max(0, Math.floor(numOf(a, 'limit'))) : Infinity) : Math.min(1000, Math.max(1, Math.floor(numOf(a, 'limit', 100)))), out: J[] = [];
  let size = 0; // giữ kết quả vừa sức đọc của mô hình
  for (const e of es.slice(from, from + lim)) { const j = toJson(e, d); size += JSON.stringify(j).length; if (!c.all && out.length && size > 60000) break; out.push(j); }
  return { ...head, entities: out, ...(from + out.length < es.length && { nextOffset: from + out.length }) };
}
/** Chạy lệnh như gõ ở dòng lệnh. Bước là chuỗi gõ vào, {"select": [id]}, {"pick": id, "at": [x, y]} hoặc {"point": [x, y]}. */
function run(c: Ctx, a: J) {
  const d = c.doc, steps = Array.isArray(a.steps) && a.steps.length ? (a.steps as (string | number | J)[]) : bad(tr('"steps" phải là danh sách bước, bước đầu là tên lệnh.')), { h, notes } = runner(c);
  const before = new Map(d.list().map(e => [e.id, e])), text = (n: number) => notes.slice(n).map(x => x.s).join(' ');
  let ended = '';
  once(d, () => {
    try {
      steps.forEach((s, i) => {
        const from = notes.length, r = h.req, stop = (m: string) => bad(tr`steps[${i}]: ${m} Bản vẽ được trả về như trước khi gọi.`);
        if (s && typeof s === 'object') {
          if (Array.isArray(s.select)) { if (r?.kind !== 'select') stop(tr`Lệnh đang không hỏi chọn đối tượng${r ? tr`, mà hỏi: ${r.msg}` : ''}.`); const ids = idsOf({ ids: s.select }, d); h.sel = new Set([...h.sel, ...ids]); if (r?.kind === 'select' && r.live) h.selected(); else h.submit(''); }
          else if (has(s, 'pick')) { if (r?.kind !== 'pick') stop(tr`Lệnh đang không hỏi chỉ một đối tượng${r ? tr`, mà hỏi: ${r.msg}` : ''}.`); const [id] = idsOf({ ids: [s.pick] }, d); h.pick(id, ptOf(s, 'at'), s.shift === true); }
          else if (has(s, 'point')) { if (r?.kind !== 'point') stop(tr`Lệnh đang không hỏi điểm${r ? tr`, mà hỏi: ${r.msg}` : ''}.`); h.point(ptOf(s, 'point')); }
          else stop(tr('Bước phải có "select", "pick" hoặc "point".'));
        } else {
          const t = String(s);
          if (!r) { if (!t.trim()) return; const cmd = h.find(t); if (!cmd?.run) stop(tr`Không có lệnh "${t}" dùng được qua MCP. Xem heroncad_commands.`); }
          h.submit(t);
        }
        const err = notes.slice(from).find(x => x.err);
        if (err) stop(text(from));
      });
      if (h.req) { ended = h.req.msg; h.cancel(); notes.pop(); }
    } catch (e) { if (h.active) h.cancel(); throw e; }
  });
  const now = d.list(), added = now.filter(e => !before.has(e.id)).map(e => e.id), changed = now.filter(e => before.has(e.id) && before.get(e.id) !== e).map(e => e.id), left = new Set(now.map(e => e.id)), deleted = [...before.keys()].filter(i => !left.has(i));
  const some = (l: number[]) => (l.length > 200 ? { count: l.length, first: l.slice(0, 200) } : l);
  return { log: notes.map(x => x.s), added: some(added), changed: some(changed), deleted: some(deleted), ...(h.sel.size && { selected: some([...h.sel]) }), ...(ended && { note: tr`Lệnh còn đang hỏi "${ended}" khi hết bước nên đã được kết thúc tại đó.` }) };
}
function commands(_: Ctx, a: J) {
  const q = has(a, 'search') ? strOf(a, 'search').toLowerCase() : '';
  return COMMANDS.filter(c => c.run && (!q || [c.name, c.label, c.group, ...c.aliases].some(s => s.toLowerCase().includes(q)))).map(c => ({ name: c.name, aliases: c.aliases, label: c.label, group: c.group }));
}
function layer(c: Ctx, a: J) {
  const d = c.doc, n = strOf(a, 'name').trim(), made = new Set<string>();
  if (!n) bad(tr('Tên layer không được trống.'));
  once(d, () => {
    let l = d.layers.find(x => x.name.toLowerCase() === n.toLowerCase());
    if (!l) { propsOf({ layer: n }, d, made); l = d.layer(n); }
    const p: Partial<typeof l> = {};
    if (has(a, 'color')) p.color = colorOf(a.color) ?? bad(tr('Màu của layer không thể là bylayer.'));
    if (has(a, 'ltype')) p.ltype = LTYPES(d).find(k => k.toUpperCase() === strOf(a, 'ltype').toUpperCase()) ?? bad(tr`Không có kiểu nét "${a.ltype}". Đang có: ${LTYPES(d).join(', ')}.`);
    if (has(a, 'lineweight')) { const v = numOf(a, 'lineweight'); p.lw = nearLw(v * 100); }
    if (has(a, 'visible')) p.visible = a.visible === true;
    if (has(a, 'frozen')) p.frozen = a.frozen === true || undefined;
    if (has(a, 'locked')) p.locked = a.locked === true;
    if (Object.keys(p).length) d.updateLayer(l.name, p);
    if (a.current === true) d.setCurrent(l.name);
  });
  return { layers: layersOf(d), ...(made.size && { created: n }) };
}
const layersOf = (d: Doc) => { const n = new Map<string, number>(); for (const e of d.every()) n.set(e.layer, (n.get(e.layer) ?? 0) + 1); return d.layers.map(l => ({ name: l.name, color: l.color, ltype: l.ltype, ...(l.lw >= 0 && { lineweight: l.lw / 100 }), visible: l.visible, ...(l.frozen && { frozen: true }), locked: l.locked, entities: n.get(l.name) ?? 0, ...(l.name === d.current && { current: true }) })); };
function info(c: Ctx) {
  const d = c.doc, b = boundsOf(d.visible());
  return { ...((d.info.custom.length || STD.some(s => d.info[s[0]])) && { properties: { ...Object.fromEntries(STD.flatMap(([k]) => (d.info[k] ? [[k, d.info[k]]] : []))), ...(d.info.custom.length && { custom: Object.fromEntries(d.info.custom) }) } }), space: d.vp ? tr`mô hình, qua khung nhìn trên ${d.layout!.name}` : d.layout?.name ?? 'Model', layouts: d.layouts.map(l => ({ name: l.name, paper: paperName(l), size: [r6(l.w), r6(l.h)], viewports: d.viewports(l.id).map(v => ({ id: v.id, scale: scaleText(v.k * l.u) })), entities: d.list(l.id).length })), entities: d.list().length, ...(b && { box: [b.x0, b.y0, b.x1, b.y1].map(r6) }), layers: layersOf(d), blocks: d.blocks.map(x => ({ name: x.name, inserts: d.blockCount(x.name), ...(x.xref && { xref: refPath(x.xref, d.path), status: x.xref.state, ...(x.xref.overlay && { overlay: true }) }), ...(x.ents.some(e => e.type === 'text' && e.tag) && { attributes: x.ents.flatMap(e => (e.type === 'text' && e.tag ? [e.tag] : [])) }) })), ltypes: LTYPES(d), textStyle: d.textStyle.name, textStyles: d.styles.map(s => s.name), dimStyle: d.dimCur().name, dimStyles: d.dimStyles.map(s => s.name), ltscale: d.ltscale, units: tr('1 đơn vị = 1 mm; góc tính bằng độ, ngược chiều kim đồng hồ') };
}
function undo(c: Ctx, a: J) { const n = Math.min(50, Math.max(1, Math.round(numOf(a, 'steps', 1)))); let k = 0; while (k < n && c.doc.undo()) k++; return { undone: k }; }

export const CORE: Record<string, { run: (c: Ctx, a: J) => unknown; /** Có sửa bản vẽ. */ write?: boolean }> = {
  heroncad_info: { run: info }, heroncad_query: { run: query }, heroncad_commands: { run: commands }, heroncad_draw: { run: draw, write: true }, heroncad_update: { run: update, write: true },
  heroncad_delete: { run: remove, write: true }, heroncad_run: { run, write: true }, heroncad_layer: { run: layer, write: true }, heroncad_undo: { run: undo, write: true },
};
