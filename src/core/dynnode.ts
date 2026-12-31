/** Đọc các nút tham số, hành động, điểm nắm của khối động, từ hai dạng: mã DXF (AutoCAD ghi) và chuỗi bit kiểu DWG (nằm trong ACAD_PROXY_OBJECT khi đổi từ DWG bằng ODA). */
import { Pt, pt } from './geom';

export type Pair = [number, string];
/** Nối tới nút id, giá trị tên name. */
export interface Con { id: number; name: string }
/** t: 1 có giá trị nhỏ nhất, 2 có giá trị lớn nhất, 4 theo bước, 8 theo danh sách (cộng dồn). */
export interface VSet { t: number; min: number; max: number; inc: number; list: number[] }
export interface DNode {
  id: number; cls: string; h: string; name: string;
  /** Giá trị nút đang giữ. */ val?: number | string | Pt;
  /** Hiện trong bảng Thuộc tính. */ show?: boolean; /** Tham số này đổi theo tham số khác thì các hành động của nó cũng chạy. */ chain?: boolean;
  p?: Pt; p2?: Pt; q?: Pt; props?: Con[][]; grips?: number[]; base?: number;
  label?: string; label2?: string; desc?: string; desc2?: string; off?: number; set?: VSet; set2?: VSet; states?: string[]; con?: Con[];
  /** Trạng thái hiện hình: ents hiện, nodes còn dùng được. */ vis?: { name: string; ents: string[]; nodes: string[] }[]; all?: string[];
  action?: number; cyc?: boolean; dir?: Pt;
  /** Hành động: đối tượng, nút phụ thuộc. */ ents?: string[]; deps?: number[]; box?: Pt[]; whole?: string[];
  bind?: { h: string; i: number[] }[]; nbind?: { id: number; i: number[] }[]; mul?: number; ang?: number; kind?: number; free?: boolean;
  dx?: number; dy?: number; rows?: string[][]; cols?: { id: number; vt: number; t: number; look: boolean; miss: string; ro: boolean; name: string }[];
}
const hexBits = (s: string) => { const u = new Uint8Array(s.length >> 1); for (let i = 0; i < u.length; i++) u[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16); return u; };
class Bits {
  i = 0; private dv = new DataView(new ArrayBuffer(8));
  constructor(private b: Uint8Array, readonly n: number) {}
  bit() { if (this.i >= this.n) throw new Error('dyn'); const v = (this.b[this.i >> 3] >> (7 - (this.i & 7))) & 1; this.i++; return v; }
  byte() { let v = 0; for (let k = 0; k < 8; k++) v = v * 2 + this.bit(); return v; }
  private raw(k: number) { for (let i = 0; i < k; i++) this.dv.setUint8(i, this.byte()); return this.dv; }
  BL() { const c = this.bit() * 2 + this.bit(); return c === 0 ? this.raw(4).getInt32(0, true) : c === 1 ? this.byte() : 0; }
  BS() { const c = this.bit() * 2 + this.bit(); return c === 0 ? this.raw(2).getInt16(0, true) : c === 1 ? this.byte() : c === 2 ? 0 : 256; }
  RD() { return this.raw(8).getFloat64(0, true); }
  BD() { const c = this.bit() * 2 + this.bit(); return c === 0 ? this.RD() : c === 1 ? 1 : 0; }
  P() { const x = this.BD(), y = this.BD(); this.BD(); return pt(x, y); }
  str() { const n = this.BS(); let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(this.raw(2).getUint16(0, true)); return s; }
}
const kindOf = (c: number) => (c < 10 || (c >= 100 && c < 106) || (c >= 300 && c < 310) || (c >= 1000 && c < 1010) ? 's' : (c >= 10 && c < 38) || (c >= 1010 && c < 1040) ? 'p' : (c >= 38 && c < 60) || (c >= 140 && c < 150) || (c >= 210 && c < 240) || (c >= 1040 && c < 1060) ? 'd' : (c >= 60 && c < 80) || (c >= 170 && c < 180) || (c >= 270 && c < 290) || (c >= 1060 && c < 1071) ? 'i' : c >= 90 && c < 100 || c === 1071 ? 'l' : '');
/** Giải chuỗi bit của lớp cls. Trả null khi gặp lớp lạ hoặc đọc không vừa khít: thà không dùng còn hơn hiểu sai. */
export function fromBits(cls: string, c: Pair[]): DNode | null {
  const hex = (k: number) => c.filter(p => p[0] === k).map(p => p[1].trim()).join(''), num = (k: number) => parseInt(c.find(p => p[0] === k)?.[1] ?? '0', 10);
  const b = new Bits(hexBits(hex(310)), num(161)), t = new Bits(hexBits(hex(311)), num(162)), at = c.reduce((k, p, i) => (p[0] === 310 ? i : k), -1), hs = c.slice(at + 1).filter(p => p[0] >= 320 && p[0] < 370).map(p => p[1].trim().toUpperCase()); let hi = 0;
  const T = () => (t.n ? t.str() : ''), H = () => { if (hi >= hs.length) throw new Error('dyn'); return hs[hi++]; }, C = (): Con => ({ id: b.BL(), name: T() }), many = <X>(f: () => X): X[] => { const n = b.BL(); if (n < 0 || n > 100000) throw new Error('dyn'); return Array.from({ length: n }, f); };
  const S = (): VSet => { const t = b.BL(), min = b.BD(), max = b.BD(), inc = b.BD(), n = b.BS(); return { t, min, max, inc, list: Array.from({ length: n }, () => b.BD()) }; }, prop = () => { const n = b.BS(); return Array.from({ length: n }, C); };
  try {
    b.BL(); b.BL(); b.BL(); const code = b.BS(); let val: DNode['val']; if (code > 0) { const k = kindOf(code); val = k === 's' ? T() : k === 'p' ? b.P() : k === 'd' ? b.BD() : k === 'i' ? b.BS() : k === 'l' ? b.BL() : undefined; if (!k) return null; }
    const n: DNode = { id: b.BL(), cls, h: c.find(p => p[0] === 5)?.[1].trim().toUpperCase() ?? '', name: '', ...(val !== undefined && { val }) };
    if (cls === 'GRIPLOCATIONCOMPONENT') n.con = [C()];
    else {
      n.name = T(); b.BL(); b.BL(); b.BL();
      if (/PARAMETER$/.test(cls)) {
        n.show = !!b.bit(); n.chain = !!b.bit(); n.p = b.P();
        if (/^(LINEAR|POLAR|XY|ROTATION|FLIP|ALIGNMENT)PARAMETER$/.test(cls)) { n.p2 = b.P(); n.props = [prop(), prop(), prop(), prop()]; n.grips = [b.BL(), b.BL(), b.BL(), b.BL()]; n.base = b.BS(); }
        else if (/^(POINT|BASEPOINT|LOOKUP|VISIBILITY)PARAMETER$/.test(cls)) { n.props = [prop(), prop()]; n.grips = [b.BL()]; } else return null;
        if (cls === 'LINEARPARAMETER') { n.label = T(); n.desc = T(); n.off = b.BD(); n.set = S(); }
        else if (cls === 'ROTATIONPARAMETER') { n.q = b.P(); n.label = T(); n.desc = T(); n.off = b.BD(); n.set = S(); }
        else if (cls === 'POLARPARAMETER') { n.label = T(); n.desc = T(); n.label2 = T(); n.desc2 = T(); n.off = b.BD(); n.set = S(); n.set2 = S(); }
        else if (cls === 'XYPARAMETER') { n.label2 = T(); n.label = T(); n.desc2 = T(); n.desc = T(); n.off = b.BD(); b.BD(); n.set2 = S(); n.set = S(); }
        else if (cls === 'FLIPPARAMETER') { n.label = T(); n.desc = T(); n.states = [T(), T()]; n.q = b.P(); n.con = [C()]; }
        else if (cls === 'ALIGNMENTPARAMETER') n.kind = b.bit();
        else if (cls === 'POINTPARAMETER') { n.label = T(); n.desc = T(); n.q = b.P(); }
        else if (cls === 'BASEPOINTPARAMETER') { n.q = b.P(); b.P(); }
        else if (cls === 'LOOKUPPARAMETER') { n.action = b.BL(); n.label = T(); n.desc = T(); }
        else { n.free = !!b.bit(); n.label = T(); n.desc = T(); b.bit(); n.all = many(H); n.vis = many(() => { const name = T(); return { name, ents: many(H), nodes: many(H) }; }); }
      } else if (/GRIP$/.test(cls)) {
        n.grips = [b.BL(), b.BL()]; n.p = b.P(); n.cyc = !!b.bit(); b.BL();
        if (cls === 'FLIPGRIP') { n.action = b.BL(); const x = b.BD(), y = b.BD(); b.BD(); n.dir = pt(x, y); } else if (cls === 'LINEARGRIP' || cls === 'ALIGNMENTGRIP') n.dir = b.P();
      } else if (/ACTION$/.test(cls)) {
        n.p = b.P(); n.ents = many(H); n.deps = many(() => b.BL()); const cons = (k: number) => Array.from({ length: k }, C), bind = () => { n.bind = many(() => ({ h: H(), i: many(() => b.BL()) })); n.nbind = many(() => ({ id: b.BL(), i: many(() => b.BL()) })); }, ring = () => many(() => { const x = b.RD(); return pt(x, b.RD()); });
        const based = () => { n.q = b.P(); n.con = cons(2); n.free = !!b.bit(); n.p2 = b.P(); };
        if (cls === 'STRETCHACTION') { n.con = cons(2); n.box = ring(); bind(); n.mul = b.BD(); n.ang = b.BD(); n.kind = b.byte(); }
        else if (cls === 'POLARSTRETCHACTION') { n.con = cons(6); n.box = ring(); n.whole = many(H); bind(); n.mul = b.BD(); n.ang = b.BD(); many(() => b.BL()); }
        else if (cls === 'MOVEACTION') { n.con = cons(2); n.mul = b.BD(); n.ang = b.BD(); n.kind = b.byte(); }
        else if (cls === 'SCALEACTION') { based(); n.con!.push(...cons(3)); n.kind = b.byte(); }
        else if (cls === 'ROTATEACTION') { based(); n.con!.push(C()); }
        else if (cls === 'FLIPACTION') n.con = cons(4);
        else if (cls === 'ARRAYACTION') { n.con = cons(4); n.dy = b.BD(); n.dx = b.BD(); }
        else if (cls === 'LOOKUPACTION') { const r = b.BL(), k = b.BL(); if (r * k > 100000) return null; n.rows = Array.from({ length: r }, () => Array.from({ length: k }, T)); n.cols = Array.from({ length: k }, () => ({ id: b.BL(), vt: b.BL(), t: b.BL(), look: !!b.bit(), miss: T(), ro: !b.bit(), name: T() })); n.free = !!b.bit(); }
        else return null;
      } else return null;
    }
    return b.i === b.n && t.n - t.i <= 1 && hi === hs.length ? n : null;
  } catch { return null; }
}

/** Như fromBits, từ bản ghi viết bằng mã DXF; proxy tạo từ file DXF cũng chứa đúng các mã này. */
export function fromText(cls: string, c: readonly Pair[]): DNode | null {
  const part = new Map<string, Pair[]>(); let cur: Pair[] = []; for (const p of c) if (p[0] === 100) part.set(p[1].trim(), (cur = [])); else if (p[0] < 1000 || p[0] > 1009) cur.push(p);
  let l: Pair[] = [], i = 0; const go = (n: string) => { l = part.get('AcDb' + n) ?? []; i = 0; return l.length > 0; };
  const T = (k: number, n = 0) => l.filter(p => p[0] === k)[n]?.[1] ?? '', N = (k: number, n = 0) => { const v = parseFloat(T(k, n)); return Number.isFinite(v) ? v : 0; }, P = (k: number) => pt(N(k), N(k + 10)), H = (s: string) => s.trim().toUpperCase(), con = (a: number, b: number): Con => ({ id: N(a), name: T(b) });
  const set = (k: number): VSet => { const j = l.findIndex(p => p[0] === k), v = l.slice(j + 1).map(p => parseFloat(p[1])); return j < 0 ? { t: 0, min: 0, max: 0, inc: 0, list: [] } : { t: v[0], min: v[1], max: v[2], inc: v[3], list: v.slice(5, 5 + (v[4] || 0)) }; };
  const prop = (k: number): Con[] => { const j = l.findIndex(p => p[0] === k), n = j < 0 ? 0 : +l[j][1]; return Array.from({ length: n }, (_, x) => ({ id: +l[j + 1 + 2 * x]?.[1], name: l[j + 2 + 2 * x]?.[1] ?? '' })); };
  /** Đọc lần lượt từ vị trí i. */ const nx = () => { if (i >= l.length) throw new Error('dyn'); return l[i++][1]; }, at = (k: number) => { i = l.findIndex(p => p[0] === k); if (i < 0) throw new Error('dyn'); return +nx(); }, many = <X>(n: number, f: () => X): X[] => Array.from({ length: n }, f);
  try {
    if (!go('EvalExpr')) return null; const n: DNode = { id: N(90), cls, h: H(c.find(p => p[0] === 5)?.[1] ?? ''), name: '' };
    if (cls === 'GRIPLOCATIONCOMPONENT') { go('BlockGripExpr'); n.con = [con(91, 300)]; return n; }
    if (!go('BlockElement')) return null; n.name = T(300);
    if (/PARAMETER$/.test(cls)) {
      if (!go('BlockParameter')) return null; n.show = !!N(280); n.chain = !!N(281);
      if (go('Block2PtParameter')) { n.p = P(1010); n.p2 = P(1011); n.props = [171, 172, 173, 174].map(prop); const g = at(170); n.grips = many(g, () => +nx()); n.base = N(177); } else if (go('Block1PtParameter')) { n.p = P(1010); n.props = [prop(170), prop(171)]; n.grips = [N(93)]; } else return null;
      const own: Record<string, string> = { LINEARPARAMETER: 'BlockLinearParameter', ROTATIONPARAMETER: 'BlockRotationParameter', POLARPARAMETER: 'BlockPolarParameter', XYPARAMETER: 'BlockXYParameter', FLIPPARAMETER: 'BlockFlipParameter', ALIGNMENTPARAMETER: 'BlockAlignmentParameter', POINTPARAMETER: 'BlockPointParameter', BASEPOINTPARAMETER: 'BlockBasepointParameter', LOOKUPPARAMETER: 'BlockLookUpParameter', VISIBILITYPARAMETER: 'BlockVisibilityParameter' };
      if (!own[cls] || (!go(own[cls]) && !go(own[cls].replace('LookUp', 'Lookup')))) return null;
      if (cls === 'LINEARPARAMETER' || cls === 'ROTATIONPARAMETER') { n.label = T(305); n.desc = T(306); n.off = N(140); n.set = set(307); if (cls === 'ROTATIONPARAMETER') n.q = P(1011); }
      else if (cls === 'POLARPARAMETER') { n.label = T(305); n.desc = T(306); n.label2 = T(307); n.desc2 = T(308); n.set = set(309); n.set2 = set(410); }
      else if (cls === 'XYPARAMETER') { n.label2 = T(305); n.label = T(306); n.desc2 = T(307); n.desc = T(308); n.set2 = set(309); n.set = set(410); }
      else if (cls === 'FLIPPARAMETER') { n.label = T(305); n.desc = T(306); n.states = [T(307), T(308)]; n.q = P(1012); }
      else if (cls === 'ALIGNMENTPARAMETER') n.kind = N(280); else if (cls === 'POINTPARAMETER') { n.label = T(303); n.desc = T(304); n.q = P(1011); } else if (cls === 'BASEPOINTPARAMETER') n.q = P(1011); else if (cls === 'LOOKUPPARAMETER') { n.label = T(303); n.desc = T(304); n.action = N(94); }
      else { n.label = T(301); n.desc = T(302); const hs = (k: number) => many(k, () => H(nx())); n.all = hs(at(93)); n.vis = many(at(92), () => { const name = nx(); return { name, ents: hs(+nx()), nodes: hs(+nx()) }; }); }
      return n;
    }
    if (/GRIP$/.test(cls)) { if (!go('BlockGrip')) return null; n.grips = [N(91), N(92)]; n.p = P(1010); n.cyc = !!N(280); const o = [...part.keys()].at(-1)!.slice(4); if (o !== 'BlockGrip' && go(o)) { if (cls === 'FLIPGRIP') n.action = N(93); if (/^(FLIP|LINEAR|ALIGNMENT)GRIP$/.test(cls)) n.dir = pt(N(140), N(141)); } return n; }
    if (!/ACTION$/.test(cls) || !go('BlockAction')) return null;
    n.p = P(1010); n.deps = l.some(p => p[0] === 70) ? (() => { const k = at(70); return many(k, () => +nx()); })() : []; n.ents = (() => { const k = at(71); return many(k, () => H(nx())); })();
    const based = () => { if (!go('BlockActionWithBasePt')) return false; n.q = P(1011); n.con = [con(92, 301), con(93, 302)]; n.free = !!N(280); n.p2 = P(1012); return true; }, tail = () => go([...part.keys()].at(-1)!.slice(4));
    const bind = () => { n.box = many(at(72), () => pt(+nx(), +nx())); if (cls === 'POLARSTRETCHACTION') n.whole = many(at(72), () => H(nx())); n.bind = many(at(73), () => ({ h: H(nx()), i: many(+nx(), () => +nx()) })); n.nbind = many(at(75), () => ({ id: +nx(), i: many(+nx(), () => +nx()) })); };
    if (cls === 'ROTATEACTION') { if (!based()) return null; tail(); n.con!.push(con(94, 303)); }
    else if (cls === 'SCALEACTION') { if (!based()) return null; tail(); n.con!.push(con(94, 303), con(95, 304), con(96, 305)); n.kind = N(280); }
    else { tail(); if (cls === 'STRETCHACTION' || cls === 'MOVEACTION') { n.con = [con(92, 301), con(93, 302)]; n.mul = N(140); n.ang = N(141); n.kind = N(280); if (cls === 'STRETCHACTION') bind(); }
      else if (cls === 'FLIPACTION' || cls === 'ARRAYACTION') { n.con = [con(92, 301), con(93, 302), con(94, 303), con(95, 304)]; if (cls === 'ARRAYACTION') { n.dy = N(140); n.dx = N(141); } }
      else if (cls === 'LOOKUPACTION') { const r = N(92), k = N(93), t = l.filter(p => p[0] === 302).map(p => p[1]); if (t.length !== r * k) return null; n.rows = Array.from({ length: r }, (_, y) => t.slice(y * k, y * k + k)); n.cols = Array.from({ length: k }, (_, x) => ({ id: N(94, x), vt: N(95, x), t: N(96, x), look: !!N(282, x), miss: T(305, x), ro: !N(281, x), name: T(304, x) })); n.free = !!N(280); }
      else return null; } // co giãn theo tọa độ cực viết bằng mã DXF: chưa có mẫu để đối chiếu nên không đọc
    return n;
  } catch { return null; }
}
