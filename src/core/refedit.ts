/** REFEDIT: sửa khối ngay tại chỗ đã chèn. Hình của khối nằm trong một bản vẽ tạm, đặt đúng vị trí, góc xoay, tỷ lệ của lần chèn được chọn. */
import { tr } from './lang';
import { Pt, add, pt, sub } from './geom';
import { Entity, InsertS, Shape, TextS, hitDist, textBox } from './entities';
import type { ImageS } from './image';
import { BlockDef, insertMat, same, uses } from './blocks';
import * as O from './ops';
import type { Mat } from './ops';
import type { Doc, Work } from './doc';
import { tiedDown } from './dyneval';
import { freeName } from './clip';
import type { Cmd, Runner } from './runner';
import { G, askOpt, askPt, isPt, select } from './ask';
import { boundOf } from './hatch';
import { rebond } from './bond';
import { rebondDims } from './dimbond';
import { localize, reRef } from './table';
import { isLocal, local } from './field';

type Ins = Entity & InsertS;
/** Lý do một khối không sửa tại chỗ được, hoặc null. */
export function whyNot(d: BlockDef): string | null {
  if (d.xref) return tr('Đây là bản vẽ tham chiếu: mở file gốc để sửa rồi nạp lại (lệnh XREF).');
  if (d.tol) return tr('Khung dung sai được sửa bằng lệnh TOL: bấm đúp vào khung.');
  if (d.tab) return tr('Đây là bảng: sửa bằng lệnh TABLE hoặc bấm đúp vào bảng.');
  return null;
}
/** Hình tròn vẫn là hình tròn sau phép biến đổi. */
const similar = (m: Mat) => { const k = Math.hypot(m.a, m.b); return k > 0 && Math.abs(k - Math.hypot(m.c, m.d)) < 1e-9 * k && Math.abs(m.a * m.c + m.b * m.d) < 1e-9 * k * k; };
/** Lần chèn này sửa tại chỗ được. */
export const inPlace = (d: Doc, e?: Entity): e is Ins => e?.type === 'insert' && !whyNot(e.def) && !e.def.of && d.isEditable(e) && similar(insertMat(e));
/** Từ lần chèn top đi dần vào khối con nằm ngay dưới điểm q, ngoài trước trong sau. */
export function chainAt(top: Ins, q?: Pt): Ins[] {
  const out = [top]; let m = insertMat(top);
  while (q && out.length < 20) {
    let best: Entity | null = null, bd = Infinity;
    for (const c of out.at(-1)!.def.ents) { if (c.type === 'text' && c.tag) continue; const d = hitDist(O.transform(c as Shape, m) as Entity, q); if (d < bd) { bd = d; best = c; } }
    if (best?.type !== 'insert' || whyNot(best.def) || best.def.of) break;
    out.push(best); m = O.compose(m, insertMat(best));
  }
  return out;
}

/** Phần hình học riêng của từng đối tượng: bản sao đã đổi thuộc tính vẫn giữ nguyên nó, nên nhận ra được bản gốc. */
const core = (e: Entity): object => { const x = e as unknown as Record<string, object | undefined>; return x.v ?? x.loops ?? x.a ?? x.c ?? x.o ?? x.p ?? x.p1 ?? e; };
const LOOK = ['layer', 'color', 'ltype', 'lw', 'lts', 'tra', 'xd', 'inv'], WORDS = ['s', 'fld', 'rich', 'prompt', 'tag', 'hid'];
const bare = (e: Entity): Entity => { if (!('sp' in e)) return e; const { sp: _, ...r } = e; return r as Entity; };

export class RefEdit {
  readonly def: BlockDef;
  /** Bản vẽ tạm chứa hình của khối, theo tọa độ của bản vẽ chính. */
  readonly doc: Doc;
  readonly m: Mat;
  private inv: Mat;
  /** Id đầu tiên của bản vẽ tạm. */
  private base: number;
  /** Hình đã đặt vào chỗ và bản gốc của nó trong khối. */
  private src = new Map<object | number, { placed: Entity; orig: Entity }>();
  private under: Doc; private seen: Work | undefined;
  /** chain: lần chèn trên bản vẽ rồi tới các khối con, cái cuối cùng là khối được sửa. */
  constructor(readonly main: Doc, readonly chain: Ins[]) {
    const at = chain.at(-1)!, name = at.def.name;
    this.def = main.block(name) ?? at.def;
    this.m = chain.slice(1).reduce((m, c) => O.compose(m, insertMat(c)), insertMat(chain[0]));
    if (chain.some(tilted)) throw new O.OpError(leans(name)); const inv = O.invert(this.m); if (!inv || !similar(this.m)) throw new O.OpError(uneven(name)); this.inv = inv;
    // Id trong bản vẽ tạm lớn hơn mọi id của bản vẽ chính, để hai bên không lẫn nhau
    const from = main.top + 1000000, ids = new Map(this.def.ents.map((e, i) => [e.id, from + i])), es = this.def.ents.map((e, i) => reRef({ ...O.transform(e as Shape, this.m), id: from + i } as Entity, r => (isLocal(r) ? ids.get(local(r)) ?? r : r))); this.base = from;
    bond(this.def.ents, es, ids); es.forEach((e, i) => { const s = { placed: e, orig: this.def.ents[i] }; this.src.set(core(e), s); this.src.set(e.id, s); });
    this.doc = main.stage(es, from, main.blocks.filter(b => !same(b.name, name) && !uses(b, name)));
    this.under = main.fork(); this.under.hidden = main.hidden; if (main.vp) this.under.go(0);
    const rest = prune(chain[0], chain.slice(1)); if (rest) this.under.swapIn(chain[0].id, rest as Entity); else this.under.remove(chain[0].id);
  }
  /** Phần còn lại của bản vẽ, hiện mờ phía dưới: không có hình đang sửa, không có đối tượng đã đưa vào khối, có thêm đối tượng đã bớt ra. */
  get back(): Doc {
    const w = this.doc.work, o = this.seen;
    if (w !== o) {
      const out = new Set(w?.out), put = new Map(w?.put.map(e => [e.id, e]));
      for (const id of new Set([...(o?.out ?? []), ...(o?.put ?? []).map(e => e.id), ...out, ...put.keys()])) { const e = put.get(id) ?? (out.has(id) ? undefined : this.main.get(id)); if (e) this.under.swapIn(id, e); else this.under.remove(id); }
      this.seen = w;
    }
    return this.under;
  }
  /** Đưa các đối tượng bên ngoài vào khối (REFSET, thêm). Trả về id của chúng trong bản vẽ tạm. */
  take(ids: Iterable<number>): number[] {
    const b = this.back, t = this.doc, es = [...ids].map(i => b.get(i)).filter((e): e is Entity => !!e).sort((x, y) => x.id - y.id);
    for (const e of es) { if (e.type === 'viewport') throw new O.OpError(tr('Khung nhìn không đưa vào khối được.')); if (e.type === 'insert' && (same(e.def.name, this.def.name) || uses(e.def, this.def.name))) throw new O.OpError(tr('Khối không thể chứa chính nó.')); }
    if (!es.length) return [];
    const w = t.work ?? { out: [], put: [] }, set = new Set(es.map(e => e.id)), to = es.map((e, i) => ({ ...bare(e), id: t.top + i }) as Entity);
    bond(es, to, new Map(es.map((e, i) => [e.id, to[i].id])));
    const now = new Map(es.map((e, i) => [e.id, to[i].id])), here = (r: number) => now.get(r) ?? r; to.forEach((e, i) => { to[i] = reRef(e, here); });
    t.run(() => { for (const e of t.list()) { const n = reRef(e, here); if (n !== e) t.replace(e.id, n); } t.revive(to); t.setWork({ out: [...w.out, ...[...set].filter(i => this.main.get(i) && !w.out.includes(i))], put: w.put.filter(e => !set.has(e.id)) }); });
    return to.map(e => e.id);
  }
  /** Trả các đối tượng của khối ra bản vẽ (REFSET, bớt). */
  give(ids: Iterable<number>): number {
    const t = this.doc, es = [...ids].map(i => t.get(i)).filter((e): e is Entity => !!e); if (!es.length) return 0;
    const w = t.work ?? { out: [], put: [] }; let n = Math.max(this.main.top, ...w.put.map(e => e.id + 1));
    const to = es.map(e => ({ ...e, id: n++, ...(this.main.space && { sp: this.main.space }) }) as Entity); rebond(es, to); rebondDims(es, to);
    const now = new Map(es.map((e, i) => [e.id, to[i].id])); to.forEach((e, i) => { to[i] = reRef(e, r => now.get(r) ?? (r >= this.base ? undefined : r)); });
    t.run(() => { for (const e of t.list()) { const n = reRef(e, r => now.get(r) ?? r); if (n !== e) t.replace(e.id, n); } t.setWork({ out: w.out, put: [...w.put, ...to] }); t.remove(es.map(e => e.id)); });
    return es.length;
  }
  /** Đối tượng đã sửa trở về tọa độ trong khối; phần nào không đổi thì lấy lại đúng bản gốc. */
  private home(e: Entity, id: () => number, used: Set<number>): Entity {
    const s = this.src.get(core(e)), a = e as unknown as Record<string, unknown>, b = s?.placed as unknown as Record<string, unknown>, flip = this.m.a * this.m.d - this.m.b * this.m.c < 0;
    const own = s && !used.has(s.orig.id) ? s.orig.id : id(); used.add(own);
    if (s) {
      const diff = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => k !== 'id' && k !== 'bond' && a[k] !== b[k]);
      if (e.type === 'hatch' && !e.bond && s.orig.type === 'hatch' && s.orig.bond) { const { bond, ...r } = s.orig; return { ...r, ...Object.fromEntries(diff.map(k => [k, a[k]])), id: own } as Entity; } // đã mất đường bao
      if (!diff.length) return s.orig.id === own ? s.orig : ({ ...s.orig, id: own } as Entity);
      if (diff.every(k => LOOK.includes(k) || (!flip && e.type === 'text' && WORDS.includes(k)))) { const n = { ...s.orig, id: own } as unknown as Record<string, unknown>; for (const k of diff) if (a[k] === undefined) delete n[k]; else n[k] = a[k]; return n as unknown as Entity; }
    }
    if (e.type === 'image' && e.def.ole) return { ...this.oleHome(e, (s ?? this.src.get(e.id) ?? [...this.src.values()].find(x => x.orig.type === 'image' && x.orig.def === e.def))), id: own } as Entity;
    let r = { ...O.transform(e as Shape, this.inv), id: own } as Entity; if ('bond' in r) delete r.bond;
    // Chữ trong khối lật gương được vẽ cho đọc xuôi, nên góc ghi lại phải tính từ góc gốc chứ không từ góc đang thấy
    const was = s ?? this.src.get(e.id), o = was?.orig, p = was?.placed;
    if (flip && r.type === 'text' && e.type === 'text' && o?.type === 'text' && p?.type === 'text' && (s || p.s === e.s)) { const want = o.rot - (e.rot - p.rot); if (Math.cos(r.rot - want) < 0) r = O.transform(r as TextS, O.rotation(middle(r), Math.PI)) as Entity; }
    return r;
  }
  /** Khung OLE luôn nằm ngang nên áp phép ngược sẽ phình ra: chỉ lấy phần đã dời và tỷ lệ rộng, cao đã đổi so với lúc mở. Bản chép theo hình gốc cùng nội dung; hình mới đưa vào giữ cỡ đang thấy. */
  private oleHome(e: Entity & ImageS, s?: { placed: Entity; orig: Entity }): Entity {
    const mid = (i: ImageS) => pt(i.o.x + (i.u.x + i.v.x) / 2, i.o.y + (i.u.y + i.v.y) / 2), m = this.m, k = Math.hypot(m.a, m.b), turn = Math.abs(m.b) > Math.abs(m.a); // khối xoay gần đứng: rộng và cao đổi chỗ
    const p = s?.placed.type === 'image' ? s.placed : undefined, o = s?.orig.type === 'image' ? s.orig : undefined, c = mid(e);
    let w = turn ? e.v.y / k : e.u.x / k, h = turn ? e.u.x / k : e.v.y / k, at = O.apply(this.inv, c);
    if (p && o) {
      const one = (r: number) => (Math.abs(r - 1) < 1e-9 ? 1 : r), rx = one(e.u.x / p.u.x), ry = one(e.v.y / p.v.y), d = sub(c, mid(p)); w = o.u.x * (turn ? ry : rx); h = o.v.y * (turn ? rx : ry);
      at = add(mid(o), pt(this.inv.a * d.x + this.inv.c * d.y, this.inv.b * d.x + this.inv.d * d.y));
    }
    return { ...e, o: pt(at.x - w / 2, at.y - h / 2), u: pt(w, 0), v: pt(0, h) };
  }
  /** Ghi vào bản vẽ d thành một bước hoàn tác. Trả về lý do nếu không được. */
  save(d: Doc = this.main, spare = false): string | null {
    const t = this.doc, list = t.list(), cur = d.block(this.def.name) ?? this.def;
    if (uses({ ...cur, ents: list }, cur.name)) return tr('Khối không thể chứa chính nó.');
    let next = Math.max(0, ...this.def.ents.map(e => e.id)) + 1; const used = new Set<number>(), ents = list.map(e => this.home(e, () => next++, used));
    bond(list, ents, new Map(list.map((e, i) => [e.id, ents[i].id])), i => { const e = ents[i]; return e.type === 'hatch' && e.bond?.loops === e.loops; }, i => t.get(i));
    localize(list, ents); const kept = new Set(ents.map(e => e.id)); ents.forEach((e, i) => { ents[i] = reRef(e, r => (r >= this.base || (isLocal(r) && !kept.has(local(r))) ? 0 : r)); }); // còn sót: hình đã xóa trong lúc sửa
    const held = tiedDown(cur, ents); if (held && !spare) return held;
    const w = t.work, put = new Set(w?.put.map(e => e.id)), n = (d.commit(), d.depth);
    try {
      d.run(() => {
        for (const l of t.layers) { const o = d.layers.find(x => x.name === l.name); if (!o) d.addLayer(l); else if (o !== l && JSON.stringify(o) !== JSON.stringify(l)) d.updateLayer(l.name, l); }
        for (const b of t.blocks) if (d.block(b.name) !== b) d.defineBlock(b);
        d.styles = t.styles; d.dimStyles = t.dimStyles; if (t.ltscale !== d.ltscale) d.setLtscale(t.ltscale); if (t.current !== d.current) d.setCurrent(t.current);
        d.remove(w?.out.filter(i => !put.has(i)) ?? []);
        const to = (w?.put ?? []).map(e => { if (d.get(e.id)) { d.swapIn(e.id, e); return e.id; } const { id: _, layer, color, ltype, lw, lts, tra, inv, ...g } = bare(e); return d.add(g as Shape, { layer, color, ltype, lw, lts, tra, inv }); });
        d.retie(w?.put ?? [], to);
        const at = new Map((w?.put ?? []).map((e, i) => [e.id, to[i]])), out = (r: number) => at.get(r) ?? r; // hình đã bớt ra có thể nhận id khác lúc ghi
        for (const i of to) { const e = d.get(i)!, n = reRef(e, out); if (n !== e) d.replace(i, n); } ents.forEach((e, i) => { ents[i] = reRef(e, r => (r > 0 ? out(r) : r)); });
        if (held) d.defineBlock({ name: freeName(d, cur.name), base: cur.base, ents: ents.map(({ tie, ...e }) => e as Entity) }); // bản tự lưu: khối gốc giữ nguyên, phần đang sửa thành khối thường
        else if (ents.length !== cur.ents.length || ents.some((e, i) => e !== cur.ents[i])) d.defineBlock({ ...cur, ents });
      });
    } catch (e) { d.abandon(n); throw e; }
    if (d === this.main) { d.settings(t); t.markSaved(); }
    return null;
  }
}
const tilted = (c: Ins) => !!(c as Shape).lift?.s, leans = (name: string) => tr`Khối "${name}" đang nằm nghiêng trong không gian nên không sửa tại chỗ được.`;
const uneven = (name: string) => tr`Khối "${name}" được chèn với tỷ lệ X khác tỷ lệ Y: cung tròn, chữ, kích thước vẽ tại chỗ sẽ bị méo khi ghi vào khối.`;
const middle = (t: TextS & Entity): Pt => { const b = textBox(t), x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, c = Math.cos(t.rot), s = Math.sin(t.rot); return add(t.p, pt(x * c - y * s, x * s + y * c)); };
/** Chỗ bám của kích thước, không kể vị trí đã tính: hai lần tính lệch nhau ở số lẻ cuối. */
const ids4 = (e: Entity) => (e.type === 'dim' ? e.bond?.map(({ at, t, ...p }) => p) : undefined);
/** Mặt cắt trong to còn liên kết với đường bao thì trỏ sang id mới. keep: đối tượng đã đúng, không đụng tới. */
function bond(from: readonly Entity[], to: Entity[], ids: Map<number, number>, keep: (i: number) => boolean = () => false, get?: (id: number) => Entity | undefined) {
  // Kích thước: dựng lại từ liên kết đang có, chỉ thay đối tượng khi khác bản cũ để khối không đổi thì không bị ghi lại
  if ([...from, ...to].some(e => e.type === 'dim' && e.bond)) { const next = [...to]; rebondDims(from, next, undefined, ids); next.forEach((n, i) => { const e = from[i]; if (n.type !== 'dim' || e?.type !== 'dim') return; let d: Entity = n; if (!e.bond && n.bond) { const { bond, ...r } = n; d = r as Entity; } if (JSON.stringify(ids4(d)) !== JSON.stringify(ids4(to[i]))) to[i] = d; }); }
  if (!from.some(e => e.type === 'hatch' && e.bond)) return;
  const old = new Map(from.map(e => [e.id, e])), now = new Map(to.map(e => [e.id, e]));
  from.forEach((e, i) => {
    if (e.type !== 'hatch' || !e.bond || keep(i)) return;
    const n = { ...to[i] } as Entity & typeof e, l = boundOf(e, get ?? (k => old.get(k))); delete n.bond;
    if (l?.every(v => v.every(x => ids.has(x.id)))) { const at = l.map(v => v.map(x => ids.get(x.id)!)); n.bond = { ...e.bond, loops: n.loops, ids: at, es: at.map(v => v.map(k => now.get(k)!)) }; }
    to[i] = n;
  });
}
/** Lần chèn không còn khối con nằm cuối path. */
function prune(e: Ins, path: Ins[]): Ins | null {
  if (!path.length) return null;
  return { ...e, def: { ...e.def, ents: e.def.ents.flatMap(c => { if (c !== path[0]) return [c]; const n = prune(path[0], path.slice(1)); return n ? [n as Entity] : []; }) } };
}

/** Hỏi khối cần sửa. open: bắt đầu sửa tại chỗ; whole: sửa trong khung riêng (BEDIT). */
export function* refeditCmd(h: Runner, open: (s: RefEdit) => void, whole: (d: BlockDef) => void): Cmd {
  const pre = h.sel.size === 1 ? h.doc.get([...h.sel][0]) : undefined; let top: Ins | undefined = pre?.type === 'insert' ? pre : undefined, q: Pt | undefined;
  while (!top) {
    const a = yield { kind: 'pick', msg: tr('Chọn khối cần sửa tại chỗ') }; if (!a || !('id' in a)) return;
    const e = h.doc.get(a.id)!; if (e.type !== 'insert') { h.log(tr('Đối tượng không phải khối.'), true); continue; } top = e; q = a.p;
  }
  const why = whyNot(top.def); if (why) { h.log(why, true); return; }
  if (!h.doc.isEditable(top)) { h.log(tr('Đối tượng nằm trên layer đang khóa.'), true); return; }
  if (top.def.of) { h.log(tr('Khối động đã đổi hình riêng: mở khối gốc trong khung sửa riêng (BEDIT).')); whole(top.def.of); return; }
  if (!q && top.def.ents.some(c => c.type === 'insert' && !whyNot(c.def))) { const a = yield* askPt(tr`Bấm vào khối con cần sửa, Enter để sửa khối "${top.def.name}"`, { noSnap: true }); if (isPt(a)) q = a; }
  let l = chainAt(top, q);
  if (l.length > 1) { const n = yield* askOpt(tr('Sửa khối nào, từ ngoài vào trong'), Object.fromEntries(l.map((c, i) => [String(i + 1), c.def.name])), '1'); l = l.slice(0, +n); }
  const def = h.doc.block(l.at(-1)!.def.name) ?? l.at(-1)!.def, m = l.slice(1).reduce((m, c) => O.compose(m, insertMat(c)), insertMat(l[0]));
  const lean = l.some(tilted);
  if (lean || !similar(m)) { h.log(lean ? leans(def.name) : uneven(def.name), true); if ((yield* askOpt(tr('Mở khối trong khung sửa riêng (BEDIT)?'), { Y: tr('Có'), N: tr('Không') }, 'Y')) === 'Y') whole(def); return; }
  open(new RefEdit(h.doc, l));
}
/** Đưa đối tượng bên ngoài vào khối đang sửa, hoặc trả đối tượng của khối ra bản vẽ. */
export function* refsetCmd(h: Runner, way?: 'A' | 'R'): Cmd {
  const s = h.ref; if (!s) { h.log(tr('Không có khối nào đang sửa tại chỗ.'), true); return; }
  const o = way ?? (yield* askOpt(tr('Đưa đối tượng vào khối hay bớt ra'), { A: tr('Thêm vào khối'), R: tr('Bớt ra bản vẽ') }, 'A'));
  if (o === 'R') { const es = yield* select(h, tr('Chọn đối tượng của khối cần trả ra bản vẽ, Enter để xong')); h.sel = new Set(); if (es.length) h.log(tr`Đã trả ${s.give(es.map(e => e.id))} đối tượng ra bản vẽ.`); return; }
  const pre = [...h.far]; h.takeFar(pre, true);
  const ids = pre.length ? pre : yield* outside(h, s); if (ids.length) h.log(tr`Đã đưa ${s.take(ids).length} đối tượng vào khối.`);
}
function* outside(h: Runner, s: RefEdit): G<number[]> {
  h.sel = new Set();
  try { yield { kind: 'select', msg: tr('Chọn đối tượng bên ngoài cần đưa vào khối, Enter để xong'), from: s.back }; return [...h.sel]; } finally { h.sel = new Set(); }
}
/** Kết thúc sửa tại chỗ. */
export function* refcloseCmd(h: Runner, close: (save: boolean) => void): Cmd {
  if (!h.ref) { h.log(tr('Không có khối nào đang sửa tại chỗ.'), true); return; }
  close((yield* askOpt(tr('Kết thúc sửa khối'), { S: tr('Lưu'), D: tr('Bỏ thay đổi') }, 'S')) === 'S');
}
