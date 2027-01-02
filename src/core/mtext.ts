/** MTEXT có định dạng theo từng đoạn chữ: \W \H \C \f \F \Q \L \O \K, phạm vi trong ngoặc nhọn. */
import { type Color, LINE_GAP, type TextS, metrics } from './entities';
import { FONTS, type Styled, type TextStyle, faceOf } from './style';
import { setText } from './glyphs';
import type { Fld } from './field';

const PAGE: Record<string, string> = { 1: 'shift_jis', 2: 'big5', 3: 'euc-kr', 5: 'gbk' };
/** \U+XXXX, và \M+nXXXX của file cũ (n là bảng mã Á Đông) thành chữ thật; mã không đọc được thì giữ nguyên như AutoCAD. */
export const uchar = (s: string, ok = (_: string) => true) => s.replace(/\\(?:U\+([0-9A-Fa-f]{4})|[Mm]\+([1-5])([0-9A-Fa-f]{4}))/g, (m: string, u: string, n: string, h: string) => {
  let c = '\ufffd';
  if (u) c = String.fromCharCode(parseInt(u, 16)); else if (PAGE[n]) { const v = parseInt(h, 16); c = new TextDecoder(PAGE[n]).decode(new Uint8Array(v > 255 ? [v >> 8, v & 255] : [v])); }
  return (u || !c.includes('\ufffd')) && ok(c) ? c : m;
});
const SYM: Record<string, string> = { c: 'Ø', d: '°', p: '±' };
/** Ba mã ký hiệu dùng được cả trong MTEXT; mã %% khác ở đó là chữ thường. */
export const symbols = (s: string) => s.replace(/%%([cdp])/gi, (_, c: string) => SYM[c.toLowerCase()]);
export const pct = (s: string) => symbols(uchar(s).replace(/\t/g, '    '));

// ---------- Mã %% của chữ một dòng (TEXT, thuộc tính) ----------
/** Chữ một dòng đã đọc mã: s để xem, pc là mã gốc, chỉ có khi trong chữ có mã. */
export interface Coded { s: string; pc?: string }
interface Bit { s: string; u?: boolean; o?: boolean; k?: boolean }
const charOf = (n: number) => (n < 32 ? '' : n < 128 || (n > 159 && n < 256) ? String.fromCharCode(n) : n < 160 ? new TextDecoder('windows-1252').decode(new Uint8Array([n])) : '?');
/** Đọc một lượt từ trái sang như AutoCAD; %%u %%o %%k bật tắt gạch dưới, gạch trên, gạch ngang. */
function bits(raw: string): Bit[] {
  const out: Bit[] = [], on = { u: false, o: false, k: false }; let buf = '';
  const cut = () => { if (buf) out.push({ s: buf, ...(on.u && { u: true }), ...(on.o && { o: true }), ...(on.k && { k: true }) }); buf = ''; };
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== '%' || raw[i + 1] !== '%') { buf += raw[i] === '\t' ? '    ' : raw[i]; continue; }
    const n = /^\d{1,3}/.exec(raw.slice(i + 2, i + 5))?.[0], c = (raw[i + 2] ?? '').toLowerCase();
    if (n) { buf += charOf(+n); i += 1 + n.length; continue; }
    i += 2;
    if (c === 'u' || c === 'o' || c === 'k') { cut(); on[c] = !on[c]; } else buf += SYM[c] ?? raw[i] ?? '';
  }
  cut(); return out;
}
const said = (raw: string) => bits(raw).map(b => b.s).join('');
export const coded = (raw: string): Coded => (raw.includes('%%') ? { s: said(raw), pc: raw } : { s: raw.replace(/\t/g, '    ') });
/** Mã gốc còn đúng với chữ hiện tại không. */
const pcOf = (t: Coded) => (t.pc !== undefined && !t.s.includes('\n') && said(t.pc) === t.s ? t.pc : undefined);
/** Chữ để ghi ra TEXT: mã gốc nếu chữ chưa sửa; dấu %% có thật trong chữ thì viết sao cho đọc lại vẫn ra nó. */
export const codeOf = (t: Coded) => pcOf(t) ?? t.s.replace(/%{2,}/g, m => '%%%'.repeat(m.length));
export const isMtext = (t: TextS) => !!(t.rich || t.ff || t.mt || t.bg || t.s.includes('\n'));
/** Chữ đưa vào ô sửa: có gạch dưới, gạch trên, gạch ngang thì hiện cả mã để không mất khi sửa. */
export const editOf = (t: TextS) => { if (isMtext(t)) return t.s; const p = pcOf(t); return p !== undefined && !bits(p).some(b => b.u || b.o || b.k) ? codeOf({ s: t.s }) : codeOf(t); };
/** Chữ vừa gõ thay cho chữ của t (hoặc chữ mới, khi t.s rỗng). */
export function retyped<T extends TextS>(t: T, v: string): T { if (v === editOf(t)) return t; const { pc: _, ...r } = t; return { ...r, ...(isMtext(t) || v.includes('\n') ? { s: symbols(v) } : coded(v)) } as T; }
/** Đổi chữ bằng f; mã gốc được giữ khi đổi thẳng trên nó cũng ra đúng chữ đó. */
export function swapped<T extends Coded>(t: T, f: (s: string) => string): T { const s = f(t.s), p = pcOf(t), n = p === undefined ? undefined : f(p), { pc: _, ...r } = t; return { ...r, s, ...(n !== undefined && said(n) === s && { pc: n }) } as T; }

/** Mã gốc của MTEXT và những gì HeronCAD hiểu được từ nó; chỉ còn dùng khi chữ và kiểu chưa bị sửa. */
export interface Rich {
  raw: string; s: string;
  /** Cỡ chữ ghi ở đối tượng, và cỡ, hệ số rộng của phần lớn ký tự lúc đọc: so với chữ hiện tại để biết đã co giãn bao nhiêu. */
  h0: number; h: number; wf: number; ob: number; ff?: string; st?: string;
  /** Bề rộng khung, hệ số cách dòng, cách dòng đúng tuyệt đối. */
  w?: number; gap?: number; exact?: boolean;
}
export interface Run { s: string; h: number; wf: number; ob: number; ff?: string; color?: Color; u?: boolean; o?: boolean; k?: boolean; /** Căn lề của đoạn văn, 0 trái, 0.5 giữa, 1 phải; ghi ở đoạn chữ đầu của mỗi dòng, không có thì theo điểm chèn. */ q?: number }

/** Tách mã thành từng dòng, mỗi dòng gồm các đoạn cùng định dạng. Dòng trống vẫn có một đoạn rỗng để biết cỡ chữ. */
export function runsOf(raw: string, h0: number, st?: Pick<TextStyle, 'wf' | 'ob'>): Run[][] {
  let now: Run = { s: '', h: h0, wf: st?.wf ?? 1, ob: st?.ob ?? 0 }, buf = '', line: Run[] = [], q: number | undefined;
  const out = [line], stack: Run[] = [];
  const cut = () => { if (buf) { line.push({ ...now, s: pct(buf) }); buf = ''; } }, set = (p: Partial<Run>) => { cut(); now = { ...now, ...p }; };
  const end = () => { cut(); if (!line.length) line.push({ ...now }); if (q !== undefined) line[0].q = q; }, wrapLine = () => { end(); out.push((line = [])); };
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '{') { cut(); if (stack.length < 200) stack.push(now); continue; }
    if (ch === '}') { cut(); now = stack.pop() ?? now; continue; }
    if (ch === '\n') { wrapLine(); continue; }
    if (ch !== '\\') { buf += ch; continue; }
    const n = raw[++i];
    if (n === 'P' || n === 'X') wrapLine();
    else if (n === '~') buf += ' ';
    else if (n === '\\' || n === '{' || n === '}') buf += n;
    else if (n === 'U' && /^\+[0-9a-f]{4}/i.test(raw.slice(i + 1, i + 6))) { buf += String.fromCharCode(parseInt(raw.slice(i + 2, i + 6), 16)); i += 5; }
    else if (n === 'L' || n === 'l') set({ u: n === 'L' }); else if (n === 'O' || n === 'o') set({ o: n === 'O' }); else if (n === 'K' || n === 'k') set({ k: n === 'K' });
    else if (n && 'SACcfFHQTWp'.includes(n)) {
      const e = raw.indexOf(';', i), v = raw.slice(i + 1, e < 0 ? undefined : e), x = parseFloat(v); i = e < 0 ? raw.length : e;
      if (n === 'S') buf += v.replace(/^[\^#]|[\^#]$/, '').replace(/[\^#]/, '/');
      else if (n === 'f' || n === 'F') set({ ff: `\\${n}${v};` });
      else if (n === 'H') { if (x > 0) set({ h: /x$/i.test(v) ? now.h * x : x }); }
      else if (n === 'W') { if (x > 0) set({ wf: x }); }
      else if (n === 'Q') { if (Math.abs(x) < 85) set({ ob: x }); }
      else if (n === 'p') { const a = /(?:^x?|,)q([lcrjd*])/.exec(v); if (a) q = { l: 0, j: 0, d: 0, c: 0.5, r: 1 }[a[1]]; } // thuộc đoạn văn nên không theo ngoặc nhọn
      else if (n === 'C') { if (Number.isFinite(x)) set({ color: x > 0 && x < 256 ? Math.round(x) : undefined }); } // 0 theo khối, 256 theo layer: màu của đối tượng
      else if (n === 'c' && x >= 0) set({ color: '#' + [x & 255, (x >> 8) & 255, (x >> 16) & 255].map(b => b.toString(16).padStart(2, '0')).join('') });
    }
  }
  end();
  return out;
}
const textIn = (ls: Run[][]) => ls.map(l => l.map(r => r.s).join('')).join('\n');

/** Giá trị áp cho nhiều ký tự nhất, không tính dấu cách: dấu cách giãn rộng chỉ để canh dòng. */
export function most(ls: Run[][]): Pick<Run, 'h' | 'wf' | 'ob' | 'ff' | 'color'> {
  const of = <K extends 'h' | 'wf' | 'ob' | 'ff' | 'color'>(k: K): Run[K] => {
    const n = new Map<Run[K], number>(); let best = ls[0][0][k], top = 0;
    for (const l of ls) for (const r of l) { const v = (n.get(r[k]) ?? 0) + r.s.replace(/\s/g, '').length; n.set(r[k], v); if (v > top) { top = v; best = r[k]; } }
    return best;
  };
  return { h: of('h'), wf: of('wf'), ob: of('ob'), ff: of('ff'), color: of('color') };
}

/** Như uchar, nhưng giữ mã của ký tự có nghĩa riêng trong MTEXT. */
export const real = (raw: string) => uchar(raw, c => !/[\\{}\x00-\x1f]/.test(c));
/** Đọc mã MTEXT (đã đổi dấu mũ): nội dung, định dạng chung và mã gốc để vẽ, lưu lại. */
export function readRich(raw: string, h0: number, st?: TextStyle, x?: Pick<Rich, 'w' | 'gap' | 'exact'>): { s: string; h: number; wf: number; ob: number; ff?: string; rich?: Rich } {
  raw = real(raw);
  const ls = runsOf(raw, h0, st), m = most(ls), s = textIn(ls), base = { s, h: m.h, wf: m.wf, ob: m.ob, ...(m.ff && { ff: m.ff }) };
  if (s.trim() && !/[{}]|\\[^P]/.test(raw) && !x) return base; // chữ trống giữ mã gốc để ghi lại đúng là MTEXT
  return { ...base, rich: { raw, s, h0, h: m.h, wf: m.wf, ob: m.ob, ...(m.ff && { ff: m.ff }), ...(st && { st: st.name }), ...x } };
}
/** Mã gốc còn đúng với chữ hiện tại không: sửa nội dung, phông, độ nghiêng, kiểu chữ thì thôi. */
export const live = (t: TextS): Rich | undefined => { const r = t.rich; return r && !t.tag && t.s === r.s && t.ff === r.ff && Math.abs((t.ob ?? 0) - r.ob) < 1e-9 && t.st?.name === r.st ? r : undefined; };
const ratio = (t: TextS, r: Rich) => ({ kh: t.h / r.h, kw: (t.wf ?? 1) / r.wf });

export interface Piece extends Run { x: number; w: number; look: Styled }
/** low: nét của dòng xuống dưới đường chân bao nhiêu, chỉ tính cho MTEXT. x: từ điểm chèn tới đầu dòng; y: từ đỉnh khung xuống đường chân. */
export interface Line { x: number; w: number; y: number; h: number; low: number; runs: Piece[] }
/** Vị trí gạch chân, gạch trên, gạch ngang của một đoạn, theo cỡ chữ tính từ đường chân. */
export const bars = (r: Run) => [...(r.u ? [-0.2] : []), ...(r.o ? [1.2] : []), ...(r.k ? [0.5] : [])];
let laid = new WeakMap<TextS, Line[]>(); FONTS.reset.push(() => { laid = new WeakMap(); });
/** Ngắt dòng ở dấu cách theo bề rộng W; từ dài hơn khung thì để tràn như AutoCAD. slack: phần được lố, vì phông thay thế rộng hơn phông gốc. */
function fold(rs: Run[], W: number, size: (r: Run, s: string) => number, edge: (r: Run, s: string) => { lead: number; trail: number }): Run[][] {
  const out: Run[][] = []; let line: Run[] = [], x = 0, seen = false, lead = 0; // seen: dòng đã có chữ, trước đó mới chỉ có dấu cách
  const push = (r: Run, s: string) => { if (!s) return; const l = line[line.length - 1]; if (l && l === last) l.s += s; else { last = { ...r, s }; line.push(last); } }; let last: Run | undefined;
  // Từ có thể gồm nhiều đoạn định dạng: gom đủ một từ rồi mới xét
  let word: [Run, string][] = [], ww = 0;
  // AutoCAD so khung với mép nét, không tính khoảng trống trước chữ đầu và sau chữ cuối
  const flush = () => { if (!word.length) return; const [q, t] = word[word.length - 1]; if (seen && x + ww - lead - edge(q, t).trail > W) { out.push(line); line = []; last = undefined; x = 0; seen = false; } if (!seen) lead = edge(...word[0]).lead; for (const [r, s] of word) { last = line.length && line[line.length - 1] === last && own === r ? last : undefined; push(r, s); own = r; } x += ww; seen = true; word = []; ww = 0; };
  let own: Run | undefined;
  for (const r of rs) for (const s of r.s.match(/ +|[^ ]+/g) ?? []) {
    if (s[0] === ' ') { flush(); if (own !== r) last = undefined; push(r, s); own = r; x += size(r, s); } else { word.push([r, s]); ww += size(r, s); }
  }
  flush(); if (line.length || !out.length) out.push(line.length ? line : [{ ...rs[0] }]);
  const q = rs[0].q; if (q !== undefined) for (const l of out) l[0].q = q;
  return out;
}
/** Các dòng đã đo của một khối chữ. */
export function layout(t: TextS): Line[] {
  let l = laid.get(t); if (l) return l;
  const r = live(t), f = t.rich && !t.tag ? t.rich : undefined, { kh, kw } = r ? ratio(t, r) : { kh: 1, kw: 1 }, W0 = f?.w ? (f.w * t.h) / f.h : 0;
  const pc = r || t.tag ? undefined : pcOf(t), own = { h: t.h, wf: t.wf ?? 1, ob: t.ob ?? 0 };
  const src: Run[][] = r ? runsOf(r.raw, r.h0, t.st) : pc ? [bits(pc).length ? bits(pc).map(b => ({ ...own, ...b })) : [{ ...own, s: '' }]] : t.s.split('\n').map(s => [{ s, h: t.h, wf: t.wf ?? 1, ob: t.ob ?? 0, ...(t.ff && { ff: t.ff }) }]);
  const looks = new Map<string, Styled>(), lookOf = (q: Run) => { const k = `${q.wf}|${q.ob}|${q.ff ?? ''}`; let v = looks.get(k); if (!v) looks.set(k, (v = { ...(t.st && { st: t.st }), wf: q.wf * kw, ob: q.ob, ...(q.ff && { ff: q.ff }) })); return v; };
  const size = (q: Run, s: string) => (s ? metrics.width(s, q.h * kh, lookOf(q)) * q.wf * kw : 0), slack = f?.w && faceOf(t).lost ? 1.08 : 1.002;
  const edge = (q: Run, s: string) => { const w = setText(s, lookOf(q)), k = q.h * kh * q.wf * kw; return { lead: w.lead * k, trail: w.trail * k }; };
  const rows = W0 > 0 ? src.flatMap(rs => (rs.reduce((n, q) => n + size(q, q.s), 0) > W0 * slack ? fold(rs, W0 * slack, size, edge) : [rs])) : src;
  const mt = !!f || !!t.mt || rows.length > 1, gap = (LINE_GAP * (f?.gap ?? 1)); let y = 0, hs = 0;
  l = rows.map((rs, i) => {
    const h = Math.max(...rs.map(q => q.h)) * kh, runs: Piece[] = [], was = hs; hs = h; let x = 0, w = 0, top = h, low = 0;
    for (const q of rs) {
      const look = lookOf(q), z = q.h * kh, full = size(q, q.s); if (mt && q.s) { const k = setText(q.s, look); if (!f?.exact) top = Math.max(top, k.top * z); low = Math.max(low, k.low * z); }
      runs.push({ ...q, h: z, wf: look.wf!, x, w: full, look }); const end = q.s.trimEnd(); if (end) w = x + (end === q.s ? full : size(q, end)); x += full;
    }
    y += i ? (f?.exact ? (r ? r.h0 * kh : t.h) * gap : Math.min((h * 4 + was) / 3, h + (was * 2) / 3) * (f?.gap ?? 1) + top - h) : top; // dòng có dấu cao được nới ra, như cách dòng "ít nhất" của AutoCAD
    // Phông nét: AutoCAD căn theo mép nét, bỏ khoảng trống sau chữ cuối; MTEXT và chữ căn giữa bỏ cả khoảng trống trước chữ đầu, trừ dòng có nhiều kiểu chữ
    const a = runs.find(q => q.s), z = runs.filter(q => q.s.trim()).pop();
    if (z) { const k = setText(z.s.trimEnd(), z.look); if (k.pen) w -= k.trail * z.h * z.wf; }
    if (a && a.s[0] !== ' ' && (mt ? t.ha === 1 || runs.filter(q => q.s).length < 2 : t.ha === 1)) { const k = setText(a.s, a.look), d = k.pen ? k.lead * a.h * a.wf : 0; if (d) { for (const q of runs) q.x -= d; w -= d; } }
    return { x: 0, w, y, h, low: f?.exact ? 0 : low, runs };
  });
  const all = Math.max(...l.map(o => o.w)); for (const o of l) { const W = Math.max(W0 || all, o.w); o.x = (W - o.w) * (o.runs[0].q ?? t.ha / 2) - (W * t.ha) / 2; }
  laid.set(t, l); return l;
}
/** Mã viết lại cho chữ đã co giãn. head: đoạn đầu của cả chữ. */
function scaled(raw: string, t: TextS, r: Rich, head = true): string {
  const { kh, kw } = ratio(t, r), z = (v: number) => String(Number(v.toFixed(8))), wide = Math.abs(kw - 1) > 1e-9;
  if (!wide && Math.abs(kh - 1) < 1e-9) return raw;
  return (wide && head ? `\\W${z((t.st?.wf ?? 1) * kw)};` : '') + raw.replace(/\\(?:([HW])([^;\\{}]*);|[\s\S])/g, (m, c, v) => { const x = parseFloat(v); return !c || !(x > 0) || (c === 'H' && /x$/i.test(v)) ? m : `\\${c}${z(x * (c === 'H' ? kh : kw))};`; });
}
/** Trường của chữ để ghi ra file: định dạng trong mẫu đi theo chữ hiện tại, hoặc bỏ nếu chữ đã đổi kiểu. */
export function fldOut(t: TextS): Fld | undefined {
  if (!t.fld?.m) return t.fld;
  const r = live(t), { m, ...f } = t.fld; return r ? { ...f, m: m.map((s, i) => scaled(s, t, r, !i)) } : f;
}
/** Khung và giãn dòng của MTEXT, còn cả khi nội dung đã sửa. */
export const frameOut = (t: TextS) => { const r = t.tag ? undefined : t.rich; return { w: r?.w ? (r.w * t.h) / r.h : 0, gap: r?.gap ?? 1, exact: !!r?.exact }; };
/** Phần ghi ra file: mã, cỡ chữ và khung của đối tượng. null: chữ đã sửa hoặc không có định dạng riêng. */
export function richOut(t: TextS): { raw: string; h: number; w: number; gap: number; exact: boolean } | null {
  const r = live(t); if (!r) return null;
  const { kh } = ratio(t, r);
  return { raw: scaled(r.raw, t, r), h: r.h0 * kh, w: (r.w ?? 0) * kh, gap: r.gap ?? 1, exact: !!r.exact };
}
