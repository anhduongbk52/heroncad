/** Lệnh đường dẫn: LEADER, MLEADER, thêm và bỏ mũi tên, xếp thẳng hàng. */
import { tr } from './lang';
import { isWorld, outOf } from './ucs';
import { Pt, add, dist, pt, same, sub } from './geom';
import { Entity, bbox } from './entities';
import { G, askPt, isPt, select, askDist } from './ask';
import { isPick, pickOne } from './commands2';
import { LeadS, addTip, dropTip, landEnd, leadPath, mkLead, slideLead } from './leader';
import * as O from './ops';
import type { Cmd, Command, Runner } from './runner';

type Lead = Entity & LeadS;
/** Hỏi chữ của đường dẫn đi qua ps, gõ ngay tại chỗ chữ sẽ nằm. */
function* note(h: Runner, ps: Pt[]): G<string> { const { text, ...bare } = make(h, ps, 'x'), a = yield { kind: 'text', msg: tr('Nội dung ghi chú (gõ \\P để xuống dòng)'), def: '', at: { ...text!, s: '' }, ghost: [bare] }; return a && 'text' in a ? a.text.trim().replace(/\\P/g, '\n') : ''; }
const make = (h: Runner, ps: Pt[], s = ''): LeadS => { const u = h.ucs, e = mkLead(ps.map(h.inU), h.dimH, { s, bare: h.mem.leadBare, curved: h.mem.leadCurve }); return isWorld(u) ? e : O.transform(e, outOf(u)); }; // chữ và đoạn ngang theo trục X của hệ trục

/** LEADER: đi qua nhiều điểm rồi nhập chữ. */
function* cLeader(h: Runner): Cmd {
  const a = yield* askPt(tr('Điểm đặt mũi tên'));
  if (!isPt(a)) return;
  const ps = [a], m = h.mem;
  for (;;) {
    const q = yield* askPt(ps.length < 2 ? tr('Điểm tiếp theo') : tr('Điểm tiếp theo, Enter để nhập chữ'), { base: ps[ps.length - 1], opts: { S: m.leadCurve ? tr('Nét thẳng') : tr('Nét cong'), A: m.leadBare ? tr('Có mũi tên') : tr('Bỏ mũi tên'), ...(ps.length > 1 && { U: tr('Lùi') }) }, preview: q => (same(q, ps[ps.length - 1]) ? [] : [make(h, [...ps, q])]) });
    if (!q) break;
    if ('opt' in q) { if (q.opt === 'S') m.leadCurve = !m.leadCurve; else if (q.opt === 'A') m.leadBare = !m.leadBare; else { ps.pop(); h.last = ps[ps.length - 1]; } continue; }
    if (isPt(q) && !same(q, ps[ps.length - 1])) ps.push(q);
  }
  if (ps.length > 1) h.doc.add(make(h, ps, yield* note(h, ps)));
}
/** MLEADER: mũi tên, điểm đặt chữ, chữ; thứ tự đổi được như AutoCAD. */
function* cMleader(h: Runner): Cmd {
  const m = h.mem;
  let a: Pt | null = null;
  while (!a) {
    const q: Pt | { opt: string } | { num: number } | null = yield* askPt(m.leadLand ? tr('Điểm đặt đoạn ngang') : tr('Điểm đặt mũi tên'), { opts: { ...(m.leadLand ? { H: tr('Mũi tên trước') } : { L: tr('Đoạn ngang trước') }), O: tr('Tùy chọn', 'lead') } });
    if (!q) return;
    if (isPt(q)) { a = q; break; }
    if (!('opt' in q)) continue;
    if (q.opt !== 'O') { m.leadLand = q.opt === 'L'; continue; }
    const o = yield* pickOption(h);
    if (o === 'S') m.leadCurve = !m.leadCurve; else if (o === 'A') m.leadBare = !m.leadBare;
    else if (o === 'H') { const v = (yield* askDist(h, tr('Chiều cao chữ và mũi tên'), h.dimH, v => v > 0))!; h.setDim({ txt: v / (h.dim.scale || 1) }); }
  }
  const from = a, order = (q: Pt) => (m.leadLand ? [q, from] : [from, q]);
  const q = yield* askPt(m.leadLand ? tr('Điểm đặt mũi tên') : tr('Điểm đặt đoạn ngang'), { base: from, preview: q => (same(q, from) ? [] : [make(h, order(q))]) });
  if (!isPt(q)) return;
  if (same(q, from)) throw new O.OpError(tr('Hai điểm trùng nhau.'));
  h.doc.add(make(h, order(q), yield* note(h, order(q))));
}
function* pickOption(h: Runner): G<string | null> {
  const a = yield { kind: 'value', msg: tr('Chọn một tùy chọn'), opts: { S: h.mem.leadCurve ? tr('Nét thẳng') : tr('Nét cong'), A: h.mem.leadBare ? tr('Có mũi tên') : tr('Bỏ mũi tên'), H: tr('Cỡ chữ'), X: tr('Xong') } };
  return a && 'opt' in a ? a.opt : null;
}
function* pickLead(h: Runner): G<Lead | null> {
  const one = h.sel.size === 1 ? h.doc.get([...h.sel][0]) : undefined;
  if (one?.type === 'leader' && h.doc.isEditable(one)) return one;
  const a = yield* pickOne(h, tr('Chọn đường dẫn', 'lead'));
  if (!isPick(a)) return null;
  if (a.e.type !== 'leader') throw new O.OpError(tr('Hãy chọn một đường dẫn.'));
  return a.e;
}
/** MLEADEREDIT: bấm điểm để thêm mũi tên, R để chuyển sang bỏ mũi tên. */
function* cLeadEdit(h: Runner): Cmd {
  const e = yield* pickLead(h);
  if (!e) return;
  let del = false;
  for (;;) {
    const cur = h.doc.get(e.id) as Lead;
    const q: Pt | { opt: string } | { num: number } | null = yield* askPt(del ? tr('Bấm vào nét cần bỏ, Enter để kết thúc') : tr('Điểm đặt mũi tên thêm vào, Enter để kết thúc'), { noSnap: del, opts: del ? { A: tr('Thêm mũi tên') } : { R: tr('Bỏ mũi tên', 'lead') }, preview: q => (del ? [] : [addTip(cur, q)]) });
    if (!q) return;
    if (!isPt(q)) { del = 'opt' in q && q.opt === 'R'; continue; }
    const n = del ? dropTip(cur, q) : addTip(cur, q);
    if (n) h.doc.replace(e.id, n); else h.log(tr('Đường dẫn chỉ còn một nét. Dùng E để xóa cả đường dẫn.'), true);
  }
}
/** MLEADERALIGN: đưa chữ của các đường dẫn về thẳng hàng với một đường dẫn mẫu, theo hướng chỉ định. */
function* cLeadAlign(h: Runner): Cmd {
  const es = (yield* select(h, tr('Chọn các đường dẫn, Enter để tiếp tục'))).filter((e): e is Lead => e.type === 'leader');
  if (es.length < 2) throw new O.OpError(tr('Cần ít nhất hai đường dẫn.'));
  const r = yield* pickOne(h, tr('Chọn đường dẫn làm mốc'));
  if (!isPick(r)) return;
  if (r.e.type !== 'leader') throw new O.OpError(tr('Hãy chọn một đường dẫn.'));
  const o = r.e.arms[0].p, rest = es.filter(e => e.id !== r.e.id);
  const at = (e: Lead, q: Pt) => { // dời dọc theo phương vuông góc với trục gần hơn của hướng
    const d = sub(q, o), L = dist(o, q), u = pt(d.x / L, d.y / L), p = e.arms[0].p, flat = Math.abs(u.x) > Math.abs(u.y);
    const t = flat ? (p.x - o.x) / u.x : (p.y - o.y) / u.y;
    return slideLead(e, sub(add(o, pt(u.x * t, u.y * t)), p));
  };
  const q = yield* askPt(tr('Hướng xếp'), { base: o, preview: q => (same(q, o) ? [] : rest.map(e => at(e, q))) });
  if (!isPt(q) || same(q, o)) return;
  for (const e of rest) h.doc.replace(e.id, at(e, q));
  h.log(tr`Đã xếp ${rest.length} đường dẫn.`);
}

export const LEADERS = (K: string): Command[] => [
  { name: 'LEADER', aliases: ['LE', 'LEAD', 'QLEADER'], label: tr('Đường dẫn nhiều đoạn'), group: K, run: cLeader },
  { name: 'MLEADER', aliases: ['MLD'], label: tr('Đường dẫn'), group: K, run: cMleader },
  { name: 'MLEADEREDIT', aliases: ['MLE'], label: tr('Thêm, bỏ mũi tên'), group: K, run: cLeadEdit },
  { name: 'MLEADERALIGN', aliases: ['MLA'], label: tr('Xếp đường dẫn'), group: K, run: cLeadAlign },
];
