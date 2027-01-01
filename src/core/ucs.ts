/** Hệ trục người dùng (UCS): gốc và góc quay trong mặt phẳng bản vẽ. Hình luôn lưu theo hệ trục gốc (World). */
import { Pt, add, ang, cross, norm, pt, sub } from './geom';
import { turned } from './tiles';
import { type Mat, compose, rotation, translate } from './ops';
import type { Doc } from './doc';

export interface Ucs { o: Pt; a: number }
type Rec = readonly [number, string][];
export const WORLD: Ucs = { o: pt(0, 0), a: 0 };
export const isWorld = (u: Ucs) => !u.a && !u.o.x && !u.o.y;
/** Tọa độ của điểm p trong hệ trục u, và ngược lại. */
export const toUcs = (u: Ucs, p: Pt): Pt => (isWorld(u) ? p : turned(sub(p, u.o), -u.a));
export const toWorld = (u: Ucs, p: Pt): Pt => (isWorld(u) ? p : add(u.o, turned(p, u.a)));
/** Phương ngang của chữ kích thước vẽ trong hệ trục u. */
export const flatOf = (u: Ucs): { hx?: number } => (u.a ? { hx: norm(u.a) } : {});
/** Phép đưa hình từ hệ trục u về bản vẽ, và ngược lại. */
export const outOf = (u: Ucs): Mat => compose(translate(u.o), rotation(pt(0, 0), u.a));
export const into = (u: Ucs): Mat => compose(rotation(pt(0, 0), -u.a), translate(pt(-u.o.x, -u.o.y)));

/** Đọc hệ trục từ ba nhóm mã gốc, trục X, trục Y; null nếu nghiêng trong không gian 3D. */
export function readUcs(o: Rec | undefined, x: Rec | undefined, y: Rec | undefined, at: readonly [number, number, number] = [10, 10, 10]): Ucs | null {
  const g = (r: Rec | undefined, c: number, d: number) => { const v = parseFloat(r?.find(p => p[0] === c)?.[1] ?? ''); return Number.isFinite(v) ? v : d; }, v = (r: Rec | undefined, c: number, dx: number, dy: number) => ({ x: g(r, c, dx), y: g(r, c + 10, dy), z: g(r, c + 20, 0) });
  const O = v(o, at[0], 0, 0), X = v(x, at[1], 1, 0), Y = v(y, at[2], 0, 1); if (Math.abs(X.z) > 1e-9 || Math.abs(Y.z) > 1e-9 || !(cross(X, Y) > 0)) return null;
  const a = ang(X); return { o: pt(O.x, O.y), a: Math.abs(a) < 1e-12 ? 0 : a };
}
/** Trên giấy hay trong mô hình: mỗi bên có hệ trục riêng. */
const side = (d: Doc) => (d.tab && !d.port ? 'P' : '');
const seen = new WeakMap<object, Map<string, Ucs | null>>();
/** Hệ trục đang dùng; null nếu nghiêng trong không gian 3D. */
export function rawUcs(d: Doc): Ucs | null {
  const p = side(d), v = d.vars; let m = seen.get(v); if (!m) seen.set(v, (m = new Map())); let u = m.get(p);
  if (u === undefined) m.set(p, (u = readUcs(v[p + 'UCSORG'], v[p + 'UCSXDIR'], v[p + 'UCSYDIR']))); return u;
}
export const ucsOf = (d: Doc): Ucs => rawUcs(d) ?? WORLD;
export const ucsName = (d: Doc) => d.vars[side(d) + 'UCSNAME']?.[0]?.[1].trim() ?? '';
const f = (v: number) => String(+v.toPrecision(16));
/** Các cặp mã của hệ trục u, mã gốc at. */
export const ucsRec = (u: Ucs, at: readonly [number, number, number]): [number, string][] => { const v = (c: number, x: number, y: number): [number, string][] => [[c, f(x)], [c + 10, f(y)], [c + 20, '0.0']], c = Math.cos(u.a), s = Math.sin(u.a); return [...v(at[0], u.o.x, u.o.y), ...v(at[1], c, s), ...v(at[2], -s, c)]; };
export function writeUcs(d: Doc, u: Ucs, name = '') {
  const p = side(d), r = ucsRec(u, [10, 10, 10]), flat = d.vars[p + 'UCSORTHOVIEW'];
  d.vars = { ...d.vars, [p + 'UCSNAME']: [[2, name]], [p + 'UCSORG']: r.slice(0, 3), [p + 'UCSXDIR']: r.slice(3, 6), [p + 'UCSYDIR']: r.slice(6), ...(flat && { [p + 'UCSORTHOVIEW']: [[70, '0']] as [number, string][] }) };
}
