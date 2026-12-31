/** Lệnh UCS đặt hệ trục người dùng và PLAN xoay màn hình theo hệ trục. */
import { tr } from './lang';
import { G, askAng, askOpt, askPt, askText, deg, isPt, num } from './ask';
import { same as alike } from './blocks';
import { Pt, ang, cross, dist, norm, polar, pt, same, sub } from './geom';
import { type Entity, line } from './entities';
import { isPick, pickOne } from './commands2';
import { OpError } from './ops';
import type { Doc } from './doc';
import type { Cmd, Command, Runner } from './runner';
import { badSet, tileDoc } from './vports';
import { type Ucs, WORLD, isWorld, rawUcs, readUcs, ucsName, ucsOf, ucsRec, writeUcs } from './ucs';

const err = (s: string): never => { throw new OpError(s); };
/** Các hệ trục đã dùng trước đó của từng bản vẽ, cho UCS Previous. */
const past = new WeakMap<Doc, Map<number, { u: Ucs; name: string }[]>>();
const olds = (d: Doc) => { let m = past.get(d); if (!m) past.set(d, (m = new Map())); const k = d.tab && !d.port ? 1 : 0; let l = m.get(k); if (!l) m.set(k, (l = [])); return l; };
export function setUcs(h: Runner, u: Ucs, name = '', keep = true) {
  const d = tileDoc(h), now = rawUcs(d); if (keep && now) { const l = olds(d); l.push({ u: now, name: ucsName(d) }); if (l.length > 10) l.shift(); }
  const a = norm(u.a); writeUcs(d, { o: u.o, a: a < 1e-12 || a > 2 * Math.PI - 1e-12 ? 0 : a }, name); h.mem.ord = null;
}
const named = (d: Doc, n: string) => d.ucss.find(x => alike(x.name, n));
export const ucsSaved = (d: Doc, n: string): Ucs | null => { const r = named(d, n)?.rec; return r ? readUcs(r, r, r, [10, 11, 12]) : null; };
const tell = (h: Runner) => { const d = tileDoc(h), u = rawUcs(d), n = ucsName(d); h.log(!u ? tr('Hệ trục của bản vẽ nghiêng trong không gian 3D. HeronCAD đang dùng hệ trục gốc (World).') : isWorld(u) ? tr('Đang dùng hệ trục gốc (World).') : tr`Đang dùng hệ trục ${n ? `"${n}"` : tr('không tên')}: gốc ${num(u.o.x)}, ${num(u.o.y)}, trục X ở góc ${num(u.a / deg)}°.`); };

/** Hệ trục theo đối tượng e, bấm ở p. */
function along(e: Entity, p: Pt): Ucs | null {
  const by = (a: Pt, b: Pt): Ucs | null => (same(a, b) ? null : { o: a, a: ang(sub(b, a)) });
  switch (e.type) {
    case 'line': return dist(p, e.a) <= dist(p, e.b) ? by(e.a, e.b) : by(e.b, e.a);
    case 'circle': return by(e.c, p);
    case 'arc': { const [a, b] = [polar(e.c, e.r, e.a0), polar(e.c, e.r, e.a1)]; return by(e.c, dist(p, a) <= dist(p, b) ? a : b); }
    case 'poly': return e.v.length > 1 ? by(pt(e.v[0].x, e.v[0].y), pt(e.v[1].x, e.v[1].y)) : null;
    case 'text': case 'insert': return { o: e.p, a: e.rot };
    case 'dim': return { o: e.p3, a: e.kind === 'aligned' ? ang(sub(e.p2, e.p1)) : e.rot };
    case 'xline': return { o: e.p, a: ang(e.u) };
    case 'point': return { o: e.p, a: 0 };
    case 'image': return { o: e.o, a: ang(e.u) };
    default: return null;
  }
}
/** Hỏi trục X rồi phía trục Y cho gốc o; null nếu bỏ dở. */
function* axes(h: Runner, o: Pt, must: boolean): G<Ucs | null> {
  const x = yield* askPt(must ? tr('Điểm trên chiều dương trục X') : tr('Điểm trên chiều dương trục X, Enter để giữ hướng hiện tại'), { base: o, preview: q => [line(o, q)] });
  if (!isPt(x)) return must ? null : { o, a: h.ucs.a }; if (same(x, o)) return err(tr('Hai điểm trùng nhau.')); const a = ang(sub(x, o));
  const y = yield* askPt(tr('Điểm về phía dương trục Y, Enter để nhận'), { base: o, preview: q => [line(o, x), line(o, q)] });
  if (isPt(y) && cross(sub(x, o), sub(y, o)) < -1e-9) return err(tr('Trục Y ở phía này làm bản vẽ lật mặt trong không gian 3D. HeronCAD chỉ có hai chiều, hãy chỉ trục X theo chiều ngược lại.'));
  return { o, a };
}
function* cUcs(h: Runner): Cmd {
  const d = tileDoc(h); tell(h);
  const a = yield* askPt(tr('Gốc mới của hệ trục, Enter để về World'), { opts: { W: 'World', Z: tr('Quay quanh Z'), OB: tr('Theo đối tượng', 'ucs'), P: tr('Trước đó'), NA: tr('Có tên', 'ucs'), V: tr('Theo màn hình'), 3: tr('Ba điểm') } });
  if (!a || ('opt' in a && a.opt === 'W')) { setUcs(h, WORLD); return tell(h); }
  if (isPt(a)) { const u = yield* axes(h, a, false); if (u) { setUcs(h, u); tell(h); } return; }
  if (!('opt' in a)) return;
  if (a.opt === '3') { const o = yield* askPt(tr('Gốc mới của hệ trục')); if (!isPt(o)) return; const u = yield* axes(h, o, true); if (!u) return; setUcs(h, u); }
  else if (a.opt === 'Z') { const v = yield* askAng(h, tr('Góc quay quanh trục Z (độ)'), 90); if (v === null) return; setUcs(h, { o: h.ucs.o, a: h.ucs.a + v * deg }); }
  else if (a.opt === 'V') setUcs(h, { o: h.ucs.o, a: -(h.view.cam?.()?.tw ?? 0) });
  else if (a.opt === 'P') { const l = olds(d), p = l.pop(); if (!p) return h.log(tr('Không có hệ trục nào trước đó.'), true); setUcs(h, p.u, p.name && named(d, p.name) ? p.name : '', false); }
  else if (a.opt === 'OB') { const s = yield* pickOne(h, tr('Chọn đối tượng để đặt hệ trục theo')); if (!isPick(s)) return; setUcs(h, along(s.e, s.p) ?? err(tr('Không đặt được hệ trục theo đối tượng này.'))); }
  else return yield* saved(h, d);
  tell(h);
}
function* saved(h: Runner, d: Doc): Cmd {
  const o = yield* askOpt(tr('Hệ trục có tên'), { R: tr('Dùng', 'ucs'), S: tr('Lưu'), D: tr('Xóa', 'ucs'), '?': tr('Liệt kê') }, 'R');
  if (o === 'S') {
    const n = (yield* askText(tr('Tên hệ trục')))?.trim(); if (!n) return; const bad = badSet(n); if (bad) err(bad); const old = named(d, n);
    if (old && (yield* askOpt(tr`Đã có hệ trục "${n}". Ghi đè?`, { Y: tr('Có'), N: tr('Không') }, 'N')) !== 'Y') return;
    const u = ucsOf(d), v = { name: n, rec: [[70, '0'], ...ucsRec(u, [10, 11, 12]), [79, '0'], [146, '0.0']] as [number, string][] };
    d.ucss = old ? d.ucss.map(x => (x === old ? v : x)) : [...d.ucss, v]; writeUcs(d, u, n); return h.log(tr`Đã lưu hệ trục "${n}".`);
  }
  if (!d.ucss.length) return h.log(tr('Bản vẽ chưa có hệ trục nào được lưu.'), true);
  if (o === '?') { for (const x of d.ucss) { const u = ucsSaved(d, x.name); h.log(u ? tr`${x.name}: gốc ${num(u.o.x)}, ${num(u.o.y)}, trục X ở góc ${num(u.a / deg)}°` : tr`${x.name}: nghiêng trong không gian 3D`); } return; }
  const n = (yield* askText(tr`Tên hệ trục (${d.ucss.map(x => x.name).join(', ')})`, d.ucss.length === 1 ? d.ucss[0].name : undefined))?.trim(); if (!n) return; const x = named(d, n) ?? err(tr`Không có hệ trục "${n}".`);
  if (o === 'D') { d.ucss = d.ucss.filter(y => y !== x); if (alike(ucsName(d), x.name)) writeUcs(d, ucsOf(d)); return h.log(tr`Đã xóa hệ trục "${x.name}".`); }
  setUcs(h, ucsSaved(d, x.name) ?? err(tr`Hệ trục "${x.name}" nghiêng trong không gian 3D, HeronCAD không dùng được. Dữ liệu của nó vẫn được giữ trong file.`), x.name); tell(h);
}
/** Xoay màn hình cho trục X của hệ trục nằm ngang, rồi xem toàn bộ hình. */
function* cPlan(h: Runner): Cmd {
  const c = h.view.cam?.(), d = tileDoc(h); if (!c || !h.view.look) return err(tr('Lệnh PLAN dùng ở tab Model hoặc bên trong khung nhìn của layout.')); if (h.doc.port?.lock) return err(tr('Khung nhìn đang khóa tỷ lệ.'));
  const o = yield* askOpt(tr('Nhìn thẳng theo hệ trục'), { C: tr('Hiện hành'), U: tr('Có tên', 'ucs'), W: 'World' }, 'C'); let u = o === 'W' ? WORLD : h.ucs;
  if (o === 'U') { const n = (yield* askText(tr`Tên hệ trục (${d.ucss.map(x => x.name).join(', ')})`))?.trim(); if (!n) return; u = ucsSaved(d, n) ?? err(tr`Không có hệ trục "${n}".`); }
  const tw = norm(-u.a); h.view.look({ c: c.c, h: c.h, k: c.k, ...(tw && { tw }) }); h.view.extents();
}
export const UCSCMDS: Command[] = [
  { name: 'UCS', aliases: [], label: tr('Hệ trục người dùng'), group: tr('Xem'), run: cUcs },
  { name: 'PLAN', aliases: [], label: tr('Nhìn thẳng theo hệ trục'), group: tr('Xem'), run: cPlan },
];
