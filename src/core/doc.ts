/** Tài liệu bản vẽ: đối tượng, layer, kiểu nét và lịch sử hoàn tác. */
import { tr } from './lang';
import { Entity, InsertS, Props, Shape, Color, bbox, styled } from './entities';
import type { Box } from './geom';
import { STANDARD, TextStyle } from './style';
import { BlockDef, makeAtts, same, uses } from './blocks';

/** lw: bề dày nét theo 1/100 mm, -3 là mặc định. */
export interface Layer { name: string; color: Color; ltype: string; lw: number; visible: boolean; locked: boolean; /** Hiện trên màn hình nhưng không in, như Defpoints. */ noPlot?: boolean }
/** AutoCAD bắt buộc layer Defpoints không in. */
export const printable = (l: Layer) => !l.noPlot && !same(l.name, 'Defpoints');
export const mkLayer = (name: string, color: Color = 7, ltype = 'CONTINUOUS'): Layer => ({ name, color, ltype, lw: -3, visible: true, locked: false });

/** Mẫu nét: dương = nét, âm = khoảng trống (đơn vị bản vẽ, trước LTSCALE). */
export const LTYPES: Record<string, number[]> = {
  CONTINUOUS: [], DASHED: [12, -6], HIDDEN: [6, -3], CENTER: [30, -6, 6, -6], PHANTOM: [30, -6, 6, -6, 6, -6], DOT: [0, -5],
};

interface Tx { /** Các lần ghi theo thứ tự, để lùi từng bước ngay trong lệnh. */ log: [number, Entity | undefined][]; ents: Map<number, [Entity | undefined, Entity | undefined]>; state: [State, State]; rev: number }
interface State { layers: Layer[]; current: string; ltscale: number; blocks: BlockDef[] }

export class Doc {
  private ents = new Map<number, Entity>();
  private cache: Entity[] | null = null;
  /** Khung bao xếp theo thứ tự vẽ, để tìm đối tượng quanh con trỏ mà không phải mở từng đối tượng; ô trống có khung NaN. */
  private ix: { es: (Entity | undefined)[]; at: Map<number, number>; b: Float64Array; last: number } | null = null;
  private uses: { of: Entity[]; n: Map<string, number> } | null = null;
  private nextId = 1;
  /** Số id thấp dành cho đối tượng đưa xuống dưới cùng. */
  private lowId = 0;
  private st: State = { layers: [mkLayer('0')], current: '0', ltscale: 1, blocks: [] };
  ltypes: Record<string, number[]> = { ...LTYPES };
  /** Kiểu chữ của bản vẽ, kể cả kiểu chưa dùng; textStyle là kiểu hiện hành cho chữ mới. */
  styles: TextStyle[] = [STANDARD];
  textStyle = STANDARD;
  /** Màu/kiểu nét hiện hành; undefined = ByLayer. */
  color?: Color;
  ltype?: string;
  private undos: Tx[] = [];
  private redos: Tx[] = [];
  private tx: Tx | null = null;
  private revs = 0;
  private saved = 0;
  /** Tăng mỗi khi nội dung đổi, để giao diện biết cần vẽ lại. */
  version = 0;

  get layers() { return this.st.layers; }
  get current() { return this.st.current; }
  get ltscale() { return this.st.ltscale; }
  get blocks() { return this.st.blocks; }
  block(name: string) { return this.st.blocks.find(b => same(b.name, name)); }
  list(): Entity[] { return (this.cache ??= this.ix ? this.ix.es.filter((e): e is Entity => !!e) : [...this.ents.values()].sort((a, b) => a.id - b.id)); }
  get(id: number) { return this.ents.get(id); }
  layer(name: string) { return this.st.layers.find(l => l.name === name) ?? this.st.layers[0]; }
  isVisible = (e: Entity) => this.layer(e.layer).visible;
  isEditable = (e: Entity) => { const l = this.layer(e.layer); return l.visible && !l.locked; };
  visible() {
    const m = new Map(this.st.layers.map(l => [l.name, l.visible]));
    return this.list().filter(e => m.get(e.layer) ?? true);
  }
  private box(i: number, e: Entity | undefined) { const { b } = this.ix!; if (e) { const x = bbox(e); b[4 * i] = x.x0; b[4 * i + 1] = x.y0; b[4 * i + 2] = x.x1; b[4 * i + 3] = x.y1; } else b.fill(NaN, 4 * i, 4 * i + 4); }
  /** Duyệt theo thứ tự vẽ các đối tượng đang hiện có khung bao chạm b (nới thêm tol); size là cạnh dài của khung bao. */
  scan(b: Box, tol: number, f: (e: Entity, size: number) => void) {
    if (!this.ix) { const es = this.list(); this.ix = { es: [...es], at: new Map(es.map((e, i) => [e.id, i])), b: new Float64Array(4 * es.length + 4096), last: es.at(-1)?.id ?? -Infinity }; es.forEach((e, i) => this.box(i, e)); }
    const { es, b: v } = this.ix, on = new Map(this.st.layers.map(l => [l.name, l.visible])), x0 = b.x0 - tol, y0 = b.y0 - tol, x1 = b.x1 + tol, y1 = b.y1 + tol;
    for (let i = 0, k = 0; i < es.length; i++, k += 4) if (v[k] <= x1 && v[k + 2] >= x0 && v[k + 1] <= y1 && v[k + 3] >= y0) { const e = es[i]!; if (on.get(e.layer) ?? true) f(e, Math.max(v[k + 2] - v[k], v[k + 3] - v[k + 1])); }
  }
  near(b: Box, tol = 0): Entity[] { const out: Entity[] = []; this.scan(b, tol, e => { out.push(e); }); return out; }
  colorOf(e: Props): Color { return e.color || this.layer(e.cl ?? e.layer).color; }
  ltypeOf(e: Props): string { return (e.ltype === 'BYBLOCK' ? undefined : e.ltype) ?? this.layer(e.layer).ltype; }

  begin() { this.tx ??= { log: [], ents: new Map(), state: [this.st, this.st], rev: ++this.revs }; }
  commit() {
    const t = this.tx;
    this.tx = null;
    if (!t) return;
    t.state[1] = this.st; t.log = [];
    for (const [id, [a, b]] of t.ents) if (a === b) t.ents.delete(id);
    if (!t.ents.size && t.state[0] === t.state[1]) return;
    this.undos.push(t);
    if (this.undos.length > 300) this.undos.shift();
    this.redos = [];
  }
  rollback() { const t = this.tx; this.tx = null; if (t) this.play(t, 0); }
  /** Số bước hoàn tác đang có; squash(n) gộp các bước từ n thành một, abandon(n) bỏ hẳn chúng. */
  get depth() { return this.undos.length; }
  squash(n: number) {
    this.commit();
    const ts = this.undos.splice(n), last = ts.at(-1);
    if (!last) return;
    const ents: Tx['ents'] = new Map();
    for (const t of ts) for (const [id, [a, b]] of t.ents) { const r = ents.get(id); if (r) r[1] = b; else ents.set(id, [a, b]); }
    for (const [id, [a, b]] of ents) if (a === b) ents.delete(id);
    if (ents.size || ts[0].state[0] !== last.state[1]) this.undos.push({ log: [], ents, state: [ts[0].state[0], last.state[1]], rev: last.rev });
  }
  abandon(n: number) { this.rollback(); while (this.undos.length > n) this.play(this.undos.pop()!, 0); }
  /** Mốc trong lệnh đang chạy; back(mốc) trả các đối tượng về đúng lúc đó. */
  mark() { return this.tx?.log.length ?? 0; }
  /** Các đối tượng được ghi kể từ mốc n. */
  since(n: number) { return new Set(this.tx?.log.slice(n).map(l => l[0])); }
  back(n: number) { const t = this.tx; while (t && t.log.length > n) { const [id, e] = t.log.pop()!; t.ents.get(id)![1] = e; this.write(id, e); } }
  private run<T>(f: () => T): T {
    const own = !this.tx;
    this.begin();
    const r = f();
    if (own) this.commit();
    return r;
  }
  private put(id: number, e: Entity | undefined) {
    const t = this.tx!, old = this.ents.get(id), rec = t.ents.get(id);
    t.log.push([id, old]);
    if (rec) rec[1] = e; else t.ents.set(id, [old, e]);
    this.write(id, e);
  }
  private write(id: number, e: Entity | undefined) {
    if (e) this.ents.set(id, e); else this.ents.delete(id);
    this.cache = null; this.version++;
    const x = this.ix;
    if (!x) return;
    let i = x.at.get(id);
    if (i === undefined) {
      if (!e) return;
      if (id < x.last) { this.ix = null; return; } // chen vào giữa thứ tự vẽ: dựng lại khi cần
      i = x.es.length; x.at.set(id, i); x.last = id;
      if (4 * i + 4 > x.b.length) { const n = new Float64Array(x.b.length * 2); n.set(x.b); x.b = n; }
    }
    x.es[i] = e; this.box(i, e);
  }
  private play(t: Tx, side: 0 | 1) {
    for (const [id, r] of t.ents) this.write(id, r[side]);
    this.st = t.state[side]; this.version++;
  }
  undo() { this.commit(); const t = this.undos.pop(); if (!t) return false; this.play(t, 0); this.redos.push(t); return true; }
  redo() { const t = this.redos.pop(); if (!t) return false; this.play(t, 1); this.undos.push(t); return true; }
  get canUndo() { return this.undos.length > 0; }
  get canRedo() { return this.redos.length > 0; }
  private get rev() { return this.undos.at(-1)?.rev ?? 0; }
  get dirty() { return this.rev !== this.saved || !!this.tx?.ents.size; }
  markSaved() { this.saved = this.rev; }
  /** Bản khôi phục: coi như chưa lưu cho tới khi người dùng lưu. */
  markUnsaved() { this.saved = -1; }

  add(s: Shape, p?: Partial<Props>): number {
    return this.run(() => {
      s = this.restyle(s);
      if (s.type === 'insert') s = { ...s, def: this.adopt(s.def) };
      const id = this.nextId++;
      const props: Props = { layer: p?.layer ?? this.current };
      const color = p ? p.color : this.color, ltype = p ? p.ltype : this.ltype;
      if (color !== undefined) props.color = color;
      if (ltype !== undefined) props.ltype = ltype;
      this.put(id, { ...s, ...props, id } as Entity);
      return id;
    });
  }
  /** Thay hình học, giữ layer/màu/kiểu nét. */
  replace(id: number, s: Shape) {
    const o = this.ents.get(id);
    if (!o) return;
    const e = { ...s, id, layer: o.layer } as Entity;
    if (o.color !== undefined) e.color = o.color; else delete e.color;
    if (o.ltype !== undefined) e.ltype = o.ltype; else delete e.ltype;
    this.run(() => this.put(id, e));
  }
  setProps(ids: Iterable<number>, p: Partial<Props>) {
    this.run(() => {
      for (const id of ids) {
        const o = this.ents.get(id);
        if (!o) continue;
        const e = { ...o, ...p } as Entity;
        if (e.color === undefined) delete e.color;
        if (e.ltype === undefined) delete e.ltype;
        this.put(id, e);
      }
    });
  }
  remove(ids: number | Iterable<number>) {
    this.run(() => { for (const id of typeof ids === 'number' ? [ids] : [...ids]) if (this.ents.has(id)) this.put(id, undefined); });
  }
  /** Đổi thứ tự vẽ (thứ tự id); trả về id mới của các đối tượng được chuyển. */
  order(ids: number[], where: 'front' | 'back' | 'above' | 'under', ref?: number): number[] {
    const set = new Set(ids), moved = this.list().filter(e => set.has(e.id));
    return this.run(() => {
      const move = (e: Entity, id: number) => { this.put(id, { ...e, id }); return id; };
      if (where === 'front' || where === 'back') {
        moved.forEach(e => this.put(e.id, undefined));
        if (where === 'front') return moved.map(e => move(e, this.nextId++));
        this.lowId -= moved.length;
        return moved.map((e, i) => move(e, this.lowId + i));
      }
      const old = this.list(), seq = old.filter(e => !set.has(e.id)), slots = old.map(e => e.id), out: number[] = [];
      seq.splice(seq.findIndex(e => e.id === ref) + (where === 'above' ? 1 : 0), 0, ...moved);
      seq.forEach((e, i) => { if (set.has(e.id)) out.push(slots[i]); if (e.id !== slots[i]) move(e, slots[i]); });
      return out;
    });
  }
  /** Chuyển mọi thứ trên layer name (kể cả trong khối) sang layer to rồi xóa layer đó; to = null thì xóa luôn đối tượng. */
  relayer(name: string, to: string | null) {
    this.run(() => { this.swapLayer(name, to); this.setState({ layers: this.st.layers.filter(l => l.name !== name) }); });
  }
  private swapLayer(name: string, to: string | null) {
    const fix = (e: Entity): Entity | null => {
      if (e.layer === name && to === null) return null;
      const n = e.layer === name ? ({ ...e, layer: to! } as Entity) : e;
      if (n.type !== 'insert' || !n.att?.some(a => a.layer === name)) return n;
      const att = to === null ? n.att.filter(a => a.layer !== name) : n.att.map(a => (a.layer === name ? { ...a, layer: to } : a));
      return { ...n, att: att.length ? att : undefined };
    };
    for (const e of this.list()) { const n = fix(e); if (n !== e) this.put(e.id, n ?? undefined); }
    if (this.blocks.some(b => b.ents.some(e => fix(e) !== e))) this.mapDefs(d => (d.ents.some(e => fix(e) !== e) ? { ...d, ents: d.ents.map(fix).filter((e): e is Entity => !!e) } : null));
  }
  private setState(p: Partial<State>) { this.run(() => { this.st = { ...this.st, ...p }; this.version++; }); }
  /** Chữ từ bản vẽ khác: kiểu trùng tên thì dùng kiểu đang có, chưa có thì thêm vào. */
  private restyle<T extends Shape>(s: T): T {
    if (s.type === 'insert') return s.att ? { ...s, att: s.att.map(a => this.restyle(a)) } : s;
    if (s.type === 'leader') return s.text ? { ...s, text: this.restyle(s.text) } : s;
    if (s.type !== 'text' && s.type !== 'dim') return s;
    if (!s.st) return this.textStyle === STANDARD ? s : { ...s, ...(s.type === 'text' ? styled(this.textStyle) : { st: this.textStyle }) };
    const own = this.styles.find(x => same(x.name, s.st!.name));
    if (!own) this.styles.push(s.st);
    return own && own !== s.st ? { ...s, st: own } : s;
  }
  /** Đưa định nghĩa khối (dán từ bản vẽ khác) vào tài liệu; trùng tên thì dùng bản đang có. */
  private adopt(d: BlockDef): BlockDef {
    const own = this.block(d.name);
    if (own) return own;
    const def = { ...d, ents: d.ents.map(e => { const s = this.restyle(e); return s.type === 'insert' ? { ...s, def: this.adopt(s.def) } : s; }) };
    this.setState({ blocks: [...this.blocks, def] });
    return def;
  }
  /** Tạo hoặc định nghĩa lại khối; mọi chỗ đã chèn được cập nhật, giữ giá trị thuộc tính. Trả về lý do nếu không được. */
  defineBlock(def: BlockDef): string | null {
    if (uses(def, def.name)) return tr('Khối không thể chứa chính nó.');
    this.run(() => {
      if (!this.block(def.name)) return this.setState({ blocks: [...this.blocks, def] });
      this.mapDefs(d => (same(d.name, def.name) ? def : null));
    });
    // Khối con chưa có trong bản vẽ (thường là khối ẩn danh) phải được ghi nhận, nếu không khi lưu sẽ mất hình
    const inner = new Map<string, BlockDef>(), walk = (d: BlockDef) => { for (const e of d.ents) if (e.type === 'insert' && !inner.has(e.def.name.toLowerCase())) { inner.set(e.def.name.toLowerCase(), e.def); walk(e.def); } };
    walk(def);
    const extra = [...inner.values()].filter(d => !this.block(d.name));
    if (extra.length) this.setState({ blocks: [...this.blocks, ...extra] });
    return null;
  }
  /** Thay định nghĩa theo f (null = giữ, chỉ cập nhật khối con) rồi nối lại mọi tham chiếu. */
  private mapDefs(f: (d: BlockDef) => BlockDef | null) {
    const memo = new Map<string, BlockDef>();
    const relink = <T extends InsertS>(e: T, d: BlockDef): T => { const n = { ...e, def: d }; return { ...n, att: makeAtts(n, (t, v) => e.att?.find(a => a.tag === t)?.s ?? v) ?? e.att }; };
    const go = (d: BlockDef): BlockDef => {
      const k = d.name.toLowerCase(), hit = memo.get(k);
      if (hit) return hit;
      const base = f(d) ?? d, ents = base.ents.map(e => { if (e.type !== 'insert') return e; const n = go(e.def); return n === e.def ? e : relink(e, n); });
      const r = ents.some((e, i) => e !== base.ents[i]) ? { ...base, ents } : base;
      memo.set(k, r);
      return r;
    };
    this.setState({ blocks: this.blocks.map(go) });
    for (const e of this.list()) if (e.type === 'insert') { const n = go(e.def); if (n !== e.def) this.put(e.id, relink(e, n)); }
  }
  blockCount(name: string) {
    const of = this.list();
    if (this.uses?.of !== of) { const n = new Map<string, number>(); for (const e of of) if (e.type === 'insert') { const k = e.def.name.toLowerCase(); n.set(k, (n.get(k) ?? 0) + 1); } this.uses = { of, n }; }
    return this.uses!.n.get(name.toLowerCase()) ?? 0;
  }
  removeBlock(name: string): string | null {
    if (this.blockCount(name)) return tr`Khối "${name}" đang được dùng trong bản vẽ.`;
    const by = this.blocks.find(b => uses(b, name));
    if (by) return tr`Khối "${name}" đang nằm trong khối "${by.name}".`;
    this.setState({ blocks: this.blocks.filter(b => !same(b.name, name)) });
    return null;
  }
  setLtscale(v: number) { if (v > 0) this.setState({ ltscale: v }); }
  setCurrent(name: string) { this.setState({ current: name }); }
  addLayer(l: Layer) { if (this.st.layers.some(x => x.name.toLowerCase() === l.name.toLowerCase())) return false; this.setState({ layers: [...this.st.layers, l] }); return true; }
  updateLayer(name: string, p: Partial<Layer>): boolean {
    const nn = p.name;
    if (nn !== undefined && nn !== name) {
      if (name === '0' || !nn || this.st.layers.some(l => l.name !== name && l.name.toLowerCase() === nn.toLowerCase())) return false;
    }
    this.run(() => {
      this.setState({ layers: this.st.layers.map(l => (l.name === name ? { ...l, ...p } : l)), current: nn !== undefined && this.current === name ? nn : this.current });
      if (nn !== undefined && nn !== name) this.swapLayer(name, nn);
    });
    return true;
  }
  /** Trả về lý do nếu không xóa được. */
  removeLayer(name: string): string | null {
    if (name === '0') return tr('Không xóa được layer 0.');
    if (name === this.current) return tr('Không xóa được layer hiện hành.');
    if (this.list().some(e => e.layer === name)) return tr`Layer "${name}" còn đối tượng.`;
    if (this.blocks.some(b => b.ents.some(e => e.layer === name))) return tr`Layer "${name}" đang được dùng trong khối.`;
    this.setState({ layers: this.st.layers.filter(l => l.name !== name) });
    return null;
  }
  /** Xóa lịch sử sau khi nạp file. */
  settle() { this.commit(); this.undos = []; this.redos = []; this.saved = 0; }
}
