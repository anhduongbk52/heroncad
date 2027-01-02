/**
 * OVERKILL: bỏ nét trùng và gộp nét chồng, nối đuôi nhau như AutoCAD. Chỉ gộp các đối tượng giống hệt về layer, màu, kiểu nét...
 * Đối tượng có cao độ, độ dày hoặc bề rộng nét thì chỉ bỏ khi trùng hoàn toàn.
 */
import { type Pt, TAU, add, cross, dist, dot, mul, norm, same, sub, unit } from './geom';
import type { Entity, Shape, Vtx } from './entities';

/** AutoCAD không gộp hai đoạn lệch nhau vài phần mười triệu (tọa độ làm tròn 6 số lẻ), nên dung sai phải nhỏ hơn thế. */
const EPS = 1e-8;
/** Phần chung phải giống nhau thì mới gộp: mọi thuộc tính trừ hình dạng. */
const look = (e: Entity) => { const { id, type, ...o } = e as Entity & Record<string, unknown>; for (const k of ['a', 'b', 'c', 'r', 'a0', 'a1', 'v', 'closed']) delete o[k]; return JSON.stringify(Object.entries(o).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))); };
type Span = { e: Entity; a: number; b: number };

/** Bỏ các đỉnh thừa nằm giữa hai đoạn thẳng cùng hướng. */
function slim(v: Vtx[], closed: boolean): Vtx[] {
  const w = [...v], wd = (p: Vtx) => [(p as { w0?: number }).w0 ?? 0, (p as { w1?: number }).w1 ?? 0];
  for (let i = closed ? 0 : 1; i < w.length - (closed ? 0 : 1) && w.length > (closed ? 3 : 2);) {
    const p = w[(i || w.length) - 1], q = w[i], r = w[(i + 1) % w.length], u = sub(q, p), s = sub(r, q), lu = Math.hypot(u.x, u.y), ls = Math.hypot(s.x, s.y), W = [...wd(p), ...wd(q)];
    if (!p.b && !q.b && W.every(x => x === W[0]) && (p.z ?? 0) === (q.z ?? 0) && (q.z ?? 0) === (r.z ?? 0) && (ls < 1e-9 || lu < 1e-9 || (dot(u, s) > 0 && Math.abs(cross(u, s)) <= EPS * (lu + ls)))) w.splice(i, 1); else i++;
  }
  return w.length === v.length ? v : w;
}
/** held: đối tượng có kích thước hoặc vùng gạch bám vào; giữ nguyên chúng để liên kết không đứt, như AutoCAD.
 * Kết quả: đối tượng cần xóa, đối tượng cần thay hình (giữ id). dup: khóa nhận dạng hình trùng nhau. */
export function overkill(es: Entity[], dup: (e: Entity) => string, held: ReadonlySet<number> = new Set()): { del: Set<number>; put: Map<number, Shape> } {
  const del = new Set<number>(), put = new Map<number, Shape>(), seen = new Set<string>();
  for (const e of es) if (held.has(e.id)) seen.add(dup(e));
  for (const e of es) if (!held.has(e.id)) { const k = dup(e); if (seen.has(k) || (e.type === 'line' && same(e.a, e.b, 1e-9) && !e.lift)) del.add(e.id); else seen.add(k); }
  const groups = new Map<string, Entity[]>();
  for (const e of es) if (!del.has(e.id) && !e.lift && ['line', 'arc', 'circle', 'poly'].includes(e.type)) { const k = look(e), g = groups.get(k); if (g) g.push(e); else groups.set(k, [e]); }
  for (const g of groups.values()) {
    // Cạnh của đa tuyến che được nét nằm gọn trong nó, nhưng không nối với nét khác
    const lines: (Span & { o: Pt; u: Pt; t: number; cover?: true })[] = [], arcs: { e: Entity; c: Pt; r: number; a: number; sw: number; cover?: true }[] = [];
    const ln = (e: Entity, p: Pt, q: Pt, cover?: true) => { if (dist(p, q) < 1e-9) return; let u = unit(sub(q, p)), a = p; if (u.x < -1e-9 || (Math.abs(u.x) <= 1e-9 && u.y < 0)) { u = mul(u, -1); a = q; } lines.push({ e, o: a, u, t: Math.atan2(u.y, u.x), a: 0, b: dist(p, q), ...(cover && { cover }) }); };
    for (const e of g) {
      const fast = held.has(e.id); if (fast && e.type === 'arc') continue;
      if (e.type === 'line') ln(e, e.a, e.b, fast || undefined); else if (e.type === 'circle') arcs.push({ e, c: e.c, r: e.r, a: 0, sw: TAU }); else if (e.type === 'arc') arcs.push({ e, c: e.c, r: e.r, a: norm(e.a0), sw: norm(e.a1 - e.a0) || TAU });
      else if (e.type === 'poly') {
        const v = fast ? e.v : slim(e.v, e.closed); if (v !== e.v) put.set(e.id, { ...e, v });
        v.forEach((p, i) => { const q = v[(i + 1) % v.length]; if ((i < v.length - 1 || e.closed) && !p.b && !(p as { w0?: number }).w0 && !(p as { w1?: number }).w1) ln(e, p, q, true); });
      }
    }
    // Các nét cùng phương: gom theo góc rồi theo khoảng lệch ngang
    lines.sort((x, y) => x.t - y.t); const first = lines[0];
    if (first) for (const x of [...lines].reverse()) { if (x.t < first.t + Math.PI - 1e-7) break; x.t -= Math.PI; x.o = add(x.o, mul(x.u, x.b)); x.u = mul(x.u, -1); }
    lines.sort((x, y) => x.t - y.t);
    for (let i = 0; i < lines.length;) {
      let j = i + 1; while (j < lines.length && lines[j].t - lines[j - 1].t < 1e-7) j++;
      // d, z: độ lệch ngang của hai đầu
      const { o, u } = lines[i], row = lines.slice(i, j).map(l => { const a = dot(sub(l.o, o), u); return { ...l, d: cross(u, sub(l.o, o)), z: cross(u, sub(add(l.o, mul(l.u, l.b)), o)), a, b: a + l.b }; }).sort((x, y) => x.d - y.d || x.z - y.z); i = j;
      for (let k = 0; k < row.length;) { let m = k + 1; while (m < row.length && row[m].d - row[m - 1].d < EPS && Math.abs(row[m].z - row[m - 1].z) < EPS) m++; merge(row.slice(k, m)); k = m; }
    }
    function merge(row: ((typeof lines)[number] & { d: number })[]) {
      const covers = row.filter(x => x.cover), own = row.filter(x => !x.cover && !covers.some(c => x.a >= c.a - EPS && x.b <= c.b + EPS)); for (const x of row) if (!x.cover && !own.includes(x)) del.add(x.e.id);
      own.sort((x, y) => x.a - y.a);
      for (let i = 0; i < own.length;) {
        let j = i + 1, b = own[i].b; while (j < own.length && own[j].a <= b + EPS) b = Math.max(b, own[j++].b);
        if (j - i > 1) { // nét vẽ trước được giữ lại, lấy hai đầu thật nên không lệch số
          const run = own.slice(i, j), keep = run.reduce((x, y) => (y.e.id < x.e.id ? y : x)), lo = run[0], hi = run.reduce((x, y) => (y.b > x.b ? y : x)), s = lo.o, t = add(hi.o, mul(hi.u, hi.b - hi.a)), e = keep.e as Extract<Entity, { type: 'line' }>;
          for (const x of run) if (x !== keep) del.add(x.e.id); if (lo !== hi || lo !== keep) put.set(e.id, dot(sub(e.b, e.a), keep.u) < 0 ? { ...e, a: t, b: s } : { ...e, a: s, b: t });
        }
        i = j;
      }
    }
    // Cung và đường tròn cùng tâm, cùng bán kính
    arcs.sort((x, y) => x.r - y.r || x.c.x - y.c.x); const used = new Set<(typeof arcs)[number]>();
    for (let i = 0; i < arcs.length; i++) {
      if (used.has(arcs[i])) continue; const set = [arcs[i]];
      for (let j = i + 1; j < arcs.length && arcs[j].r - arcs[i].r < EPS; j++) if (!used.has(arcs[j]) && dist(arcs[j].c, arcs[i].c) < EPS) { set.push(arcs[j]); used.add(arcs[j]); }
      if (set.length < 2) continue; const full = set.filter(x => x.sw >= TAU - 1e-9).sort((x, y) => +held.has(y.e.id) - +held.has(x.e.id) || x.e.id - y.e.id)[0];
      if (full) { for (const x of set) if (x !== full && !held.has(x.e.id)) del.add(x.e.id); continue; }
      const tol = EPS / Math.max(arcs[i].r, EPS); let rest = set.sort((x, y) => x.e.id - y.e.id).map(x => ({ ...x, n: 1 }));
      for (let again = true; again;) { again = false;
        for (let p = 0; p < rest.length && !again; p++) for (let q = p + 1; q < rest.length && !again; q++) {
          const A = rest[p], B = rest[q], join = (X: typeof A, Y: typeof A) => { let g = norm(Y.a - X.a); if (TAU - g < tol) g = 0; return g <= X.sw + tol ? { a: X.a, sw: Math.min(TAU, Math.max(X.sw, g + Y.sw)) } : null; }, m = join(A, B) ?? join(B, A); if (!m) continue;
          del.add(B.e.id); rest = rest.filter(x => x !== B); rest[rest.indexOf(A)] = { ...A, a: m.a, sw: m.sw >= TAU - tol ? TAU : m.sw, n: A.n + 1 }; again = true;
        } }
      for (const x of rest) if (x.n > 1) { const { a0, a1, ...e } = x.e as Extract<Entity, { type: 'arc' }>; put.set(x.e.id, x.sw >= TAU - 1e-9 ? { ...e, type: 'circle' } : { ...e, a0: norm(x.a), a1: norm(x.a + x.sw) }); }
    }
  }
  for (const i of del) put.delete(i); return { del, put };
}
