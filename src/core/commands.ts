/** Danh mục lệnh vẽ và hiệu chỉnh. */
import { G, askNum, askOpt, askPt, circle, deg, isPt, moved, num, others, rect, select, strip, swap } from './ask';
import { MORE, atLength, isPick, pickOne, straight, tanTanRadius } from './commands2';
import { MEASURE, areaCmd, distCmd } from './measure';
import { MORE3 } from './commands3';
import { MORE4 } from './commands4';
import { MORE5 } from './commands5';
import { generated } from './clip';
import { Pt, TAU, intersect, primAt, add, ang, bulgePrim, circle3, dist, len, mid, mul, norm, cross, dot, overlap, perp, polar, primTangent, pt, sub, unit, boxOf, same } from './geom';
import { CircleS, DimS, EllipseS, Entity, LineS, PolyS, Shape, Vtx, arcShape, isClosed, bbox, curveLen, prims, dimValue, inWindow, line, nearest, poly } from './entities';
import { bare, wid } from './width';
import * as O from './ops';
import { InsertS, HatchS, edges } from './entities';
import { PATTERNS, hatchSegs, mkHatch } from './hatch';
import { Regions, buildRegions, regionAt } from './region';
import { badName, makeAtts, tagsOf } from './blocks';
import type { Ans, Cmd, Command, Req, Runner } from './runner';

/** Đầu cuối của nét vẽ gần nhất và hướng đi ra, để vẽ nối tiếp. */
function lastEnd(h: Runner): { p: Pt; t: Pt } | null {
  const e = h.doc.visible().filter(e => e.type === 'line' || e.type === 'arc' || (e.type === 'poly' && !e.closed)).at(-1);
  if (!e) return null;
  const ps = prims(e), a = { p: primAt(ps[0], 0), t: mul(primTangent(ps[0], 0), -1) }, b = { p: primAt(ps[ps.length - 1], 1), t: primTangent(ps[ps.length - 1], 1) };
  return same(h.last, a.p) && !same(h.last, b.p) ? a : b;
}
function* cLine(h: Runner): Cmd {
  let p0 = yield* askPt('Điểm đầu, Enter để nối tiếp nét vừa vẽ');
  if (!p0) { const l = lastEnd(h); if (!l) throw new O.OpError('Chưa có nét nào để nối tiếp.'); p0 = h.last = l.p; }
  if (!isPt(p0)) return;
  const ps = [p0], ids: number[] = [];
  for (;;) {
    const base = ps[ps.length - 1];
    const a = yield* askPt('Điểm tiếp theo', { base, opts: { ...(ps.length > 2 && { C: 'Đóng' }), ...(ids.length && { U: 'Lùi' }) }, preview: q => [line(base, q)] });
    if (!a) return;
    if (isPt(a)) { if (!same(a, base, 1e-9)) { ids.push(h.doc.add(line(base, a))); ps.push(a); } }
    else if ('opt' in a) {
      if (a.opt === 'C') { h.doc.add(line(base, p0)); return; }
      h.doc.remove(ids.pop()!); ps.pop(); h.last = ps[ps.length - 1];
    }
  }
}

/** Độ phình của cung từ a tới b, rời a theo hướng t. */
const tangentBulge = (a: Pt, t: Pt, b: Pt) => { let w = norm(ang(sub(b, a)) - ang(t)); if (w > Math.PI) w -= TAU; return Math.abs(w) > 3.1 ? null : Math.tan(w / 2); };
/** Độ phình của cung a → b đi qua s; null nếu thẳng hàng nhưng s nằm ngoài. */
const bulge3 = (a: Pt, s: Pt, b: Pt) => { const u = sub(a, s), w = sub(b, s), k = cross(u, w), th = Math.atan2(Math.abs(k), dot(u, w)); return th < 1e-6 ? null : Math.tan((Math.PI - th) / 2) * (cross(sub(b, a), sub(s, a)) > 0 ? -1 : 1); };
function* cPline(h: Runner): Cmd {
  const p0 = yield* askPt('Điểm đầu');
  if (!isPt(p0)) return;
  let v: Vtx[] = [{ ...p0, b: 0 }], arc = false, closed = false, cur = { a: h.mem.plw, z: h.mem.plw };
  h.log(`Bề rộng nét hiện tại: ${num(cur.a)}.`);
  /** Đa tuyến với cạnh cuối có độ phình b, bề rộng đang đặt, tới điểm q. */
  const grow = (b: number, q: Pt): Vtx[] => { const { x, y } = v[v.length - 1]; return [...v.slice(0, -1), { x, y, b, ...wid(cur.a, cur.z) }, { x: q.x, y: q.y, b: 0 }]; };
  /** Cạnh vừa vẽ xong thì cạnh sau tiếp tục bằng bề rộng cuối của nó. */
  const accept = (n: Vtx[]) => { v = n; cur = { a: cur.z, z: cur.z }; };
  const bulge = (q: Pt) => {
    const n = v.length, a = v[n - 1];
    let d = pt(1, 0);
    if (n > 1) d = primTangent(bulgePrim(v[n - 2], a, v[n - 2].b), 1);
    let t = ang(sub(q, a)) - ang(d);
    t = norm(t); if (t > Math.PI) t -= TAU;
    return arc ? Math.tan(Math.max(-3.1, Math.min(3.1, t)) / 2) : 0;
  };
  const heading = () => (v.length > 1 ? primTangent(bulgePrim(v[v.length - 2], v[v.length - 1], v[v.length - 2].b), 1) : pt(1, 0));
  /** Hỏi điểm cuối của cung có độ phình tính theo f (null: không tạo được) rồi nối vào. */
  const arcTo = function* (base: Pt, f: (q: Pt) => number | null, msg = 'Điểm cuối cung'): G<void> {
    for (;;) {
      const q = yield* askPt(msg, { base, preview: q => { const b = same(q, base) ? null : f(q); return b === null ? [] : [{ type: 'poly', closed: false, v: grow(b, q) }]; } });
      if (!isPt(q) || same(q, base)) return;
      const b = f(q);
      if (b !== null) { accept(grow(b, q)); return; }
      h.log('Không có cung nào thỏa các giá trị này.', true);
    }
  };
  const withNext = (q: Pt): Vtx[] => grow(bulge(q), q);
  try {
    for (;;) {
      const base = v[v.length - 1];
      const a = yield* askPt(arc ? 'Điểm cuối cung' : 'Điểm tiếp theo', {
        base, opts: { ...(arc ? { L: 'Đoạn thẳng', CE: 'Tâm', S: 'Điểm thứ hai', R: 'Bán kính', D: 'Hướng', A: 'Góc ở tâm' } : { A: 'Cung', L: 'Độ dài' }), H: 'Nửa bề rộng', W: 'Bề rộng', ...(v.length > 2 && { C: 'Đóng' }), ...(v.length > 1 && { U: 'Lùi' }) },
        preview: q => [{ type: 'poly', closed: false, v: withNext(q) }],
      });
      if (!a) return;
      if (isPt(a)) { if (!same(a, base, 1e-9)) accept(withNext(a)); }
      else if ('opt' in a) {
        if (a.opt === 'W' || a.opt === 'H') {
          const k = a.opt === 'H' ? 2 : 1, n = k === 2 ? 'Nửa bề rộng' : 'Bề rộng';
          const s = (yield* askNum(`${n} đầu`, cur.a / k, x => x >= 0))!, e = (yield* askNum(`${n} cuối`, s, x => x >= 0))!;
          cur = { a: s * k, z: e * k }; h.last = base;
        } else if (!arc && a.opt === 'A') arc = true;
        else if (arc && a.opt === 'L') arc = false;
        else if (a.opt === 'L') { const l = yield* askNum('Chiều dài đoạn, theo hướng đoạn trước', undefined, x => x !== 0); if (l) { const q = add(base, mul(heading(), l)); accept(withNext(q)); h.last = q; } }
        else if (a.opt === 'A') { const g = yield* askNum('Góc ở tâm (độ, âm là cùng chiều kim đồng hồ)', undefined, x => x !== 0 && Math.abs(x) < 360); if (g) yield* arcTo(base, () => Math.tan((g * deg) / 4)); }
        else if (a.opt === 'R') {
          const r = yield* askNum('Bán kính', h.mem.polyR, x => x > 0), t = heading();
          if (r) { h.mem.polyR = r; yield* arcTo(base, q => { const s = dist(base, q) / 2 / r; return s > 1 + 1e-9 ? null : Math.tan(Math.asin(Math.min(1, s)) / 2) * (cross(t, sub(q, base)) < 0 ? -1 : 1); }); }
        } else if (a.opt === 'D') {
          const t = yield* askPt('Hướng tiếp tuyến tại điểm đầu', { base, preview: q => [line(base, q)] });
          if (isPt(t) && !same(t, base)) { h.last = base; yield* arcTo(base, q => tangentBulge(base, sub(t, base), q)); }
        } else if (a.opt === 'S') {
          const s = yield* askPt('Điểm thứ hai trên cung', { base, preview: q => [line(base, q)] });
          if (isPt(s) && !same(s, base)) yield* arcTo(base, q => bulge3(base, s, q));
        } else if (a.opt === 'CE') {
          const c = yield* askPt('Tâm cung', { base, preview: q => [line(base, q)] });
          if (isPt(c) && !same(c, base)) {
            const r = dist(c, base), a0 = ang(sub(base, c)), end = (q: Pt) => polar(c, r, ang(sub(q, c))), b = (q: Pt) => Math.tan(norm(ang(sub(q, c)) - a0) / 4);
            const put = (q: Pt): Vtx[] => grow(b(q), end(q));
            const q = yield* askPt('Điểm cuối cung (ngược chiều kim đồng hồ)', { base: c, preview: q => (same(q, c) || same(end(q), base) ? [] : [{ type: 'poly', closed: false, v: put(q) }]) });
            if (isPt(q) && !same(q, c) && !same(end(q), base)) { accept(put(q)); h.last = end(q); }
          }
        }
        else if (a.opt === 'C') { accept(grow(bulge(p0), p0).slice(0, -1)); closed = true; return; }
        else { const { x, y, w0 = 0, w1 = 0 } = v[v.length - 2]; v = [...v.slice(0, -2), { x, y, b: 0 }]; cur = { a: w0, z: w1 }; h.last = v[v.length - 1]; }
      }
    }
  } finally { h.mem.plw = cur.z; if (v.length > 1) h.doc.add({ type: 'poly', closed, v }); }
}

function* cCircle(h: Runner): Cmd {
  const a = yield* askPt('Tâm đường tròn', { opts: { '2P': '2 điểm', '3P': '3 điểm', T: 'Tiếp xúc 2 đường' } });
  if (!a) return;
  if ('opt' in a && a.opt === 'T') return yield* tanTanRadius(h);
  if (isPt(a)) {
    let k = 1;
    for (;;) {
      const r = yield* askPt(`${k === 1 ? 'Bán kính' : 'Đường kính'}${h.mem.radius ? ` <${num(h.mem.radius / k)}>` : ''}`, { base: a, num: true, opts: k === 1 ? { D: 'Đường kính' } : undefined, preview: q => (dist(a, q) > 0 ? [circle(a, dist(a, q) * k), line(a, q)] : []) });
      if (!r && !h.mem.radius) return;
      if (r && 'opt' in r) { k = 0.5; continue; }
      const v = !r ? h.mem.radius : (isPt(r) ? dist(a, r) : r.num) * k;
      if (v > 0) { h.mem.radius = v; h.doc.add(circle(a, v)); return; }
      h.log('Bán kính phải lớn hơn 0.', true);
    }
  }
  if (!('opt' in a)) return;
  const p = yield* askPt('Điểm thứ nhất');
  if (!isPt(p)) return;
  const two = (q: Pt) => circle(mid(p, q), dist(p, q) / 2);
  const q = yield* askPt('Điểm thứ hai', { base: p, preview: q => (a.opt === '2P' ? (same(p, q) ? [] : [two(q)]) : [line(p, q)]) });
  if (!isPt(q) || same(p, q)) return;
  if (a.opt === '2P') { h.doc.add(two(q)); return; }
  const three = (s: Pt) => { const o = circle3(p, q, s); return o ? [circle(o.c, o.r)] : []; };
  const s = yield* askPt('Điểm thứ ba', { base: q, preview: three });
  if (!isPt(s)) return;
  if (!three(s).length) throw new O.OpError('Ba điểm thẳng hàng.');
  h.doc.add(three(s)[0]);
}

/** Cung tâm c bắt đầu tại s, góc quét w (âm là cùng chiều kim đồng hồ). */
const arcBy = (c: Pt, s: Pt, w: number): Shape => arcShape({ k: 'a', c, r: dist(c, s), a0: ang(sub(s, c)), sw: w });
const arcEnd = (c: Pt, s: Pt, q: Pt) => arcBy(c, s, norm(ang(sub(q, c)) - ang(sub(s, c))) || TAU - 1e-9);
/** Đã có tâm và điểm đầu: hỏi điểm cuối, góc ở tâm hoặc dây cung. */
function* arcFrom(h: Runner, c: Pt, s: Pt): Cmd {
  const e = yield* askPt('Điểm cuối (ngược chiều kim đồng hồ)', { base: c, opts: { A: 'Góc ở tâm', L: 'Dây cung' }, preview: q => (same(c, q) ? [] : [arcEnd(c, s, q)]) });
  if (isPt(e)) { if (!same(c, e)) h.doc.add(arcEnd(c, s, e)); return; }
  if (!e || !('opt' in e)) return;
  if (e.opt === 'A') { const g = yield* askNum('Góc ở tâm (độ, âm là cùng chiều kim đồng hồ)', undefined, v => v !== 0 && Math.abs(v) < 360); if (g) h.doc.add(arcBy(c, s, g * deg)); return; }
  const r = dist(c, s), l = yield* askNum('Chiều dài dây cung (âm để lấy cung lớn)', undefined, v => v !== 0 && Math.abs(v) <= 2 * r);
  if (l) { const w = 2 * Math.asin(Math.min(1, Math.abs(l) / 2 / r)); h.doc.add(arcBy(c, s, l > 0 ? w : TAU - w)); }
}
function* cArc(h: Runner): Cmd {
  const a = yield* askPt('Điểm đầu của cung, Enter để nối tiếp nét vừa vẽ', { opts: { C: 'Tâm' } });
  const bow = (s: Pt, e: Pt, b: number | null): Shape[] => (b === null || same(s, e) ? [] : [O.arcFromBulge(s, e, b)]);
  if (!a) {
    const l = lastEnd(h);
    if (!l) throw new O.OpError('Chưa có nét nào để nối tiếp.');
    const q = yield* askPt('Điểm cuối cung', { base: l.p, preview: q => bow(l.p, q, tangentBulge(l.p, l.t, q)) });
    if (isPt(q)) bow(l.p, q, tangentBulge(l.p, l.t, q)).forEach(s => h.doc.add(s));
    return;
  }
  if (!isPt(a)) {
    const c = yield* askPt('Tâm cung');
    if (!isPt(c)) return;
    const s = yield* askPt('Điểm đầu', { base: c, preview: q => [line(c, q)] });
    if (isPt(s) && !same(c, s)) yield* arcFrom(h, c, s);
    return;
  }
  const b = yield* askPt('Điểm thứ hai trên cung', { base: a, opts: { C: 'Tâm', E: 'Điểm cuối' }, preview: q => [line(a, q)] });
  if (!b) return;
  if (isPt(b)) {
    const mk = (q: Pt) => { const r = O.arc3(a, b, q); return r ? [r] : []; };
    const c = yield* askPt('Điểm cuối', { base: b, preview: mk });
    if (!isPt(c)) return;
    if (!mk(c).length) throw new O.OpError('Ba điểm thẳng hàng.');
    h.doc.add(mk(c)[0]);
    return;
  }
  if (!('opt' in b)) return;
  if (b.opt === 'C') { const c = yield* askPt('Tâm cung', { base: a, preview: q => [line(a, q)] }); if (isPt(c) && !same(c, a)) yield* arcFrom(h, c, a); return; }
  const e = yield* askPt('Điểm cuối cung', { base: a, preview: q => [line(a, q)] });
  if (!isPt(e) || same(a, e)) return;
  const c = yield* askPt('Tâm cung', { base: a, opts: { A: 'Góc ở tâm', D: 'Hướng', R: 'Bán kính' }, preview: q => (same(q, a) || same(q, e) ? [] : [arcEnd(q, a, e)]) });
  if (isPt(c)) { if (!same(c, a) && !same(c, e)) h.doc.add(arcEnd(c, a, e)); return; }
  if (!c || !('opt' in c)) return;
  if (c.opt === 'A') { const g = yield* askNum('Góc ở tâm (độ, âm là cùng chiều kim đồng hồ)', undefined, v => v !== 0 && Math.abs(v) < 360); if (g) bow(a, e, Math.tan((g * deg) / 4)).forEach(s => h.doc.add(s)); }
  else if (c.opt === 'D') { const t = yield* askPt('Hướng tiếp tuyến tại điểm đầu', { base: a, preview: q => (same(q, a) ? [] : bow(a, e, tangentBulge(a, sub(q, a), e))) }); if (isPt(t) && !same(t, a)) bow(a, e, tangentBulge(a, sub(t, a), e)).forEach(s => h.doc.add(s)); }
  else {
    const half = dist(a, e) / 2, r = yield* askNum(`Bán kính (tối thiểu ${num(half)}, âm để lấy cung lớn)`, undefined, v => Math.abs(v) >= half - 1e-9 && v !== 0);
    if (r) { const w = 2 * Math.asin(Math.min(1, half / Math.abs(r))); bow(a, e, Math.tan((r > 0 ? w : TAU - w) / 4)).forEach(s => h.doc.add(s)); }
  }
}

/** Hình chữ nhật từ góc a, cạnh w và h có dấu, xoay rot; góc được bo hoặc vát nếu cạnh đủ dài. */
export function rectShape(a: Pt, w: number, h: number, rot: number, { r, d1, d2, lw = 0 }: { r: number; d1: number; d2: number; lw?: number }): PolyS {
  const W = Math.abs(w), H = Math.abs(h), flip = w * h < 0, c = [pt(0, 0), pt(w, 0), pt(w, h), pt(0, h)], v: Vtx[] = [];
  const cut = r > 0 ? [r, r] : [d1, d2], ok = cut[0] + cut[1] > 0 && cut[0] + cut[1] <= Math.min(W, H) + 1e-9;
  c.forEach((q, i) => {
    if (!ok) { v.push({ ...q, b: 0 }); return; }
    const p = add(q, mul(unit(sub(c[(i + 3) % 4], q)), cut[0])), n = add(q, mul(unit(sub(c[(i + 1) % 4], q)), cut[1]));
    if (!v.length || !same(v[v.length - 1], p, 1e-9)) v.push({ ...p, b: 0 });
    v[v.length - 1].b = r > 0 ? Math.tan(Math.PI / 8) * (flip ? -1 : 1) : 0;
    v.push({ ...n, b: 0 });
  });
  if (v.length > 4 && same(v[0], v[v.length - 1], 1e-9)) v.pop();
  const x = pt(Math.cos(rot), Math.sin(rot));
  return { type: 'poly', closed: true, v: v.map(q => ({ x: a.x + q.x * x.x - q.y * x.y, y: a.y + q.x * x.y + q.y * x.x, b: q.b, ...wid(lw) })) };
}

/** RECTANG theo AutoCAD: bo, vát và góc xoay được nhớ cho lần vẽ sau. */
function* cRect(h: Runner): Cmd {
  const m = h.mem.rect, pos = (v: number) => v > 0, nonNeg = (v: number) => v >= 0;
  const modes = [m.r ? `bo R=${num(m.r)}` : '', !m.r && (m.d1 || m.d2) ? `vát ${num(m.d1)} × ${num(m.d2)}` : '', m.rot ? `xoay ${num(m.rot)}°` : '', m.lw ? `bề rộng nét ${num(m.lw)}` : ''].filter(Boolean);
  if (modes.length) h.log(`Đang dùng: ${modes.join(', ')}.`);
  let a: Pt;
  for (;;) {
    const q = yield* askPt('Góc thứ nhất', { opts: { C: 'Vát góc', F: 'Bo góc', W: 'Bề rộng nét' } });
    if (!q) return;
    if (isPt(q)) { a = q; break; }
    if (!('opt' in q)) continue;
    if (q.opt === 'W') m.lw = (yield* askNum('Bề rộng nét (0 là nét thường)', m.lw, nonNeg))!;
    else if (q.opt === 'F') { m.r = (yield* askNum('Bán kính bo (0 là không bo)', m.r, nonNeg))!; m.d1 = m.d2 = 0; }
    else { m.d1 = (yield* askNum('Khoảng vát thứ nhất (0 là không vát)', m.d1, nonNeg))!; m.d2 = (yield* askNum('Khoảng vát thứ hai', m.d1, nonNeg))!; m.r = 0; }
  }
  const rot = () => m.rot * deg, local = (q: Pt) => { const d = sub(q, a), c = Math.cos(rot()), s = Math.sin(rot()); return pt(d.x * c + d.y * s, d.y * c - d.x * s); };
  const make = (w: number, t: number) => rectShape(a, w, t, rot(), m);
  for (;;) {
    const b = yield* askPt('Góc đối diện', { rect: a, rot: rot(), opts: { D: 'Kích thước', A: 'Diện tích', R: 'Góc xoay' }, preview: q => { const d = local(q); return [make(d.x, d.y)]; } });
    if (!b) return;
    if (isPt(b)) {
      const d = local(b);
      if (Math.abs(d.x) > 1e-9 && Math.abs(d.y) > 1e-9) { h.doc.add(make(d.x, d.y)); return; }
      h.log('Hình chữ nhật phải có chiều rộng và chiều cao.', true); h.last = a;
    } else if (!('opt' in b)) continue;
    else if (b.opt === 'R') {
      const q = yield* askPt('Góc xoay', { base: a, num: true, turn: true, preview: q => (same(a, q) ? [] : [line(a, q)]) });
      if (q && 'num' in q) m.rot = q.num; else if (isPt(q) && !same(a, q)) m.rot = norm(ang(sub(q, a))) / deg;
      h.last = a;
    } else if (b.opt === 'A') {
      const s = (yield* askNum('Diện tích', m.w * m.h, pos))!, by = yield* askOpt('Tính theo cạnh nào', { W: 'Chiều rộng', H: 'Chiều cao' }, 'W');
      const k = (yield* askNum(by === 'W' ? 'Chiều rộng' : 'Chiều cao', by === 'W' ? m.w : m.h, pos))!;
      // Phần mất ở bốn góc được bù để diện tích đúng bằng số đã nhập
      const lost = m.r ? (4 - Math.PI) * m.r * m.r : 2 * m.d1 * m.d2, cut = m.r ? 2 * m.r : m.d1 + m.d2, full = (s + lost) / k, t = cut > 0 && cut <= Math.min(k, full) ? full : s / k;
      [m.w, m.h] = by === 'W' ? [k, t] : [t, k];
      h.doc.add(make(m.w, m.h)); return;
    } else {
      m.w = (yield* askNum('Chiều rộng', m.w, pos))!;
      m.h = (yield* askNum('Chiều cao', m.h, pos))!;
      const side = (q: Pt) => { const d = local(q); return make(d.x < 0 ? -m.w : m.w, d.y < 0 ? -m.h : m.h); };
      const q = yield* askPt('Bấm chọn phía đặt hình, Enter để đặt lên trên bên phải', { noSnap: true, preview: q => [side(q)] });
      h.doc.add(isPt(q) ? side(q) : make(m.w, m.h)); return;
    }
  }
}

function* cPolygon(h: Runner): Cmd {
  const n = yield* askNum('Số cạnh', h.mem.sides, v => Number.isInteger(v) && v >= 3 && v <= 1024);
  if (!n) return;
  h.mem.sides = n;
  const c = yield* askPt('Tâm đa giác', { opts: { E: 'Theo cạnh' } });
  if (c && 'opt' in c) {
    const a = yield* askPt('Đầu thứ nhất của cạnh');
    if (!isPt(a)) return;
    const mk = (q: Pt) => { const l = dist(a, q), t = ang(sub(q, a)), ps = [a]; for (let i = 0; i < n - 1; i++) ps.push(polar(ps[i], l, t + (i * TAU) / n)); return poly(ps, true); };
    const b = yield* askPt('Đầu thứ hai của cạnh', { base: a, preview: q => (same(a, q) ? [] : [mk(q)]) });
    if (isPt(b) && !same(a, b)) h.doc.add(mk(b));
    return;
  }
  if (!isPt(c)) return;
  const kind = yield* askOpt('Nội tiếp hay ngoại tiếp đường tròn?', { I: 'Nội tiếp', C: 'Ngoại tiếp' }, 'I');
  const mk = (r: number, a: number) => {
    const k = kind === 'I' ? 0 : Math.PI / n, R = r / Math.cos(k);
    return poly(Array.from({ length: n }, (_, i) => polar(c, R, a + k + (i * TAU) / n)), true);
  };
  const r = yield* askPt('Bán kính', { base: c, num: true, preview: q => (same(q, c) ? [] : [mk(dist(c, q), ang(sub(q, c)))]) });
  if (isPt(r)) { if (!same(r, c)) h.doc.add(mk(dist(c, r), ang(sub(r, c)))); }
  else if (r && 'num' in r && r.num > 0) h.doc.add(mk(r.num, kind === 'I' ? Math.PI / 2 : -Math.PI / 2));
}

function* cEllipse(h: Runner): Cmd {
  let arc = false, a = yield* askPt('Đầu trục thứ nhất', { opts: { A: 'Cung elip', C: 'Tâm' } });
  if (a && 'opt' in a && a.opt === 'A') { arc = true; a = yield* askPt('Đầu trục thứ nhất của cung elip', { opts: { C: 'Tâm' } }); }
  if (!a) return;
  let c: Pt, u: Pt;
  if (isPt(a)) {
    const p = a, b = yield* askPt('Đầu kia của trục', { base: p, preview: q => [line(p, q)] });
    if (!isPt(b) || same(p, b)) return;
    c = mid(p, b); u = sub(b, c);
  } else {
    const o = yield* askPt('Tâm elip');
    if (!isPt(o)) return;
    const b = yield* askPt('Đầu trục', { base: o, preview: q => [line(o, q)] });
    if (!isPt(b) || same(b, o)) return;
    c = o; u = sub(b, o);
  }
  const l = len(u);
  const mk = (r: number): EllipseS => (r <= l ? { type: 'ellipse', c, mj: u, ratio: r / l, a0: 0, a1: TAU } : { type: 'ellipse', c, mj: mul(perp(unit(u)), r), ratio: l / r, a0: 0, a1: TAU });
  const b = yield* askPt('Bán trục thứ hai', { base: c, num: true, opts: { R: 'Góc nghiêng' }, preview: q => (same(q, c) ? [] : [mk(dist(q, c))]) });
  let r = isPt(b) ? dist(b, c) : b && 'num' in b ? b.num : 0;
  if (b && 'opt' in b) { const g = yield* askNum('Góc nghiêng của đường tròn quanh trục (0 đến 89.4 độ)', undefined, v => Math.abs(v) <= 89.4); if (g === null) return; r = l * Math.cos(g * deg); }
  if (!(r > 0)) return;
  const e = mk(r);
  if (!arc) { h.doc.add(e); return; }
  // Góc đo từ trục thứ nhất; tham số elip khác góc thật nên phải đổi
  const par = (dir: number) => { const w = dir - ang(e.mj); return norm(Math.atan2(Math.sin(w) / e.ratio, Math.cos(w))); }, a0 = ang(u);
  const s = yield* askPt('Góc đầu (độ, tính từ trục thứ nhất)', { base: c, num: true, preview: q => [e, line(c, q)] });
  if (!s || 'opt' in s) return;
  const d0 = isPt(s) ? ang(sub(s, c)) : a0 + s.num * deg, t0 = par(d0), cut = (d: number): EllipseS => ({ ...e, a0: t0, a1: par(d) });
  const t = yield* askPt('Góc cuối (độ)', { base: c, num: true, opts: { I: 'Góc quét' }, preview: q => (same(q, c) ? [] : [cut(ang(sub(q, c)))]) });
  if (!t) return;
  if ('opt' in t) { const g = yield* askNum('Góc quét (độ)', 180, v => v > 0 && v <= 360); if (g) h.doc.add(cut(d0 + g * deg)); return; }
  h.doc.add(cut(isPt(t) ? ang(sub(t, c)) : a0 + t.num * deg));
}

function* cPoint(h: Runner): Cmd { for (;;) { const p = yield* askPt('Vị trí điểm'); if (!isPt(p)) return; h.doc.add({ type: 'point', p }); } }

/** Kiểu căn chữ như AutoCAD: tên, căn ngang, căn đứng. */
const JUST: Record<string, [string, 0 | 1 | 2, 0 | 1 | 2 | 3]> = {
  L: ['trái', 0, 0], C: ['giữa', 1, 0], R: ['phải', 2, 0], M: ['chính giữa', 1, 2], TL: ['trên trái', 0, 3], TC: ['trên giữa', 1, 3], TR: ['trên phải', 2, 3],
  ML: ['giữa trái', 0, 2], MC: ['tâm', 1, 2], MR: ['giữa phải', 2, 2], BL: ['dưới trái', 0, 1], BC: ['dưới giữa', 1, 1], BR: ['dưới phải', 2, 1],
};
function* cText(h: Runner): Cmd {
  let p: Pt;
  for (;;) {
    const a = yield* askPt(`Điểm chèn chữ (căn ${JUST[h.mem.just][0]}, kiểu ${h.doc.textStyle.name})`, { opts: { J: 'Căn lề', S: 'Kiểu chữ' } });
    if (!a) return;
    if (isPt(a)) { p = a; break; }
    if (!('opt' in a)) continue;
    if (a.opt === 'J') { h.mem.just = yield* askOpt('Căn theo', Object.fromEntries(Object.entries(JUST).map(([k, v]) => [k, v[0]])), h.mem.just); continue; }
    const n = yield { kind: 'text', msg: `Tên kiểu chữ (${h.doc.styles.map(s => s.name).join(', ')})`, def: h.doc.textStyle.name }, s = n && 'text' in n && h.doc.styles.find(s => s.name.toLowerCase() === n.text.trim().toLowerCase());
    if (s) h.doc.textStyle = s; else h.log('Không có kiểu chữ này. Dùng ST để tạo.', true);
  }
  const height = yield* askNum('Chiều cao chữ', h.mem.textH, v => v > 0);
  if (!height) return;
  h.mem.textH = height;
  const rot = (yield* askNum('Góc xoay (độ)', h.mem.textRot)) ?? 0;
  h.mem.textRot = rot;
  const a = yield { kind: 'text', msg: 'Nội dung (gõ \\P để xuống dòng)' };
  if (a && 'text' in a && a.text.trim()) h.doc.add({ type: 'text', p, h: height, rot: rot * deg, s: a.text.replace(/\\P/g, '\n'), ha: JUST[h.mem.just][1], va: JUST[h.mem.just][2] });
}
function* cEditText(h: Runner): Cmd {
  let e = h.sel.size === 1 ? h.doc.get([...h.sel][0]) : undefined;
  if (e?.type !== 'text' && e?.type !== 'dim' && e?.type !== 'insert') {
    const a = yield { kind: 'pick', msg: 'Chọn chữ, kích thước hoặc khối có thuộc tính' };
    if (!a || !('id' in a)) return;
    e = h.doc.get(a.id);
  }
  if (e?.type === 'text') {
    const a = yield { kind: 'text', msg: 'Nội dung mới', def: e.s.replace(/\n/g, '\\P') };
    if (a && 'text' in a && a.text.trim()) h.doc.replace(e.id, { ...e, s: a.text.replace(/\\P/g, '\n') });
  } else if (e?.type === 'dim') {
    const a = yield { kind: 'text', msg: 'Chữ kích thước (<> là giá trị đo)', def: e.text ?? '<>' };
    if (a && 'text' in a) h.doc.replace(e.id, { ...e, text: a.text.trim() === '<>' || !a.text.trim() ? undefined : a.text });
  } else if (e?.type === 'insert' && e.att?.length) {
    const att = [...e.att];
    for (let i = 0; i < att.length; i++) { const t = tagsOf(e.def).find(x => x.tag === att[i].tag), a = yield { kind: 'text', msg: t?.prompt || att[i].tag, def: att[i].s }; if (a && 'text' in a) att[i] = { ...att[i], s: a.text }; }
    h.doc.replace(e.id, { ...e, att });
  } else throw new O.OpError('Đối tượng không có chữ để sửa.');
}

function* cErase(h: Runner): Cmd { const es = yield* select(h); h.doc.remove(es.map(e => e.id)); if (es.length) h.log(`Đã xóa ${es.length} đối tượng.`); }

/** Độ dời nhập thẳng dạng x,y, tính từ gốc tọa độ. */
function* shiftBy(es: Entity[]): G<Pt | null> { const q = yield* askPt('Độ dời x,y', { base: pt(0, 0), noSnap: true, preview: q => moved(es, O.translate(q)) }); return isPt(q) ? q : null; }
function* cMove(h: Runner): Cmd {
  const es = yield* select(h);
  if (!es.length) return;
  const go = (d: Pt) => es.forEach(e => h.doc.replace(e.id, O.transform(e as Shape, O.translate(d))));
  const a = yield* askPt('Điểm gốc', { opts: { D: 'Độ dời' } });
  if (!a) return;
  if (!isPt(a)) { h.last = pt(0, 0); const d = yield* shiftBy(es); if (d) go(d); return; }
  const b = yield* askPt('Điểm đến, Enter để lấy điểm gốc làm độ dời', { base: a, preview: q => moved(es, O.translate(sub(q, a))) });
  if (!b) go(a); else if (isPt(b)) go(sub(b, a));
}
/** Nhiều bản sao cách đều trên một đường thẳng. */
function* copyRow(h: Runner, es: Entity[], a: Pt): G<void> {
  const n = yield* askNum('Số bản, kể cả bản gốc', h.mem.copyN, v => Number.isInteger(v) && v > 1 && v * es.length <= 100000);
  if (!n) return;
  h.mem.copyN = n;
  let fit = false;
  for (;;) {
    const at = (q: Pt) => Array.from({ length: n - 1 }, (_, i) => O.translate(mul(sub(q, a), (i + 1) / (fit ? n - 1 : 1))));
    const b = yield* askPt(fit ? 'Vị trí bản cuối cùng' : 'Vị trí bản thứ hai', { base: a, opts: fit ? { S: 'Theo khoảng cách' } : { F: 'Dàn đều tới điểm cuối' }, preview: q => at(q).slice(0, Math.max(1, Math.floor(400 / es.length))).flatMap(m => moved(es, m)) });
    if (!b) return;
    if (!isPt(b)) { fit = !fit; continue; }
    for (const m of at(b)) es.forEach(e => h.doc.add(O.transform(e as Shape, m), strip(e)));
    h.log(`Đã sao chép thành ${n} bản.`);
    return;
  }
}
function* cCopy(h: Runner): Cmd {
  const es = yield* select(h);
  if (!es.length) return;
  const put = (d: Pt) => es.forEach(e => h.doc.add(O.transform(e as Shape, O.translate(d)), strip(e)));
  let a: Pt;
  for (;;) {
    const q = yield* askPt(`Điểm gốc (chép ${h.mem.copyOne ? 'một lần' : 'nhiều lần'})`, { opts: { D: 'Độ dời', O: h.mem.copyOne ? 'Chép nhiều lần' : 'Chép một lần' } });
    if (!q) return;
    if (isPt(q)) { a = q; break; }
    if (!('opt' in q)) continue;
    if (q.opt === 'O') { h.mem.copyOne = !h.mem.copyOne; continue; }
    h.last = pt(0, 0);
    const d = yield* shiftBy(es);
    if (d) put(d);
    return;
  }
  const marks: number[] = [];
  for (;;) {
    const b = yield* askPt(marks.length ? 'Điểm đến, Enter để kết thúc' : 'Điểm đến, Enter để lấy điểm gốc làm độ dời', { base: a, opts: { A: 'Sao chép đều', ...(marks.length && { U: 'Lùi' }) }, preview: q => moved(es, O.translate(sub(q, a))) });
    if (!b) { if (!marks.length) put(a); return; }
    if ('opt' in b && b.opt === 'U') { h.doc.back(marks.pop()!); continue; }
    marks.push(h.doc.mark());
    if (isPt(b)) put(sub(b, a)); else yield* copyRow(h, es, a);
    if (h.mem.copyOne) return;
  }
}
function* cRotate(h: Runner): Cmd {
  const es = yield* select(h);
  if (!es.length) return;
  const o = yield* askPt('Tâm xoay');
  if (!isPt(o)) return;
  let copy = false, ref = 0;
  for (;;) {
    const a = yield* askPt(ref ? 'Góc mới (độ)' : 'Góc xoay (độ)', { base: o, num: true, turn: true, opts: { ...(!copy && { C: 'Sao chép' }), R: 'Tham chiếu' }, preview: q => [line(o, q), ...moved(es, O.rotation(o, ang(sub(q, o)) - ref))] });
    if (!a) return;
    if ('opt' in a) {
      if (a.opt === 'C') { copy = true; continue; }
      const r = yield* askPt('Góc tham chiếu (độ), hoặc điểm thứ nhất', { num: true });
      if (!r) return;
      if (isPt(r)) { const s = yield* askPt('Điểm thứ hai', { base: r, preview: q => [line(r, q)] }); if (!isPt(s) || same(r, s)) return; ref = ang(sub(s, r)); } else if ('num' in r) ref = r.num * deg;
      continue;
    }
    const m = O.rotation(o, (isPt(a) ? ang(sub(a, o)) : a.num * deg) - ref);
    es.forEach(e => { const s = O.transform(e as Shape, m); if (copy) h.doc.add(s, strip(e)); else h.doc.replace(e.id, s); });
    return;
  }
}
function* cScale(h: Runner): Cmd {
  const es = yield* select(h);
  if (!es.length) return;
  const o = yield* askPt('Điểm gốc');
  if (!isPt(o)) return;
  let copy = false, k = 0;
  while (!k) {
    const a = yield* askPt('Hệ số tỷ lệ', { base: o, num: true, opts: { ...(!copy && { C: 'Sao chép' }), R: 'Tham chiếu' }, preview: q => (same(q, o) ? [] : [line(o, q), ...moved(es, O.scaling(o, dist(o, q)))]) });
    if (!a) return;
    if (!('opt' in a)) { const v = isPt(a) ? dist(o, a) : a.num; if (v > 0) k = v; else h.log('Hệ số phải lớn hơn 0.', true); continue; }
    if (a.opt === 'C') { copy = true; continue; }
    const r = yield* askPt('Chiều dài tham chiếu, hoặc điểm thứ nhất', { num: true });
    let d0 = 0;
    if (isPt(r)) { const s = yield* askPt('Điểm thứ hai', { base: r, preview: q => [line(r, q)] }); if (isPt(s)) d0 = dist(r, s); } else if (r && 'num' in r) d0 = r.num;
    if (d0 <= 0) return;
    const n = yield* askPt('Chiều dài mới', { base: o, num: true, preview: q => (same(q, o) ? [] : [line(o, q), ...moved(es, O.scaling(o, dist(o, q) / d0))]) });
    const d1 = isPt(n) ? dist(o, n) : n && 'num' in n ? n.num : 0;
    if (d1 <= 0) return;
    k = d1 / d0;
  }
  es.forEach(e => { const s = O.transform(e as Shape, O.scaling(o, k)); if (copy) h.doc.add(s, strip(e)); else h.doc.replace(e.id, s); });
}
function* cMirror(h: Runner): Cmd {
  const es = yield* select(h);
  if (!es.length) return;
  const a = yield* askPt('Điểm thứ nhất của trục đối xứng');
  if (!isPt(a)) return;
  const b = yield* askPt('Điểm thứ hai', { base: a, preview: q => (same(a, q) ? [] : [line(a, q), ...moved(es, O.mirroring(a, q))]) });
  if (!isPt(b) || same(a, b)) return;
  const del = yield* askOpt('Xóa đối tượng gốc?', { Y: 'Có', N: 'Không' }, 'N');
  es.forEach(e => { const s = O.transform(e as Shape, O.mirroring(a, b)); if (del === 'Y') h.doc.replace(e.id, s); else h.doc.add(s, strip(e)); });
}

function* cOffset(h: Runner): Cmd {
  const m = h.mem;
  let d: number | null = m.offset;
  for (;;) {
    const a = yield { kind: 'value', msg: `Khoảng cách (${m.offErase ? 'xóa' : 'giữ'} đối tượng gốc, layer ${m.offCur ? 'hiện hành' : 'của gốc'})`, num: true, def: num(m.offset), opts: { T: 'Qua điểm', E: 'Xóa gốc', L: 'Layer' } };
    if (!a) break;
    if ('num' in a) { if (a.num <= 0) throw new O.OpError('Khoảng cách phải lớn hơn 0.'); d = m.offset = a.num; break; }
    if (!('opt' in a)) continue;
    if (a.opt === 'T') { d = null; break; }
    if (a.opt === 'E') m.offErase = (yield* askOpt('Xóa đối tượng gốc sau khi tạo?', { Y: 'Có', N: 'Không' }, m.offErase ? 'Y' : 'N')) === 'Y';
    else m.offCur = (yield* askOpt('Đặt đối tượng mới lên layer', { C: 'Hiện hành', S: 'Của gốc' }, m.offCur ? 'C' : 'S')) === 'C';
  }
  const marks: number[] = [];
  for (;;) {
    const s = yield { kind: 'pick', msg: 'Chọn đối tượng cần tạo song song, Enter để kết thúc', opts: marks.length ? { U: 'Lùi' } : undefined };
    if (!s) return;
    if ('opt' in s) { h.doc.back(marks.pop()!); continue; }
    if (!('id' in s)) continue;
    const src = h.doc.get(s.id)!;
    let e: Shape = src, multi = false;
    const mk = (q: Pt) => O.offset(e, O.sideOf(e, q) * (d ?? nearest(e, q)?.d ?? 0));
    for (;;) {
      const q = yield* askPt((d === null ? 'Điểm đi qua' : 'Chọn phía') + (multi ? ', Enter để chọn đối tượng khác' : ''), { noSnap: d !== null, opts: multi ? { ...(marks.length && { U: 'Lùi' }) } : { M: 'Tạo nhiều lần' }, preview: q => { try { return [mk(q)]; } catch { return []; } } });
      if (!q) break;
      if (!isPt(q)) { if ('opt' in q && q.opt === 'M') multi = true; else if (marks.length) { h.doc.back(marks.pop()!); e = src; if (!marks.length) break; } continue; }
      try {
        const n = mk(q), at = h.doc.mark(), p = strip(src);
        h.doc.add(n, m.offCur ? { ...p, layer: h.doc.current } : p);
        marks.push(at); e = n;
      } catch (x) { if (!(x instanceof O.OpError)) throw x; h.log(x.message, true); }
      if (!multi) break;
    }
    if (m.offErase && e !== src) h.doc.remove(src.id);
  }
}

function* trimExtend(h: Runner, extend: boolean): Cmd {
  const [act, alt] = extend ? ['kéo dài', 'cắt'] : ['cắt', 'kéo dài'], marks: number[] = [];
  let edge: Set<number> | null = null; // null: mọi đối tượng đều là biên
  const bounds = (e: Entity, near: boolean) => { const b = near ? others(h, e) : h.doc.visible().filter(o => o.id !== e.id); return edge ? b.filter(o => edge!.has(o.id)) : b; };
  const ext = (e: Entity, p: Pt) => O.extendTo(e as Shape, p, bounds(e, false));
  /** Cắt hoặc kéo dài một đối tượng tại p; false nếu không có biên phù hợp. */
  const one = (e: Entity, p: Pt, ex: boolean): boolean => {
    if (ex) { const r = ext(e, p); if (r) h.doc.replace(e.id, r); return !!r; }
    const r = O.trimAt(e, p, bounds(e, true));
    if (!r) return false;
    const at = h.doc.mark(); swap(h, e, r.keep);
    if (edge?.has(e.id)) for (const x of h.doc.since(at)) edge.add(x); // phần còn lại vẫn là biên
    return true;
  };
  /** Làm lần lượt tại mọi chỗ các đoạn ps cắt qua đối tượng. */
  const sweepOver = (ps: Pt[], inside?: Pt[]) => {
    const segs = ps.slice(1).map((b, i) => line(ps[i], b)).flatMap(prims), hits: Pt[] = [];
    for (const e of h.doc.visible()) if (h.doc.isEditable(e) && e.type !== 'hatch') {
      const on = prims(e).flatMap(p => segs.flatMap(s => intersect(p, s)));
      if (on.length) hits.push(...on); else if (inside && inWindow(e, boxOf(inside), false)) { const n = nearest(e, mid(inside[0], inside[1])); if (n) hits.push(n.p); }
    }
    const at = h.doc.mark();
    let done = 0;
    for (const p of hits) { const e = h.hit(p, 1e-6); if (e && one(e, p, extend)) done++; }
    if (done) marks.push(at);
    h.log(done ? `Đã ${act} ${done} chỗ.` : `Không có chỗ nào ${act} được.`, !done);
  };
  for (;;) {
    const a = yield {
      kind: 'pick', msg: `Chọn phần cần ${act} (Shift+chọn để ${alt}), Enter để kết thúc`,
      opts: { T: edge ? 'Đổi biên' : 'Chọn biên', F: 'Đường quét', C: 'Khung quét', ...(!extend && { R: 'Xóa đối tượng' }), ...(marks.length && { U: 'Lùi' }) },
      preview: (id, p, shift) => { const e = h.doc.get(id)!; if (extend !== shift) { const r = ext(e, p); return r ? [r] : []; } const r = O.trimAt(e, p, bounds(e, true)); return r ? [r.cut] : []; },
    };
    if (!a) return;
    if ('opt' in a) {
      if (a.opt === 'U') h.doc.back(marks.pop()!);
      else if (a.opt === 'T') { h.sel.clear(); const es = yield* select(h, 'Chọn các đường biên, Enter để dùng mọi đối tượng'); edge = es.length ? new Set(es.map(e => e.id)) : null; h.sel.clear(); }
      else if (a.opt === 'R') { h.sel.clear(); const es = yield* select(h, 'Chọn đối tượng cần xóa, Enter để tiếp tục'); if (es.length) { marks.push(h.doc.mark()); h.doc.remove(es.map(e => e.id)); } h.sel.clear(); }
      else if (a.opt === 'C') {
        const p = yield* askPt('Góc thứ nhất của khung quét', { noSnap: true });
        if (!isPt(p)) continue;
        const q = yield* askPt('Góc đối diện', { box: p, noSnap: true });
        if (isPt(q)) sweepOver([p, pt(q.x, p.y), q, pt(p.x, q.y), p], [p, q]);
      } else {
        const ps: Pt[] = [];
        for (;;) { const q = yield* askPt(ps.length ? 'Điểm tiếp theo, Enter để thực hiện' : 'Điểm đầu của đường quét', { noSnap: true, base: ps.at(-1), preview: q => (ps.length ? [poly([...ps, q])] : []) }); if (!isPt(q)) break; ps.push(q); }
        if (ps.length > 1) sweepOver(ps);
      }
      continue;
    }
    if (!('id' in a)) continue;
    const ex = extend !== a.shift, at = h.doc.mark();
    if (one(h.doc.get(a.id)!, a.p, ex)) marks.push(at);
    else h.log(ex ? 'Không có đường biên phía này để kéo dài tới.' : 'Đối tượng không có giao điểm phù hợp để cắt. Dùng R để xóa.', true);
  }
}

function* cornerCmd(h: Runner, fillet: boolean): Cmd {
  const m = h.mem, marks: number[] = [];
  const spec = (sharp = false): O.Corner => (sharp ? { d1: 0, d2: 0 } : fillet ? { r: m.fillet } : m.chAng ? { d1: m.chLen, a: m.chAng * deg } : { d1: m.ch1, d2: m.ch2 });
  type Side = { e: Entity; p: Pt };
  /** Tính kết quả cho hai cạnh; ném OpError kèm lý do nếu không làm được. */
  const solve = (f: Side, s: Side, sharp: boolean): { put: [number, Shape][]; join: Shape | null } => {
    if (f.e.type === 'line' && s.e.type === 'line' && f.e.id !== s.e.id) { const r = O.cornerLines(f.e, f.p, s.e, s.p, spec(sharp)); return { put: [[f.e.id, r.l1], [s.e.id, r.l2]], join: r.join }; }
    if (s.e.type === 'poly' && f.e.id === s.e.id) {
      const e = s.e, n = e.v.length, i = Math.min(n - 1, Math.floor(nearest(e, f.p)!.u)), j = Math.min(n - 1, Math.floor(nearest(e, s.p)!.u));
      const k = (i + 1) % n === j ? j : (j + 1) % n === i ? i : -1;
      if (k < 0) throw new O.OpError('Hai cạnh phải kề nhau.');
      const r = O.cornerPoly(e, k, spec(sharp), k === i);
      return { put: [[e.id, r]], join: m.noTrim && r !== e ? O.arcFromBulge(r.v[k], r.v[k + 1], r.v[k].b) : null };
    }
    throw new O.OpError('Hãy chọn hai đoạn thẳng, hoặc hai cạnh kề của cùng một đa tuyến.');
  };
  let first: Side | null = null, whole = false, multi = false;
  for (;;) {
    const cur = `${fillet ? `R = ${num(m.fillet)}` : m.chAng ? `dài ${num(m.chLen)}, góc ${num(m.chAng)}°` : `D = ${num(m.ch1)} × ${num(m.ch2)}`}${m.noTrim ? ', không cắt cạnh' : ''}`, f: Side | null = first;
    const a: Ans = yield {
      kind: 'pick', msg: whole ? `Chọn đa tuyến (${cur})` : f ? `Chọn cạnh thứ hai, Shift+chọn để nối thành góc nhọn (${cur})` : `Chọn cạnh thứ nhất${multi ? ', Enter để kết thúc' : ''} (${cur})`,
      opts: f || whole ? undefined : { ...(fillet ? { R: 'Bán kính' } : { D: 'Khoảng vát', A: 'Theo góc' }), P: 'Cả đa tuyến', T: m.noTrim ? 'Cắt cạnh' : 'Không cắt cạnh', ...(!multi && { M: 'Nhiều góc' }), ...(marks.length && { U: 'Lùi' }) },
      preview: f ? (id, p, shift) => { try { const r = solve(f, { e: h.doc.get(id)!, p }, shift); return r.join ? [r.join] : r.put.map(x => x[1]); } catch { return []; } } : undefined,
    };
    if (!a) return;
    if ('opt' in a) {
      if (a.opt === 'R') m.fillet = (yield* askNum('Bán kính bo', m.fillet, v => v >= 0))!;
      else if (a.opt === 'D') { m.ch1 = (yield* askNum('Khoảng vát thứ nhất', m.ch1, v => v >= 0))!; m.ch2 = (yield* askNum('Khoảng vát thứ hai', m.ch1, v => v >= 0))!; m.chAng = 0; }
      else if (a.opt === 'A') { m.chLen = (yield* askNum('Khoảng vát trên cạnh thứ nhất', m.chLen, v => v >= 0))!; m.chAng = (yield* askNum('Góc vát so với cạnh thứ nhất (độ)', m.chAng || 45, v => v > 0 && v < 180))!; }
      else if (a.opt === 'T') m.noTrim = !m.noTrim;
      else if (a.opt === 'M') multi = true;
      else if (a.opt === 'U') h.doc.back(marks.pop()!);
      else whole = true;
      continue;
    }
    if (!('id' in a)) continue;
    const e: Entity = h.doc.get(a.id)!;
    if (whole) {
      if (e.type !== 'poly') { h.log('Hãy chọn một đa tuyến.', true); continue; }
      const r = O.cornerPolyAll(e, spec());
      marks.push(h.doc.mark()); h.doc.replace(e.id, r.e); h.log(`Đã xử lý ${r.done} góc.`);
      if (!multi) return;
      whole = false; continue;
    }
    if (e.type !== 'line' && e.type !== 'poly') { h.log('Hiện chỉ hỗ trợ đoạn thẳng và cạnh thẳng của đa tuyến.', true); continue; }
    if (!f) { first = { e, p: a.p }; continue; }
    try {
      const r = solve(f, { e, p: a.p }, a.shift), at = h.doc.mark();
      if (!m.noTrim || a.shift) r.put.forEach(([id, s]) => h.doc.replace(id, s));
      if (r.join && (r.put.length > 1 || m.noTrim)) h.doc.add(r.join, strip(f.e));
      marks.push(at);
    } catch (x) { if (!multi || !(x instanceof O.OpError)) throw x; h.log(x.message, true); }
    if (!multi) return;
    first = null;
  }
}

function* cBreak(h: Runner): Cmd {
  const s = yield { kind: 'pick', msg: 'Chọn đối tượng cần ngắt' };
  if (!s || !('id' in s)) return;
  const e = h.doc.get(s.id)!;
  let a = s.p, b = yield* askPt('Điểm ngắt thứ hai, Enter để ngắt tại một điểm', { opts: { F: 'Chọn lại điểm thứ nhất' } });
  if (b && 'opt' in b) {
    const f = yield* askPt('Điểm ngắt thứ nhất');
    if (!isPt(f)) return;
    a = f; b = yield* askPt('Điểm ngắt thứ hai, Enter để ngắt tại một điểm', { base: a });
  }
  swap(h, e, O.breakAt(e, a, isPt(b) ? b : a));
}
function* cJoin(h: Runner): Cmd {
  const es = yield* select(h, 'Chọn các đoạn cần nối, Enter để tiếp tục');
  if (!es.length) return;
  const r = O.join(es);
  h.doc.replace(es[0].id, r.poly);
  h.doc.remove(r.used.slice(1).map(i => es[i].id));
  h.log(`Đã nối ${r.used.length} đối tượng thành đa tuyến${r.poly.closed ? ' kín' : ''}.`);
}
function* cExplode(h: Runner): Cmd {
  const es = yield* select(h);
  let n = 0;
  for (const e of es) { const ps = O.explode(e); if (ps) { h.doc.remove(e.id); ps.forEach(p => h.doc.add(p, strip(e))); n++; } }
  h.sel.clear();
  if (es.length) h.log(n ? `Đã phân rã ${n} đối tượng.` : 'Không có đối tượng nào phân rã được.', !n);
}
function* cStretch(h: Runner): Cmd {
  const a = yield* askPt('Góc thứ nhất của khung quét', { noSnap: true });
  if (!isPt(a)) return;
  const b = yield* askPt('Góc đối diện', { box: a, noSnap: true });
  if (!isPt(b)) return;
  const box = boxOf([a, b]), es = h.doc.visible().filter(e => h.doc.isEditable(e) && inWindow(e, box, true));
  if (!es.length) throw new O.OpError('Khung quét không chạm đối tượng nào.');
  let o = yield* askPt(`${es.length} đối tượng. Điểm gốc`, { opts: { D: 'Độ dời' } });
  if (!o) return;
  if (!isPt(o)) o = h.last = pt(0, 0);
  const s = o, t = yield* askPt(o === h.last && same(o, pt(0, 0)) ? 'Độ dời x,y' : 'Điểm đến', { base: o, preview: q => es.slice(0, 400).map(e => O.stretch(e, box, sub(q, s))) });
  if (isPt(t)) es.forEach(e => h.doc.replace(e.id, O.stretch(e, box, sub(t, s))));
}
function* cArray(h: Runner): Cmd {
  const es = yield* select(h);
  if (!es.length) return;
  const kind = yield* askOpt('Kiểu mảng', { R: 'Chữ nhật', PA: 'Theo đường', PO: 'Tròn' }, 'R');
  const whole = (v: number) => Number.isInteger(v) && v >= 1 && v <= 10000, ms: O.Mat[] = [];
  if (kind === 'R') {
    const r = yield* askNum('Số hàng', 1, whole), c = yield* askNum('Số cột', 1, whole);
    if (!r || !c) return;
    const dy = r > 1 ? yield* askNum('Khoảng cách hàng', 10) : 0, dx = c > 1 ? yield* askNum('Khoảng cách cột', 10) : 0;
    if (r * c * es.length > 100000) throw new O.OpError('Mảng quá lớn (tối đa 100.000 đối tượng).');
    for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) if (i || j) ms.push(O.translate(pt(j * dx!, i * dy!)));
  } else if (kind === 'PA') {
    const a = yield* pickOne(h, 'Chọn đường dẫn');
    if (!isPick(a)) return;
    const L = curveLen(a.e), closed = isClosed(a.e);
    if (!L) throw new O.OpError('Đối tượng này không dùng làm đường dẫn được.');
    const back = !closed && dist(atLength(a.e, L).p, a.p) < dist(atLength(a.e, 0).p, a.p), how = yield* askOpt('Bố trí', { D: 'Chia đều', M: 'Theo khoảng cách' }, 'D');
    let n: number, gap: number;
    if (how === 'D') { n = (yield* askNum('Số phần tử (kể cả gốc)', 6, v => whole(v) && v > 1))!; gap = L / (closed ? n : n - 1); }
    else { gap = (yield* askNum('Khoảng cách', h.mem.measure, v => v > 0))!; n = Math.floor(L / gap + 1e-9) + (closed && L / gap - Math.floor(L / gap + 1e-9) < 1e-9 ? 0 : 1); }
    if (n * es.length > 100000) throw new O.OpError('Mảng quá lớn (tối đa 100.000 đối tượng).');
    const turn = (yield* askOpt('Xoay theo đường?', { Y: 'Có', N: 'Không' }, 'Y')) === 'Y', at = (i: number) => atLength(a.e, back ? L - i * gap : i * gap), o = at(0);
    for (let i = 1; i < n; i++) { const q = at(i); ms.push(O.compose(O.translate(sub(q.p, o.p)), O.rotation(o.p, turn ? ang(q.t) - ang(o.t) : 0))); }
  } else {
    const c = yield* askPt('Tâm mảng');
    if (!isPt(c)) return;
    const n = yield* askNum('Số phần tử (kể cả gốc)', 6, whole);
    const f = yield* askNum('Góc quét (độ)', 360, v => v !== 0 && Math.abs(v) <= 360);
    if (!n || !f || n < 2) return;
    if (n * es.length > 100000) throw new O.OpError('Mảng quá lớn (tối đa 100.000 đối tượng).');
    const turn = (yield* askOpt('Xoay từng phần tử theo tâm?', { Y: 'Có', N: 'Không' }, 'Y')) === 'Y', b = O.boundsOf(es as Shape[]), g = b && mid(pt(b.x0, b.y0), pt(b.x1, b.y1));
    for (let i = 1; i < n; i++) { const r = O.rotation(c, (f * deg * i) / (Math.abs(f) === 360 ? n : n - 1)); ms.push(turn || !g ? r : O.translate(sub(O.apply(r, g), g))); }
  }
  for (const m of ms) for (const e of es) h.doc.add(O.transform(e as Shape, m), strip(e));
}

const regionCache = new WeakMap<object, { v: number; r: Regions }>();
function regions(h: Runner): Regions {
  let c = regionCache.get(h.doc);
  if (!c || c.v !== h.doc.version) {
    const ps = h.doc.visible().flatMap(e => edges(e as Shape));
    if (ps.length > 20000) throw new O.OpError('Bản vẽ có quá nhiều đường để dò vùng. Hãy ẩn bớt layer, hoặc dùng cách chọn đối tượng (S).');
    regionCache.set(h.doc, (c = { v: h.doc.version, r: buildRegions(ps) }));
  }
  return c.r;
}
function* cHatch(h: Runner): Cmd {
  const m = h.mem, add = (loops: Vtx[][]) => {
    const e: HatchS = mkHatch(loops, m.hatch, m.hScale, m.hAngle * deg);
    h.doc.order([h.doc.add(e)], 'back'); // nằm sau đường biên, như AutoCAD
    if (e.pattern !== 'SOLID' && !hatchSegs(e)) h.log('Mẫu quá dày so với vùng này nên hiện dạng tô mờ. Hãy tăng tỷ lệ mẫu.', true);
  };
  for (;;) {
    const a = yield* askPt(`Điểm bên trong vùng kín (${PATTERNS[m.hatch].label}, tỷ lệ ${num(m.hScale)}, góc ${num(m.hAngle)}°)`, {
      noSnap: true, opts: { P: 'Mẫu', C: 'Tỷ lệ', G: 'Góc', S: 'Chọn đối tượng' },
      preview: q => (regionAt(regions(h), q) ?? []).map((v): PolyS => ({ type: 'poly', closed: true, v })),
    });
    if (!a) return;
    if (isPt(a)) { const r = regionAt(regions(h), a); if (r) add(r); else h.log('Điểm này không nằm trong vùng kín. Kiểm tra khe hở giữa các đường biên.', true); continue; }
    if (!('opt' in a)) continue;
    if (a.opt === 'P') { const ks = Object.keys(PATTERNS); m.hatch = ks[+(yield* askOpt('Mẫu gạch', Object.fromEntries(ks.map((k, i) => [String(i + 1), PATTERNS[k].label])), String(ks.indexOf(m.hatch) + 1))) - 1]; }
    else if (a.opt === 'C') m.hScale = (yield* askNum('Tỷ lệ mẫu', m.hScale, v => v > 0))!;
    else if (a.opt === 'G') m.hAngle = (yield* askNum('Góc thêm (độ)', m.hAngle))!;
    else {
      h.sel.clear();
      const es = yield* select(h, 'Chọn các đường biên, Enter để tiếp tục'), loops: Vtx[][] = [];
      let open = es.filter(e => ['line', 'arc', 'poly'].includes(e.type) && !(e.type === 'poly' && e.closed)) as Shape[];
      for (const e of es) if (e.type === 'poly' && e.closed) loops.push(bare(e.v)); else if (e.type === 'circle' || (e.type === 'spline' && e.closed) || (e.type === 'ellipse' && !open.includes(e))) { const r = buildRegions(edges(e)); if (r.length) loops.push(r.find(l => l.area > 0)!.v); }
      while (open.length > 1) { const j = O.join(open); if (!j.poly.closed) throw new O.OpError('Các đường đã chọn không khép kín.'); loops.push(j.poly.v); open = open.filter((_, i) => !j.used.includes(i)); }
      if (loops.length) add(loops); else if (es.length) throw new O.OpError('Không tìm được biên kín trong các đối tượng đã chọn.');
      h.sel.clear();
      return;
    }
  }
}

function* cBlock(h: Runner): Cmd {
  const a = yield { kind: 'text', msg: 'Tên khối' }, name = a && 'text' in a ? a.text.trim() : '';
  if (!a) return;
  const bad = badName(name);
  if (bad) throw new O.OpError(bad);
  const old = h.doc.block(name);
  if (old && (yield* askOpt(`Khối "${old.name}" đã có. Định nghĩa lại và cập nhật mọi chỗ đã chèn?`, { Y: 'Có', N: 'Không' }, 'N')) === 'N') return;
  const es = yield* select(h, 'Chọn đối tượng tạo khối, Enter để tiếp tục');
  if (!es.length) return;
  const p = yield* askPt('Điểm gốc của khối');
  if (!isPt(p)) return;
  const err = h.doc.defineBlock({ name: old?.name ?? name, base: p, ents: es });
  if (err) throw new O.OpError(err);
  const def = h.doc.block(name)!, ins: InsertS = { type: 'insert', def, p, sx: 1, sy: 1, rot: 0 };
  h.doc.remove(es.map(e => e.id));
  h.doc.add({ ...ins, att: makeAtts(ins, (_, v) => v) });
  h.sel.clear(); h.mem.block = def.name;
  h.log(`Đã tạo khối "${def.name}" từ ${es.length} đối tượng.`);
}
/** Chèn khối; name có sẵn khi bấm từ bảng Khối. */
export function* insertCmd(h: Runner, name?: string): Cmd {
  if (!name && h.doc.blocks.every(generated)) throw new O.OpError('Bản vẽ chưa có khối nào. Dùng lệnh B để tạo khối.');
  if (!name) {
    const names = h.doc.blocks.filter(b => !generated(b)).map(b => b.name), def = names.find(n => n === h.mem.block) ?? names[0];
    const a = yield { kind: 'text', msg: `Tên khối (${names.slice(0, 8).join(', ')}${names.length > 8 ? '...' : ''})`, def };
    if (!a || !('text' in a)) return;
    name = a.text.trim();
  }
  const def = h.doc.block(name);
  if (!def) throw new O.OpError(`Không có khối "${name}".`);
  h.mem.block = def.name;
  let k = 1, ky = 1, rot = 0;
  for (;;) {
    const mk = (p: Pt): InsertS => ({ type: 'insert', def, p, sx: k, sy: ky, rot });
    const a = yield* askPt(`Điểm chèn "${def.name}", Enter để kết thúc`, { opts: { S: 'Tỷ lệ', X: 'Tỷ lệ X', Y: 'Tỷ lệ Y', R: 'Góc xoay' }, preview: q => [mk(q)] });
    if (!a) return;
    if (isPt(a)) {
      const vals = new Map<string, string>();
      for (const t of tagsOf(def)) { const r = yield { kind: 'text', msg: t.prompt || t.tag, def: t.s }; vals.set(t.tag, r && 'text' in r ? r.text : t.s); }
      h.doc.add({ ...mk(a), att: makeAtts(mk(a), (t, v) => vals.get(t) ?? v) });
    } else if ('opt' in a) { if (a.opt === 'S') k = ky = (yield* askNum('Tỷ lệ', Math.abs(k), v => v > 0))!; else if (a.opt === 'X') k = (yield* askNum('Tỷ lệ theo X (âm để lật)', k, v => v !== 0))!; else if (a.opt === 'Y') ky = (yield* askNum('Tỷ lệ theo Y (âm để lật)', ky, v => v !== 0))!; else rot = (yield* askNum('Góc xoay (độ)', rot / deg))! * deg; }
  }
}
function* cAttdef(h: Runner): Cmd {
  const text = function* (msg: string, def?: string): G<string> { const a = yield { kind: 'text', msg, def }; return a && 'text' in a ? a.text.trim() : ''; };
  const tag = (yield* text('Mã thuộc tính, không dấu cách (ví dụ TEN_BAN_VE)')).toUpperCase();
  if (!tag) return;
  if (/\s/.test(tag)) throw new O.OpError('Mã thuộc tính không được có dấu cách.');
  const prompt = (yield* text('Câu hỏi khi chèn khối', tag)) || tag, s = yield* text('Giá trị mặc định', '');
  const p = yield* askPt('Vị trí chữ');
  if (!isPt(p)) return;
  const height = yield* askNum('Chiều cao chữ', h.mem.textH, v => v > 0);
  if (!height) return;
  h.mem.textH = height;
  h.doc.add({ type: 'text', p, h: height, rot: 0, s, ha: 0, va: 0, tag, prompt });
  h.log(`Đã đặt thuộc tính ${tag}. Chọn nó cùng các nét khi tạo khối (B).`);
}

const dim = (h: Runner, kind: DimS['kind'], p1: Pt, p2: Pt, p3: Pt, rot = 0): DimS => ({ type: 'dim', kind, p1, p2, p3, rot, h: h.mem.dimH, dec: h.mem.dimDec });
/** Chữ thay cho số đo; <> là chỗ đặt số đo, để trống là chữ mặc định. */
export function* dimText(old?: string): G<string | undefined> { const a = yield { kind: 'text', msg: 'Chữ kích thước (<> là giá trị đo)', def: old ?? '<>' }; const s = a && 'text' in a ? a.text.trim() : ''; return !s || s === '<>' ? undefined : s; }
const dimLinear = (kind: 'linear' | 'aligned') => function* (h: Runner): Cmd {
  let a = yield* askPt('Gốc đường gióng thứ nhất, Enter để chọn đối tượng'), b: Awaited<typeof a> = null;
  if (!a) {
    const s = yield* pickOne(h, 'Chọn đoạn thẳng, cung hoặc đường tròn');
    if (!isPick(s)) return;
    if (s.e.type === 'circle') { const u = kind === 'aligned' ? unit(sub(s.p, s.e.c)) : pt(1, 0); a = add(s.e.c, mul(u, -s.e.r)); b = add(s.e.c, mul(u, s.e.r)); }
    else if (s.e.type === 'arc') { const p = prims(s.e)[0]; a = primAt(p, 0); b = primAt(p, 1); }
    else { const l = straight(s); a = l.a; b = l.b; }
  }
  if (!isPt(a)) return;
  const p = a;
  if (!b) b = yield* askPt('Gốc đường gióng thứ hai', { base: p, preview: q => [line(p, q)] });
  if (!isPt(b) || same(p, b)) return;
  const r = b;
  let text: string | undefined, dir: number | null = null;
  // Kéo lên/xuống cho kích thước ngang, kéo sang bên cho kích thước đứng
  const mk = (q: Pt): DimS => {
    const m = mid(p, r), ox = Math.abs(q.x - m.x) - Math.abs(p.x - r.x) / 2, oy = Math.abs(q.y - m.y) - Math.abs(p.y - r.y) / 2;
    return { ...dim(h, kind, p, r, q, dir ?? (kind === 'linear' && ox > oy ? Math.PI / 2 : 0)), ...(text && { text }) };
  };
  for (;;) {
    const c = yield* askPt('Vị trí đường kích thước', { noSnap: true, opts: { T: 'Chữ', ...(kind === 'linear' && { H: 'Ngang', V: 'Đứng', R: 'Xoay' }) }, preview: q => [mk(q)] });
    if (!c) return;
    if (isPt(c)) { const d = mk(c); if (dimValue(d) < 1e-9) { h.log('Kích thước theo phương này bằng 0.', true); if (dir === null) return; dir = null; continue; } h.doc.add(d); return; }
    if (!('opt' in c)) continue;
    if (c.opt === 'T') text = yield* dimText(text);
    else if (c.opt === 'H') dir = 0;
    else if (c.opt === 'V') dir = Math.PI / 2;
    else { const g = yield* askNum('Góc của đường kích thước (độ)', num(ang(sub(r, p)) / deg) === '0' ? 0 : Number(num(ang(sub(r, p)) / deg))); if (g !== null) dir = g * deg; }
  }
};
const dimRound = (kind: 'radius' | 'diameter') => function* (h: Runner): Cmd {
  const s = yield { kind: 'pick', msg: 'Chọn đường tròn hoặc cung' };
  if (!s || !('id' in s)) return;
  const e = h.doc.get(s.id)!;
  let c: Pt, r: number;
  if (e.type === 'circle' || e.type === 'arc') ({ c, r } = e);
  else {
    const g = e.type === 'poly' ? bulgeAt(e, s.p) : null;
    if (!g) throw new O.OpError('Đối tượng không phải đường tròn hay cung.');
    ({ c, r } = g);
  }
  const mk = (q: Pt) => { const u = same(q, c) ? pt(1, 0) : unit(sub(q, c)); return dim(h, kind, kind === 'radius' ? c : sub(c, mul(u, r)), add(c, mul(u, r)), q); };
  let text: string | undefined;
  const full = (q: Pt): DimS => ({ ...mk(q), ...(text && { text }) });
  for (;;) {
    const q = yield* askPt('Vị trí chữ kích thước', { noSnap: true, opts: { T: 'Chữ' }, preview: q => [full(q)] });
    if (!q) return;
    if (isPt(q)) { h.doc.add(full(q)); return; }
    text = yield* dimText(text);
  }
};
function bulgeAt(e: PolyS, q: Pt) { const i = Math.min(e.v.length - 1, Math.floor(nearest(e, q)!.u)); const p = bulgePrim(e.v[i], e.v[(i + 1) % e.v.length], e.v[i].b); return p.k === 'a' ? p : null; }
function* cDimStyle(h: Runner): Cmd {
  h.mem.dimH = (yield* askNum('Chiều cao chữ và mũi tên', h.mem.dimH, v => v > 0))!;
  h.mem.dimDec = (yield* askNum('Số chữ số thập phân', h.mem.dimDec, v => Number.isInteger(v) && v >= 0 && v <= 8))!;
  let n = 0;
  for (const id of h.sel) { const e = h.doc.get(id); if (e?.type === 'dim') { h.doc.replace(id, { ...e, h: h.mem.dimH, dec: h.mem.dimDec }); n++; } }
  h.log(n ? `Đã áp dụng cho ${n} kích thước đang chọn.` : 'Áp dụng cho các kích thước vẽ từ bây giờ.');
}



function* cLtscale(h: Runner): Cmd { const v = yield* askNum('Tỷ lệ kiểu nét', h.doc.ltscale, v => v > 0); if (v) h.doc.setLtscale(v); }
function* cZoom(h: Runner): Cmd {
  const a = yield* askPt('Góc thứ nhất của khung nhìn, hoặc hệ số (2X, 0.5X)', { noSnap: true, num: true, opts: { A: 'Tất cả', C: 'Theo tâm', E: 'Toàn bộ', O: 'Đối tượng', P: 'Trước đó', S: 'Tỷ lệ', W: 'Khung' } });
  const by = (k: number) => { if (!(k > 0)) throw new O.OpError('Hệ số phải lớn hơn 0.'); const b = h.view.box(), c = mid(pt(b.x0, b.y0), pt(b.x1, b.y1)), d = pt((b.x1 - b.x0) / 2 / k, (b.y1 - b.y0) / 2 / k); h.view.window(sub(c, d), add(c, d)); };
  if (!a) return;
  if ('num' in a) return by(a.num);
  let p: Pt | null = isPt(a) ? a : null;
  if (!isPt(a)) {
    if (a.opt === 'P') return h.view.previous();
    if (a.opt === 'A' || a.opt === 'E') return h.view.extents();
    if (a.opt === 'S') { const k = yield { kind: 'point', msg: 'Hệ số so với khung đang nhìn (2 hoặc 2X)', num: true, noSnap: true }; if (k && 'num' in k) by(k.num); return; }
    if (a.opt === 'O') { const es = yield* select(h), b = es.length ? O.boundsOf(es as Shape[]) : null; if (b) { const g = Math.max(b.x1 - b.x0, b.y1 - b.y0, 1e-3) * 0.04; h.view.window(pt(b.x0 - g, b.y0 - g), pt(b.x1 + g, b.y1 + g)); } return; }
    if (a.opt === 'C') {
      const c = yield* askPt('Tâm khung nhìn');
      if (!isPt(c)) return;
      const b = h.view.box(), t = yield* askNum('Chiều cao khung nhìn', Number(num(b.y1 - b.y0)), v => v > 0);
      if (t) { const d = pt((t / 2) * ((b.x1 - b.x0) / (b.y1 - b.y0)), t / 2); h.view.window(sub(c, d), add(c, d)); }
      return;
    }
    const q = yield* askPt('Góc thứ nhất', { noSnap: true });
    p = isPt(q) ? q : null;
  }
  if (!p) return;
  const b = yield* askPt('Góc đối diện', { box: p, noSnap: true });
  if (isPt(b)) h.view.window(p, b);
}
/** Kéo điểm nắm của đối tượng đang chọn. */
export function* gripCmd(h: Runner, e: Entity, i: number): Cmd {
  const g = O.grips(e)[i], a = yield* askPt('Vị trí mới của điểm nắm', { base: g, preview: q => [O.moveGrip(e, i, q)] });
  if (isPt(a)) h.doc.replace(e.id, O.moveGrip(e, i, a));
}
export const GRIP: Command = { name: 'GRIP', aliases: [], label: 'Điểm nắm', group: '' };

const D = 'Vẽ', M = 'Hiệu chỉnh', K = 'Kích thước', T = 'Công cụ';
export const COMMANDS: Command[] = [
  { name: 'LINE', aliases: ['L'], label: 'Đoạn thẳng', group: D, run: cLine },
  { name: 'PLINE', aliases: ['PL'], label: 'Đa tuyến', group: D, run: cPline },
  { name: 'CIRCLE', aliases: ['C', 'CI'], label: 'Đường tròn', group: D, run: cCircle },
  { name: 'ARC', aliases: ['A'], label: 'Cung tròn', group: D, run: cArc },
  { name: 'RECTANG', aliases: ['REC'], label: 'Hình chữ nhật', group: D, run: cRect },
  { name: 'POLYGON', aliases: ['POL'], label: 'Đa giác đều', group: D, run: cPolygon },
  { name: 'ELLIPSE', aliases: ['EL'], label: 'Elip', group: D, run: cEllipse },
  { name: 'POINT', aliases: ['PO'], label: 'Điểm', group: D, run: cPoint },
  { name: 'TEXT', aliases: ['T', 'DT', 'MT', 'MTEXT', 'DTEXT'], label: 'Chữ', group: D, run: cText },
  { name: 'HATCH', aliases: ['H', 'BH', 'BHATCH'], label: 'Gạch mặt cắt', group: D, run: cHatch },
  { name: 'INSERT', aliases: ['I'], label: 'Chèn khối', group: D, run: h => insertCmd(h) },
  { name: 'BLOCK', aliases: ['B'], label: 'Tạo khối', group: D, run: cBlock },
  { name: 'ATTDEF', aliases: ['ATT'], label: 'Thuộc tính khối', group: D, run: cAttdef },
  { name: 'MOVE', aliases: ['M'], label: 'Di chuyển', group: M, run: cMove },
  { name: 'COPY', aliases: ['CO', 'CP'], label: 'Sao chép', group: M, run: cCopy },
  { name: 'ROTATE', aliases: ['RO'], label: 'Xoay', group: M, run: cRotate },
  { name: 'MIRROR', aliases: ['MI'], label: 'Đối xứng', group: M, run: cMirror },
  { name: 'SCALE', aliases: ['SC'], label: 'Tỷ lệ', group: M, run: cScale },
  { name: 'STRETCH', aliases: ['S'], label: 'Kéo giãn', group: M, run: cStretch },
  { name: 'TRIM', aliases: ['TR'], label: 'Cắt', group: M, run: h => trimExtend(h, false) },
  { name: 'EXTEND', aliases: ['EX'], label: 'Kéo dài', group: M, run: h => trimExtend(h, true) },
  { name: 'OFFSET', aliases: ['O'], label: 'Song song', group: M, run: cOffset },
  { name: 'FILLET', aliases: ['F'], label: 'Bo góc', group: M, run: h => cornerCmd(h, true) },
  { name: 'CHAMFER', aliases: ['CHA'], label: 'Vát góc', group: M, run: h => cornerCmd(h, false) },
  { name: 'ARRAY', aliases: ['AR'], label: 'Mảng', group: M, run: cArray },
  { name: 'BREAK', aliases: ['BR'], label: 'Ngắt', group: M, run: cBreak },
  { name: 'JOIN', aliases: ['J'], label: 'Nối', group: M, run: cJoin },
  { name: 'EXPLODE', aliases: ['X'], label: 'Phân rã', group: M, run: cExplode },
  { name: 'ERASE', aliases: ['E'], label: 'Xóa', group: M, run: cErase, key: 'Delete' },
  { name: 'DDEDIT', aliases: ['ED', 'TEXTEDIT'], label: 'Sửa chữ', group: M, run: cEditText },
  { name: 'DIMLINEAR', aliases: ['DLI'], label: 'Ngang / đứng', group: K, run: dimLinear('linear') },
  { name: 'DIMALIGNED', aliases: ['DAL'], label: 'Song song đối tượng', group: K, run: dimLinear('aligned') },
  { name: 'DIMRADIUS', aliases: ['DRA'], label: 'Bán kính', group: K, run: dimRound('radius') },
  { name: 'DIMDIAMETER', aliases: ['DDI'], label: 'Đường kính', group: K, run: dimRound('diameter') },
  { name: 'DIMSTYLE', aliases: ['D', 'DST', 'DDIM'], label: 'Kiểu kích thước', group: K, run: cDimStyle },
  { name: 'DIST', aliases: ['DI'], label: 'Đo khoảng cách', group: T, run: distCmd },
  { name: 'AREA', aliases: ['AA'], label: 'Đo diện tích', group: T, run: areaCmd },
  { name: 'LTSCALE', aliases: ['LTS'], label: 'Tỷ lệ kiểu nét', group: T, run: cLtscale },
  ...MORE, ...MORE3, ...MORE4, ...MORE5, ...MEASURE,
  { name: 'ZOOM', aliases: ['Z'], label: 'Phóng to khung chọn', group: 'Xem', run: cZoom },
];
