/** Bản vẽ tham chiếu (xref): nạp hình từ file khác, gắn, gỡ, nhập hẳn vào bản vẽ. Phần đọc file do giao diện đưa vào qua RefIO. */
import { tr } from './lang';
import { Doc, Layer } from './doc';
import { BlockDef, Xref, blank, inner, same, uses } from './blocks';
import { AttS, Entity, InsertS, Props, Shape, TextS } from './entities';
import { Pt, pt } from './geom';
import type { TextStyle } from './style';
import type { DimStyle } from './dimstyle';
import { dirOf, isDep, joinPath, isAbs, stem } from './refs';
import { readDxf } from './dxf';
import { ImgDef, imgKey } from './image';

/** find: tìm file theo đường dẫn ghi trong bản vẽ host, null nếu không có hoặc người dùng không cho đọc. dxf: nội dung file, DWG đã được đổi sang DXF. */
export interface RefIO { find(host: string, paths: string[], kind?: 'img'): Promise<(string | null)[]>; dxf(file: string): Promise<string> }
/** Kết quả nạp một bản vẽ tham chiếu, chưa đưa vào bản vẽ chính. */
export interface RefPart { def: BlockDef; layers: Layer[]; ltypes: Record<string, number[]>; units?: number }

export const STATE: Record<Xref['state'], string> = { ok: tr('Đã nạp', 'xref'), missing: tr('Không tìm thấy', 'xref'), unloaded: tr('Đã tắt nạp', 'xref'), cycle: tr('Tham chiếu vòng', 'xref'), bad: tr('Không đọc được', 'xref') };

interface Names { layer(n: string): string; ltype(n: string): string; st(s: TextStyle): TextStyle; ds(s: DimStyle): DimStyle; def(d: BlockDef): BlockDef | null }
/** Chép đối tượng sang tên mới của layer, kiểu nét, kiểu chữ, kiểu kích thước và khối con. */
function remap(es: readonly Entity[], m: Names): Entity[] {
  const own = <T extends Props>(e: T): T => ({ ...e, layer: m.layer(e.layer), ...(e.ltype && e.ltype !== 'BYBLOCK' && { ltype: m.ltype(e.ltype) }) });
  const text = <T extends TextS>(t: T): T => { const { fld, ...r } = t; return { ...r, ...(t.st && { st: m.st(t.st) }) } as T; };
  return es.flatMap((e0): Entity[] => {
    const e = own(e0);
    switch (e.type) {
      case 'text': return [text(e)];
      case 'leader': return [e.text ? { ...e, text: text(e.text) } : e];
      case 'dim': return [{ ...e, ...(e.st && { st: m.st(e.st) }), ...(e.ds && { ds: m.ds(e.ds) }), ...(e.ov?.st && { ov: { ...e.ov, st: m.st(e.ov.st) } }) }];
      case 'insert': { const def = m.def(e.def); return def ? [{ ...e, def, ...(e.att && { att: e.att.map((a): AttS => own(text(a))) }) }] : []; }
      default: return [e];
    }
  });
}
const memo = <K, V>(f: (k: K) => V) => { const m = new Map<K, V>(); return (k: K): V => { if (!m.has(k)) m.set(k, f(k)); return m.get(k)!; }; };
/** Kiểu kích thước kèm kiểu chữ của nó. */
const dimBy = (st: (s: TextStyle) => TextStyle, name: (n: string) => string) => memo((s: DimStyle): DimStyle => ({ ...s, name: name(s.name), ...(s.st && { st: st(s.st) }) }));
const common = (n: string) => n === '0' || /^defpoints$/i.test(n);

/** Biến bản vẽ sub thành khối tham chiếu name; kids: các xref nằm trong nó, null là không đi theo. */
function asPart(name: string, x: Xref, sub: Doc, kids: Map<BlockDef, RefPart | null>): RefPart {
  const pre = (n: string) => (isDep(n) ? n : `${name}|${n}`), layer = memo((n: string) => (common(n) ? n : pre(n))), ltype = memo((n: string) => (n.toUpperCase() === 'CONTINUOUS' ? n : pre(n).toUpperCase()));
  const st = memo((s: TextStyle): TextStyle => ({ ...s, name: pre(s.name) }));
  const m: Names = { layer, ltype, st, ds: dimBy(st, pre), def: memo((d: BlockDef): BlockDef | null => (d.xref ? kids.get(d)?.def ?? null : { ...d, name: pre(d.name), ents: remap(d.ents, m) })) };
  const parts = [...kids.values()].filter((p): p is RefPart => !!p), on = new Set(parts.map(p => p.def.name.toLowerCase()));
  const layers: Layer[] = sub.layers.filter(l => !common(l.name) && (!isDep(l.name) || on.has(l.name.split('|')[0].toLowerCase()))).map(l => ({ ...l, name: layer(l.name), ltype: ltype(l.ltype) }));
  for (const p of parts) for (const l of p.layers) if (!layers.some(o => same(o.name, l.name))) layers.push(l);
  const ltypes: RefPart['ltypes'] = Object.assign({}, ...parts.map(p => p.ltypes)); for (const [n, v] of Object.entries(sub.ltypes)) ltypes[ltype(n)] = v;
  return { def: { name, base: sub.base, ents: remap(sub.list(0).filter(e => e.type !== 'viewport'), m), xref: x }, layers, ltypes, units: sub.units };
}

export interface RefReport { /** Tên và lý do của các xref không nạp được. */ fails: { name: string; path: string; state: Xref['state']; why?: string }[] }
/** Đọc các xref nằm trong bản vẽ host. chain: các file đang mở dở, để phát hiện tham chiếu vòng. */
async function build(list: { name: string; base: Pt; x: Xref }[], host: string, io: RefIO, chain: { file: string; name: string }[], seen: Map<string, Promise<Doc>>, rep: RefReport): Promise<RefPart[]> {
  if (!list.length) return [];
  const files = await io.find(host, list.map(r => r.x.path)), out: RefPart[] = [], home = isAbs(host) ? dirOf(host) : undefined;
  for (let i = 0; i < list.length; i++) {
    const { name, base, x: old } = list[i], { file: _, why: _w, ...keep } = old, file = files[i] ?? undefined, x: Xref = { ...keep, ...(home && !old.rel && { home }), ...(file && { file }), state: 'ok' };
    const fail = (state: Xref['state'], why?: string) => { rep.fails.push({ name, path: x.path, state, ...(why && { why }) }); out.push({ def: blank(name, base, { ...x, state, ...(why && { why }) }), layers: [], ltypes: {} }); };
    if (!file) { fail('missing'); continue; }
    if (chain.some(c => same(c.file, file)) || chain.slice(1).some(c => same(c.name, name))) { fail('cycle'); continue; }
    try {
      const k = file.toLowerCase(); let p = seen.get(k); if (!p) seen.set(k, (p = io.dxf(file).then(async t => { const d = readDxf(t).doc; await findImages(d, file, io); return d; })));
      const sub = await p, kids = new Map<BlockDef, RefPart | null>(), refs = sub.blocks.filter(b => b.xref);
      // Overlay chỉ có tác dụng ở bản vẽ gắn trực tiếp nó
      const go = refs.filter(b => !b.xref!.overlay && b.xref!.state !== 'unloaded'); refs.forEach(b => kids.set(b, null));
      if (go.length) (await build(go.map(b => ({ name: b.name, base: b.base, x: b.xref! })), file, io, [...chain, { file, name }], seen, rep)).forEach((p, j) => kids.set(go[j], p.def.xref!.state === 'cycle' ? null : p));
      out.push(asPart(name, x, sub, kids));
    } catch (e) { fail('bad', (e as Error).message); }
  }
  return out;
}
/** Tìm file của các ảnh trong doc. Trả về những ảnh không tìm thấy. */
export async function findImages(doc: Doc, host: string, io: RefIO, which: (d: ImgDef) => boolean = d => d.state !== 'unloaded'): Promise<ImgDef[]> {
  const l = doc.images().filter(which); if (!l.length) return [];
  const files = await io.find(host, l.map(d => d.path), 'img'), home = isAbs(host) ? dirOf(host) : undefined, to = new Map(l.map((d, i): [string, ImgDef] => { const { file: _, why: _w, ...k } = d, file = files[i]; return [imgKey(d), { ...k, ...(home && !d.rel && { home }), ...(file && { file }), state: file ? 'ok' : 'missing' }]; }));
  doc.editImages(d => to.get(imgKey(d)) ?? d); return [...to.values()].filter(d => d.state !== 'ok');
}
/** Nạp một file để gắn vào bản vẽ. */
export async function readRef(name: string, x: Pick<Xref, 'path' | 'overlay' | 'rel'>, host: string, io: RefIO): Promise<{ part: RefPart; report: RefReport }> {
  const report: RefReport = { fails: [] }, [part] = await build([{ name, base: pt(0, 0), x: { ...x, state: 'ok' } }], host, io, [{ file: host, name: '' }], new Map(), report);
  return { part, report };
}
/** Nạp hoặc nạp lại các xref của doc; không nêu tên thì mọi xref đang bật. Bản vẽ chỉ đổi khi đã đọc xong. */
export async function loadRefs(doc: Doc, host: string, io: RefIO, names?: string[]): Promise<RefReport> {
  const rep: RefReport = { fails: [] }, l = doc.blocks.filter(b => b.xref && (names ? names.some(n => same(n, b.name)) : b.xref.state !== 'unloaded'));
  if (!l.length) return rep;
  // AutoCAD ghi cả xref lồng vào danh sách khối của bản vẽ chính. Đọc những cái được chèn trước, cái nào đã đến qua bản vẽ mẹ thì thôi
  const seen = new Map<string, Promise<Doc>>(), read = (l: BlockDef[]) => build(l.map(b => ({ name: b.name, base: b.base, x: b.xref! })), host, io, [{ file: host, name: '' }], seen, rep);
  const used = (b: BlockDef) => !!doc.blockCount(b.name) || doc.blocks.some(o => !o.xref && uses(o, b.name)), parts = await read(l.filter(used)), deep = new Set(parts.flatMap(p => [...inner(p.def).keys()]));
  parts.push(...(await read(l.filter(b => !used(b) && !deep.has(b.name.toLowerCase())))));
  // Trong lúc chờ đọc file, xref có thể đã bị gỡ hoặc nhập hẳn
  doc.setRefs(parts.filter(p => doc.block(p.def.name)?.xref));
  return rep;
}

/** Nhập hẳn xref vào bản vẽ. bind: tên có tiền tố TEN$0$; insert: bỏ tiền tố, trùng tên thì dùng cái đang có. */
export function bindRef(doc: Doc, name: string, how: 'bind' | 'insert') {
  const d = doc.block(name)!, all = new Set([d.name.toLowerCase(), ...inner(d).keys()]);
  const free = (n: string, used: (s: string) => boolean) => { const i = n.indexOf('|'); if (i < 0) return n; const a = n.slice(0, i), b = n.slice(i + 1); if (how === 'insert') return b; let k = 0; while (used(`${a}$${k}$${b}`)) k++; return `${a}$${k}$${b}`; };
  const taken = new Set<string>(), block = (n: string): string => {
    const own = n.slice(n.lastIndexOf('|') + 1), used = (s: string) => !!doc.block(s) || taken.has(s.toLowerCase()); let r: string;
    if (own.startsWith('*')) { let i = 1; while (used(`*U${i}`)) i++; r = `*U${i}`; } else if (isDep(n)) r = free(n, used); else { r = n; if (how === 'bind') for (let k = 0; used(r); k++) r = `${d.name}$${k}$${n}`; }
    taken.add(r.toLowerCase()); return r;
  };
  const st = memo((s: TextStyle): TextStyle => ({ ...s, name: free(s.name, n => doc.styles.some(x => same(x.name, n))) }));
  const m: Names = {
    layer: memo(n => free(n, s => doc.layers.some(l => same(l.name, s)))), ltype: memo(n => free(n, s => s.toUpperCase() in doc.ltypes).toUpperCase()), st, ds: dimBy(st, n => free(n, s => !!doc.findDim(s))),
    def: memo((c: BlockDef): BlockDef => { const { xref: _, ...r } = c; let n = c.tab ? c.name : block(c.name); if (c.tol) { const b = c.name.slice(c.name.lastIndexOf('|') + 1); n = b; for (let k = 1; doc.block(n) || (n !== b && taken.has(n.toLowerCase())); k++) n = `${b.replace(/_\d+$/, '')}_${k}`; taken.add(n.toLowerCase()); } return { ...r, name: n, ents: remap(c.ents, m) }; }),
  };
  const layers = doc.layers.filter(l => all.has(l.name.split('|')[0].toLowerCase()) && isDep(l.name)).map(l => ({ ...l, name: m.layer(l.name), ltype: isDep(l.ltype) ? m.ltype(l.ltype) : l.ltype }));
  const { xref: _, ...rest } = d; for (const [n, v] of Object.entries(doc.ltypes)) if (all.has(n.split('|')[0].toLowerCase()) && isDep(n)) { const t = m.ltype(n); doc.ltypes[t] ??= v; }
  doc.bindRef({ ...rest, ents: remap(d.ents, m) }, layers);
}
/** Tên khối cho file được gắn: theo tên file, tránh trùng khối thường. */
export function refName(doc: Doc, file: string): string {
  const b = stem(file).replace(/[<>/\\":;?*|=,`]/g, '_').trim() || 'XREF'; let n = b;
  for (let i = 1; doc.block(n) && !doc.block(n)!.xref; i++) n = `${b}_${i}`;
  return n;
}
/** Số mm của một đơn vị theo mã INSUNITS. */
const MM: Record<number, number> = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 7: 1e6, 10: 914.4, 14: 100 };
/** Tỷ lệ để hai bản vẽ khác đơn vị khớp nhau. */
export const unitScale = (from = 0, to = 0) => (MM[from] && MM[to] ? MM[from] / MM[to] : 1);
export const refsOf = (d: Doc) => d.blocks.filter((b): b is BlockDef & { xref: Xref } => !!b.xref);
export const refIns = (def: BlockDef, p: Pt, k: number, rot: number): InsertS & Shape => ({ type: 'insert', def, p, sx: k, sy: k, rot });
/** Nơi đang tìm file, để báo cho người dùng. */
export const sought = (x: Xref) => x.file ?? (x.home && !isAbs(x.path) ? joinPath(x.home, x.path) : x.path);
