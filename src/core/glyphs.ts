/** Xếp chữ thành nét SHX hoặc đoạn chữ TrueType; mọi phép đo chữ đều đi qua đây. */
import { metrics } from './entities';
import { type Glyph, type Shx, glyph, isLead } from './shx';
import { FONTS, type Face, type Styled, faceOf, plainFace } from './style';
import { byteOf, toUni, toVni } from './vn';

/** Một phần của dòng chữ: nét g, hoặc chữ s vẽ bằng phông face. Đơn vị là chiều cao chữ, chưa nhân hệ số rộng. */
export interface Bit { x: number; g?: Glyph; s?: string; face: Face }
/** top: chỗ cao nhất của nét, 1 là đỉnh chữ hoa; low: nét xuống dưới đường chân bao nhiêu. */
export interface Ink { w: number; top: number; low: number; lead: number; trail: number }
export interface Word extends Ink { bits: Bit[]; /** Có nét SHX. */ pen: boolean }

/** Mã hình của ký tự trong phông thường. Ø đứng trước số là dấu đường kính. */
function codeFor(f: Shx, ch: string, next: string): number {
  const c = ch.codePointAt(0)!, dia = ch === '∅' || ch === '⌀' || (ch === 'Ø' && /^\s*[\d<.]/.test(next)), first = (...l: number[]) => l.find(x => f.codes.has(x)) ?? -1;
  if (c === 0xa0) return first(0xa0, 32);
  if (f.kind === 'unifont') return dia ? first(0x2205, 0x2300, 0xd8, 0xf8) : first(c);
  if (dia) return first(258, 129, 0xd8); if (ch === '°') return first(256, 127, 176); if (ch === '±') return first(257, 128, 177);
  const b = byteOf(c, ch); return b < 0 ? -1 : first(b, ...(ch === 'Ø' ? [258] : []));
}

const tables = new Map<string, Map<string, number>>();
/** Bảng ký tự → mã hai byte của phông chữ Hán, Nhật, Hàn, đoán theo tên phông. */
function wideCodes(name: string): Map<string, number> {
  const enc = /^(ext|bigfont|@ext)/.test(name) ? 'shift_jis' : /^chineset/.test(name) ? 'big5' : /^wh/.test(name) ? 'euc-kr' : 'gbk';
  let t = tables.get(enc); if (t) return t; t = new Map();
  try { const d = new TextDecoder(enc, { fatal: false }), b = new Uint8Array(2); for (let i = 0x81; i < 0xff; i++) for (let j = 0x40; j < 0xff; j++) { b[0] = i; b[1] = j; const s = d.decode(b); if (s.length === 1 && s !== '\ufffd' && !t.has(s)) t.set(s, (i << 8) | j); } } catch { /* máy không có bảng mã này */ }
  tables.set(enc, t); return t;
}

let memo = new WeakMap<Face, Map<string, Word>>(); FONTS.reset.push(() => { memo = new WeakMap(); });
export function setText(s: string, t: Styled): Word {
  const face = faceOf(t); let m = memo.get(face); if (!m) memo.set(face, (m = new Map()));
  let w = m.get(s); if (!w) { if (m.size > 20000) m.clear(); m.set(s, (w = make(s, face))); } return w;
}
function make(raw: string, face: Face): Word {
  const s = face.code ? toUni(raw, face.code) : raw, f = face.shx;
  if (!f) { if (!s) return { w: 0, top: 1, low: 0, lead: 0, trail: 0, bits: [], pen: false }; return { ...metrics.raw(s, face), bits: [{ x: 0, s, face }], pen: false }; }
  const bits: Bit[] = [], cs = [...s]; let x = 0, top = 1, low = 0, a = Infinity, b = -Infinity, lone = '';
  const mark = (t: number, l: number, x0: number, x1: number) => { top = Math.max(top, t); low = Math.max(low, l); a = Math.min(a, x0); b = Math.max(b, x1); };
  const put = (g: Glyph) => { flush(); if (g.lines.length) { bits.push({ x, g, face }); let x0 = Infinity, x1 = -Infinity; for (const l of g.lines) for (let i = 0; i < l.length; i += 2) { x0 = Math.min(x0, l[i]); x1 = Math.max(x1, l[i]); } mark(g.top, -g.low, x + x0, x + x1); } x += g.adv; };
  const flush = () => { if (!lone) return; const p = plainFace(), r = metrics.raw(lone, p); bits.push({ x, s: lone, face: p }); mark(r.top, r.low, x + r.lead, x + r.w - r.trail); x += r.w; lone = ''; };
  cs.forEach((ch, i) => {
    const c = ch.codePointAt(0)!;
    if (face.big && c > 127 && !('°±Ø∅⌀'.includes(ch) && codeFor(f, ch, cs.slice(i + 1, i + 4).join('')) >= 0)) { const k = wideCodes(face.bigName ?? '').get(ch), g = k !== undefined && isLead(face.big, k >> 8) ? glyph(face.big, k) : null; if (g) return put(g); }
    const k = codeFor(f, ch, cs.slice(i + 1, i + 4).join('')), g = k < 0 ? null : glyph(f, k); if (g) return put(g);
    // Phông VNI không có sẵn chữ ghép của Unicode: ghép từ chữ và dấu
    const v = face.old === 'vni' ? toVni(ch) : null, gs = v ? [...v].map(q => glyph(f, codeFor(f, q, ''))) : []; if (gs.length && gs.every(q => q)) { gs.forEach(q => put(q!)); return; }
    lone += ch;
  });
  flush(); return { w: x, top, low, lead: a <= b ? a : 0, trail: a <= b ? x - b : 0, bits, pen: bits.some(b => b.g) };
}
