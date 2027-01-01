/** Thư viện khối: lấy cả file hoặc từng khối của một bản vẽ khác, kèm layer, kiểu nét, kiểu chữ và đổi đơn vị. */
import { tr } from './lang';
import type { Entity, InsertS, Props, TextS } from './entities';
import { BlockDef, same, uses } from './blocks';
import { bring, freeName, generated } from './clip';
import { stem } from './refs';
import { unitScale } from './xref';
import { pt } from './geom';
import type { Doc } from './doc';
import { inBlock } from './bond';
import { reRef } from './table';

export type Clash = 'use' | 'rename' | 'redefine';
/** Khối lấy từ nơi khác. k: tỷ lệ đổi đơn vị; lost: số ảnh và bản vẽ tham chiếu không mang theo được. */
export interface LibItem { def: BlockDef; from: Doc; k: number; lost: number }

/** Tên khối theo tên file. */
export const fileName = (file: string) => stem(file).replace(/[<>/\\":;?*|=,`]/g, '_').trim() || 'KHOI';
/** Các khối dùng được trong một bản vẽ. */
export const libBlocks = (d: Doc) => d.blocks.filter(b => !/^[*_]/.test(b.name) && !generated(b) && !b.xref && !/^BANG_ACAD_\d+$/i.test(b.name)).sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));

/** Bỏ ảnh và xref: đường dẫn của chúng tính theo file nguồn nên mang sang sẽ hỏng. Trường trỏ ra ngoài khối thành chữ thường. */
function strip(d: BlockDef): { def: BlockDef; lost: number } {
  let lost = 0; const memo = new Map<BlockDef, BlockDef>();
  const go = (d: BlockDef): BlockDef => {
    const hit = memo.get(d); if (hit) return hit;
    const ents = d.ents.flatMap((e): Entity[] => { if (e.type === 'image' || (e.type === 'insert' && e.def.xref)) { lost++; return []; } if (e.type === 'viewport') return []; e = reRef(e, i => (i > 0 ? undefined : i)); if (e.type !== 'insert') return [e]; const n = go(e.def); return [n === e.def ? e : { ...e, def: n }]; });
    const r = ents.length === d.ents.length && ents.every((e, i) => e === d.ents[i]) ? d : { ...d, ents }; memo.set(d, r); return r;
  };
  return { def: go(d), lost };
}
/** Cả bản vẽ (phần Model) thành một khối, gốc là điểm gốc của file. */
export function wholeFile(from: Doc, file: string): LibItem {
  let name = fileName(file); const es = from.list(0), ents = inBlock(es, es.map((e, i) => { const { sp, ...r } = e; return { ...r, id: i + 1 } as Entity; })), raw = { name, base: from.base, ents };
  for (let i = 1; uses(raw, name); i++) name = `${fileName(file)}_${i}`; // trong file đã có khối trùng tên file
  const { def, lost } = strip({ ...raw, name }); return { def, from, k: 1, lost };
}
export const oneBlock = (from: Doc, name: string): LibItem | null => { const b = from.block(name); return b ? { ...strip(b), from, k: 1 } : null; };

const kids = (d: BlockDef, out = new Map<string, BlockDef>()) => { for (const e of d.ents) if (e.type === 'insert') { if (!e.def.tab && !e.def.tol) { kids(e.def, out); if (!out.has(e.def.name.toLowerCase())) out.set(e.def.name.toLowerCase(), e.def); } else kids(e.def, out); } return out; };
/** Mọi định nghĩa cần mang theo, khối con đứng trước khối mẹ. */
const all = (d: BlockDef) => [...kids(d).values(), d];
const sigs = new WeakMap<BlockDef, string>();
/** Dấu nhận dạng nội dung khối: bỏ số thứ tự, làm tròn số lẻ, kiểu chữ và khối con chỉ xét tên. */
function sig(d: BlockDef): string {
  let s = sigs.get(d); if (s) return s;
  s = JSON.stringify([d.base, d.ents], (k, v) => (k === 'id' || k === 'sp' || k === 'bond' || k === 'tie' || k === 'rep' || k === 'vals' || v === undefined || (k === 'st' && v && same(String((v as { name: string }).name), 'Standard')) ? undefined : k === 't' && typeof v === 'string' ? v.replace(/_ObjId #?-?\w+/g, '_ObjId') : typeof v === 'number' ? Math.round(v * 1e6) / 1e6 + 0 : (k === 'st' || k === 'ds' || k === 'def') && v && typeof v === 'object' ? String((v as { name: string }).name).toLowerCase() : k === 'layer' ? String(v).toLowerCase() : v));
  // Thứ tự khóa trong đối tượng tùy nơi tạo ra nó
  s = JSON.stringify(JSON.parse(s), (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
  sigs.set(d, s); return s;
}
/** Tên các khối đã có trong doc với hình khác. */
export const clashes = (doc: Doc, it: LibItem): string[] => all(it.def).filter(b => { const own = doc.block(b.name); return own && own !== b && (own.xref || generated(own) || sig(own) !== sig(b)); }).map(b => b.name);

/** Đưa khối vào doc, trả về định nghĩa để chèn. Gọi bên trong một bước hoàn tác. */
export function bringBlock(doc: Doc, it: LibItem, how: Clash = 'use'): BlockDef {
  const bad = new Set(clashes(doc, it).map(n => n.toLowerCase())), ren = new Map<string, string>(), taken = new Set<string>();
  for (const n of bad) if (how === 'rename' || doc.block(n)!.xref) { const own = all(it.def).find(b => same(b.name, n))!.name; let i = 1, t = `${own}_${i}`; while (doc.block(t) || taken.has(t.toLowerCase())) t = `${own}_${++i}`; taken.add(t.toLowerCase()); ren.set(n, t); }
  bring(doc, { es: [{ type: 'insert', def: it.def, p: pt(0, 0), sx: 1, sy: 1, rot: 0, layer: '0', id: 1 } as Entity], base: pt(0, 0), layers: it.from.layers.map(({ frozen, ...l }) => l), ltypes: it.from.ltypes });
  const lay = (n: string) => doc.layers.find(l => l.name === n)?.name ?? doc.layers.find(l => same(l.name, n))?.name ?? '0', own = <T extends Props>(e: T): T => ({ ...e, layer: lay(e.layer) }), memo = new Map<BlockDef, BlockDef>();
  const go = (d: BlockDef): BlockDef => { const hit = memo.get(d); if (hit) return hit; const r = { ...d, name: ren.get(d.name.toLowerCase()) ?? d.name, ents: d.ents.map(e => { const n = own(e); return n.type === 'insert' ? ({ ...n, def: go(n.def), ...(n.att && { att: n.att.map(own) }) } as Entity) : n; }), ...(d.of && { of: go(d.of) }) }; memo.set(d, r); return r; };
  const put = (d: BlockDef): BlockDef => { const id = doc.add({ type: 'insert', def: d, p: pt(0, 0), sx: 1, sy: 1, rot: 0 }), r = (doc.get(id) as Entity & InsertS).def; doc.remove([id]); return r; };
  for (const d of all(it.def)) {
    const n = go(d), key = d.name.toLowerCase();
    if (how === 'redefine' && bad.has(key) && !ren.has(key)) { const t = freeName(doc, 'TAM'), fresh = put({ ...n, name: t }), why = doc.defineBlock({ ...fresh, name: doc.block(n.name)!.name }); doc.removeBlock(t); if (why) throw new Error(why); }
  }
  put(go(it.def));
  const r = doc.block(ren.get(it.def.name.toLowerCase()) ?? it.def.name); if (!r) throw new Error(tr`Không có khối "${it.def.name}".`); return r;
}
/** Tỷ lệ để khối vẽ ở đơn vị của file nguồn đúng kích thước trong doc. */
export const libScale = (doc: Doc, it: LibItem) => unitScale(it.from.units, doc.units) * it.k;
export const attsIn = (d: BlockDef) => d.ents.filter((e): e is Entity & TextS => e.type === 'text' && !!e.tag).length;
