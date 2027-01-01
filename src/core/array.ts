/** Mảng liên kết: một khối ẩn danh gồm nhiều lần chèn cùng một khối gốc, kèm số liệu để sửa lại. */
import { tr } from './lang';
import { Pt, pt, sub } from './geom';
import { turned } from './tiles';
import { Entity, InsertS, Shape } from './entities';
import { G, askNum, askOpt, askPt, deg, isPt, num, select } from './ask';
import { pickOne } from './commands2';
import { BlockDef } from './blocks';
import { inBlock } from './bond';
import type { Doc } from './doc';
import * as O from './ops';
import type { Cmd, Command, Runner } from './runner';

/** Chữ nhật: n hàng, cột; d khoảng cách cột, hàng. Tròn: tâm c, n phần tử trên góc quét fill (độ), điểm gốc của hình ở o. */
export type ArrSpec = { k: 'R'; rows: number; cols: number; dx: number; dy: number; /** Góc của các hàng, radian: mảng tạo trong hệ trục xoay. */ a?: number } | { k: 'PO'; c: Pt; n: number; fill: number; turn: boolean; o: Pt };
export type ArrE = Entity & InsertS & { arr: ArrSpec };
export const MAX_ITEMS = 10000;
const err = (s: string): never => { throw new O.OpError(s); };
/** Tên khối ẩn danh chưa dùng. */
export const anonName = (d: Doc, but = new Set<string>()) => { let i = 1; const used = new Set([...d.blocks.map(b => b.name.toUpperCase()), ...but]); while (used.has(`*U${i}`)) i++; return `*U${i}`; };
/** Phép biến đổi của từng phần tử, kể cả phần tử gốc. */
export function placesOf(a: ArrSpec): { p: Pt; rot: number }[] {
  if (a.k === 'R') return Array.from({ length: a.rows * a.cols }, (_, i) => ({ p: turned(pt((i % a.cols) * a.dx, Math.floor(i / a.cols) * a.dy), a.a ?? 0), rot: 0 }));
  return Array.from({ length: a.n }, (_, i) => { const r = (a.fill * deg * i) / (Math.abs(a.fill) === 360 ? a.n : Math.max(1, a.n - 1)), m = O.rotation(a.c, r); return a.turn ? { p: O.apply(m, pt(0, 0)), rot: r } : { p: sub(O.apply(m, a.o), a.o), rot: 0 }; });
}
const layout = (d: Doc, item: BlockDef, a: ArrSpec): BlockDef => ({ name: anonName(d), base: pt(0, 0), ents: placesOf(a).map((q, i) => ({ type: 'insert', def: item, p: q.p, sx: 1, sy: 1, rot: q.rot, layer: '0', id: i + 1 }) as Entity) });
/** Khối gốc của mảng; null khi khối không còn đúng dạng. */
export const itemOf = (e: InsertS): BlockDef | null => { const f = e.def.ents[0]; return f?.type === 'insert' && e.def.ents.every(x => x.type === 'insert' && x.def.name === f.def.name) ? f.def : null; };
/** Tạo mảng liên kết thay cho es. */
export function mkArray(h: Runner, es: Entity[], a: ArrSpec): number {
  const d = h.doc, ents = inBlock(es);
  const item: BlockDef = { name: anonName(d), base: pt(0, 0), ents }; d.defineBlock(item); const def = layout(d, item, a); d.defineBlock(def);
  const layer = ents.some(e => e.layer === '0') ? '0' : ents[0].layer; d.remove(es.map(e => e.id)); return d.add({ type: 'insert', def: d.block(def.name)!, p: pt(0, 0), sx: 1, sy: 1, rot: 0, arr: a }, { layer });
}
/** Dựng lại mảng theo số liệu mới; lần chèn khác của cùng mảng không đổi. */
export function setArray(d: Doc, e: ArrE, a: ArrSpec, item = itemOf(e)): void {
  if (!item) return err(tr('Mảng này đã bị sửa ngoài HeronCAD nên không dựng lại được. Phân rã nó (X) để sửa từng phần tử.'));
  const def = layout(d, item, a), old = [e.def.name, itemOf(e)?.name]; d.defineBlock(def); d.replace(e.id, { ...e, def: d.block(def.name)!, arr: a } as Shape); for (const n of old) if (n && n !== item.name) d.removeBlock(n);
}
/** Phân rã hẳn thành các bản sao của đối tượng gốc. */
export const flatArray = (e: InsertS, src: (Entity | undefined)[] = []): Shape[] => { const out: Shape[] = []; for (const x of O.explode({ ...e, arr: undefined } as Shape) ?? []) { const s: (Entity | undefined)[] = [], l = (x.type === 'insert' && O.explode(x, s)) || [x]; l.forEach((y, i) => { src[out.length] = s[i]; out.push(y); }); } return out; };
const isArr = (e: Entity): e is ArrE => e.type === 'insert' && !!(e as InsertS).arr;
function* cArrayEdit(h: Runner): Cmd {
  const own = h.sel.size === 1 ? h.doc.get([...h.sel][0]) : undefined, s = own && isArr(own) ? { e: own } : yield* pickOne(h, tr('Chọn mảng')); if (!s || typeof s === 'string') return;
  if (!isArr(s.e)) return err(tr('Đối tượng này không phải mảng liên kết. Đặt ARRAYASSOCIATIVITY = 1 trước khi tạo mảng để sửa lại được sau này.'));
  const id = s.e.id, whole = (v: number) => Number.isInteger(v) && v >= 1 && v <= MAX_ITEMS; h.sel.clear();
  for (;;) {
    const e = h.doc.get(id) as ArrE, a = e.arr, put = (p: Partial<ArrSpec>) => { const n = { ...a, ...p } as ArrSpec; if ((n.k === 'R' ? n.rows * n.cols : n.n) > MAX_ITEMS) return h.log(tr`Mảng quá lớn (tối đa ${MAX_ITEMS} phần tử).`, true); setArray(h.doc, e, n); };
    if (a.k === 'R') {
      h.log(tr`Mảng ${a.rows} hàng, ${a.cols} cột, cách nhau ${num(a.dy)} và ${num(a.dx)}.`);
      const o = yield* askOpt(tr('Sửa mảng'), { R: tr('Số hàng'), COL: tr('Số cột'), S: tr('Khoảng cách'), REP: tr('Thay hình gốc'), X: tr('Xong') }, 'X'); if (o === 'X') return;
      if (o === 'R') put({ rows: (yield* askNum(tr('Số hàng'), a.rows, whole))! }); else if (o === 'COL') put({ cols: (yield* askNum(tr('Số cột'), a.cols, whole))! });
      else if (o === 'S') { const dy = (yield* askNum(tr('Khoảng cách hàng'), a.dy || 10, v => v !== 0))!, dx = (yield* askNum(tr('Khoảng cách cột'), a.dx || 10, v => v !== 0))!; put({ dx, dy }); } else yield* swapItem(h, id);
    } else {
      h.log(tr`Mảng tròn ${a.n} phần tử, góc quét ${num(a.fill)}°.`);
      const o = yield* askOpt(tr('Sửa mảng'), { I: tr('Số phần tử'), F: tr('Góc quét'), A: tr('Góc giữa hai phần tử'), ROT: tr('Xoay phần tử'), REP: tr('Thay hình gốc'), X: tr('Xong') }, 'X'); if (o === 'X') return;
      if (o === 'I') put({ n: (yield* askNum(tr('Số phần tử (kể cả gốc)'), a.n, v => whole(v) && v > 1))! }); else if (o === 'F') put({ fill: (yield* askNum(tr('Góc quét (độ)'), a.fill, v => v !== 0 && Math.abs(v) <= 360))! });
      else if (o === 'A') { const v = (yield* askNum(tr('Góc giữa hai phần tử (độ)'), Math.abs(a.fill) === 360 ? a.fill / a.n : a.fill / (a.n - 1), v => v !== 0 && Math.abs(v) < 360))!, f = v * (a.n - 1); if (Math.abs(f) >= 360 && Math.abs(Math.abs(v * a.n) - 360) > 1e-6) h.log(tr('Các phần tử sẽ chồng quá một vòng. Hãy giảm số phần tử trước.'), true); else put({ fill: Math.abs(Math.abs(v * a.n) - 360) < 1e-6 ? Math.sign(v) * 360 : f }); }
      else if (o === 'ROT') put({ turn: (yield* askOpt(tr('Xoay từng phần tử theo tâm?'), { Y: tr('Có'), N: tr('Không') }, 'Y')) === 'Y' }); else yield* swapItem(h, id);
    }
  }
}
function* swapItem(h: Runner, id: number): G<void> {
  h.sel.clear(); const es = (yield* select(h, tr('Chọn hình thay vào, Enter để tiếp tục'))).filter(x => x.id !== id && x.type !== 'viewport'); h.sel.clear(); if (!es.length) return;
  const p = yield* askPt(tr('Điểm gốc của hình mới')); if (!isPt(p)) return; const q = yield* askPt(tr('Điểm tương ứng trên phần tử gốc của mảng'), { base: p }); if (!isPt(q)) return;
  const e = h.doc.get(id) as ArrE, m = O.invert(O.compose(O.translate(e.p), O.compose(O.rotation(pt(0, 0), e.rot), O.scaling(pt(0, 0), e.sx, e.sy)))); if (!m) return;
  const ents = es.map((x, i) => { const { bond, ...g } = O.transform(O.transform(x as Shape, O.translate(sub(q, p))), m) as Entity & { bond?: unknown }; return { ...g, id: i + 1, sp: undefined } as Entity; }), item: BlockDef = { name: anonName(h.doc), base: pt(0, 0), ents };
  h.doc.defineBlock(item); setArray(h.doc, e, e.arr, h.doc.block(item.name)!);
}
/** Số liệu mảng ghi trong XDATA của lần chèn. */
export const packArr = (a: ArrSpec, f: (v: number) => string): (string | number)[] => [1001, 'HERONCAD', 1000, 'ARRAY', 1000, a.k, ...(a.k === 'R' ? [1071, a.rows, 1071, a.cols, 1040, f(a.dx), 1040, f(a.dy), ...(a.a ? [1040, f(a.a)] : [])] : [1071, a.n, 1071, a.turn ? 1 : 0, 1040, f(a.fill), 1040, f(a.c.x), 1040, f(a.c.y), 1040, f(a.o.x), 1040, f(a.o.y)])];
export function readArr(c: [number, string][], e: InsertS): ArrSpec | null {
  const i = c.findIndex((p, i) => p[0] === 1000 && p[1].trim() === 'ARRAY' && c[i - 1]?.[0] === 1001 && c[i - 1][1].trim() === 'HERONCAD'); if (i < 0) return null;
  const k = c[i + 1]?.[1].trim(), g = c.slice(i + 2, i + 9).map(p => parseFloat(p[1])), ok = (n: number, w: number) => g.slice(0, w).every(Number.isFinite) && Number.isInteger(n) && n === e.def.ents.length && !!itemOf(e);
  if (k === 'R' && ok(g[0] * g[1], 4)) return { k, rows: g[0], cols: g[1], dx: g[2], dy: g[3], ...(c[i + 6]?.[0] === 1040 && g[4] && { a: g[4] }) };
  return k === 'PO' && ok(g[0], 7) ? { k, n: g[0], turn: g[1] === 1, fill: g[2], c: pt(g[3], g[4]), o: pt(g[5], g[6]) } : null;
}
export const ARRAYS: Command[] = [
  { name: 'ARRAYEDIT', aliases: [], label: tr('Sửa mảng'), group: tr('Hiệu chỉnh'), run: cArrayEdit },
  { name: 'ARRAYASSOCIATIVITY', aliases: [], label: tr('Mảng liên kết'), group: tr('Biến'), run: function* (h) { h.mem.arrAssoc = (yield* askNum(tr('1 là mảng tạo ra sửa lại được bằng ARRAYEDIT, 0 là các bản sao rời'), h.mem.arrAssoc, v => v === 0 || v === 1))!; h.log(`ARRAYASSOCIATIVITY = ${h.mem.arrAssoc}`); } },
];
