/** Đọc file phông SHX (shapes, unifont, bigfont) và dựng nét từng chữ. File có thể hỏng hoặc cố ý phá nên mọi vòng lặp đều có giới hạn. */

/** Nét của một chữ, đơn vị là chiều cao chữ hoa: x, y lần lượt; adv là chỗ bắt đầu chữ kế tiếp. */
export interface Glyph { lines: number[][]; adv: number; /** Dịch xuống khi viết dọc. */ down: number; top: number; low: number }
export interface Shx {
  kind: 'shapes' | 'unifont' | 'bigfont'; above: number; below: number; vertical: boolean;
  /** Bigfont mở rộng: phần dùng lại được đặt vào ô có bề rộng, chiều cao riêng. */
  wide: number; codes: Map<number, Uint8Array>; ranges: [number, number][]; made: Map<number, Glyph | null>;
}
export const SHX_MAX = 32e6;
const MOST = 70000, DEEP = 12, POINTS = 60000, STEPS = 200000;

const bad = (): never => { throw new Error('shx'); };
/** Bỏ tên đứng đầu, phần còn lại là mã nét. */
const body = (b: Uint8Array) => { const i = b.indexOf(0); return i < 0 ? b.subarray(b.length) : b.subarray(i + 1); };

export function parseShx(b: Uint8Array): Shx {
  if (b.length > SHX_MAX || b.length < 26) bad();
  const eof = b.subarray(0, 64).indexOf(0x1a), head = String.fromCharCode(...b.subarray(0, Math.max(eof, 0))), v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const m = /^AutoCAD-86 (shapes|unifont|bigfont) V?\d\.\d/.exec(head); if (!m) bad();
  const kind = m![1] as Shx['kind'], u16 = (i: number) => (i + 2 <= b.length ? v.getUint16(i, true) : bad()), u32 = (i: number) => (i + 4 <= b.length ? v.getUint32(i, true) : bad());
  const codes = new Map<number, Uint8Array>(), ranges: [number, number][] = []; let p = eof + 1, info: Uint8Array | undefined;
  const cut = (at: number, n: number) => (at + n <= b.length ? b.subarray(at, at + n) : bad());
  if (kind === 'shapes') {
    const n = u16(p + 4); p += 6; let at = p + n * 4;
    for (let i = 0; i < n; i++, p += 4) { const c = u16(p), l = u16(p + 2), d = cut(at, l); at += l; if (c) codes.set(c, body(d)); else info = d; }
  } else if (kind === 'unifont') {
    const n = u32(p), l = u16(p + 4); if (n > MOST) bad(); info = cut(p + 6, l); p += 6 + l;
    for (let i = 1; i < n && p + 4 <= b.length; i++) { const c = u16(p), k = u16(p + 2); codes.set(c, body(cut(p + 4, k))); p += 4 + k; }
  } else {
    const n = u16(p + 2), r = u16(p + 4); p += 6; if (r > 512) bad();
    for (let i = 0; i < r; i++, p += 4) ranges.push([u16(p) & 255, u16(p + 2) & 255]);
    for (let i = 0; i < n; i++, p += 8) { const c = u16(p), l = u16(p + 2), at = u32(p + 4); if (!l) continue; const d = cut(at, l); if (c || info) codes.set(c, body(d)); else info = d; }
  }
  const s = info ? body(info) : new Uint8Array();
  const long = kind === 'bigfont' && s.length >= 4 && s[1] === 0; // dạng mở rộng: cao, 0, chiều viết, rộng
  const f: Shx = { kind, above: s[0] ?? 0, below: long ? 0 : s[1] ?? 0, vertical: s[2] === 2, wide: long ? s[3] : 0, codes, ranges, made: new Map() };
  if (kind === 'bigfont' && !f.above && codes.size > 100) { // gbcbig.shx không ghi chiều cao: lấy theo nét của các chữ
    f.above = 1; const tops = [...codes.keys()].filter(c => c > 255).filter((_, i, l) => i % Math.ceil(l.length / 80) === 0).map(c => glyph(f, c)?.top ?? 0).sort((a, b) => a - b); f.above = tops[Math.floor(tops.length * 0.7)] || 0; f.made.clear();
  }
  return f;
}
/** File là phông chữ; thư viện hình (SHAPE) không có chiều cao chữ. */
export const isFont = (f: Shx) => f.above > 0;
export const isLead = (f: Shx, byte: number) => f.ranges.some(([a, b]) => byte >= a && byte <= b);

const DIR = [[1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [-0.5, 1], [-1, 1], [-1, 0.5], [-1, 0], [-1, -0.5], [-1, -1], [-0.5, -1], [0, -1], [0.5, -1], [1, -1], [1, -0.5]];
const s8 = (n: number) => (n > 127 ? n - 256 : n);

interface Pen { x: number; y: number; sx: number; sy: number; down: boolean; line: number[] | null; lines: number[][]; stack: number[]; n: number; steps: number }
function draw(f: Shx, code: number, t: Pen, upright: boolean, deep: number): void {
  const d = f.codes.get(code); if (!d || deep > DEEP) return;
  const go = (dx: number, dy: number) => {
    const x = t.x + dx * t.sx, y = t.y + dy * t.sy;
    if (t.down && ++t.n < POINTS) { if (!t.line) t.lines.push((t.line = [t.x, t.y])); t.line.push(x, y); }
    t.x = x; t.y = y;
  }, lift = () => { t.line = null; };
  /** Cung bắt đầu ở chỗ bút, góc a tới a + sw. */
  const arc = (r: number, a: number, sw: number) => {
    const n = Math.max(1, Math.ceil(Math.abs(sw) / (Math.PI / 12))); let px = Math.cos(a) * r, py = Math.sin(a) * r;
    for (let i = 1; i <= n; i++) { const q = a + (sw * i) / n, x = Math.cos(q) * r, y = Math.sin(q) * r; go(x - px, y - py); px = x; py = y; }
  };
  const bulge = (x: number, y: number, k: number) => {
    const l = Math.hypot(x, y); if (!k || !l) return go(x, y);
    const b = Math.max(-1, Math.min(1, k / 127)), sw = 4 * Math.atan(b), r = l / 2 / Math.sin(sw / 2), a = Math.atan2(y, x) - Math.PI / 2 - sw / 2; arc(Math.abs(r), r < 0 ? a + Math.PI : a, sw);
  };
  let i = 0, skip = false; const u = () => d[i++] ?? 0;
  while (i < d.length && ++t.steps < STEPS) {
    const c = u(), no = skip; skip = false;
    if (c > 15) { if (!no) { const l = c >> 4, [x, y] = DIR[c & 15]; go(x * l, y * l); } continue; }
    switch (c) {
      case 0: return;
      case 1: if (!no) t.down = true; break;
      case 2: if (!no) { t.down = false; lift(); } break;
      case 3: { const k = u(); if (!no && k) { t.sx /= k; t.sy /= k; } break; }
      case 4: { const k = u(); if (!no && k) { t.sx *= k; t.sy *= k; } break; }
      case 5: if (!no && t.stack.length < 64) t.stack.push(t.x, t.y); break;
      case 6: if (!no && t.stack.length) { t.y = t.stack.pop()!; t.x = t.stack.pop()!; lift(); } break;
      case 7: {
        let k = u();
        if (f.kind === 'unifont') k = (k << 8) | u();
        else if (f.kind === 'bigfont' && !k) { // đặt một phần vào ô x, y, rộng, cao
          k = (u() << 8) | u(); const x = s8(u()), y = s8(u()), w = u(), h = u(); if (no) break;
          const { x: x0, y: y0, sx, sy } = t; lift(); t.x += x * sx; t.y += y * sy; t.sx = (sx * w) / (f.wide || f.above || 1); t.sy = (sy * h) / (f.above || 1); t.down = true;
          draw(f, k, t, upright, deep + 1); lift(); Object.assign(t, { x: x0, y: y0, sx, sy, down: true }); break;
        }
        if (!no) draw(f, k, t, upright, deep + 1); break;
      }
      case 8: { const x = s8(u()), y = s8(u()); if (!no) go(x, y); break; }
      case 9: while (i < d.length) { const x = s8(u()), y = s8(u()); if (!x && !y) break; if (!no) go(x, y); } break;
      case 10: { const r = u(), o = u(), s = (o >> 4) & 7, n = (o & 7) || 8; if (!no) arc(r, (s * Math.PI) / 4, ((o & 128 ? -n : n) * Math.PI) / 4); break; }
      case 11: {
        const a = u(), z = u(), r = u() * 256 + u(), o = u(), g = o & 128 ? -1 : 1, s = (o >> 4) & 7, n = (o & 7) || 8, e = Math.PI / 4;
        if (!no) arc(r, (s + (g * a) / 256) * e, g * (n - a / 256 - (z ? 1 - z / 256 : 0)) * e); break;
      }
      case 12: { const x = s8(u()), y = s8(u()), k = s8(u()); if (!no) bulge(x, y, k); break; }
      case 13: while (i < d.length) { const x = s8(u()), y = s8(u()); if (!x && !y) break; const k = s8(u()); if (!no) bulge(x, y, k); } break;
      case 14: skip = !upright; break; // lệnh kế tiếp chỉ dành cho chữ viết dọc
      default: break;
    }
  }
}
/** Nét của chữ có mã code; null: phông không có chữ này. */
export function glyph(f: Shx, code: number, upright = false): Glyph | null {
  const key = upright ? -1 - code : code, old = f.made.get(key); if (old !== undefined) return old;
  let g: Glyph | null = null;
  if (f.codes.has(code) && f.above > 0) {
    const t: Pen = { x: 0, y: 0, sx: 1, sy: 1, down: true, line: null, lines: [], stack: [], n: 0, steps: 0 }; draw(f, code, t, upright && f.vertical, 0);
    const k = 1 / f.above, lines = t.lines.map(l => l.map(v => v * k)); let top = -Infinity, low = Infinity; for (const l of lines) for (let i = 1; i < l.length; i += 2) { if (l[i] > top) top = l[i]; if (l[i] < low) low = l[i]; }
    if ([t.x, t.y, ...lines.flat()].every(Number.isFinite)) g = { lines, adv: t.x * k, down: -t.y * k, top: lines.length ? top : 0, low: lines.length ? low : 0 };
  }
  f.made.set(key, g); return g;
}
