/** Gạch mặt cắt liên kết: tạo liên kết với đường bao, tính lại vùng gạch khi đường bao đổi, nối lại liên kết khi sao chép. */
import { Pt, TAU, add, boxOf, dist, len, mul, norm, sub } from './geom';
import { Bond, Entity, HatchS, Shape, Vtx, bbox, edges, isClosed } from './entities';
import { flatten, inside, lowStart, nested, picked, sameForm, twins } from './hatch';
import { arced } from './bool';
import { Loop, buildRegions, faceAt, trace } from './region';
import { bare } from './width';
import { rebondDims } from './dimbond';
import { localize } from './table';
import * as O from './ops';
import type { Ucs } from './ucs';

/** Một vòng biên và các đối tượng tạo nên nó. */
export interface Rim { v: Vtx[]; of: Entity[]; /** Dò từ điểm bấm. */ pick?: boolean; /** Điểm đã bấm. */ at?: Pt; /** Vòng ngoài của vùng bấm. */ top?: boolean }
type Hatch = Entity & HatchS;
type Get = (id: number) => Entity | undefined;
const isHatch = (e: Entity | undefined): e is Hatch => e?.type === 'hatch';
const area = (f: Pt[]) => Math.abs(f.reduce((s, p, i) => { const q = f[(i + 1) % f.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
/** Cùng hình; khối thì cùng định nghĩa và cùng cách đặt. */
const still = (a: Entity, b: Entity) => a === b || (a.type === 'insert' && b.type === 'insert' ? a.def === b.def && a.p.x === b.p.x && a.p.y === b.p.y && a.sx === b.sx && a.sy === b.sy && a.rot === b.rot : sameForm(a, b));

/** Cờ từng vòng của hatch vừa tạo. */
export const rimFlags = (loops: Vtx[][], rims: readonly Rim[]): number[] => (rims.some(r => r.pick) ? picked(loops, rims.map(r => r.of), rims.map((r, i) => !r.top && !!r.at && lowStart(loops[i], r.at))) : nested(loops, false, rims.map(r => r.of)));
export function mkBond(loops: Vtx[][], rims: readonly Rim[], fl = rimFlags(loops, rims)): Bond {
  return { loops, ids: rims.map(r => r.of.map(e => e.id)), es: rims.map(r => r.of), flags: rims.map((r, i) => fl[i] | (r.pick ? 4 : 0)) };
}
/** Độ sâu của từng vòng: 0 là ngoài cùng, lẻ là lỗ. */
const depths = (flat: Pt[][]) => { const a = flat.map(area); return flat.map((f, i) => flat.filter((g, k) => k !== i && a[k] > a[i] && inside([g], f[0])).length); };
/** Bề hẹp nhất trong các vùng tô. */
export function narrow(loops: Vtx[][]): number { const flat = loops.map(flatten), d = depths(flat); return flat.reduce((m, f, i) => { if (d[i] % 2) return m; const b = boxOf(f); return Math.min(m, b.x1 - b.x0, b.y1 - b.y0); }, Infinity); }
/**
 * Hatch dò từ điểm bấm: AutoCAD dựng lại biên từ một điểm nằm trong mỗi vùng tô rời nhau, với cỡ điểm ảnh px (mã 47). Thiếu một trong hai thì nó
 * dựng sai vùng hoặc từ chối cả file. null: không phải loại này, hoặc đường bao đang không khớp với vùng gạch.
 */
export function seedsOf(e: HatchS, bound: Entity[][]): { at: Pt[]; px: number } | null {
  const b = e.bond; if (!b?.flags.some(f => f & 4) || bound.some((l, i) => l.some((x, j) => !still(x, b.es[i][j])))) return null;
  // Như AutoCAD: mỗi vòng một điểm, nằm trong vùng đã bấm để lấy vòng đó
  const flat = e.loops.map(flatten), twin = twins(e.loops), one = flat.filter((_, i) => twin[i] < 0), d = depths(one), size = one.map(area), ring = new Map<number, Pt | null>(), at: Pt[] = [];
  const inRing = (i: number) => { let p = ring.get(i); if (p === undefined) { const near = one.filter((f, k) => k === i || (d[k] === d[i] + 1 && size[k] < size[i] && inside([one[i]], f[0]))); p = middle(near.flat(), near); if (!inside(near, p)) p = null; ring.set(i, p); } return p; };
  for (let i = 0; i < flat.length; i++) if (b.flags[i] & 4) { const s = one.indexOf(flat[twin[i] < 0 ? i : twin[i]]), top = twin[i] < 0 ? one.findIndex((f, k) => !d[k] && (k === s || (size[k] > size[s] && inside([f], one[s][0])))) : s, p = inRing(top < 0 ? s : top); if (!p) return null; at.push(p); }
  const px = narrow(e.loops) * (b.px ?? 1 / 400); return at.length && px > 0 && Number.isFinite(px) ? { at, px } : null;
}

/** Đường viền của một đối tượng đứng riêng; đường hở được khép bằng đoạn thẳng nối hai đầu. */
export function outline(e: Shape): Vtx[] | null {
  if (e.type === 'insert') return null;
  if (e.type === 'circle') return e.r > 0 ? [{ x: e.c.x + e.r, y: e.c.y, b: 1 }, { x: e.c.x - e.r, y: e.c.y, b: 1 }] : null; // như buildRegions, mà nhanh hơn nhiều
  const ps = edges(e); if (!ps.length || e.type === 'line' || e.type === 'xline') return null;
  if (e.type === 'poly') {
    let v = bare(e.v); if (!e.closed) { v = v.map((p, i) => (i === v.length - 1 ? { ...p, b: 0 } : p)); if (v.length > 2 && dist(v[0], v[v.length - 1]) < 1e-9) v = v.slice(0, -1); }
    return v.length > 2 || (v.length === 2 && v.some(p => p.b)) ? v : null;
  }
  if (isClosed(e)) { const c = arced(e); return c.type === 'poly' ? c.v : buildRegions(ps).find(l => l.area > 0)?.v ?? null; }
  return trace(ps);
}
const chain = (es: Entity[]): Vtx[] | null => { try { const j = O.join(es.map(e => arced(e as Shape))); return j.poly.closed && j.used.length === es.length ? bare(j.poly.v) : null; } catch { return null; } };

/** Nối dù đầu mút không chạm hẳn, khe hở bắc bằng đoạn thẳng; gap: khe lớn nhất. */
function sewn(es: Entity[]): { v: Vtx[]; gap: number } | null {
  const ps = es.map(e => (isClosed(e as Shape) ? null : O.toVerts(e as Shape) ?? open(e))); if (ps.length > 200 || ps.some(p => !p)) return null;
  const rest = ps.slice(1) as Vtx[][]; let v = ps[0]!, gap = 0;
  while (rest.length) {
    const z = v[v.length - 1]; let k = 0, best = Infinity, back = false;
    rest.forEach((p, i) => { for (const [d, b] of [[dist(z, p[0]), false], [dist(z, p[p.length - 1]), true]] as [number, boolean][]) if (d < best) { best = d; k = i; back = b; } });
    const [p] = rest.splice(k, 1); gap = Math.max(gap, best); v = [...v, ...(back ? O.reversed(p) : p)];
  }
  gap = Math.max(gap, dist(v[v.length - 1], v[0])); return { v: bare(v).map((p, i) => (i === v.length - 1 ? { ...p, b: 0 } : p)), gap };
}
const open = (e: Entity): Vtx[] | null => { const ps = edges(e as Shape); return e.type !== 'insert' && ps.length ? trace(ps, true) : null; };

/** Một điểm nằm trong vòng, xa biên. fs: vòng ngoài kèm các lỗ của nó. */
function middle(f: Pt[], fs: Pt[][] = [f]): Pt {
  const b = boxOf(f); let best: Pt = f[0], w = -1;
  for (const t of [0.5, 0.37, 0.63, 0.21, 0.79, 0.07, 0.93]) {
    const y = b.y0 + (b.y1 - b.y0) * t, xs: number[] = [];
    for (const l of fs) l.forEach((p, i) => { const q = l[(i + 1) % l.length]; if (p.y > y !== q.y > y) xs.push(p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y)); });
    xs.sort((p, q) => p - q); for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > w * 1.2) { w = xs[i + 1] - xs[i]; best = { x: (xs[i] + xs[i + 1]) / 2, y }; }
  }
  return best;
}
const regionsOf = (es: Entity[]) => { const own: number[] = [], ps = es.flatMap((e, i) => edges(e as Shape).map(p => { own.push(i); return p; })); return buildRegions(ps, own); };
const boxAll = (es: Entity[]) => boxOf(es.flatMap(e => { const b = bbox(e as Shape); return [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y1 }]; }));
/** Vòng nằm trong mạng đường: ở bản cũ nó đi qua những đường nào, theo chiều nào, thì ở bản mới tìm vòng y như vậy. */
function traced(old: Vtx[], was: Entity[], now: Entity[]): Vtx[] | null {
  const rs = regionsOf(now); if (!rs.length) return null;
  const f = flatten(old), q = middle(f), size = area(f), ro = regionsOf(was);
  const mine = ro.filter(l => inside([l.flat], q) && Math.abs(Math.abs(l.area) - size) < 0.01 * size + 1e-9).sort((a, b) => Math.abs(Math.abs(a.area) - size) - Math.abs(Math.abs(b.area) - size))[0] as Loop | undefined;
  const a = boxAll(was), b = boxAll(now), k = (u0: number, u1: number, v0: number, v1: number, u: number) => (u1 - u0 > 1e-9 ? v0 + ((u - u0) * (v1 - v0)) / (u1 - u0) : v0 + u - u0);
  const at = { x: k(a.x0, a.x1, b.x0, b.x1, q.x), y: k(a.y0, a.y1, b.y0, b.y1, q.y) }, sign = mine && mine.area < 0 ? -1 : 1, side = rs.filter(l => l.area * sign > 0);
  const near = (l: Loop) => (inside([l.flat], at) ? 0 : 1 + dist(middle(l.flat), at));
  if (mine) for (const key of [(l: Loop) => [...new Set(l.way)].sort((x, y) => x - y).join(), (l: Loop) => [...new Set(l.way.map(w => Math.abs(w)))].sort((x, y) => x - y).join()]) {
    const hit = side.filter(l => key(l) === key(mine)).sort((x, y) => near(x) - near(y))[0]; if (hit) return hit.v;
  }
  const rigid = Math.abs(a.x1 - a.x0 - b.x1 + b.x0) + Math.abs(a.y1 - a.y0 - b.y1 + b.y0) < 1e-6 * (1 + len(sub({ x: a.x1, y: a.y1 }, { x: a.x0, y: a.y0 })));
  for (const p of rigid ? [at, q] : [q, at]) {
    const l = sign > 0 ? faceAt(rs, p) : side.filter(l => inside([l.flat], p)).sort((x, y) => x.area - y.area)[0];
    if (l) return l.v;
  }
  return null;
}
/** Vòng mới khi các đối tượng was đổi thành now; null khi lúc này chưa thành vòng kín. */
function reloop(old: Vtx[], was: Entity[], now: Entity[]): Vtx[] | null {
  if (now.every(e => !edges(e as Shape).length)) { const a = boxAll(was), b = boxAll(now), d = mul(add(sub({ x: b.x0, y: b.y0 }, { x: a.x0, y: a.y0 }), sub({ x: b.x1, y: b.y1 }, { x: a.x1, y: a.y1 })), 0.5); return old.map(p => ({ ...p, x: p.x + d.x, y: p.y + d.y })); } // khung quanh chữ
  if (now.length === 1) {
    const a = outline(was[0] as Shape), s = area(flatten(old)), n = outline(now[0] as Shape);
    if (!a || Math.abs(area(flatten(a)) - s) <= 0.01 * s) return n ?? traced(old, was, now);
    return traced(old, was, now) ?? n;
  }
  const v = (chain(was) && chain(now)) || traced(old, was, now) || chain(now); if (v) return v;
  const a = sewn(was), s = area(flatten(old)); if (!a || Math.abs(area(flatten(a.v)) - s) > 0.01 * s) return null; // từ đầu đã có khe hở nhỏ (HPGAPTOL): giữ nguyên cỡ khe thì vẫn coi là kín
  const n = sewn(now), size = (es: Entity[]) => { const b = boxAll(es); return Math.hypot(b.x1 - b.x0, b.y1 - b.y0); };
  return n && a.gap < 0.05 * size(was) && n.gap <= (a.gap * 1.5 * size(now)) / size(was) + 1e-9 ? n.v : null;
}
/** Hai vòng là một, dù khác đỉnh đầu, chiều đi hay cách chia đoạn cong. */
function alike(a: Vtx[], b: Vtx[]): boolean {
  const f = flatten(a), g = flatten(b), s = area(g), tol = 1e-4 * Math.sqrt(s) + 1e-9;
  if (Math.abs(area(f) - s) > 1e-3 * s || f.length * g.length > 1e6) return false;
  // Hai vòng giống nhau thì đỉnh kế tiếp nằm ngay cạnh chỗ vừa khớp: dò từ đó tỏa ra hai phía
  const n = g.length, near = tol * tol; let k = 0;
  const hit = (p: Pt, i: number) => { const q = g[i], r = g[i + 1 < n ? i + 1 : 0], dx = r.x - q.x, dy = r.y - q.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - q.x) * dx + (p.y - q.y) * dy) / l)) : 0, x = q.x + dx * t - p.x, y = q.y + dy * t - p.y; return x * x + y * y <= near; };
  return f.every(p => { for (let j = 0; j <= n >> 1; j++) { const a = (k + j) % n, c = (k - j + n) % n; if (hit(p, a)) { k = a; return true; } if (hit(p, c)) { k = c; return true; } } return false; });
}
/** b là a dời đi nguyên khối. */
const shifted = (a: Vtx[][], b: Vtx[][]) => { const d = sub(b[0][0], a[0][0]), tol = 1e-9 * (1 + Math.abs(a[0][0].x) + Math.abs(a[0][0].y) + Math.abs(d.x) + Math.abs(d.y)); return a.every((l, i) => l.length === b[i].length && l.every((p, j) => Math.abs(b[i][j].x - p.x - d.x) <= tol && Math.abs(b[i][j].y - p.y - d.y) <= tol)); };
/** Đa tuyến kín bị ngắt còn hai đoạn thẳng: AutoCAD bỏ liên kết. */
const split = (a: Entity, b: Entity | undefined) => a.type === 'poly' && a.closed && b?.type === 'poly' && !b.closed && b.v.length < 4 && b.v.every(p => !p.b);
const loose = (e: Hatch): Hatch => { const { bond, ...r } = e; return r as Hatch; };

/**
 * Vùng gạch e sau một lệnh: chính nó nếu không phải sửa gì. had: đối tượng trước lệnh; hit: id có bị lệnh đụng tới không.
 * Bỏ liên kết khi chỉ vùng gạch bị dời, hoặc khi mất một đường bao; mất trọn một đảo thì chỉ bỏ đảo đó.
 */
export function follow(e: Hatch, get: Get, had: Get, hit: (id: number) => boolean): Hatch {
  const b = e.bond; if (!b) return e;
  const now = b.ids.map(l => l.map(get)), moved = b.loops !== e.loops;
  const edited = b.ids.map(l => l.some(i => { if (!hit(i)) return false; const x = had(i), y = get(i); return !x || !y || !still(x, y); }));
  const stale = now.map((l, i) => l.some((x, j) => !x || !still(x, b.es[i][j])));
  if (moved && (e.loops.length !== b.loops.length || e.loops.some((l, i) => !edited[i] && l !== b.loops[i] && !alike(l, b.loops[i])))) return loose(e); // vùng gạch dời mà có đường bao đứng yên
  if (moved && !edited.some(Boolean)) return { ...e, bond: { ...b, loops: e.loops } };
  if (now.some((l, i) => l.length === 1 && split(b.es[i][0], l[0]))) return loose(e);
  if (!stale.some(Boolean)) return moved ? { ...e, loops: b.loops } : e;
  const flat = b.loops.map(flatten), dead = now.map(l => l.every(x => !x)), slid = moved && shifted(b.loops, e.loops), twin = slid ? [] : twins(b.loops), keep: number[] = [];
  for (let i = 0; i < now.length; i++) {
    if (twin[i] >= 0 && b.flags[i] & 4) continue; // vòng lấy hai lần do bấm hai vùng lồng nhau: sửa đường bao, xoay, lật, phóng là AutoCAD chỉ giữ một. Chỉ dời thì để nguyên cho vùng tô khỏi đổi
    if (now[i].every(Boolean)) { keep.push(i); continue; }
    if (!dead[i] || !flat.some((f, k) => k !== i && !dead[k] && area(f) > area(flat[i]) && inside([f], flat[i][0]))) return loose(e);
  }
  const same = e.loops.length === b.loops.length, es: Entity[][] = [], loops = keep.map((i): Vtx[] => {
    const l = now[i] as Entity[]; if (!stale[i]) { es.push(b.es[i]); return b.loops[i]; }
    const v = reloop(b.loops[i], b.es[i], l), along = moved && same; es.push(v || along ? l : b.es[i]); // đang hở: giữ hình kín gần nhất, chờ khép lại
    return !v ? (along ? e.loops[i] : b.loops[i]) : along && alike(e.loops[i], v) ? e.loops[i] : v;
  });
  const whole = moved && loops.length === e.loops.length && loops.every((l, i) => l === e.loops[i]) && shifted(b.loops, loops); // dời cùng cả đường bao: vùng tô giữ nguyên. Xoay, lật, phóng thì AutoCAD tính lại cờ
  return { ...e, loops, fl: whole ? e.fl : undefined, bond: { ...b, loops, ids: keep.map(i => b.ids[i]), es, flags: keep.map(i => b.flags[i]) } };
}

/** Bản chép to của from: vùng gạch đi cùng đủ đường bao thì liên kết với các bản chép, còn lại thì thôi. whole: chỉ đổi hệ trục, giữ mọi vòng. Trả về số vùng mất liên kết. */
export function rebond(from: readonly Entity[], to: Entity[], whole = false): number {
  if (!from.some(e => isHatch(e) && e.bond)) return 0;
  const at = new Map(from.map((e, i) => [e.id, i])); let lost = 0;
  const next = from.map((e, i): Entity => {
    const n = to[i]; if (!isHatch(e) || !e.bond || !isHatch(n)) return n;
    const b = e.bond; if (!b.ids.flat().every(k => at.has(k) && to[at.get(k)!])) { lost++; return loose(n); }
    const old = b.loops === e.loops && b.ids.some((l, k) => l.some((x, j) => !still(from[at.get(x)!], b.es[k][j]))); // đường bao đã đổi mà vùng gạch chưa kịp theo, hoặc đang hở
    const ids = b.ids.map(l => l.map(k => to[at.get(k)!].id)), es = old ? b.es : b.ids.map(l => l.map(k => to[at.get(k)!])), t = whole || old || shifted(e.loops, n.loops) ? [] : twins(n.loops), on = <T>(l: T[]) => l.filter((_, k) => !(t[k] >= 0 && b.flags[k] & 4));
    if (!t.some((k, j) => k >= 0 && b.flags[j] & 4)) return { ...n, bond: { ...b, loops: n.loops, ids, es } };
    const loops = on(n.loops); return { ...n, loops, fl: undefined, bond: { ...b, loops, ids: on(ids), es: on(es), flags: on(b.flags) } }; // chép kèm xoay, lật: như khi xoay, lật chính nó
  });
  next.forEach((e, i) => { to[i] = e; }); return lost;
}
/** Hình của khối: vùng gạch chỉ giữ liên kết với đường bao cùng nằm trong khối; trường trỏ theo hình trong khối. */
export const inBlock = (es: readonly Entity[], to: Entity[] = [...es]): Entity[] => { rebond(es, to, true); rebondDims(es, to); localize(es, to); return to; };
/** Những vòng của một mạng đường, kèm ít đối tượng nhất đủ tạo nên từng vòng. */
export const rimsOf = (ls: readonly Loop[], es: readonly Entity[]): Rim[] => ls.map(l => {
  let rest = l.segs; const out: Entity[] = [];
  while (rest.length) { const n = new Map<number, number>(); for (const s of rest) for (const o of s) n.set(o, (n.get(o) ?? 0) + 1); const [best] = [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]; out.push(es[best]); rest = rest.filter(s => !s.includes(best)); }
  return { v: l.v, of: out };
});
/** Hình của khối sắp tạo: ghi theo trục của hệ trục đang dùng, gốc p giữ nguyên chỗ, như AutoCAD. */
export function blockEnts(u: Ucs, es: readonly Entity[], p: Pt): Entity[] {
  const a = u.a; if (!a) return inBlock(es);
  const M = O.rotation(p, -a); return inBlock(es, es.map(e => { const n = { ...O.transform(e as Shape, M), id: e.id } as Entity; if (n.type !== 'dim') return n; const { hx, ...g } = n, k = norm((hx ?? 0) - a); return Math.min(k, TAU - k) < 1e-9 ? g : { ...g, hx: k }; }));
}
