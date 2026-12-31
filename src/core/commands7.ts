/** Lệnh layout: trang giấy, khung nhìn, chuyển giữa giấy và mô hình. */
import { cView } from './views';
import { tr } from './lang';
import { Box, Pt, boxOf, pt } from './geom';
import { Entity, Shape, Vtx, bbox, poly } from './entities';
import { G, askNum, askOpt, askPt, isPt, rect, select } from './ask';
import { isPick, pickOne } from './commands2';
import type { Vp } from './doc';
import { Layout, PAPERS, ViewportS, fitVp, mkVp, paperName, roundLoop, sheetOf, toModel, toPaper } from './vport';
import { parseScale, scaleText } from './scale';
import * as O from './ops';
import type { Cmd, Command, Runner } from './runner';
import { cVports } from './vports';

const err = (s: string): never => { throw new O.OpError(s); };
const model = (h: Runner) => O.boundsOf(h.doc.visible(0) as Shape[]);
function* word(msg: string, def?: string): G<string | null> { const a = yield { kind: 'text', msg, def }; return a && 'text' in a && a.text.trim() ? a.text.trim() : null; }
/** Layout đang mở, đưa về làm việc trên giấy. */
function paper(h: Runner): Layout {
  const l = h.doc.layout ?? err(tr('Lệnh này dùng trong layout. Hãy bấm tab Layout1 ở dưới màn hình trước.'));
  if (h.doc.vp) h.go(l.id);
  return l;
}
/** Các khung nhìn cần sửa: khung đang ở bên trong, khung đang chọn, hoặc hỏi. */
function* ports(h: Runner, msg = tr('Chọn khung nhìn, Enter để tiếp tục')): G<Vp[]> {
  if (!h.doc.layout) err(tr('Lệnh này dùng trong layout. Hãy bấm tab Layout1 ở dưới màn hình trước.'));
  if (h.doc.port) return [h.doc.port];
  const es = (yield* select(h, msg)).filter((e): e is Vp => e.type === 'viewport');
  return es.length ? es : err(tr('Không có khung nhìn nào trong phần chọn.'));
}

// ---------- Layout ----------
const find = (h: Runner, n: string) => h.doc.layouts.find(l => l.name.toLowerCase() === n.toLowerCase()) ?? err(tr`Không có layout "${n}".`);
const names = (h: Runner) => h.doc.layouts.map(l => l.name).join(', ');
function* cLayout(h: Runner): Cmd {
  const d = h.doc, cur = d.layout ?? d.layouts[0];
  const o = yield* askOpt(tr('Chọn việc với layout'), { C: tr('Sao chép'), D: tr('Xóa', 'layout'), N: tr('Mới', 'layout'), R: tr('Đổi tên'), P: tr('Khổ giấy'), S: tr('Mở', 'layout'), L: tr('Liệt kê') }, 'S');
  if (o === 'L') { for (const l of d.layouts) h.log(`${l.name}: ${paperName(l)}${l.w > l.h ? tr(', ngang') : tr(', đứng')}${tr`, ${d.viewports(l.id).length} khung nhìn`}`); return; }
  if (o === 'N') { const n = yield* word(tr('Tên layout mới'), d.layoutName()), bad = n && d.badLayout(n); if (!n) return; if (bad) err(bad); h.go(d.addLayout(n, { w: cur.w, h: cur.h })); return; }
  const n = yield* word(tr`Tên layout (${names(h)})`, cur.name);
  if (!n) return;
  if (n.toLowerCase() === 'model' && o === 'S') { h.go(0); return; }
  const l = find(h, n);
  if (o === 'S') h.go(l.id);
  else if (o === 'P') {
    const p = (yield* askOpt(tr('Khổ giấy'), Object.fromEntries(Object.keys(PAPERS).map(k => [k, k])), 'A3')), land = (yield* askOpt(tr('Hướng giấy'), { L: tr('Ngang', 'giấy'), P: tr('Đứng', 'giấy') }, 'L')) === 'L', [a, b] = PAPERS[p];
    d.updateLayout(l.id, { w: land ? b : a, h: land ? a : b, raw: undefined, fresh: undefined, o: pt(0, 0), u: 1 });
  } else if (o === 'D') { d.removeLayout(l.id); h.go(d.tab); h.log(tr`Đã xóa layout ${l.name}.`); }
  else {
    const m = yield* word(tr('Tên mới'), o === 'C' ? d.layoutName(`${l.name} (`, ')') : l.name), bad = m && d.badLayout(m, o === 'R' ? l.id : 0);
    if (!m) return;
    if (bad) err(bad);
    if (o === 'R') d.updateLayout(l.id, { name: m }); else h.go(d.copyLayout(l.id, m));
  }
}

// ---------- Khung nhìn ----------
/** Vùng trong lề của tờ giấy. */
export const inner = (l: Layout): Box => { const s = sheetOf(l), g = 10 / l.u; return { x0: s.x0 + g, y0: s.y0 + g, x1: s.x1 - g, y1: s.y1 - g }; };
/** Chia khung thành các ô. */
export function split(b: Box, how: string): Box[] {
  const X = (t: number) => b.x0 + (b.x1 - b.x0) * t, Y = (t: number) => b.y0 + (b.y1 - b.y0) * t, q = (x0: number, y0: number, x1: number, y1: number) => ({ x0: X(x0), y0: Y(y0), x1: X(x1), y1: Y(y1) }), h = 1 / 2, t = 1 / 3;
  switch (how) {
    case '2V': return [q(0, 0, h, 1), q(h, 0, 1, 1)];
    case '2H': return [q(0, h, 1, 1), q(0, 0, 1, h)];
    case '3V': return [q(0, 0, t, 1), q(t, 0, 2 * t, 1), q(2 * t, 0, 1, 1)];
    case '3H': return [q(0, 2 * t, 1, 1), q(0, t, 1, 2 * t), q(0, 0, 1, t)];
    case '3A': return [q(0, h, 1, 1), q(0, 0, h, h), q(h, 0, 1, h)];
    case '3B': return [q(0, 0, 1, h), q(0, h, h, 1), q(h, h, 1, 1)];
    case '3L': return [q(0, 0, h, 1), q(h, h, 1, 1), q(h, 0, 1, h)];
    case '3R': return [q(h, 0, 1, 1), q(0, h, h, 1), q(0, 0, h, h)];
    case '4': return [q(0, h, h, 1), q(h, h, 1, 1), q(0, 0, h, h), q(h, 0, 1, h)];
    default: return [b];
  }
}
function* cMview(h: Runner): Cmd {
  const l = paper(h), d = h.doc;
  const add = (v: ViewportS) => { const id = d.add(v); made.push(id); h.sel = new Set(made); h.log(tr`Khung nhìn tỷ lệ ${scaleText(v.k * l.u)}. Bấm đúp vào trong khung để chỉnh hình, gõ VPSCALE để đổi tỷ lệ.`); };
  const made: number[] = [];
  let how = '';
  for (;;) {
    const a = yield* askPt(tr('Góc thứ nhất của khung nhìn'), { opts: how ? { F: tr('Vừa trang giấy') } : { F: tr('Vừa trang giấy'), P: tr('Đa giác'), O: tr('Từ đối tượng'), ON: tr('Bật'), OFF: tr('Tắt'), L: tr('Khóa tỷ lệ'), '2': tr('2 khung'), '3': tr('3 khung'), '4': tr('4 khung') } });
    if (!a) return;
    if (isPt(a)) {
      const b = yield* askPt(tr('Góc đối diện'), { base: a, rect: a, preview: q => split(boxOf([a, q]), how).map(x => rect(pt(x.x0, x.y0), pt(x.x1, x.y1))) });
      if (!isPt(b)) return;
      if (a.x === b.x || a.y === b.y) err(tr('Khung nhìn có cạnh bằng 0.'));
      for (const x of split(boxOf([a, b]), how)) add(mkVp(x, model(h), l.u));
      return;
    }
    const o = 'opt' in a ? a.opt : '';
    if (o === 'F') { for (const x of split(inner(l), how)) add(mkVp(x, model(h), l.u)); return; }
    if (o === '4') how = '4';
    else if (o === '2') how = '2' + (yield* askOpt(tr('Cách chia'), { H: tr('Trên dưới'), V: tr('Trái phải') }, 'V'));
    else if (o === '3') how = '3' + (yield* askOpt(tr('Cách chia'), { H: tr('Ba hàng'), V: tr('Ba cột'), A: tr('Khung lớn ở trên'), B: tr('Khung lớn ở dưới'), L: tr('Khung lớn bên trái'), R: tr('Khung lớn bên phải') }, 'R'));
    else if (o === 'P') { const v = yield* outline(h); if (v) add(cut(h, v, l.u)); return; }
    else if (o === 'O') {
      const p = yield* pickOne(h, tr('Chọn đa tuyến kín hoặc đường tròn'));
      if (!isPick(p)) return;
      const v = p.e.type === 'circle' ? roundLoop(p.e.c, p.e.r) : p.e.type === 'poly' && p.e.closed && p.e.v.length > 2 ? p.e.v.map(({ x, y, b }) => ({ x, y, b })) : err(tr('Biên khung nhìn phải là đa tuyến kín hoặc đường tròn.'));
      d.remove(p.e.id); add(cut(h, v, l.u)); return;
    } else if (o === 'L') { const on = (yield* askOpt(tr('Khóa tỷ lệ khung nhìn'), { ON: tr('Khóa'), OFF: tr('Mở khóa') }, 'ON')) === 'ON'; for (const e of yield* ports(h)) d.replace(e.id, lockVp(e, on)); return; }
    else { const off = o === 'OFF'; for (const e of yield* ports(h)) { const { off: _, ...g } = e; d.replace(e.id, off ? { ...g, off } : g); } return; }
  }
}
export const lockVp = (e: ViewportS, on: boolean): ViewportS => { const { lock: _, ...g } = e; return on ? { ...g, lock: true } : g; };
const cut = (h: Runner, v: Vtx[], u: number): ViewportS => ({ ...mkVp(bbox({ type: 'poly', closed: true, v }), model(h), u), clip: v });
function* outline(h: Runner): G<Vtx[] | null> {
  const ps: Pt[] = [];
  for (;;) {
    const q = yield* askPt(ps.length ? tr('Điểm tiếp theo, Enter để khép kín') : tr('Điểm đầu'), { base: ps.at(-1), opts: ps.length ? { U: tr('Bỏ điểm vừa vẽ') } : undefined, preview: q => (ps.length ? [poly([...ps, q], ps.length > 1)] : []) });
    if (isPt(q)) ps.push(q); else if (q && 'opt' in q) { ps.pop(); if (ps.length) h.last = ps[ps.length - 1]; } else break;
  }
  return ps.length > 2 ? poly(ps, true).v : null;
}
/** Đổi tỷ lệ, giữ tâm hình. */
export const scaleVp = (e: ViewportS, k: number): ViewportS => ({ ...e, k });
function* cVpscale(h: Runner): Cmd {
  const es = yield* ports(h), u = h.doc.layout!.u, a = yield* word(tr('Tỷ lệ khung nhìn (ví dụ 1:50), F để thấy trọn hình'), scaleText(es[0].k * u));
  if (!a) return;
  const k = /^f$/i.test(a) ? 0 : parseScale(a) ?? err(tr`Tỷ lệ "${a}" không hợp lệ. Nhập dạng 1:50, 2:1 hoặc 0.02.`), m = model(h);
  let n = 0;
  for (const e of es) { if (e.lock) continue; h.doc.replace(e.id, k ? scaleVp(e, k / u) : m ? fitVp(e, m, u) : e); n++; }
  if (n < es.length) h.log(tr`${es.length - n} khung nhìn đang khóa tỷ lệ nên giữ nguyên. Mở khóa bằng MVIEW, tùy chọn L.`, !n);
}
/** VPLAYER: ẩn, hiện layer riêng trong khung nhìn. */
function* cVplayer(h: Runner): Cmd {
  const o = yield* askOpt(tr('Layer trong khung nhìn'), { F: tr('Ẩn trong khung'), T: tr('Hiện lại'), L: tr('Liệt kê') }, 'F');
  if (o !== 'L') {
    const a = yield* word(tr('Tên các layer, cách nhau bằng dấu phẩy (* là tất cả)'));
    if (!a) return;
    const want = a.split(',').map(s => s.trim().toLowerCase()), hit = h.doc.layers.map(l => l.name).filter(n => want.includes('*') || want.includes(n.toLowerCase()));
    if (!hit.length) err(tr`Không có layer "${a}".`);
    for (const e of yield* ports(h)) { const f = new Set(e.frz); for (const n of hit) if (o === 'F') f.add(n); else f.delete(n); const { frz: _, ...g } = e; h.doc.replace(e.id, f.size ? { ...g, frz: [...f] } : g); }
    h.log(o === 'F' ? tr`Đã ẩn ${hit.length} layer trong khung nhìn.` : tr`Đã hiện lại ${hit.length} layer trong khung nhìn.`);
  } else for (const e of yield* ports(h)) h.log(e.frz?.length ? tr`Layer đang ẩn trong khung: ${e.frz.join(', ')}` : tr('Khung nhìn không ẩn layer nào.'));
}

// ---------- Giấy và mô hình ----------
function* cMspace(h: Runner): Cmd {
  const d = h.doc, l = d.layout ?? err(tr('Lệnh này dùng trong layout. Hãy bấm tab Layout1 ở dưới màn hình trước.'));
  if (d.port) { h.log(tr('Đang ở mô hình sẵn rồi.')); return; }
  const sel = [...h.sel].map(i => d.get(i)).find(e => e?.type === 'viewport'), v = (sel ?? d.viewports().filter(e => !e.off).at(-1)) as Vp | undefined;
  if (!v) err(tr('Layout chưa có khung nhìn. Dùng MV để tạo.'));
  enterVp(h, v!, l);
}
/** Vào làm việc bên trong khung nhìn. */
export function enterVp(h: Runner, v: Vp, l = h.doc.layout!) {
  if (v.off) return h.log(tr('Khung nhìn đang tắt. Bật lại bằng MVIEW, tùy chọn ON.'), true);
  if (v.tw) return h.log(tr('Khung nhìn này có hình bị xoay: HeronCAD chỉ xem và in được, hãy sửa hình ở tab Model.'), true);
  h.go(l.id, v.id);
}
function* cPspace(h: Runner): Cmd { if (!h.doc.layout) err(tr('Lệnh này dùng trong layout. Hãy bấm tab Layout1 ở dưới màn hình trước.')); h.go(h.doc.tab); }
/** CHSPACE: chuyển đối tượng giữa giấy và mô hình, hình giữ nguyên chỗ và cỡ khi nhìn qua khung. */
function* cChspace(h: Runner): Cmd {
  const d = h.doc, l = d.layout ?? err(tr('Lệnh này dùng trong layout. Hãy bấm tab Layout1 ở dưới màn hình trước.'));
  const es = (yield* select(h)).filter(e => e.type !== 'viewport'), down = !d.port;
  if (!es.length) return;
  let v = d.port as Vp;
  if (!v) { const all = d.viewports().filter(e => !e.off), b = O.boundsOf(es as Shape[]), c = b && pt((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2); v = (c && d.portAt(c)) ?? (all.length === 1 ? all[0] : err(tr('Đối tượng không nằm trên khung nhìn nào.'))); }
  const f = (p: Pt) => (down ? toModel(v!, p) : toPaper(v!, p)), o = f(pt(0, 0)), x = f(pt(1, 0)), y = f(pt(0, 1)), m: O.Mat = { a: x.x - o.x, b: x.y - o.y, c: y.x - o.x, d: y.y - o.y, e: o.x, f: o.y };
  const k = down ? 1 / v.k : v.k, out = es.map(e => { const s = O.transform(e as Shape, m); return { s: s.type === 'dim' && s.kind !== 'angular' ? { ...s, lf: (s.lf ?? 1) / k } : s, p: { layer: e.layer, color: e.color, ltype: e.ltype, lw: e.lw, lts: e.lts, tra: e.tra, inv: e.inv } }; });
  d.remove(es.map(e => e.id)); h.go(l.id, down ? v.id : 0);
  for (const { s, p } of out) d.add(s as Shape, p);
  h.go(l.id, down ? 0 : v.id);
  h.log(down ? tr`Đã chuyển ${es.length} đối tượng vào mô hình.` : tr`Đã chuyển ${es.length} đối tượng ra giấy.`);
}
function* cPslt(h: Runner): Cmd {
  const n = yield* askNum(tr('PSLTSCALE: 1 là nét đứt trong khung nhìn dài theo giấy, 0 là theo mô hình'), h.doc.pslt ? 1 : 0, v => v === 0 || v === 1);
  if (n !== null) h.doc.setPslt(n === 1);
}
export const isVp = (e?: Entity): e is Vp => e?.type === 'viewport';
export const LAYOUTS = (V: string): Command[] => [
  { name: 'LAYOUT', aliases: ['LO'], label: tr('Layout', 'lệnh'), group: V, run: cLayout },
  { name: 'MVIEW', aliases: ['MV'], label: tr('Tạo khung nhìn'), group: V, run: cMview },
  { name: '-VPORTS', aliases: [], label: tr('Chia ô màn hình (dòng lệnh)'), group: V, run: h => (h.doc.layout ? cMview(h) : cVports(h)) },
  { name: '-VIEW', aliases: ['-V'], label: tr('Khung nhìn có tên (dòng lệnh)'), group: V, run: cView },
  { name: 'VPSCALE', aliases: ['VPS'], label: tr('Tỷ lệ khung nhìn'), group: V, run: cVpscale },
  { name: 'VPLAYER', aliases: ['VPL'], label: tr('Layer trong khung nhìn'), group: V, run: cVplayer },
  { name: 'MSPACE', aliases: ['MS'], label: tr('Vào mô hình'), group: V, run: cMspace },
  { name: 'PSPACE', aliases: ['PS'], label: tr('Ra giấy'), group: V, run: cPspace },
  { name: 'MODEL', aliases: [], label: tr('Tab Model'), group: V, run: function* (h) { h.go(0); } },
  { name: 'CHSPACE', aliases: ['CHS'], label: tr('Chuyển giấy và mô hình'), group: V, run: cChspace },
  { name: 'PSLTSCALE', aliases: [], label: tr('Kiểu nét theo giấy'), group: V, run: cPslt },
];
