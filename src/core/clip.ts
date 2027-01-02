/** Bộ nhớ tạm và phiên sửa khối: chuyển đối tượng giữa các bản vẽ kèm layer, kiểu nét, khối, kiểu chữ. */
import { tr } from './lang';
import { Pt, pt, sub } from './geom';
import { Entity, InsertS, Shape } from './entities';
import { BlockDef, makeAtts, uses } from './blocks';
import { Doc, Layer } from './doc';
import { tiedDown } from './dyneval';
import { readDxf, writeDxf } from './dxf';
import { askPt, isPt, moved } from './ask';
import { fieldsOf, localize, moveRefs, reRef } from './table';
import * as O from './ops';
import { inBlock } from './bond';
import type { Cmd, Runner } from './runner';

export interface Clip { es: Entity[]; base: Pt; layers: Layer[]; ltypes: Record<string, number[]>; /** Bản vẽ nguồn. */ from?: Doc }
export const makeClip = (d: Doc, es: Entity[], base: Pt): Clip => ({ es, base, layers: d.layers, ltypes: d.ltypes, from: d });

/** Bản vẽ mới chỉ gồm các đối tượng đã cho. */
export function extract(d: Doc, es: Entity[]): Doc {
  const n = new Doc();
  Object.assign(n.ltypes, d.ltypes); n.setLtscale(d.ltscale); n.styles = d.styles; n.dimStyles = d.dimStyles; n.dimStyle = d.dimStyle; n.dimOver = d.dimOver; n.tabStyles = [...d.tabStyles]; n.tabStyle = d.tabStyle;
  for (const l of d.layers) if (l.name === '0') n.updateLayer('0', l); else n.addLayer(l);
  { const own = es.filter(e => e.type !== 'viewport'); n.regroup(own.map(e => e.id), copyAll(n, own), d); }
  n.textStyle = d.textStyle;
  return n;
}
/** Thêm es vào d, trường trỏ tới đối tượng cùng đi được nối theo id mới. */
/** Khối mới sang d (không có tên trong had): trường trong đó trỏ ra ngoài khối theo id của bản vẽ cũ, phải đổi sang id mới hoặc thành chữ thường. */
function settle(d: Doc, had: Set<string>, ids: Map<number, number>) {
  for (const b of d.blocks) if (!had.has(b.name.toLowerCase())) { const ents = b.ents.map(e => reRef(e, i => (i > 0 ? ids.get(i) : i))); if (ents.some((e, i) => e !== b.ents[i])) d.redefine(b.name, ents); }
}
const names = (d: Doc) => new Set(d.blocks.map(b => b.name.toLowerCase()));
function copyAll(d: Doc, es: Entity[], f: (e: Shape) => Shape = e => e, had = names(d)): number[] {
  const ids = new Map<number, number>(), out = es.map(e => { const id = d.add(f(e as Shape), { layer: e.layer, color: e.color, ltype: e.ltype, lw: e.lw, lts: e.lts, tra: e.tra, xd: e.xd, inv: e.inv }); ids.set(e.id, id); return id; });
  for (const id of out) { const e = d.get(id)!, n = fieldsOf(e).length ? moveRefs(e, ids) : e; if (n !== e) d.replace(id, n); }
  settle(d, had, ids); d.retie(es, out); return out;
}
export const pack = (d: Doc, es: Entity[], base: Pt, key: string) => JSON.stringify({ key, base, dxf: writeDxf(extract(d, es)) });
export function unpack(s: string): { key: string; clip: Clip } | null {
  try { const o = JSON.parse(s), { doc } = readDxf(o.dxf); return { key: o.key, clip: makeClip(doc, doc.list(), pt(+o.base.x, +o.base.y)) }; } catch { return null; }
}

/** Tên khối chưa dùng, dạng TIENTO_1. */
export function freeName(d: Doc, prefix: string): string { let i = 1; while (d.block(`${prefix}_${i}`)) i++; return `${prefix}_${i}`; }
/** Khối do HeronCAD sinh ra (bảng, dung sai): mỗi khối là nội dung riêng, trùng tên không có nghĩa là giống nhau. */
export const generated = (b: BlockDef) => !!b.tol || !!b.tab || /^BANG_\d+$/i.test(b.name);

/** Chuẩn bị bản vẽ đích để nhận c; trả về đối tượng đã sửa tên layer, khối cho hợp. */
export function bring(d: Doc, c: Clip): Entity[] {
  const used = new Set<string>(), seen = new Set<BlockDef>(), renamed = new Map<BlockDef, BlockDef>();
  const walk = (es: Entity[]) => es.forEach(e => { used.add(e.layer); if (e.type !== 'insert') return; e.att?.forEach(a => used.add(a.layer)); if (!seen.has(e.def)) { seen.add(e.def); walk(e.def.ents); } });
  walk(c.es);
  for (const n of used) { const l = c.layers.find(l => l.name === n); if (l) d.addLayer({ ...l, visible: true, locked: false }); }
  for (const [k, v] of Object.entries(c.ltypes)) d.ltypes[k] ??= v;
  const name = (n: string) => (d.layers.find(l => l.name === n) ?? d.layers.find(l => l.name.toLowerCase() === n.toLowerCase()))?.name ?? d.current;
  return c.es.filter(e => e.type !== 'viewport' || d.space).map(e => {
    const n = { ...e, layer: name(e.layer) } as Entity;
    if (n.type !== 'insert' || n.def.tab || !generated(n.def)) return n;
    const own = d.block(n.def.name);
    if (own && own !== n.def) { if (!renamed.has(n.def)) { const r = { ...n.def, name: freeName(d, n.def.name.replace(/_\d+$/, '')) }; d.defineBlock(r); renamed.set(n.def, r); } n.def = renamed.get(n.def)!; }
    return n;
  });
}
export type PasteMode = 'at' | 'orig' | 'block';
export function* pasteCmd(h: Runner, c: Clip, mode: PasteMode): Cmd {
  const had = names(h.doc), put = (es: Entity[], v: Pt) => { const T = (e: Shape) => O.transform(e, O.translate(v)); const to = c.from === h.doc ? es.map(e => h.doc.add(T(e as Shape), { layer: e.layer, color: e.color, ltype: e.ltype, lw: e.lw, lts: e.lts, tra: e.tra, xd: e.xd, inv: e.inv }) ) : copyAll(h.doc, es, T, had); if (c.from === h.doc) { const ids = new Map(es.map((e, i) => [e.id, to[i]])); for (const id of to) { const e = h.doc.get(id)!, n = reRef(e, i => ids.get(i) ?? i); if (n !== e) h.doc.replace(id, n); } h.doc.retie(es, to); } if (c.from) h.doc.regroup(es.map(e => e.id), to, c.from); h.sel = new Set(to); h.log(tr`Đã dán ${es.length} đối tượng.`); };
  if (mode === 'orig') return put(bring(h.doc, c), pt(0, 0));
  const a = yield* askPt(mode === 'block' ? tr('Điểm chèn khối') : tr('Điểm dán'), { preview: q => moved(c.es as Entity[], O.translate(sub(q, c.base))) });
  if (!isPt(a)) return;
  const es = bring(h.doc, c);
  if (mode === 'at') return put(es, sub(a, c.base));
  let name = '';
  do name = 'A$C' + Math.floor(Math.random() * 0xffffffff).toString(16).toUpperCase().padStart(8, '0'); while (h.doc.block(name));
  const in1 = new Set(es.map(e => e.id)), def: BlockDef = { name, base: c.base, ents: inBlock(es, es.map((e, i) => ({ ...(c.from === h.doc ? e : reRef(e, k => (k > 0 && !in1.has(k) ? undefined : k))), id: i + 1 }))) }, ins: InsertS = { type: 'insert', def, p: a, sx: 1, sy: 1, rot: 0 };
  h.sel = new Set([h.doc.add({ ...ins, att: makeAtts(ins, (_, v) => v) })]);
  if (c.from !== h.doc) settle(h.doc, had, new Map());
  h.log(tr`Đã dán thành khối ${name}.`);
}

// ---------- Sửa khối ----------
/** Bản vẽ tạm chứa hình của khối, gốc tọa độ là điểm gốc khối. */
export function openBlock(d: Doc, def: BlockDef): Doc {
  const t = new Doc();
  t.ltypes = d.ltypes; t.setLtscale(d.ltscale); t.styles = d.styles; t.dimStyles = d.dimStyles; t.dimStyle = d.dimStyle; t.dimOver = d.dimOver;
  for (const l of d.layers) if (l.name === '0') t.updateLayer('0', l); else t.addLayer(l);
  for (const b of d.blocks) if (b !== def && !uses(b, def.name)) t.defineBlock(b);
  // Trường trong khối có khi trỏ ra đối tượng của bản vẽ: id ở đây phải lớn hơn mọi id bên đó
  t.outer = d; t.startAt(d.top + 1000000);
  const m = !def.dyn && (def.base.x || def.base.y || def.bz) ? { ...O.translate(pt(-def.base.x, -def.base.y)), ...(def.bz && { dz: -def.bz }) } : null;
  const to = def.ents.map(e => t.add(m ? O.transform(e as Shape, m) : (e as Shape), { layer: e.layer, color: e.color, ltype: e.ltype, lw: e.lw, lts: e.lts, tra: e.tra, xd: e.xd, inv: e.inv })); t.unlocal(def.ents.map(e => e.id), to); t.retie(def.ents, to);
  t.textStyle = d.textStyle; t.settle();
  return t;
}
/** Ghi bản vẽ tạm trở lại khối; cả thao tác là một bước hoàn tác. spare: khi ràng buộc không cho lưu thì cất phần đang sửa thành một khối thường tên khác (dùng cho bản tự lưu). Trả về lý do nếu không được. */
export function saveBlock(d: Doc, t: Doc, name: string, spare = false): string | null {
  const old = d.block(name), def: BlockDef = { name, base: old?.dyn ? old.base : pt(0, 0), ents: t.list(), ...(old?.dyn && { dyn: old.dyn, ...(old.bz && { bz: old.bz }) }) };
  if (uses(def, name)) return tr('Khối không thể chứa chính nó.');
  localize(t.list(), (def.ents = [...def.ents])); def.ents = def.ents.map(e => reRef(e, i => (i > 0 && !d.get(i) ? 0 : i))); // trỏ tới hình đã xóa trong lúc sửa
  const held = tiedDown(old, def.ents); if (held && !spare) return held; if (held) { def.name = freeName(d, name); delete def.dyn; def.ents = def.ents.map(({ tie, ...e }) => e as Entity); }
  d.begin();
  for (const l of t.layers) { const o = d.layers.find(x => x.name === l.name); if (!o) d.addLayer(l); else if (JSON.stringify(o) !== JSON.stringify(l)) d.updateLayer(l.name, l); }
  for (const b of t.blocks) if (d.block(b.name) !== b) d.defineBlock(b);
  d.styles = t.styles; d.dimStyles = t.dimStyles;
  d.defineBlock(def);
  d.commit();
  return null;
}
