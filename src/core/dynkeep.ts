/** Giữ nguyên dữ liệu khối động của file: các đối tượng nằm dưới từ điển mở rộng của định nghĩa khối và của lần chèn. Khi ghi, handle và số hiệu lớp được đổi sang giá trị mới. */
import type { Pair } from './dynnode';

/** Một dòng của phần CLASSES. */
export interface Klass { dxf: string; cpp: string; app: string; fl: string; ent: string }
/** Một bản ghi giữ nguyên văn. k: lớp của nó, có ở đối tượng proxy và ở đối tượng không phải loại cơ bản. */
export interface Raw { t: string; c: readonly Pair[]; k?: Klass }
/** h: handle cũ của đối tượng chủ (định nghĩa khối hoặc lần chèn), x: của từ điển mở rộng, roots: các mục được giữ trong từ điển đó. xd: dữ liệu mở rộng (XDATA) của định nghĩa. to: định nghĩa khối gốc mà lần chèn trỏ tới. */
export interface Keep { h: string; x: string; roots: [string, string][]; raws: readonly Raw[]; xd?: Pair[]; to?: string; /** Mã 70, 280, 281 của định nghĩa: đơn vị, cho phân rã, cách co giãn. */ br?: Pair[] }
/** Dấu của một đối tượng nằm trong khối động: d.h là định nghĩa và handle cũ, i là số thứ tự AutoCAD đặt để đối chiếu với khối ẩn danh. */
export interface Stamp { d: string; h: string; i?: number; /** Các đối tượng trỏ tới nó (ACAD_REACTORS), đúng thứ tự của file. */ re?: string[]; /** Bản chép do hành động mảng sinh ra: AutoCAD dựa vào dấu này để dọn khi chia lại mảng. */ arr?: true }

export const ETAG = 'AcDbBlockRepETag', BTAG = 'AcDbBlockRepBTag', ATAG = 'AcDbBlockArrayActionTag', GRAPH = 'ACAD_ENHANCEDBLOCK', REP = 'AcDbBlockRepresentation';
export const NET = 'ACAD_ASSOCNETWORK';
const DEF_KEYS = new Set([GRAPH, 'AcDbDynamicBlockRoundTripPurgePreventer', NET]), PROXY = 'ACAD_PROXY_OBJECT';
/** Mã nhóm mang handle. */
export const isH = (c: number) => c === 5 || c === 105 || c === 1005 || (c >= 320 && c <= 369) || (c >= 390 && c <= 399) || c === 480 || c === 481;
export const up = (s: string) => s.trim().toUpperCase();
interface Rec { type: string; c: Pair[] }

/** Phần XDATA của ứng dụng app. */
export function xdataOf(c: readonly Pair[], app: string): Pair[] { const i = c.findIndex(p => p[0] === 1001 && p[1].trim() === app); if (i < 0) return []; let j = i + 1; while (j < c.length && c[j][0] !== 1001) j++; return c.slice(i + 1, j); }
/** Các handle trong nhóm ACAD_REACTORS. */
function reactors(c: readonly Pair[]): string[] { const out: string[] = []; let on = false; for (const [k, v] of c) { if (k === 102) on = v.trim() === '{ACAD_REACTORS'; else if (on && k === 330) out.push(up(v)); else if (k === 100) break; } return out; }
const isDep = (o: Raw) => /^ACDBASSOC\w*DEPENDENCY$/.test(o.k?.dxf ?? o.t);
/** Chỗ của các mã 330 thuộc phần riêng của đối tượng ràng buộc: sau tên lớp cơ sở, hoặc sau dữ liệu nhị phân nếu là proxy. */
function own330(o: Raw, base: string): number[] { let i = -1; o.c.forEach((p, j) => { if (o.t === PROXY ? p[0] === 310 : p[0] === 100 && p[1].trim() === base) i = j; }); return i < 0 ? [] : o.c.flatMap((p, j) => (j > i && p[0] === 330 ? [j] : [])); }
/** Ba liên kết của một phụ thuộc: đối tượng nó bám vào, phụ thuộc trước và sau nó trên cùng đối tượng đó. */
const depAt = (o: Raw) => own330(o, 'AcDbAssocDependency').slice(0, 3);
const bonds = new WeakMap<Keep, Set<string>>();
/** Handle của những đối tượng mà ràng buộc của khối bám vào. */
export function boundTo(k: Keep): ReadonlySet<string> { let s = bonds.get(k); if (!s) bonds.set(k, (s = new Set(k.raws.flatMap(o => { const j = isDep(o) ? depAt(o)[0] : undefined; return j === undefined ? [] : [up(o.c[j][1])]; })))); return s; }
export const stampOf = (c: readonly Pair[], d: string): Stamp => { const re = reactors(c), i = parseInt(xdataOf(c, ETAG).find(p => p[0] === 1071)?.[1] ?? '', 10), h = c.find(p => p[0] === 5)?.[1] ?? ''; return { d, h: up(h), ...(Number.isFinite(i) && { i }), ...(re.length && { re }), ...(xdataOf(c, ATAG).length && { arr: true as const }) }; };

/** Chữ viết bằng mã \U+XXXX thành chữ thật: file ghi lại là UTF-8, và tên trạng thái phải so được với nhau. */
export const plain = (c: readonly Pair[]): Pair[] => c.map(p => (p[1].includes('\\U+') ? [p[0], p[1].replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))] : p));
export class KeepIn {
  private at = new Map<string, Rec>(); private kids = new Map<string, string[]>(); private cls: Klass[]; private byName: Map<string, Klass>;
  constructor(objs: readonly Rec[], classes: readonly Rec[]) {
    const g = (r: Rec, c: number) => r.c.find(p => p[0] === c)?.[1].trim() ?? '';
    this.cls = classes.filter(r => r.type === 'CLASS').map(r => ({ dxf: g(r, 1), cpp: g(r, 2), app: g(r, 3), fl: g(r, 90) || '0', ent: g(r, 281) || '0' })); this.byName = new Map(this.cls.map(k => [k.dxf, k]));
    for (const r of objs) { let own = '', h = '', deep = false; for (const [c, v] of r.c) { if (c === 102) deep = v.trim().startsWith('{'); else if (deep) continue; else if (c === 5 && !h) h = up(v); else if (c === 330) { own = up(v); break; } else if (c === 100) break; } if (!h) continue; this.at.set(h, r); const l = this.kids.get(own); if (l) l.push(h); else this.kids.set(own, [h]); }
  }
  /** Từ điển mở rộng ghi trong bản ghi. */
  static xdict(c: readonly Pair[]): string { let on = false; for (const [k, v] of c) { if (k === 102) on = v.trim() === '{ACAD_XDICTIONARY'; else if (on && k === 360) return up(v); else if (k === 100) break; } return ''; }
  /** Các mục đáng giữ của từ điển mở rộng thuộc bản ghi r, kèm mọi đối tượng bên dưới. */
  take(r: Rec, want: (k: string) => boolean): Keep | null {
    const x = KeepIn.xdict(r.c), d = this.at.get(x); if (d?.type !== 'DICTIONARY') return null;
    const roots: [string, string][] = []; let n = ''; for (const [c, v] of d.c) if (c === 3) n = v; else if ((c === 350 || c === 360) && n) { if (want(n) && this.at.has(up(v))) roots.push([n, up(v)]); n = ''; }
    if (!roots.length) return null;
    const hs = new Set(roots.map(o => o[1])); for (const h of hs) for (const k of this.kids.get(h) ?? []) hs.add(k); // Set nhận thêm khi đang duyệt
    const raws = [...hs].map((h): Raw => { const o = this.at.get(h)!, k = o.type === PROXY ? this.cls[parseInt(o.c.find(p => p[0] === 91)?.[1] ?? '', 10) - 500] : this.byName.get(o.type); return { t: o.type, c: plain(o.c), ...(k && { k }) }; });
    // Proxy không rõ lớp thì không phần mềm nào đọc lại được
    if (raws.some(o => o.t === PROXY && !o.k)) return null;
    const rep = raws.find(o => /BLOCKREPRESENTATION_DATA/.test(o.k?.dxf ?? o.t)); let to = ''; if (rep) for (const [c, v] of rep.c) if (c === 340) to = up(v);
    return { h: up(r.c.find(p => p[0] === 5)?.[1] ?? ''), x, roots, raws, ...(to && { to }) };
  }
  def(r: Rec): Keep | null { const k = this.take(r, n => DEF_KEYS.has(n)); if (!k?.roots.some(o => o[0] === GRAPH)) return null; const xd: Pair[] = []; let on = false; for (const p of r.c) { if (p[0] === 1001) on = p[1].trim().startsWith('AcDb') && p[1].trim() !== BTAG; if (on && p[0] >= 1000) xd.push(p); } const s = r.c.findIndex(p => p[0] === 100 && p[1].trim() === 'AcDbBlockTableRecord'), br = r.c.slice(s + 1).filter((p, i, l) => (p[0] === 70 || p[0] === 280 || p[0] === 281) && l.findIndex(q => q[0] === p[0]) === i); return { ...k, ...(s >= 0 && br.length && { br }), ...(xd.length && { xd: plain(xd) }) }; }
  /** Mạng ràng buộc riêng của biến thể: các chuỗi phụ thuộc của nó nối chung với khối gốc to. */
  variant(r: Rec, to: string): Keep | null { const k = this.take(r, n => n === NET); return k && { ...k, to }; }
  rep(r: Rec): Keep | null { const k = this.take(r, n => n === REP); return k?.to ? k : null; }
}

/** Dữ liệu nhị phân của proxy viết thành dãy bit, và số nguyên BL của DWG: 2 bit đầu cho biết độ dài. */
const bitsOf = (hex: string) => [...hex].map(x => parseInt(x, 16).toString(2).padStart(4, '0')).join(''), hexOf = (b: string) => (b.padEnd(Math.ceil(b.length / 8) * 8, '0').match(/.{4}/g) ?? []).map(x => parseInt(x, 2).toString(16).toUpperCase()).join('');
const b8 = (n: number) => (n & 255).toString(2).padStart(8, '0'), BL = (n: number) => (!n ? '10' : n < 256 ? '01' + b8(n) : '00' + b8(n) + b8(n >> 8) + b8(n >> 16) + b8(n >> 24));
function readBL(b: string, i: number): [number, number] { const k = b.slice(i, i + 2), byte = (j: number) => parseInt(b.slice(j, j + 8), 2); return k === '10' ? [0, i + 2] : k === '01' ? [byte(i + 2), i + 10] : k === '00' && b.length >= i + 34 ? [byte(i + 2) + byte(i + 10) * 256 + byte(i + 18) * 65536 + byte(i + 26) * 16777216, i + 34] : [NaN, i]; }
/** Ghi các bản ghi đã giữ. w nhận từng cặp mã và giá trị, H cấp handle mới. */
export class KeepOut {
  readonly cls = new Map<string, { k: Klass; no: number; n: number; px: number }>();
  constructor(private w: (...x: (string | number)[]) => void, private H: () => string) {}
  private num(k: Klass) { let v = this.cls.get(k.dxf); if (!v) this.cls.set(k.dxf, (v = { k, no: 500 + this.cls.size, n: 0, px: 0 })); return v; }
  /** Handle mới của các mục trong từ điển mở rộng; map: handle cũ của những thứ bên ngoài. Gọi trước put. */
  plan(k: Keep, map: Map<string, string>): [string, string][] { for (const o of k.raws) map.set(up(o.c.find(p => p[0] === 5)![1]), this.H()); return k.roots.map(([n, h]) => [n, map.get(h)!]); }
  private swap = new Map<Raw, Pair[]>();
  /** Mạng ràng buộc của cả bản vẽ, chủ của mạng trong từng khối: mỗi file chỉ có một nên không giữ theo khối được, phải lập lại. Thiếu nó thì AutoCAD không tính được ràng buộc. Gọi sau plan và trước put; trả về phần ghi ra, hoặc null khi không khối nào có ràng buộc. */
  net(ks: readonly { k: Keep; map: Map<string, string> }[]): { dict: string; write: () => void } | null {
    const l = ks.flatMap(({ k, map }) => { const get = (x?: string) => x && k.raws.find(r => up(r.c.find(p => p[0] === 5)![1]) === x), box = get(k.roots.find(o => o[0] === NET)?.[1]), h = box && up(box.c.find((p, i, c) => (p[0] === 350 || p[0] === 360) && c[i - 1]?.[1].trim() === NET)?.[1] ?? ''), o = h && get(h); return o && o.k ? [{ o, map, me: map.get(h)! }] : []; }); if (!l.length) return null;
    const dict = this.H(), net = this.H(), used = new Set<number>(); let top = 0;
    // Số hiệu của mỗi mạng con là duy nhất trong mạng chung: khối từ hai file có thể trùng nhau
    const at = l.map(({ o, map }) => {
      const par = own330(o, 'AcDbAssocAction')[0]; if (par !== undefined && up(o.c[par][1]) !== '0') map.set(up(o.c[par][1]), net);
      if (o.t !== PROXY) { const i = o.c.findIndex(p => p[0] === 100 && p[1].trim() === 'AcDbAssocAction'), j = o.c.flatMap((p, x) => (x > i && p[0] === 90 ? [x] : []))[2]; return { o, j, n: j === undefined ? NaN : parseInt(o.c[j][1], 10) }; }
      const b = bitsOf(o.c.filter(p => p[0] === 310).map(p => p[1].trim()).join('')), s = readBL(b, { '00': 18, '01': 10, '10': 2, '11': 2 }[b.slice(0, 2)] ?? 2)[1], [n, e] = readBL(b, s); return { o, b, s, e, n };
    });
    for (const x of at) if (x.n > top) top = x.n;
    for (const x of at) { if (!(x.n > 0)) continue; if (!used.has(x.n)) { used.add(x.n); continue; } used.add(++top); if (x.b === undefined) { if (x.j !== undefined) this.swap.set(x.o, x.o.c.map((p, i): Pair => (i === x.j ? [90, String(top)] : p))); continue; }
      const mid = BL(top), d = mid.length - (x.e! - x.s!), len = x.o.c.findIndex(p => p[0] === 161 || p[0] === 93), size = parseInt(x.o.c[len]?.[1] ?? '', 10), all = (x.b.slice(0, x.s) + mid + x.b.slice(x.e)).slice(0, size + d), first = x.o.c.findIndex(p => p[0] === 310);
      this.swap.set(x.o, x.o.c.flatMap((p, i): Pair[] => (i === len ? [[p[0], String(size + d)]] : p[0] !== 310 ? [p] : i === first ? (hexOf(all).match(/.{1,254}/g) ?? []).map((s): Pair => [310, s]) : []))); }
    const bits = '0100000010' + BL(0).repeat(9) + BL(top) + BL(l.length) + '0'.repeat(l.length) + BL(0);
    return { dict, write: () => { const v = this.num(l[0].o.k!); v.n++; v.px++; this.w(0, 'DICTIONARY', 5, dict, 330, this.root, 100, 'AcDbDictionary', 281, 1, 3, NET, 350, net, 0, PROXY, 5, net, 102, '{ACAD_REACTORS', 330, dict, 102, '}', 330, dict, 100, 'AcDbProxyObject', 90, 499, 91, v.no, 71, 33, 97, 175, 70, 0, 161, bits.length, 310, hexOf(bits), 330, 0, 360, 0, ...l.flatMap(x => [330, x.me]), 94, 0); } };
  }
  /** Mạng của biến thể ghi được không: mọi đối tượng mà ràng buộc bám vào phải còn trong bản vẽ. */
  whole(k: Keep, map: ReadonlyMap<string, string>): boolean { const own = new Set(k.raws.map(o => up(o.c.find(p => p[0] === 5)![1]))); return !map.has(k.h) && k.raws.every(o => { if (!isDep(o)) return true; const h = up(o.c[depAt(o)[0]]?.[1] ?? '0'); return h === '0' || own.has(h) || map.has(h); }); }
  /** Phụ thuộc trên cùng một đối tượng nối thành chuỗi. Mắt xích của biến thể không còn thì nối hai đầu hở lại, để chuỗi không đứt. Gọi sau plan của mọi khối dùng chung map. */
  chain(ks: readonly Keep[], map: ReadonlyMap<string, string>) {
    type Dep = { o: Raw; h: string; at: number[]; l: [string, string] }; const by = new Map<string, Dep[]>(), has = (h: string) => h !== '0' && map.has(h), hole = (h: string) => h !== '0' && !map.has(h);
    for (const k of ks) for (const o of k.raws) if (isDep(o)) { const at = depAt(o); if (at.length < 3) continue; const [t, a, b] = at.map(j => up(o.c[j][1])), d = { o, h: up(o.c.find(p => p[0] === 5)![1]), at, l: [a, b] as [string, string] }, l = by.get(t); if (l) l.push(d); else by.set(t, [d]); }
    for (const l of by.values()) {
      const at = new Map(l.map(d => [d.h, d])), head = (d: Dep) => { const seen = new Set([d]); for (let p = at.get(d.l[0]); has(d.l[0]) && p && !seen.has(p); p = at.get(d.l[0])) { d = p; seen.add(d); } return d; };
      for (const d of l) if (hole(d.l[1])) { const n = l.find(x => hole(x.l[0]) && head(d) !== x); if (n) { d.l[1] = n.h; n.l[0] = d.h; } }
      for (const d of l) if (d.l.some((h, i) => h !== up(d.o.c[d.at[i + 1]][1]))) this.swap.set(d.o, d.o.c.map((p, j): Pair => (j === d.at[1] ? [330, d.l[0]] : j === d.at[2] ? [330, d.l[1]] : p)));
    }
  }
  root: string | number = 0;
  /** Các ràng buộc trỏ tới đối tượng của khối: handle cũ của đối tượng và handle mới của ràng buộc. Đối tượng phải trỏ ngược lại, thiếu thì AUDIT báo lỗi. */
  *links(k: Keep, map: ReadonlyMap<string, string>): Generator<[string, string]> { for (const o of k.raws) if (/DEPENDENCY$/.test(o.k?.dxf ?? o.t)) { const me = map.get(up(o.c.find(p => p[0] === 5)![1]))!; let re = false; for (const [c, s] of o.c) { if (c === 102) re = s.trim() === '{ACAD_REACTORS'; else if (c === 330 && !re) yield [up(s), me]; } } }
  put(k: Keep, map: ReadonlyMap<string, string>) {
    for (const o of k.raws) {
      const v = o.k && this.num(o.k), px = o.t === PROXY; let cls = !px, re = false; if (v) { v.n++; if (px) v.px++; }
      this.w(0, o.t);
      for (const [c, s] of this.swap.get(o) ?? o.c) {
        if (c === 102) re = s.trim() === '{ACAD_REACTORS';
        if (c === 91 && !cls) { cls = true; this.w(91, v!.no); } else if (!isH(c) || c >= 1000 && c !== 1005) this.w(c, s); else { const h = up(s), n = map.get(h); if (n) this.w(c, n); else if (!re) this.w(c, 0); }
      }
    }
  }
  xdata(xd: readonly Pair[], map: ReadonlyMap<string, string>, name: string) { let app = ''; for (const [c, v] of xd) { if (c === 1001) app = v.trim(); this.w(c, c === 1005 ? map.get(up(v)) ?? 0 : c === 1000 && /^AcDbDynamicBlockTrueName/.test(app) ? name : v); } }
  classes(): (string | number)[] { return [...this.cls.values()].flatMap(({ k, n }) => [0, 'CLASS', 1, k.dxf, 2, k.cpp, 3, k.app, 90, k.fl, 91, n, 280, 0, 281, k.ent]); }
}
