/** Nền, mặt trời, mặt phẳng cắt và kiểu hiển thị mà khung nhìn có tên của AutoCAD trỏ tới. HeronCAD không hiện chúng nhưng giữ nguyên văn để ghi lại. */
import { type Klass, type Raw, plain, up } from './dynkeep';
import type { Pair } from './dynnode';
import type { NamedView } from './views';

/** h: handle trong file đọc; key: tên trong từ điển chứa nó. */
export interface Held extends Raw { h: string; key: string }
interface Rec { type: string; c: readonly Pair[] }
/** Mã của liên kết trong bản ghi khung nhìn: nền, mặt cắt đang bật, kiểu hiển thị, mặt trời. */
const LINKS = [332, 334, 348, 361], OK = /^(?:(?:SOLID|GRADIENT|IMAGE|SKYLIGHT|GROUND_PLANE|IBL)_BACKGROUND|SUN|SECTIONOBJECT|SECTION_SETTINGS|VISUALSTYLE)$/;
export const SECTION = 'SECTIONOBJECT', MANAGER = 'SECTION_MANAGER';
const get = (c: readonly Pair[], k: number) => c.find(p => p[0] === k)?.[1].trim() ?? '';
/** Bỏ các nhóm trong ngoặc của mã 102: liên kết ngược và từ điển mở rộng. */
const bare = (c: readonly Pair[]): Pair[] => { let out = false; return c.filter(([k, v]) => { if (k !== 102) return !out; out = v.trim().startsWith('{'); return false; }); };
/** Các đối tượng mà bản ghi trỏ tới, không kể chủ của nó. */
const refs = (c: readonly Pair[]) => c.filter(([k]) => k > 330 && k <= 369).map(p => up(p[1]));

export class HoldIn {
  readonly held: Held[] = [];
  private at = new Map<string, Rec>(); private cls: Map<string, Klass>; private names = new Map<string, string>(); private done = new Set<string>();
  /** modern: file theo định dạng 2018. Kiểu hiển thị của đời cũ hơn ghi khác hẳn nên không chép sang được. */
  constructor(objs: readonly Rec[], ents: readonly Rec[], classes: readonly Rec[], private modern: boolean) {
    this.cls = new Map(classes.filter(r => r.type === 'CLASS').map(r => [get(r.c, 1), { dxf: get(r.c, 1), cpp: get(r.c, 2), app: get(r.c, 3), fl: get(r.c, 90) || '0', ent: get(r.c, 281) || '0' }]));
    for (const r of objs) { if (OK.test(r.type) || r.type === MANAGER) this.at.set(up(get(r.c, 5)), r); else if (r.type === 'DICTIONARY') r.c.forEach(([k, v], i) => { if (k === 3 && r.c[i + 1]) this.names.set(up(r.c[i + 1][1]), v); }); }
    // Mặt phẳng cắt được giữ cả khi không khung nhìn nào dùng tới
    for (const r of ents) if (r.type === SECTION) { this.at.set(up(get(r.c, 5)), r); }
    for (const r of ents) if (r.type === SECTION) this.take(up(get(r.c, 5)));
    if (this.held.length) for (const [h, r] of this.at) if (r.type === MANAGER) this.take(h);
  }
  private take(h: string): boolean {
    if (this.done.has(h)) return true; const r = this.at.get(h); if (!r || (r.type === 'VISUALSTYLE' && !this.modern)) return false;
    this.done.add(h); const c = plain(bare(r.c)), k = this.cls.get(r.type); this.held.push({ t: r.type, c, ...(k && { k }), h, key: this.names.get(h) ?? (get(c, 2) || r.type) });
    for (const x of refs(c)) if (this.at.has(x)) this.take(x); return true;
  }
  /** Các liên kết giữ được của bản ghi khung nhìn; lost: có cái không giữ được. Khung dây 2D là kiểu mặc định nên không cần ghi. */
  view(c: readonly Pair[]): { link: Pair[]; lost: boolean } {
    const link: Pair[] = []; let lost = false;
    for (const [k, v] of bare(c)) { const h = up(v); if (!LINKS.includes(k) || !/[1-9A-F]/.test(h)) continue; const r = this.at.get(h); if (k === 348 && (!r || /^2dWireframe$/i.test(get(r.c, 2)))) continue; if (this.take(h)) link.push([k, h]); else lost = true; }
    return { link, lost };
  }
}

/** Phần ghi ra của những thứ đã giữ mà bản vẽ còn dùng. */
export class HoldOut {
  readonly ents: Raw[] = []; readonly objs: Raw[] = []; readonly map = new Map<string, string>(); readonly apps = new Set<string>();
  private dicts: { name: string; own: string; h: string; items: [string, string][] }[] = []; private manager = '';
  /** known: layer hoặc kiểu nét còn trong bản vẽ hay không. */
  constructor(held: readonly Held[], views: readonly NamedView[], H: () => string, ms: string, known: (code: 6 | 8, name: string) => boolean) {
    const at = new Map(held.map(o => [o.h, o])), want = new Set([...held.filter(o => o.t === SECTION).map(o => o.h), ...views.flatMap(v => (v.link ?? []).map(l => l[1]))].filter(h => at.has(h)));
    for (const h of want) for (const x of refs(at.get(h)!.c)) if (at.has(x)) want.add(x); // Set nhận thêm khi đang duyệt
    if (this.any(held, want)) for (const o of held) if (o.t === MANAGER) want.add(o.h);
    for (const h of want) this.map.set(h, H());
    this.map.set('#MS', ms);
    for (const h of want) {
      const o = at.get(h)!, dict = /_BACKGROUND$/.test(o.t) ? 'ACAD_BACKGROUND' : o.t === 'VISUALSTYLE' ? 'ACAD_VISUALSTYLE' : ''; let own = '';
      if (dict) { let d = this.dicts.find(d => d.name === dict); if (!d) { this.dicts.push((d = { name: dict, own: '#' + dict, h: H(), items: [] })); this.map.set(d.own, d.h); } let key = o.key; for (let i = 2; d.items.some(x => x[0].toUpperCase() === key.toUpperCase()); i++) key = `${o.key}_${i}`; d.items.push([key, this.map.get(h)!]); own = d.own; }
      else if (o.t === SECTION) own = '#MS'; else if (o.t === MANAGER) { own = '#ROOT'; this.manager = this.map.get(h)!; }
      const end = o.c.findIndex(p => p[0] === 100), i = o.c.findIndex((p, j) => p[0] === 330 && j < end), owner = own || (i >= 0 && this.map.has(up(o.c[i][1])) ? up(o.c[i][1]) : '#OF' + h);
      const c = o.c.flatMap((p, j): Pair[] => (j === i ? [[330, owner]] : (p[0] === 6 || p[0] === 8) && o.t === SECTION && !known(p[0], p[1].trim()) ? (p[0] === 8 ? [[8, '0']] : []) : [p]));
      for (const [k, v] of c) if (k === 1001) this.apps.add(v.trim());
      (o.t === SECTION ? this.ents : this.objs).push({ ...o, c });
    }
  }
  private any(held: readonly Held[], want: ReadonlySet<string>) { return held.some(o => o.t === SECTION && want.has(o.h)); }
  get size() { return this.ents.length + this.objs.length; }
  /** Các mã liên kết ghi vào bản ghi của khung nhìn v có handle h. */
  links(v: NamedView, h: string): (string | number)[] { return (v.link ?? []).flatMap(([k, x]) => { const n = this.map.get(x); if (!n) return []; if (!this.map.has('#OF' + x)) this.map.set('#OF' + x, h); return [k, n]; }); }
  /** Các mục trong từ điển gốc root. */
  entries(root: string): (string | number)[] { this.map.set('#ROOT', root); return [...this.dicts.flatMap(d => [3, d.name, 350, d.h]), ...(this.manager ? [3, 'ACAD_SECTION_MANAGER', 350, this.manager] : [])]; }
  /** Nội dung các từ điển. */
  *write(root: string, esc: (s: string) => string): Generator<(string | number)[]> { for (const d of this.dicts) yield [0, 'DICTIONARY', 5, d.h, 102, '{ACAD_REACTORS', 330, root, 102, '}', 330, root, 100, 'AcDbDictionary', 281, 1, ...d.items.flatMap(([n, h]) => [3, esc(n), 350, h])]; }
}
