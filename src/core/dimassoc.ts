/** Lệnh về kích thước liên kết: DIMREASSOCIATE, DIMDISASSOCIATE và biến DIMASSOC. */
import { tr } from './lang';
import { Pt, add, dist, intersect, mul, polar, primAt, pt, sub, unit } from './geom';
import { Entity, prims, rays } from './entities';
import { G, askNum, askPt, isPt, select } from './ask';
import { isPick, pickAs, round, straight } from './commands2';
import { DimE, Slot, attach, carry, isDimE, slotAt } from './dimbond';
import type { Doc } from './doc';
import type { Cmd, Command, Runner } from './runner';

const K = tr('Kích thước');
const bare = (d: DimE): DimE => { const { bond, ...r } = d; return r as DimE; };
/** Gắn theo vị trí hiện có; trả về số điểm đã gắn. */
export function autoTie(doc: Doc, ids: readonly number[]): number {
  let n = 0; doc.run(() => { for (const id of ids) { const d = doc.get(id); if (!isDimE(d)) continue; const bond = attach(doc, d); if (bond.length) { doc.replace(id, { ...d, bond }); n++; } } }); return n;
}
function* pickDims(h: Runner, msg: string): G<DimE[]> {
  const pre = [...h.sel].map(i => h.doc.get(i)).filter(isDimE); h.sel.clear(); return pre.length ? pre : (yield* select(h, msg)).filter(isDimE);
}
const put = (h: Runner, d: DimE, slots: Slot[], on?: [Pt, Pt]) => {
  const old = (d.bond ?? []).filter(p => !slots.includes(p.s) && slotAt(d, p.s)), l = attach(h.doc, bare(d), on, on || slots.includes('c') ? undefined : slots), bond = on || slots.includes('c') ? l : [...old, ...l];
  h.doc.replace(d.id, bond.length ? { ...bare(d), bond } : bare(d)); return l.length > 0;
};
/** Hỏi chỗ bám mới cho một kích thước. Trả về 'A' khi người dùng muốn tự gắn hết, null khi dừng lệnh. */
function* redo(h: Runner, d: DimE): G<'A' | boolean> {
  const auto = { A: tr('Tự gắn theo vị trí') }, one = function* (msg: string, slot: Slot, e: DimE, more?: Record<string, string>): G<{ e: DimE; opt?: string; put: boolean }> {
    const at = slotAt(e, slot)!, a = yield* askPt(msg, { opts: more, base: at }); if (isPt(a)) return { e: carry(e, { [slot]: a }), put: true }; return { e, put: false, ...(a && 'opt' in a && { opt: a.opt }) };
  };
  if (d.kind === 'radius' || d.kind === 'diameter') {
    const a = yield* pickAs(h, tr('Chọn đường tròn hoặc cung, Enter để qua kích thước này'), a => round(a.e, a.p), tr('Đối tượng không phải đường tròn hay cung.'), { opts: auto });
    if (a === 'A') return 'A'; return isPick(a) ? put(h, carry(d, { c: a.v.c }, a.v.r), ['c']) : false;
  }
  if (d.kind === 'ordinate') { const r = yield* one(tr('Điểm cần ghi tọa độ, Enter để qua kích thước này'), 'p1', d, auto); return r.opt === 'A' ? 'A' : r.put && put(h, r.e, ['p1']); }
  if (d.kind === 'angular') {
    const r = yield* one(tr('Đỉnh góc, Enter để giữ'), 'p4', d, { ...(!d.arc && { L: tr('Hai đường thẳng') }), ...auto }); if (r.opt === 'A') return 'A';
    if (r.opt === 'L') {
      const a = yield* pickAs(h, tr('Chọn đường thẳng thứ nhất'), straight, ''); if (!isPick(a)) return false; const b = yield* pickAs(h, tr('Chọn đường thẳng thứ hai'), straight, ''); if (!isPick(b)) return false;
      const c = intersect({ k: 's', a: a.v.a, b: a.v.b }, { k: 's', a: b.v.a, b: b.v.b }, true, true)[0]; if (!c) { h.log(tr('Hai đường song song nên không có góc.'), true); return false; }
      const u = unit(sub(a.p, c)), v = unit(sub(b.p, c)), R = dist(d.p3, d.p4!), q = add(c, mul(add(u, v), R || 1)), e = rays(c, [a.v.a, a.v.b], [b.v.a, b.v.b], q); if (!e) return false;
      return put(h, { ...d, p1: e[0], p2: e[1], p4: c, p3: add(c, mul(unit(add(u, v)), R)) }, ['p1', 'p2', 'p4'], [a.p, b.p]);
    }
    const s: Slot[] = r.put ? ['p4'] : [], x = yield* one(tr('Điểm trên cạnh thứ nhất, Enter để giữ'), 'p1', r.e); if (x.put) s.push('p1'); const y = yield* one(tr('Điểm trên cạnh thứ hai, Enter để giữ'), 'p2', x.e); if (y.put) s.push('p2');
    return s.length > 0 && put(h, y.e, s);
  }
  const r = yield* one(tr('Gốc đường gióng thứ nhất, Enter để giữ'), 'p1', d, { S: tr('Chọn đối tượng'), ...auto }); if (r.opt === 'A') return 'A';
  if (r.opt === 'S') {
    const s = yield* pickAs(h, tr('Chọn đoạn thẳng, cung hoặc đường tròn'), (a): [Pt, Pt] => { if (a.e.type === 'circle') { const u = d.kind === 'linear' ? polar(pt(0, 0), 1, d.rot) : unit(sub(a.p, a.e.c)); return [add(a.e.c, mul(u, -a.e.r)), add(a.e.c, mul(u, a.e.r))]; } if (a.e.type === 'arc') { const p = prims(a.e as Entity)[0]; return [primAt(p, 0), primAt(p, 1)]; } const l = straight(a); return [l.a, l.b]; }, '');
    return isPick(s) && put(h, carry(d, { p1: s.v[0], p2: s.v[1] }), ['p1', 'p2']);
  }
  const s: Slot[] = r.put ? ['p1'] : [], q = yield* one(tr('Gốc đường gióng thứ hai, Enter để giữ'), 'p2', r.e); if (q.put) s.push('p2'); return s.length > 0 && put(h, q.e, s);
}
function* cReassoc(h: Runner): Cmd {
  const ds = yield* pickDims(h, tr('Chọn các kích thước cần gắn vào hình, Enter để tiếp tục')); if (!ds.length) return; let n = 0;
  for (let i = 0; i < ds.length; i++) {
    const d = h.doc.get(ds[i].id); if (!isDimE(d)) continue; h.sel = new Set([d.id]);
    const r = yield* redo(h, d); h.sel.clear();
    if (r === 'A') { n += autoTie(h.doc, ds.slice(i).map(e => e.id)); break; } if (r) n++;
  }
  h.log(tr`Đã gắn ${n} trong ${ds.length} kích thước vào hình.`, n === 0);
}
function* cDisassoc(h: Runner): Cmd {
  const ds = (yield* pickDims(h, tr('Chọn các kích thước cần gỡ khỏi hình, Enter để tiếp tục'))).filter(d => d.bond); for (const d of ds) h.doc.replace(d.id, bare(d));
  h.log(tr`Đã gỡ liên kết của ${ds.length} kích thước.`);
}
function* cDimAssoc(h: Runner): Cmd {
  const v = yield* askNum(tr('Kích thước mới: 2 bám vào hình và chạy theo, 1 đứng riêng'), h.doc.dimAssoc, n => n === 1 || n === 2); if (v === null) return; if (v !== h.doc.dimAssoc) h.doc.dimAssoc = v; h.log(`DIMASSOC = ${v}`);
}
export const DIMASSOCS: Command[] = [
  { name: 'DIMREASSOCIATE', aliases: ['DRE'], label: tr('Gắn kích thước vào hình'), group: K, run: cReassoc },
  { name: 'DIMDISASSOCIATE', aliases: ['DDA'], label: tr('Gỡ kích thước khỏi hình'), group: K, run: cDisassoc },
  { name: 'DIMASSOC', aliases: [], label: tr('Kích thước mới bám vào hình'), group: tr('Biến'), run: cDimAssoc },
];
