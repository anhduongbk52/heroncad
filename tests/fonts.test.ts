import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { readDxf, writeDxf } from '../src/core/dxf';
import { type TextS, textBox, dimGeo, type DimS } from '../src/core/entities';
import { Doc } from '../src/core/doc';
import { tolDef } from '../src/core/tol';
import { fromData, tabDef, tabIns } from '../src/core/table';
import { fontUse, fontsIn } from '../src/core/fontuse';
import { setText } from '../src/core/glyphs';
import { METRIC } from '../src/core/dimstyle';
import { layout } from '../src/core/mtext';
import { plot, plotHtml } from '../src/core/plot';
import { glyph, isFont, parseShx } from '../src/core/shx';
import { FONTS, faceOf, fontsChanged } from '../src/core/style';
import { toUni, toVni } from '../src/core/vn';

const le = (n: number) => [n & 255, n >> 8], str = (s: string) => [...s].map(c => c.charCodeAt(0));
/** Phông tự làm: cao 6, xuống 2. Mỗi chữ là một mảng mã nét. */
const shapes = (g: Record<number, number[]>, info = [6, 2, 0, 0]) => {
  const l: [number, number[]][] = [[0, [...str('TEST'), 0, ...info]], ...Object.entries(g).map(([c, d]): [number, number[]] => [+c, [0, ...d, 0]])];
  return new Uint8Array([...str('AutoCAD-86 shapes V1.0\r\n'), 0x1a, ...le(0), ...le(300), ...le(l.length), ...l.flatMap(([c, d]) => [...le(c), ...le(d.length)]), ...l.flatMap(([, d]) => d)]);
};
const UP = 0x64, DOWN = 0x6c, step = [2, 0x20, 1]; // lên 6, xuống 6, nhấc bút sang phải 2
const I = [1, UP, 2, DOWN, 0x20], tail = [1, 0x2c, 2, 0x24, 0x20];
const GL = { 32: [2, 0x40], 73: I, 103: tail, 0xf8: [2, 8, 254, 7, 1, 0x20, 2, 8, 0, 249], 97: I, 256: I };
const add = (name: string, b = shapes(GL)) => { FONTS.shx.set(name, parseShx(b)); fontsChanged(); };
const have = FONTS.have;
afterEach(() => { FONTS.shx.clear(); FONTS.files.clear(); FONTS.swap.clear(); FONTS.embed.clear(); FONTS.have = have; fontsChanged(); });
const dxf = (font: string, raw: string, more = '', style = '') => `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nSTYLE\n70\n1\n0\nSTYLE\n2\nS\n70\n0\n40\n0\n41\n1\n50\n0\n71\n0\n42\n1\n3\n${font}\n4\n\n${style}0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nMTEXT\n8\n0\n10\n0\n20\n0\n40\n6\n71\n1\n7\nS\n${more}1\n${raw}\n0\nENDSEC\n0\nEOF\n`;
const open = (...a: Parameters<typeof dxf>) => { const doc = readDxf(dxf(...a)).doc; return { doc, t: doc.list()[0] as TextS & { id: number } }; };

it('reads strokes, advance and overshoot from an SHX font', () => {
  const f = parseShx(shapes(GL)); expect(isFont(f)).toBe(true); expect([f.kind, f.above, f.below]).toEqual(['shapes', 6, 2]);
  expect(glyph(f, 73)).toMatchObject({ lines: [[0, 0, 0, 1]], adv: 2 / 6, top: 1 }); expect(glyph(f, 103)!.low).toBeCloseTo(-2 / 6); expect(glyph(f, 65)).toBeNull();
});
it('draws arcs, bulges, subshapes and scaling', () => {
  const f = parseShx(shapes({ 1: [1, 10, 6, 0x20 | 0], 2: [1, 12, 12, 0, 127], 3: [7, 73, 7, 73], 4: [3, 2, 7, 73, 4, 2], 73: I }));
  expect(glyph(f, 3)!.lines).toHaveLength(2); expect(glyph(f, 4)!.adv).toBeCloseTo(1 / 6);
  const semi = glyph(f, 2)!; expect(semi.adv).toBeCloseTo(2); expect(Math.max(-semi.low, semi.top)).toBeGreaterThan(0.95); // nửa đường tròn
  const ring = glyph(f, 1)!.lines[0]; expect(ring[0]).toBeCloseTo(ring.at(-2)!); expect(ring[1]).toBeCloseTo(ring.at(-1)!);
});
it('survives damaged and hostile font files', () => {
  const loop = parseShx(shapes({ 1: [7, 1, 7, 1], 2: Array(400).fill(7).map((x, i) => (i % 2 ? 1 : x)) })); expect(() => glyph(loop, 2)).not.toThrow();
  const good = shapes(GL); let seed = 7; const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < 1500; i++) { const b = good.slice(0, rnd(4) ? good.length : 26 + rnd(good.length - 26)); for (let k = 0; k < 4; k++) b[25 + rnd(b.length - 25)] = rnd(256); let f; try { f = parseShx(b); } catch { continue; } for (const c of [...f.codes.keys()].slice(0, 20)) { const g = glyph(f, c); if (g) expect(g.lines.flat().length).toBeLessThan(200000); } }
  expect(() => parseShx(new Uint8Array(100))).toThrow();
});
it('converts VNI and TCVN3 text to Unicode', () => {
  expect(toUni('Ñöôøng taâm, soá löôïng', 'vni')).toBe('Đường tâm, số lượng'); expect(toUni('Ø50 x 20', 'vni')).toBe('Ø50 x 20');
  expect([...'ệẤđ'].map(toVni)).toEqual(['eä', 'AÁ', 'ñ']); expect(toUni('§­êng tiÕng', 'tcvn')).toBe('Đường tiếng'); expect(toUni('®iÖn', 'tcvnH')).toBe('ĐIỆN');
});
it('measures with the SHX font once it is available and keeps the font name on save', () => {
  const lost = open('my_vni.shx', 'Soá'); expect(faceOf(lost.t).lost).toBe('my_vni.shx'); expect(setText('Soá', lost.t).bits[0].s).toBe('Số'); expect(fontUse(lost.doc)[0]).toMatchObject({ name: 'my_vni.shx', n: 1, by: 'Arial', lost: true });
  add('my_vni.shx'); lost.doc.refit(); expect(faceOf(lost.t).lost).toBeUndefined(); expect(setText('II', lost.t)).toMatchObject({ w: 4 / 6, pen: true }); expect(fontUse(lost.doc)[0].lost).toBe(false);
  expect(setText('aø', lost.t).w).toBeCloseTo(2 / 6); // dấu vẽ lùi về chữ trước
  expect(setText('à', lost.t).bits).toHaveLength(2); // chữ Unicode ghép từ chữ và dấu của phông VNI
  const back = writeDxf(lost.doc); expect(back).toContain('my_vni.shx'); expect(back).toContain('So\\U+00E1');
});
it('uses the chosen substitute without touching the file', () => {
  add('other.shx'); FONTS.swap.set('gone.shx', 'other.shx'); fontsChanged(); const { doc, t } = open('gone.shx', 'II');
  expect(faceOf(t)).toMatchObject({ family: 'other.shx', lost: 'gone.shx' }); expect(setText('II', t).pen).toBe(true); const out = writeDxf(doc); expect(out).toContain('gone.shx'); expect(out).not.toContain('other.shx');
  FONTS.swap.clear(); FONTS.swap.set('*.shx', 'other.shx'); fontsChanged(); expect(faceOf(t).shx).toBeDefined();
});
it('finds the fonts a drawing names before building it', () => {
  const s = dxf('C:\\\\x\\\\romans', '{\\Fkanji,big1|c0;A\\fTCVN 7284|b1|i0;B}', '', '1001\nACAD\n1000\nVNI-Helve\n1071\n34\n');
  expect(fontsIn(s)).toEqual({ files: ['romans.shx', 'kanji.shx', 'big1.shx'], families: ['VNI-Helve', 'TCVN 7284'] });
});
it('wraps words at the frame width by their ink, and never inside a word', () => {
  add('t.shx'); const w = (raw: string, width: number) => layout(open('t.shx', raw, `41\n${width}\n`).t).map(l => l.runs.map(r => r.s).join('').trim());
  expect(w('III II II', 14)).toEqual(['III II', 'II']); expect(w('IIIIIIIIIIIII I', 5)).toEqual(['IIIIIIIIIIIII', 'I']); expect(w('II II', 0)).toEqual(['II II']);
  expect(w('II II', 10)).toEqual(['II II']); expect(w('II II', 9.9)).toEqual(['II', 'II']); // II II dài 12, nhưng nét cuối ở 10
  expect(w('I{\\C1;I II}', 7)).toEqual(['II', 'II']);
});
it('keeps the frame width of an edited MTEXT on save', () => {
  add('t.shx'); const { doc, t } = open('t.shx', 'II II', '41\n9\n'); doc.replace(t.id, { ...t, s: 'I II I' }); expect(layout(doc.get(t.id) as TextS)).toHaveLength(2);
  const b = readDxf(writeDxf(doc)).doc.list()[0] as TextS; expect([b.s, b.rich!.w]).toEqual(['I II I', 9]);
});
it('spaces lines at 5/3 of the height, more for tall accents, and anchors by the ink', () => {
  add('t.shx', shapes({ ...GL, 65: [1, 0x84, 2, 0x8c, 0x20] })); const y = (raw: string, more = '') => layout(open('t.shx', raw, more).t).map(l => l.y);
  expect(y('I\\PI')).toEqual([6, 16]); const [a, b] = y('A\\PA'); expect(a).toBeCloseTo(8); expect(b).toBeCloseTo(20); expect(y('A\\PA', '73\n2\n')[1] - y('A\\PA', '73\n2\n')[0]).toBeCloseTo(10);
  const t = open('t.shx', 'Ig').t; expect(textBox({ ...t, va: 1 }).y0).toBeCloseTo(0); expect(textBox({ ...t, va: 1 }).y1).toBeCloseTo(8); // chữ g xuống dưới đường chân 2
});
it('plots strokes with the pen of the object and embeds added TrueType fonts once', () => {
  add('t.shx'); FONTS.embed.set('extra', ["@font-face{font-family:'Extra';src:url(data:font/ttf;base64,AA==)}"]);
  const o = { paper: 'A4', landscape: true, margin: 10, window: null, scale: null, mono: false } as never, svg = plot(open('t.shx', 'II').doc, o)!.svg; expect(svg).toMatch(/<path d="M[^"]+" stroke="[^"]+" fill="none" stroke-width="0\.25"/); expect(svg).not.toContain('<text'); expect(svg).not.toContain('@font-face');
  const p = plot(open('t.shx', '{\\fExtra|b0|i0;AB}').doc, o)!; expect(p.svg).toContain('@font-face'); expect(plotHtml([p, p], 'x').match(/@font-face/g)).toHaveLength(1);
});
it('reads TrueType family names in the main process', async () => {
  const { readNames } = createRequire(import.meta.url)('../electron/fonts.cjs'), dir = mkdtempSync(join(tmpdir(), 'heron-font-'));
  try {
    const n = 'Thử', raw = Buffer.from(n, 'utf16le').swap16(), name = Buffer.alloc(18 + raw.length); [0, 1, 18, 3, 1, 0x409, 1, raw.length, 0].forEach((v, i) => name.writeUInt16BE(v, i * 2)); raw.copy(name, 18); const head = Buffer.alloc(54); head.writeUInt16BE(1, 44);
    const b = Buffer.alloc(44); b.writeUInt32BE(0x10000, 0); b.writeUInt16BE(2, 4); [['head', 44, 54], ['name', 98, name.length]].forEach(([t, at, l], i) => { b.write(t as string, 12 + i * 16, 'latin1'); b.writeUInt32BE(at as number, 20 + i * 16); b.writeUInt32BE(l as number, 24 + i * 16); });
    const f = join(dir, 'a.ttf'); writeFileSync(f, Buffer.concat([b, head, name])); expect(await readNames(f)).toEqual({ families: [n], bold: true, italic: false });
    writeFileSync(f, Buffer.concat([b, head]).fill(255, 12)); expect(await readNames(f)).toBeNull();
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 120000); // lần đầu trên máy sạch, require('electron') tải cả Electron về

it('căn lề phông nét theo mép nét như AutoCAD', () => {
  add('le.shx', shapes({ 32: [2, 0x40], 72: [2, 0x10, 1, UP, 2, DOWN, 0x30] })); // trống trước 1, sau 3, rộng 4
  const st = { name: 'S', font: 'le.shx', wf: 1, ob: 0 } as NonNullable<TextS['st']>, T = (ha: 0 | 1 | 2, o = {}): TextS => ({ type: 'text', p: { x: 0, y: 0 }, h: 6, rot: 0, s: 'HH', ha, va: 0, st, ...o });
  const at = (t: TextS, i = 0) => { const l = layout(t)[i], z = l.runs[l.runs.length - 1], k = setText(z.s, z.look), a = setText(l.runs[0].s, l.runs[0].look); return [l.x + l.runs[0].x + a.lead * l.runs[0].h, l.x + z.x + (k.w - k.trail) * z.h].map(v => Math.round(v * 1e6) / 1e6 + 0); };
  expect([at(T(0)), at(T(1)), at(T(2))]).toEqual([[1, 5], [-2, 2], [-4, 0]]); expect([at(T(0, { mt: true })), at(T(2, { mt: true }))]).toEqual([[0, 4], [-4, 0]]);
  expect(textBox(T(0, { va: 1 })).y1).toBe(8); // căn đáy chừa phần đuôi chữ của phông
  const a = open('le.shx', 'HH\\PHH').t; expect([at(a), at(a, 1)]).toEqual([[0, 4], [0, 4]]);
  const b = open('le.shx', '{\\H2x;H}H\\PHH').t, [p, q] = layout(b); expect(at(b)[0]).toBe(2); expect(at(b, 1)[0]).toBe(0); expect(q.y - p.y).toBeCloseTo((6 * 4 + 12) / 3, 6); // dòng nhiều kiểu chữ; giãn dòng tính cả dòng cao ở trên
});

it('đặt chữ phông nét của kích thước và bảng như AutoCAD', () => {
  add('dt.shx'); const st = { name: 'S', font: 'dt.shx', wf: 1, ob: 0 } as NonNullable<TextS['st']>;
  // Dòng dưới to hơn dòng trên: cách nhau cỡ dưới cộng 2/3 cỡ trên
  const [p, q] = layout(open('dt.shx', 'I\\P{\\H2x;I}').t); expect(q.y - p.y).toBeCloseTo(12 + 4, 6);
  // Dung sai hai dòng không đẩy số chính lên khi căn đáy
  const dimAt = (o: object) => dimGeo({ type: 'dim', kind: 'linear', p1: { x: 0, y: 0 }, p2: { x: 200, y: 0 }, p3: { x: 100, y: 30 }, rot: 0, h: 6, st, ds: { ...METRIC, txt: 6 }, ov: { tad: 1, tih: 0, toh: 0, tolj: 0, tfac: 0.7, ...o } } as never as DimS);
  const plain = dimAt({}), tol = dimAt({ tol: 1, tp: 0.2, tm: 0.1 }); expect(tol.more).toHaveLength(2); expect(tol.text.p.y).toBeCloseTo(plain.text.p.y, 6);
  // Kiểu Standard dùng phông nét: cột đo bằng chính phông đó
  const data = { title: '', h: 6, cols: [{ w: null, al: 0 as const }], rows: [['IIIIIIIIII']] }; expect(fromData(data, { ...st, name: 'Standard' }).cols[0]).not.toBeCloseTo(fromData(data).cols[0], 1);
  // Chữ có đuôi nằm giữa ô theo cả phần đuôi
  const cell = (s: string) => tabDef(fromData({ ...data, rows: [[s]] }, st)).ents.find(e => e.type === 'text') as TextS, base = (t: TextS) => textBox(t).y1 - layout(t)[0].y; expect(base(cell('Ig'))).toBeGreaterThan(base(cell('II')) + 0.5);
});

it('xếp cặp dung sai, giới hạn và khung dung sai hình học như AutoCAD', () => {
  add('dt.shx'); const st = { name: 'S', font: 'dt.shx', wf: 1, ob: 0, big: '', h: 0, gen: 0, bits: 0 } as NonNullable<TextS['st']>;
  const at = (o: object, x = 200) => dimGeo({ type: 'dim', kind: 'linear', p1: { x: 0, y: 0 }, p2: { x, y: 0 }, p3: { x: 0, y: 30 }, rot: 0, h: 6, st, ds: { ...METRIC, txt: 6 }, ov: { tad: 1, tih: 0, toh: 0, gap: 1, asz: 3, tfac: 0.5, tp: 0.2, tm: 0.1, ...o } } as never as DimS);
  const foot = (t: TextS) => t.p.y + textBox(t).y1 - layout(t)[0].y;
  const low = at({ tol: 1, tolj: 0 }); expect(foot(low.more[1])).toBeCloseTo(31, 6); expect(foot(low.text)).toBeCloseTo(31, 6); expect(low.more[0].p.y - low.more[1].p.y).toBeCloseTo(4, 6);
  const top = at({ tol: 1, tolj: 2 }); expect(foot(top.more[0]) + 3).toBeCloseTo(foot(top.text) + 6, 6);
  const lim = at({ lim: 1, tolj: 0 }); expect(lim.more).toHaveLength(1); expect(foot(lim.text)).toBeCloseTo(31, 6); expect(lim.more[0].p.x).toBeCloseTo(lim.text.p.x, 6);
  // Khung hình học đo theo đúng phông của kiểu kích thước
  const t = tolDef('D', '{\\Fgdt;j}%%v{\\Fgdt;n}II%%v%%vI%%v%%v', 4, st), xs = t.ents.flatMap(e => (e.type === 'poly' && e.closed && e.v.length === 4 ? [e.v[0].x] : [])); expect(xs.slice(0, 2)).toEqual([0, 10]); expect(t.ents.filter(e => e.type === 'text').every(e => (e as TextS).st === st)).toBe(true);
  // Chữ trong ô bảng đọc lại từ file vẫn căn như lúc vẽ
  const d = new Doc(); d.styles = [...d.styles, st]; const tab = tabIns(fromData({ title: '', h: 6, cols: [{ w: 40, al: 0 }], rows: [['Ig']] }, st), { x: 0, y: 0 }); d.add(tab);
  const back = readDxf(writeDxf(d)).doc.list()[0] as never as typeof tab, txt = (x: typeof tab) => x.def.ents.find(e => e.type === 'text') as TextS; expect(foot(txt(back))).toBeCloseTo(foot(txt(tab)), 6);
});
