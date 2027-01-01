/** Bảng (ACAD_TABLE), kiểu bảng (TABLESTYLE) và trường (FIELD) trong DXF. */
import { Color, Entity, InsertS, TextS } from './entities';
import type { BlockDef } from './blocks';
import type { TextStyle } from './style';
import { Fld, HASH, FldEnv, around, codesIn, fldOf, fmtNum, fromAcad, mapRefs, pieces, refsIn, seenOf, split, toAcad, valueOf, wraps } from './field';
import { Al9, Cell, Edge, RowStyle, Side, Tab, TabStyle, covers, heights, isTab, mapFld, seenEnv, stdStyle } from './table';
import { nearestAci } from './color';

type Pair = [number, string];
interface Rec { type: string; c: Pair[] }
/** Cắt chuỗi đã mã hóa thành khúc, không cắt giữa \\U+XXXX hay dấu mũ. */
const cut = (s: string, n = 250) => { const out: string[] = []; let b = ''; for (const c of s.match(/\\U\+[0-9A-F]{4}|\^[ I]|[^]/g) ?? []) { if (b.length + c.length > n) { out.push(b); b = ''; } b += c; } return [...out, b]; };
const hd = (v: string) => v.trim().toUpperCase();
const val = (r: Rec, c: number) => r.c.find(p => p[0] === c)?.[1];

// ---------- Đọc ----------
export interface TabIn { uni: (s: string) => string; plain: (s: string) => string; styleBy: (name: string) => TextStyle | undefined; styleAt: (h: string) => TextStyle | undefined; defAt: (h: string) => BlockDef | null; /** Tag của định nghĩa thuộc tính theo handle. */ tagAt: (h: string) => string | undefined; tc: (n: number) => Color }
export class Extras {
  private at = new Map<string, Rec>();
  readonly fields: boolean; readonly styles = new Map<string, TabStyle>();
  /** Handle các đối tượng được trường trỏ tới. */
  readonly wanted = new Set<string>();
  constructor(objs: Rec[], private k: TabIn) {
    this.fields = objs.some(r => r.type === 'FIELD');
    for (const r of objs) if (['FIELD', 'DICTIONARY', 'TABLESTYLE', 'DATALINK', 'TABLECONTENT', 'XRECORD'].includes(r.type)) { const h = val(r, 5); if (h) this.at.set(hd(h), r); }
    for (const r of this.at.values()) if (r.type === 'FIELD') this.links(r).objs.forEach(h => this.wanted.add(h)); else if (r.type === 'TABLESTYLE') this.styles.set(hd(val(r, 5)!), this.style(r));
  }
  private links(r: Rec) {
    const take = (n: number, c: number) => { const i = r.c.findIndex(p => p[0] === n); return i < 0 ? [] : r.c.slice(i + 1, i + 1 + (parseInt(r.c[i][1], 10) || 0)).filter(p => p[0] === c).map(p => hd(p[1])); };
    return { kids: take(90, 360), objs: take(97, 331) };
  }
  private entry(dict: string | undefined, key: string) { const r = dict && this.at.get(hd(dict)); if (!r) return undefined; const i = r.c.findIndex(p => p[0] === 3 && p[1].trim() === key); return i < 0 ? undefined : r.c[i + 1]?.[1]; }
  private xdict(r: Rec) { const i = r.c.findIndex(p => p[0] === 102 && p[1].startsWith('{ACAD_XDICT')); return i < 0 ? undefined : r.c[i + 1]?.[1]; }
  /** Bản ghi có trường gắn kèm không. */
  has(r: Rec) { const d = this.fields && this.entry(this.xdict(r), 'ACAD_FIELD'); return !!d && !!this.at.get(hd(d))?.c.some(p => p[0] === 3); }
  /** Trường của một đối tượng chữ; v là chữ đang hiện. mt: chữ dạng MTEXT. */
  of(r: Rec, v: string, mt = false): Fld | undefined {
    if (!this.fields) return undefined;
    const h = this.entry(this.entry(this.xdict(r), 'ACAD_FIELD'), 'TEXT');
    return h === undefined ? undefined : this.field(h, v, mt, mt);
  }
  /** Mã trong mẫu trỏ đối tượng bằng #handle, đổi sang id khi đã đọc hết bản vẽ. */
  field(h: string, v: string, mt = false, keep = false): Fld | undefined {
    type Got = { s: string; l: (number | string)[][] };
    const code = (h: string, d: number): Got | null => {
      const r = this.at.get(hd(h));
      if (r?.type !== 'FIELD' || d > 8) return null;
      const { kids, objs } = this.links(r), b = r.c.findIndex(p => p[0] === 90), s = this.k.uni(r.c.slice(0, b < 0 ? undefined : b).filter(p => p[0] === 2 || p[0] === 3).map(p => p[1]).join('')), ks = kids.map(k => code(k, d + 1));
      if (ks.includes(null)) return null;
      const l: Got['l'] = [];
      let full = s.replace(/%<\\_FldIdx (\d+)>%/g, (_, i) => { const k = ks[+i]; if (k) l.push(...k.l); return k?.s ?? ''; }).replace(/%<\\_ObjIdx (\d+)>%/g, (_, i) => `%<\\_ObjId #${objs[+i] ?? '0'}>%`), ev = split(full)?.ev;
      // Định dạng ghi trong giá trị của trường được AutoCAD dùng thay cho \f
      const vi = r.c.findIndex(p => p[0] === 7 && p[1].trim() === 'ACFD_FIELD_VALUE'), own = vi < 0 ? '' : this.k.uni(r.c.slice(vi).find(p => p[0] === 300)?.[1] ?? '').trim(), sp = ev === 'AcExpr' && own && !own.includes('"') ? split(full)! : null;
      if (sp && sp.fmt !== own) full = `\\AcExpr ${sp.body} \\f "${own}"`;
      if (val(r, 1)?.trim() === '_text') return { s: full, l };
      // Giá trị lần tính gần nhất; phần phụ trỏ tới đối tượng khác thì bỏ, chỉ giữ giá trị
      const a = r.c.findIndex((p, i) => p[0] === 91 && i > b), z = r.c.map(p => p[0]).lastIndexOf(98), t93 = r.c.findIndex((p, i) => p[0] === 93 && i > a), link = (p: Pair) => p[0] >= 320 && p[0] < 370;
      let q = a < 0 || z < t93 || t93 < 0 ? [] : r.c.slice(a, z + 1);
      if (q.some(link)) { const kept = vi > a ? parts(r.c.slice(t93 + 1, vi)).filter(p => !p.some(link)) : []; q = vi > a ? [...r.c.slice(a, t93), [93, String(kept.length)] as Pair, ...kept.flat(), ...r.c.slice(vi, z + 1)] : []; }
      return { s: `%<${full}>%`, l: [q.some(link) ? [] : q.flatMap(([c, v]) => [c, STR(c) ? this.k.uni(v) : v.trim()]), ...l] };
    };
    const got = code(h, 0);
    if (got === null) return undefined;
    const t = fromAcad(got.s), vals = got.l.some(x => x.length) && codesIn(t).length === got.l.length ? { of: v, l: got.l } : undefined;
    const m = keep ? around(t) : [];
    return { t: mt ? pieces(t).map(p => (p.code ? `%<${p.s}>%` : this.k.plain(p.s))).join('') : t, v, ...(vals && { vals }), ...(m.some(s => /[\\{}]/.test(s.replace(/\\[\\{}P]/g, ''))) && { m }) };
  }
  /** Chữ đang hiện của trường, ghép từ giá trị ghi ở các trường con. */
  private shown(h: string, d = 0): string {
    const r = this.at.get(hd(h)); if (!r || d > 8) return '';
    const own = r.c.filter(p => (p[0] === 301 || p[0] === 302) && p[1] !== '').at(-1)?.[1]; if (own) return this.k.uni(own);
    if (val(r, 1)?.trim() !== '_text') return '';
    const { kids } = this.links(r), b = r.c.findIndex(p => p[0] === 90);
    if (kids.some(k => !this.shown(k, d + 1))) return ''; // thiếu một phần thì coi như chưa biết, lấy ở hình bảng
    return this.k.uni(r.c.slice(0, b < 0 ? undefined : b).filter(p => p[0] === 2 || p[0] === 3).map(p => p[1]).join('')).replace(/%<\\_FldIdx (\d+)>%/g, (_, i) => this.shown(kids[+i] ?? '', d + 1));
  }
  private style(r: Rec): TabStyle {
    const c = r.c, cut = c.map((p, i) => (p[0] === 7 ? i : -1)).filter(i => i >= 0), pre = c.slice(0, cut[0] ?? c.length), g = (k: number, d: number) => { const v = parseFloat(pre.filter(p => p[0] === k).at(-1)?.[1] ?? ''); return Number.isFinite(v) ? v : d; }, std = stdStyle();
    const flags = pre.slice(pre.findIndex(p => p[0] === 41)).filter(p => p[0] === 280 || p[0] === 281);
    const row = (i: number, d: RowStyle): RowStyle => {
      if (cut[i] === undefined) return d;
      const s = c.slice(cut[i], cut[i + 1]), n = (k: number, z: number) => { const v = parseFloat(s.find(p => p[0] === k)?.[1] ?? ''); return Number.isFinite(v) ? v : z; }, st = this.k.styleBy(this.k.uni(s[0][1])), col = n(62, 0);
      const bd = [0, 1, 2, 3, 4, 5].map((q): Edge => ({ ...(!n(284 + q, 1) && { off: true }), ...(n(64 + q, 0) && { color: n(64 + q, 0) }), ...(n(274 + q, -2) !== -2 && { lw: n(274 + q, -2) }) }));
      return { h: n(140, d.h) || d.h, al: (n(170, d.al) || d.al) as Al9, ...(col && { color: this.k.tc(col) }), ...(n(283, 0) && { bg: n(63, 7) }), ...(st && { st }), ...(bd.some(e => Object.keys(e).length) && { bd }) };
    };
    // Mã 3 trong bản ghi chỉ là mô tả, tên nằm ở từ điển ACAD_TABLESTYLE
    const me = hd(val(r, 5) ?? ''), dict = this.at.get(hd(r.c.filter(p => p[0] === 330).at(-1)?.[1] ?? '')), at = dict?.c.findIndex((p, i) => i > 0 && dict.c[i - 1][0] === 3 && (p[0] === 350 || p[0] === 360) && hd(p[1]) === me) ?? -1;
    return { name: this.k.uni((at > 0 ? dict!.c[at - 1][1] : val(r, 3)) || 'Standard').trim(), mh: g(40, std.mh), mv: g(41, std.mv), ...(g(70, 0) && { up: true }), ...(+(flags.find(p => p[0] === 280)?.[1] ?? 0) && { noTitle: true }), ...(+(flags.find(p => p[0] === 281)?.[1] ?? 0) && { noHead: true }), data: row(0, std.data), title: row(1, std.title), head: row(2, std.head) };
  }
  /** Nguồn dữ liệu ngoài gắn với bảng. */
  linked(r: Rec) { const c = [...this.at.values()].some(q => q.type === 'DATALINK') && this.at.get(hd(this.entry(this.xdict(r), 'ACAD_XREC_ROUNDTRIP') ?? '')); return !!c || [...this.at.values()].some(q => q.type === 'TABLECONTENT' && this.owned(q, r) && q.c.some(p => p[0] === 340 && this.at.get(hd(p[1]))?.type === 'DATALINK')); }
  /** TABLECONTENT nằm trong từ điển mở rộng của bảng, có thể qua một từ điển con. */
  private owned(q: Rec, r: Rec) { const x = this.xdict(r); let h = val(q, 330); for (let i = 0; h && i < 4; i++) { if (x && hd(h) === hd(x)) return true; const o = this.at.get(hd(h)); h = o?.c.find(p => p[0] === 330 && hd(p[1]) !== hd(h!))?.[1]; } return false; }
  /** null nếu bản ghi thiếu hoặc lạ. lost: số trường không giữ được. */
  table(r: Rec): { t: Tab; lost: number } | null {
    const i0 = r.c.findIndex(p => p[0] === 100 && p[1].trim() === 'AcDbTable'), c = r.c.slice(i0 + 1), first = c.findIndex(p => p[0] === 171), head = c.slice(0, first), n = (k: number) => parseInt(head.find(p => p[0] === k)?.[1] ?? '', 10), R = n(91), C = n(92);
    if (i0 < 0 || first < 0 || !(R > 0 && C > 0 && R * C <= 200000)) return null;
    const nums = (k: number) => head.filter(p => p[0] === k).map(p => parseFloat(p[1])), rows = nums(141), cols = nums(142);
    if (rows.length < R || cols.length < C) return null;
    const ov = head.slice(head.findIndex(p => p[0] === 96) + 1), o = (k: number) => { const v = parseFloat(ov.find(p => p[0] === k)?.[1] ?? ''); return Number.isFinite(v) ? v : undefined; }, style = this.styles.get(hd(head.find(p => p[0] === 342)?.[1] ?? '')) ?? stdStyle();
    // AutoCAD từ 2008 ghi cờ biên ngược: 1 là ẩn; file đời trước, file HeronCAD và ODA ghi 1 là hiện. ODA nhận ra nhờ ghi màu trước cờ.
    const newer = !!this.entry(this.xdict(r), 'ACAD_XREC_ROUNDTRIP');
    let lost = 0;
    const parts: Pair[][] = [];
    for (const p of c.slice(first)) if (p[0] === 171) parts.push([p]); else parts.at(-1)!.push(p);
    if (parts.length < R * C) return null;
    const cell = (ps: Pair[]): Cell => {
      const a = ps.findIndex(p => p[0] === 301), own = a < 0 ? ps : ps.slice(0, a), v = a < 0 ? [] : ps.slice(a), end = v.findIndex(p => p[0] === 304), vs = end < 0 ? v : v.slice(0, end), g = (k: number) => { const x = parseFloat(own.find(p => p[0] === k)?.[1] ?? ''); return Number.isFinite(x) ? x : undefined; }, f = g(91) ?? 0;
      const str = (q: Pair[]) => q.filter(p => p[0] === 1 || p[0] === 2 || p[0] === 3).map(p => p[1]).join(''), src = this.k.uni(str(own) || str(vs)), ty = parseInt(vs.find(p => p[0] === 90)?.[1] ?? '4', 10), fmt = vs.find(p => p[0] === 300)?.[1] ?? '', shown = vs.find(p => p[0] === 302)?.[1] ?? '';
      const out: Cell = { s: this.k.plain(src) };
      if (ty === 1 || ty === 2) { const x = parseFloat(vs.find(p => p[0] === (ty === 1 ? 91 : 140))?.[1] ?? ''); if (Number.isFinite(x)) { out.s = shown ? this.k.plain(this.k.uni(shown)) : fmtNum(x, fmt) ?? String(x); out.num = { n: x, fmt, v: out.s, ...(ty === 1 && { int: true }) }; } } else if (shown && !src) out.s = this.k.plain(this.k.uni(shown));
      if (!out.num && /[\\{}]/.test(src.replace(/\\P/g, ''))) out.mt = { t: src, v: out.s };
      const fh = own.find(p => p[0] === 344)?.[1];
      if (fh && hd(fh) !== '0') { if (!out.s) { const t = this.shown(fh); out.s = this.k.plain(t); if (!out.num && out.s && /[\\{}]/.test(t.replace(/\\P/g, ''))) out.mt = { t, v: out.s }; } const x = this.field(fh, out.s, true, true); if (x) out.fld = x; else lost++; }
      if (f & 1 && g(170)) out.al = g(170) as Al9;
      if (f & 6) out.bg = g(283) || !g(63) ? null : this.k.tc(g(63)!); // 283 = 1 là không tô
      if (f & 8) out.color = this.k.tc(g(64) ?? 0);
      if (f & 16) { const st = this.k.styleBy(this.k.uni(own.find(p => p[0] === 7)?.[1] ?? '')); if (st) out.st = st; }
      if (f & 32 && g(140)) out.h = g(140);
      if (g(145)) out.rot = g(145);
      (['t', 'r', 'b', 'l'] as Side[]).forEach((s, i) => { const [kc, kl, kv] = SIDE[s], e: Edge = {}; if (f & (0x40 << i) && g(kc)) e.color = g(kc); if (f & (0x400 << i) && g(kl) !== undefined && g(kl)! !== -2) e.lw = g(kl); if (f & (0x4000 << i) && g(kv) !== undefined) { const at = (k: number) => own.findIndex(p => p[0] === k), oda = at(kc) >= 0 && at(kc) < at(kv); if (g(kv) === (newer && !oda ? 1 : 0)) e.off = true; (out.bd ??= {})[s] = e; } else if (Object.keys(e).length) (out.bd ??= {})[s] = e; });
      const nr = g(176) ?? 1, nc = g(175) ?? 1;
      if (!g(173) && nr * nc > 1) out.span = [nr, nc];
      if (g(171) === 2) {
        const h = own.find(p => p[0] === 340)?.[1], def = h ? this.k.defAt(hd(h)) : null;
        if (def) { const vals: Record<string, string> = {}; own.forEach((p, i) => { if (p[0] !== 331) return; const tag = this.k.tagAt(hd(p[1])), x = own.slice(i + 1).find(q => q[0] === 300 || q[0] === 331); if (tag && x?.[0] === 300) vals[tag] = this.k.uni(x[1]); }); out.blk = { def, k: g(144) ?? 1, ...(g(174) && { auto: true }), ...(Object.keys(vals).length && { vals }) }; out.s = ''; }
      }
      return out;
    };
    const cells = Array.from({ length: R }, (_, i) => Array.from({ length: C }, (_, j) => cell(parts[i * C + j])));
    return { t: { style, ...(o(280) !== undefined && { noTitle: !!o(280) }), ...(o(281) !== undefined && { noHead: !!o(281) }), ...(o(70) !== undefined && { up: !!o(70) }), ...(o(40) !== undefined && { mh: o(40) }), ...(o(41) !== undefined && { mv: o(41) }), rows: rows.slice(0, R), cols: cols.slice(0, C), cells }, lost };
  }
}
/** Dữ liệu con của trường, mỗi mục mở đầu bằng mã 6. */
const parts = <P extends readonly [number, unknown]>(l: readonly P[]): P[][] => { const out: P[][] = []; for (const p of l) if (p[0] === 6) out.push([p]); else out.at(-1)?.push(p); return out; };
/** Thêm tên biến, đối tượng và tên thuộc tính vào dữ liệu con: AutoCAD tính lại trường theo đây chứ không theo mẫu. Mục khác của file gốc giữ nguyên. at: handle đối tượng. */
function withArgs(l: (number | string)[], code: string, at: string): (number | string)[] {
  const c = split(code), p = Array.from({ length: l.length / 2 }, (_, i) => [l[2 * i] as number, l[2 * i + 1]] as const), i = p.findIndex(x => x[0] === 93), z = p.findIndex(x => x[0] === 7 && x[1] === 'ACFD_FIELD_VALUE'), item = (n: string, ...v: (number | string)[]) => [6, n, 93, 2, ...v, 94, 0, 300, '', 302, '', 304, 'ACVALUE_END'];
  const prop = c?.ev === 'AcObjProp' ? /\)\.(\w+)$/.exec(c.body)?.[1] : undefined, add = c?.ev === 'AcVar' ? [item('Variable', 90, 4, 1, c.body)] : prop ? [item('ObjectPropertyId', 90, 64, 330, at), item('ObjectPropertyName', 90, 4, 1, prop)] : [];
  if (!add.length || i < 0 || z < i) return l;
  const old = parts(p.slice(i + 1, z)).filter(x => !['Variable', 'ObjectPropertyId', 'ObjectPropertyName'].includes(String(x[0][1]))).map(x => x.flat());
  return [...p.slice(0, i).flat(), 93, old.length + add.length, ...old.flat(), ...add.flat(), ...p.slice(z).flat()];
}
/** Mã DXF mang chữ trong phần giá trị của trường. */
const STR = (c: number) => c < 10 || (c >= 300 && c < 310);
/** Mã màu, bề dày, ẩn hiện của từng cạnh ô. */
const SIDE: Record<Side, [number, number, number]> = { t: [69, 279, 289], r: [65, 275, 285], b: [66, 276, 286], l: [68, 278, 288] };

/** Đổi #handle thành id đối tượng ở mọi trường của e; tham chiếu rỗng thành 0, đối tượng không đọc được thành -1, chưa biết (undefined) thì để nguyên. */
export function linkRefs(e: Entity, id: (h: string) => number | undefined): Entity {
  return mapFld(e, f => (f.t.includes('_ObjId #') ? { ...f, t: mapRefs(f.t, h => (h[0] === '#' ? String(id(h.slice(1)) ?? h) : h)) } : f));
}

// ---------- Ghi ----------
export interface Out { w: (...xs: (string | number)[]) => void; H: () => string; esc: (s: string) => string; f: (v: number) => string; styleN: (st?: TextStyle) => string; recOf: (d: BlockDef) => string | undefined; /** Handle đã dành cho đối tượng id. */ refOf: (id: number) => string | undefined; attOf: (d: BlockDef, tag: string) => string | undefined; env: FldEnv }
export class TabOut {
  private styles = new Map<string, { h: string; s: TabStyle; name: string }>();
  private objs: (() => void)[] = []; private list: string[] = [];
  dict = ''; fieldList = '';
  private env: (t?: Tab) => FldEnv;
  constructor(private o: Out) { this.env = seenEnv(o.env); }
  get used() { return this.styles.size > 0 || this.list.length > 0; }
  styleH(s: TabStyle) {
    const k = JSON.stringify(s), own = this.styles.get(k);
    if (own) return own.h;
    let name = s.name, i = 1; while ([...this.styles.values()].some(v => v.name.toLowerCase() === name.toLowerCase())) name = `${s.name}_${i++}`;
    const h = this.o.H(); this.styles.set(k, { h, s, name }); return h;
  }
  /** Ghi một trường, trả handle; undefined nếu không còn mã nào dùng được. Đối tượng nguồn không còn thì tham chiếu rỗng, như AutoCAD, để các trường khác trong chữ vẫn sống. */
  field(fl: Fld, owner: string, react = false, mt = false, tab?: Tab): string | undefined {
    const { w, H, esc, f } = this.o;
    const cs = pieces(fl.t).filter(p => p.code), gone = (s: string) => refsIn(s).some(i => i < 0 && !this.o.refOf(i));
    if (!cs.length || cs.every(p => gone(p.s))) return undefined; // nguồn có trong file gốc mà không đọc được: số đang hiện có thể vẫn đúng, để chữ thường thì AutoCAD không đổi nó thành ####. Nguồn đã xóa thì vẫn ghi, tham chiếu rỗng
    const all = codesIn(fl.t), kept = fl.vals?.l.length === all.length ? fl.vals : undefined, env = this.env(tab), seen = seenOf(fl); let nth = 0;
    /** Phần giá trị của mã thứ k: của file nếu trường chưa đổi, không thì tính. AutoCAD tính chiều cao hàng của bảng theo giá trị này. */
    const tail = (code: string, k: number, shown?: string): (number | string)[] => {
      const old = kept?.l[k]; if (old?.length && kept!.of === fl.v) return old;
      const sub = old?.includes('ACFD_FIELD_VALUE') ? old.slice(old.indexOf(93), old.indexOf('ACFD_FIELD_VALUE') - 1) : [93, 0];
      const v = valueOf(fromAcad(code), env, shown), fmt = split(code)?.fmt ?? '';
      if (!v || v.s.length > 250) return old?.length ? old : [91, 63, 92, 0, 94, 1, 95, 2, 96, 0, 300, '', ...sub, 7, 'ACFD_FIELD_VALUE', 93, 3, 90, 0, 94, 0, 300, fmt, 302, '', 304, 'ACVALUE_END', 301, '', 98, 0];
      const bad = HASH.test(v.s), expr = split(code)?.ev === 'AcExpr', int = (bad && expr) || (v.int && Math.abs(v.n!) < 2 ** 31);
      return [91, 63, 92, 0, 94, bad ? 43 : 59, 95, bad ? 1 : 2, 96, bad ? 3 : 0, 300, '', ...sub, 7, 'ACFD_FIELD_VALUE', 93, bad ? 1 : 4, ...(int ? [90, 1, 91, bad ? 0 : v.n!] : v.n !== undefined ? [90, 2, 140, f(v.n)] : [90, 4, 1, bad ? '' : v.s]), 94, 0, 300, fmt, 302, bad ? '' : v.s, 304, 'ACVALUE_END', 301, v.s, 98, v.s.length];
    };
    const put = (code: string, ev: string, own: string, shown?: string): string => {
      const h = H(), kids: string[] = [], objs: string[] = [], rest = ev === '_text' ? [91, 63, 92, 0, 94, 9, 95, 2, 96, 0, 300, '', 93, 0, 7, 'ACFD_FIELD_VALUE', 93, 3, 90, 0, 94, 0, 300, '', 302, '', 304, 'ACVALUE_END', 301, '', 98, 0] : tail(code, nth++, shown);
      this.list.push(h);
      const m = mt && ev === '_text' ? wraps(fl) : around(code); let i = 1; // chữ quanh mã theo cách viết của MTEXT
      const body = m[0] + pieces(code).filter(p => p.code).map(p => {
        const id = /^\\_ObjId (#?-?\w+)$/.exec(p.s); 
        if (id) return `%<\\_ObjIdx ${objs.push(this.o.refOf(+id[1]) ?? '0') - 1}>%${m[i++]}`;
        return `%<\\_FldIdx ${kids.push(put(p.s, split(p.s)?.ev ?? 'AcVar', h, ev === '_text' ? seen[i - 1] : undefined)) - 1}>%${m[i++]}`;
      }).join(''), text = esc(body), root = ev === '_text', data = root ? rest : withArgs(rest, code, objs[0] ?? '0');
      this.objs.push(() => {
        w(0, 'FIELD', 5, h); if (react && root) w(102, '{ACAD_REACTORS', 330, own, 102, '}');
        w(330, own, 100, 'AcDbField', 1, ev); cut(text).forEach((x, i) => w(i ? 3 : 2, x));
        w(90, kids.length); kids.forEach(k => w(360, k)); w(97, objs.length); objs.forEach(k => w(331, k));
        for (let i = 0; i < data.length; i += 2) w(data[i], STR(data[i] as number) ? esc(String(data[i + 1])) : data[i + 1]);
      });
      return h;
    };
    return put(toAcad(fl.t), '_text', owner);
  }
  /** Trường của ô đã ghi cùng chữ trong hình bảng, theo khối của bảng. */
  private drawn = new Map<string, Map<Cell, string>>();
  /** Trường của chữ trong hình bảng, ô c dùng chung. rec: khối của bảng. */
  attachCell(c: Cell, owner: string, rec: string, tab: Tab): string | undefined { return this.attach(c, owner, true, tab, h => { let m = this.drawn.get(rec); if (!m) this.drawn.set(rec, (m = new Map())); m.set(c, h); }); }
  /** Từ điển mở rộng mang trường của một đối tượng chữ. */
  attach(e: { s: string; fld?: Fld } | undefined, owner: string, mt = false, tab?: Tab, got?: (h: string) => void, more: string[] = []): string | undefined {
    const { w, H } = this.o, fl = e && fldOf(e), alone = () => { if (!more.length) return undefined; const a = H(); this.objs.push(() => w(0, 'DICTIONARY', 5, a, 330, owner, 100, 'AcDbDictionary', 280, 1, 281, 1, 3, more[0], 360, more[1])); return a; }; if (!fl) return alone();
    const a = H(), b = H(), h = this.field(fl, b, true, mt, tab); if (!h) return alone(); got?.(h);
    this.objs.push(() => w(0, 'DICTIONARY', 5, a, 330, owner, 100, 'AcDbDictionary', 280, 1, 281, 1, ...(more.length ? [3, more[0], 360, more[1]] : []), 3, 'ACAD_FIELD', 360, b, 0, 'DICTIONARY', 5, b, 102, '{ACAD_REACTORS', 330, a, 102, '}', 330, a, 100, 'AcDbDictionary', 280, 1, 281, 1, 3, 'TEXT', 360, h));
    return a;
  }
  /** Phần AcDbTable của bản ghi; w(2, tên khối) và điểm chèn đã được ghi trước. */
  table(t: Tab, own: string, rec: string, rot: number, asis: boolean) {
    const { w, f, esc } = this.o, R = asis ? t.rows : heights(t), cov = covers(t), one = <T>(v: T | undefined, bit: number) => (v === undefined ? 0 : bit);
    const cells = t.cells.flat();
    w(100, 'AcDbTable', 280, 0, 342, this.styleH(t.style), 343, rec, 11, f(Math.cos(rot)), 21, f(Math.sin(rot)), 31, '0.0', 90, 22, 91, R.length, 92, t.cols.length, 93, one(t.noTitle, 1) | one(t.noHead, 2) | one(t.up, 4) | one(t.mh, 8) | one(t.mv, 16), 94, 0, 95, 0, 96, 0);
    if (t.noTitle !== undefined) w(280, +t.noTitle); if (t.noHead !== undefined) w(281, +t.noHead); if (t.up !== undefined) w(70, +t.up); if (t.mh !== undefined) w(40, f(t.mh)); if (t.mv !== undefined) w(41, f(t.mv));
    R.forEach(h => w(141, f(h))); t.cols.forEach(c => w(142, f(c)));
    cells.forEach((c, n) => {
      const i = Math.floor(n / t.cols.length), j = n % t.cols.length, hid = cov.has(`${i},${j}`), blk = c.blk && this.o.recOf(c.blk.def) ? c.blk : undefined, bd = Object.entries(c.bd ?? {}) as [Side, Edge][], si = (s: Side) => 'trbl'.indexOf(s);
      let fl = one(c.al, 1) | (c.bg === undefined ? 0 : c.bg === null ? 2 : 6) | one(c.color, 8) | one(c.st, 16) | one(c.h, 32);
      for (const [s, e] of bd) fl |= (e.color === undefined ? 0 : 0x40 << si(s)) | (e.lw === undefined ? 0 : 0x400 << si(s)) | (0x4000 << si(s));
      w(171, blk ? 2 : 1, 172, bd.reduce((n, [s]) => n | (1 << si(s)), 0), 173, hid ? 1 : 0, 174, blk?.auto ? 1 : 0, 175, hid ? 1 : c.span?.[1] ?? 1, 176, hid ? 1 : c.span?.[0] ?? 1, 91, fl, 178, 0, 145, f(c.rot ?? 0));
      const fd = !blk && fldOf(c) ? this.drawn.get(rec)?.get(c) ?? this.field(c.fld!, own, false, true, t) : undefined;
      if (fd) w(344, fd);
      if (blk) {
        w(340, this.o.recOf(blk.def)!, 144, f(blk.k)); const tags = blk.def.ents.filter((e): e is Entity & TextS & { tag: string } => e.type === 'text' && !!e.tag).map(e => [this.o.attOf(blk.def, e.tag), blk.vals?.[e.tag] ?? e.s] as const).filter(x => x[0]);
        w(179, tags.length); for (const [h, s] of tags) w(331, h!, 300, esc(s));
      }
      if (c.al) w(170, c.al); if (c.bg) w(63, nearestAci(c.bg)); if (c.color !== undefined) w(64, nearestAci(c.color)); if (c.st) w(7, this.o.styleN(c.st)); if (c.bg !== undefined) w(283, c.bg === null ? 1 : 0); if (c.h !== undefined) w(140, f(c.h));
      for (const [s, e] of bd) { const [kc, kl, kv] = SIDE[s]; if (e.lw !== undefined) w(kl, e.lw); w(kv, e.off ? 0 : 1); if (e.color !== undefined) w(kc, nearestAci(e.color)); }
      const num = c.num && c.num.v === c.s ? c.num : undefined, src = c.mt && c.mt.v === c.s ? c.mt.t : c.s.replace(/[\\{}]/g, '\\$&').replace(/\n/g, '\\P'), txt = blk ? '' : esc(src);
      w(92, 0, 301, 'CELL_VALUE');
      if (num) num.int && Math.abs(num.n) < 2 ** 31 ? w(93, 6, 90, 1, 91, num.n) : w(93, 6, 90, 2, 140, f(num.n)); else { w(93, txt ? 6 : 1, 90, 4); if (txt) cut(txt).forEach((x, i, l) => w(i < l.length - 1 ? 2 : 1, x)); }
      w(94, 0, 300, num ? esc(num.fmt) : '', 302, esc(num ? num.v : txt.length > 250 ? '' : txt), 304, 'ACVALUE_END');
    });
  }
  /** Chỉ các từ điển của đối tượng, khi không có bảng hay trường nào. */
  loose() { this.objs.forEach(o => o()); }
  /** Ghi các đối tượng phụ; trả các mục cho từ điển gốc. */
  objects(root: string, all: TabStyle[]) {
    const { w, H, f, esc } = this.o; all.forEach(s => this.styleH(s));
    const dict = H(), fl = this.list.length ? H() : '';
    const row = (r: RowStyle) => { w(7, this.o.styleN(r.st), 140, f(r.h), 170, r.al, 62, r.color === undefined ? 0 : nearestAci(r.color), 63, r.bg === null || r.bg === undefined ? 7 : nearestAci(r.bg), 283, r.bg === null || r.bg === undefined ? 0 : 1, 90, 4, 91, 0, 1, ''); for (let i = 0; i < 6; i++) { const e = r.bd?.[i] ?? {}; w(274 + i, e.lw ?? -2, 284 + i, e.off ? 0 : 1, 64 + i, e.color === undefined ? 0 : nearestAci(e.color)); } };
    return { entries: [3, 'ACAD_TABLESTYLE', 350, dict, ...(fl ? [3, 'ACAD_FIELDLIST', 350, fl] : [])], write: () => {
      w(0, 'DICTIONARY', 5, dict, 330, root, 100, 'AcDbDictionary', 281, 1); for (const v of this.styles.values()) w(3, esc(v.name), 350, v.h);
      for (const { h, s, name } of this.styles.values()) { w(0, 'TABLESTYLE', 5, h, 102, '{ACAD_REACTORS', 330, dict, 102, '}', 330, dict, 100, 'AcDbTableStyle', 280, 0, 3, esc(name), 70, s.up ? 1 : 0, 71, 0, 40, f(s.mh), 41, f(s.mv), 280, s.noTitle ? 1 : 0, 281, s.noHead ? 1 : 0); row(s.data); row(s.title); row(s.head); }
      this.objs.forEach(o => o());
      if (fl) { w(0, 'FIELDLIST', 5, fl, 102, '{ACAD_REACTORS', 330, root, 102, '}', 330, root, 100, 'AcDbIdSet', 90, this.list.length); this.list.forEach(h => w(330, h)); w(100, 'AcDbFieldList'); }
    } };
  }
}
const WIPE_APP = 'WipeOut|Product Desc:     Object Enabler for WipeOut entity|Company:          Autodesk, Inc.|WEB Address:      www.autodesk.com';
/** AutoCAD cần lớp khai báo cho WIPEOUT ở mọi đời file. */
export const IMAGE_CLASSES: (string | number)[] = ([['RASTERVARIABLES', 'AcDbRasterVariables', 0, 0], ['IMAGE', 'AcDbRasterImage', 127, 1], ['IMAGEDEF', 'AcDbRasterImageDef', 0, 0], ['IMAGEDEF_REACTOR', 'AcDbRasterImageDefReactor', 1, 0]] as const).flatMap(([n, c, fl, ent]) => [0, 'CLASS', 1, n, 2, c, 3, 'ISM', 90, fl, 91, 0, 280, 0, 281, ent]);
export const WIPE_CLASSES: (string | number)[] = [0, 'CLASS', 1, 'WIPEOUT', 2, 'AcDbWipeout', 3, WIPE_APP, 90, 2175, 91, 0, 280, 0, 281, 1, 0, 'CLASS', 1, 'WIPEOUTVARIABLES', 2, 'AcDbWipeoutVariables', 3, WIPE_APP, 90, 0, 91, 0, 280, 0, 281, 0];
export const CLASSES: (string | number)[] = ([['TABLESTYLE', 'AcDbTableStyle', 4095, 0], ['CELLSTYLEMAP', 'AcDbCellStyleMap', 1152, 0], ['ACAD_TABLE', 'AcDbTable', 1025, 1], ['FIELD', 'AcDbField', 1152, 0], ['FIELDLIST', 'AcDbFieldList', 1152, 0]] as const).flatMap(([n, c, p, e]) => [0, 'CLASS', 1, n, 2, c, 3, 'ObjectDBX Classes', 90, p, 91, 0, 280, 0, 281, e]);
/** Bảng nào ghi được thành ACAD_TABLE: không lật, không co giãn lệch. */
export const plainTab = (e: InsertS) => isTab(e) && Math.abs(e.sx - e.sy) < 1e-9 * Math.abs(e.sx) && e.sx > 0;
