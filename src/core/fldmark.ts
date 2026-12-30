/** Phần chữ do trường sinh ra nằm ở đâu, để tô nền xám trên màn hình (FIELDDISPLAY). Chỉ để nhìn: không in, không ghi ra file. */
import { InsertS, TextS, metrics, textBox } from './entities';
import type { BlockDef } from './blocks';
import { pt } from './geom';
import { Fld, fldOf, pieces, seenOf } from './field';
import { layout } from './mtext';
import { FONTS } from './style';
import { cellNear } from './table';

/** Khung của một đoạn chữ, tính từ điểm chèn khi chữ chưa xoay, trục y hướng lên. */
export interface Mark { x0: number; x1: number; y0: number; y1: number }
const bare = (s: string) => s.replace(/\s+/g, '');
/** Các đoạn do trường sinh ra trong chữ f.v, đếm theo ký tự không phải khoảng trắng; null khi không tách được. */
export function fldParts(f: Fld): [number, number][] | null {
  const ps = pieces(f.t), v = ps.filter(p => p.code).length === ps.length && ps.length === 1 ? [f.v] : seenOf(f); let i = 0, n = 0; const out: [number, number][] = [];
  for (const p of ps) { const s = p.code ? v[i++] : p.s; if (s === undefined) return null; const k = bare(s).length; if (p.code && k) out.push([n, n + k]); n += k; }
  return n === bare(f.v).length ? out : null;
}
let known = new WeakMap<TextS, { f: Fld; m: Mark[] }>(); FONTS.reset.push(() => { known = new WeakMap(); });
/** Khung các đoạn do trường f sinh ra trong khối chữ t; chữ hiện khác giá trị trường (đã ngắt dòng khác, thêm tiền tố) thì lấy cả khối. */
export function fldMarks(t: TextS, own: Fld): Mark[] {
  const f = full.get(own) ?? own;
  const had = known.get(t); if (had?.f === f) return had.m;
  const ls = layout(t), top = textBox(t).y1, same = bare(ls.map(l => l.runs.map(r => r.s).join('')).join('')) === bare(f.v), on = (same && fldParts(f)) || [[0, Infinity]], m: Mark[] = []; let n = 0;
  for (const l of ls) {
    const y = top - l.y;
    for (const r of l.runs) {
      const x = (k: number) => l.x + r.x + (k ? metrics.width(r.s.slice(0, k), r.h, r.look) * r.wf : 0); let a = -1, b = 0;
      const put = () => { if (a >= 0) m.push({ x0: x(a), x1: x(b), y0: y - Math.max(l.low, 0.2 * r.h), y1: y + 1.12 * r.h }); a = -1; };
      for (let i = 0; i < r.s.length; i++) { if (/\s/.test(r.s[i])) continue; if (on.some(([p, q]) => n >= p && n < q)) { if (a < 0) a = i; b = i + 1; } else put(); n++; }
      put();
    }
  }
  known.set(t, { f, m }); return m;
}
/** Trường gốc của ô, khi chữ trong hình đã ngắt dòng khác với giá trị của trường. */
const full = new WeakMap<Fld, Fld>();
const defs = new WeakMap<BlockDef, BlockDef>(), seen = new WeakMap<InsertS, InsertS>();
/** Khối dùng để hiện lên màn hình: chữ trong hình bảng mang theo trường của ô chứa nó, kể cả bảng nằm trong khối khác. Không có gì để đánh dấu thì trả lại nguyên vẹn. */
function defShown(d: BlockDef): BlockDef {
  let n = defs.get(d); if (n) return n;
  defs.set(d, d); const t = d.tab, at = t && t.cells.some(r => r.some(fldOf)) ? cellNear({ ...d, tab: t }) : null;
  const ents = d.ents.map(c => {
    if (c.type === 'insert') return tabShown(c);
    if (!at || c.type !== 'text' || c.tag) return c;
    const b = textBox(c), x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, C = Math.cos(c.rot), S = Math.sin(c.rot), q = at(pt(c.p.x + x * C - y * S, c.p.y + x * S + y * C), bare(c.s)), f = q && fldOf(q);
    if (!f) return c; const g = { t: f.t, v: c.s }; full.set(g, f); return { ...c, fld: g };
  });
  n = ents.some((c, i) => c !== d.ents[i]) ? { ...d, ents } : d; defs.set(d, n); return n;
}
export function tabShown<T extends InsertS>(e: T): T {
  const d = defShown(e.def); if (d === e.def) return e;
  let n = seen.get(e) as T | undefined; if (!n) seen.set(e, (n = { ...e, def: d })); return n;
}
