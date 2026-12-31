/** Công thức viết cho người đọc: =Table2!D5+2*G3 thay cho mã trường của AutoCAD, và đọc ngược lại. Chỉ để hiện và sửa, bản vẽ vẫn giữ mã gốc. */
import { BAD, Fld, around, formula, pieces, rawNow, split } from './field';

/** Tên gọi của các bảng trong bản vẽ. own: bảng chứa công thức, ô của nó viết gọn. */
export interface Names { name: (id: number) => string | undefined; id: (n: number) => number | undefined; own?: number }
const NONE: Names = { name: () => undefined, id: () => undefined };
/** Biểu thức chỉ là một số, một ô hoặc một hàm: đặt vào giữa công thức khác không cần ngoặc. */
const atom = (s: string) => /^(?:Table#?-?\d+!)?\$?[A-Za-z]{1,3}\$?\d+$|^\d+(?:\.\d+)?$|^\{[^{}]*\}$/.test(s) || (/^[A-Za-z]+\(.*\)$/s.test(s) && closed(s.slice(s.indexOf('(') + 1, -1)));
const closed = (s: string) => { let d = 0; return [...s].every(k => (d += k === '(' ? 1 : k === ')' ? -1 : 0) >= 0) && !d; };
const bare = (body: string) => { const m = /^\(([\s\S]*)\)$/.exec(body.trim()); return m && closed(m[1]) ? m[1] : body; };

export class Easy {
  /** Trường không viết được thành công thức, như thuộc tính bản vẽ: hiện là {tên}, giữ nguyên mã. */
  private keep = new Map<string, string>();
  /** Các công thức đã hiện, để phần không sửa giữ đúng mã cũ và phần sửa giữ định dạng số. */
  private seen: { s: string; raw: string; fmt: string }[] = [];
  /** Những tên bảng gõ vào mà không có trong bản vẽ. */
  miss: string[] = [];
  /** Định dạng số cho công thức gõ mới, khi công thức cũ không viết gọn được. */
  fmt?: string;
  constructor(private names: Names = NONE) {}

  private hold(code: string): string {
    for (const [k, v] of this.keep) if (v === code) return `{${k}}`;
    const c = split(code), n = (c?.ev === 'AcVar' ? c.body.replace(/^CustomDP\./i, '') : c?.ev === 'AcObjProp' ? /\.(\w+)$/.exec(c.body)?.[1] : undefined)?.replace(/[{}=%<>]/g, '').trim() || 'Field';
    let k = n; for (let i = 2; this.keep.has(k); i++) k = `${n} ${i}`;
    this.keep.set(k, code); return `{${k}}`;
  }
  /** Thân biểu thức viết gọn; null khi có chỗ không viết gọn được. */
  private body(b: string): string | null {
    const ps = pieces(bare(b)); let out = '';
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (!p.code) { if (/[{}!]/.test(p.s)) return null; out += p.s; continue; }
      const id = /^\s*\\_ObjId (-?\d+)\s*$/.exec(p.s);
      if (id) {
        const next = ps[i + 1], tail = next && !next.code ? /^\s*\)\s*\.\s*/.exec(next.s) : null, head = /table\s*\(\s*$/i.exec(out); if (!head || !tail) return null;
        const n = +id[1]; out = out.slice(0, head.index) + (n === this.names.own ? '' : `${this.names.name(n) ?? `Table#${n}`}!`); ps[i + 1] = { s: next.s.slice(tail[0].length), code: false }; continue;
      }
      const c = split(p.s), s = c?.ev === 'AcExpr' && !/%(ct|ps)/.test(c.fmt) ? this.body(c.body) : null; // giá trị lồng bên trong được tính chưa làm tròn, nên định dạng của nó không ảnh hưởng kết quả
      out += s === null ? this.hold(p.s) : atom(s) ? s : `(${s})`;
    }
    return out;
  }
  /** Mẫu trường viết cho người đọc: =A1+B2 khi cả mẫu là một công thức, d{=A1}x{=B2} khi xen với chữ. mixed: luôn viết kiểu thứ hai. null: không viết gọn được. */
  show(t: string, mixed = false): string | null {
    const ps = pieces(t), one = !mixed && ps.length === 1; let out = '';
    for (const p of ps) {
      if (!p.code) { if (/[{}]/.test(p.s)) return null; out += p.s; continue; }
      const c = split(p.s), s = c?.ev === 'AcExpr' ? this.body(c.body) : null;
      if (s === null) { if (one && c?.ev === 'AcExpr') return null; out += this.hold(p.s); continue; }
      this.seen.push({ s, raw: p.s, fmt: c!.fmt }); if (one) return '=' + s; out += `{=${s}}`;
    }
    return /^\s*=/.test(out) ? null : out;
  }
  /** Biểu thức người dùng gõ, không có dấu =, đổi sang cách viết của AutoCAD. Mã trường gõ thẳng được giữ. */
  expr(s: string): string {
    return pieces(s).map(p => (p.code ? `%<${p.s}>%` : p.s.replace(/\{([^{}]*)\}|(?<![\w.])Table(?:#(-?\d+)|(\d+))\s*[!.]\s*(?=\$?[A-Za-z?])/gi, (m, k?: string, id?: string, n?: string) => {
      if (k !== undefined) { const c = this.keep.get(k); if (c === undefined) this.miss.push(m); return c === undefined ? m : `%<${c}>%`; }
      const i = id !== undefined ? +id : this.names.id(+n!); if (i === undefined) this.miss.push(`Table${n}`); return `Table(%<\\_ObjId ${i ?? 0}>%).`;
    }))).join('');
  }
  /** Chữ s đang gõ, con trỏ hoặc phần bôi đen từ a tới b: trường đang đứng trong đó (t là mã, để sửa), hoặc chỗ chèn (t rỗng). put đặt mẫu trường mới vào đó, trả về chữ mới và chỗ con trỏ. */
  spot(s: string, a: number, b = a): { t?: string; put: (code: string) => { s: string; at: number } } {
    const toks: { a: number; b: number; t: string }[] = []; let i = 0;
    for (const p of pieces(s)) {
      if (p.code) { const n = p.s.length + 4; toks.push({ a: i, b: i + n, t: s.slice(i, i + n) }); i += n; continue; }
      for (const m of p.s.matchAll(/\{(?:[^{}]|\{[^{}]*\})*\}/g)) { const t = this.read(m[0], true, false); if (t !== null) toks.push({ a: i + m.index, b: i + m.index + m[0].length, t }); }
      i += p.s.length;
    }
    const k = toks.findIndex(o => (a > o.a && b < o.b) || (a === o.a && b === o.b)), own = k < 0 ? undefined : toks[k];
    for (const o of toks) { if (a > o.a && a < o.b) a = o.a; if (b > o.a && b < o.b) b = o.b; } // không cắt đôi một trường
    // Đọc cả chữ một lần để mỗi trường nhận lại đúng mã và định dạng số của nó
    const all = pieces(this.read(s, true, false) ?? s), codes = all.filter(p => p.code).map(p => `%<${p.s}>%`), word = (x: number, y: number) => s.slice(x, y);
    return { ...(own && { t: codes[k] ?? own.t }), put: code => {
      const join = (from: number, to: number) => { let out = '', at = from; toks.forEach((o, j) => { if (o.a >= from && o.b <= to) { out += word(at, o.a) + (codes[j] ?? o.t); at = o.b; } }); return out + word(at, to); };
      const head = join(0, a) + code, t = head + join(b, s.length); this.seen = [];
      const h = this.show(head, true) ?? head; this.seen = []; const v = this.show(t, true);
      return v !== null && v.startsWith(h) ? { s: v, at: h.length } : { s: t, at: head.length };
    } };
  }
  /** Địa chỉ lấy bằng cách bấm ô trên bản vẽ, viết gọn. */
  ref(r: string): string { return r.replace(/Table\(%<\\_ObjId (-?\d+)>%\)\./g, (_, i) => (+i === this.names.own ? '' : `${this.names.name(+i) ?? `Table#${i}`}!`)); }
  /** Chữ đã sửa thành mẫu trường; null khi không còn trường nào. any: nhận cả {=...} khi nội dung cũ không có trường. eq: chữ bắt đầu bằng = là công thức. */
  read(s: string, any = false, eq = true): string | null {
    this.miss = [];
    if (eq && /^\s*=\s*\S/.test(s)) return formula(this.expr(s), this.seen.length === 1 ? this.seen[0].fmt : this.fmt);
    if (!any && !this.seen.length && !this.keep.size) return null;
    const re = /\{=((?:[^{}]|\{[^{}]*\})*)\}|\{([^{}]*)\}/g, left = [...this.seen], same = new Map<number, string>();
    const take = (x: string) => { const i = left.findIndex(o => o.s === x); return i < 0 ? undefined : left.splice(i, 1)[0].raw; };
    for (const m of s.matchAll(re)) if (m[1] !== undefined) { const r = take(m[1].trim()); if (r !== undefined) same.set(m.index, `%<${r}>%`); }
    const t = s.replace(re, (m, x: string | undefined, k: string | undefined, at: number) => {
      if (x === undefined) { const c = this.keep.get(k!); return c === undefined ? m : `%<${c}>%`; }
      if (!x.trim()) return m;
      return same.get(at) ?? formula(this.expr(x), left.shift()?.fmt);
    });
    return pieces(t).some(p => p.code) ? t : null;
  }
}
/** Trường f đổi mẫu thành t, chờ tính: chữ chỗ trường là ####. Chữ quanh trường không đổi thì giữ định dạng MTEXT của nó; raw là chữ MTEXT ứng với v. */
export function renew(f: Fld | undefined, t: string): { fld: Fld; raw?: string } {
  const a = around(t), m = f?.m && f.m.length === a.length && around(f.t).every((x, i) => x === a[i]) ? f.m : undefined;
  return { fld: { t, v: a.join(BAD), ...(m && { m }) }, ...(m && { raw: m.join(BAD) }) };
}
/** Như trên khi đã biết chữ v của mẫu mới. raw: undefined khi không giữ được định dạng. */
export function renewed(f: Fld | undefined, t: string, v: string): { fld: Fld; raw?: string } { const fld = { ...renew(f, t).fld, v }, raw = fld.m ? rawNow(fld) : null; return { fld, ...(raw !== null && { raw }) }; }
