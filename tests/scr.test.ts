import { expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { Runner, optOf } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { Entity, InsertS, PolyS, SplineS, TextS } from '../src/core/entities';
import { Scr, decodeScr } from '../src/core/scr';

const FAKE = (name: string) => ({ name, aliases: [], label: name, group: '', act: () => {} });
/** Chạy hết file lệnh; act là các lệnh giao diện đã gặp. */
function go(text: string, d = new Doc()) {
  const h = new Runner(d), logs: string[] = [], acts: string[] = []; h.register(COMMANDS); h.register(['SAVE', 'OPEN', 'REGEN', 'SCRIPT'].map(FAKE)); h.log = m => logs.push(m); h.view.box = () => ({ x0: 0, y0: 0, x1: 200, y1: 100 });
  const s = new Scr(h, text, 'a.scr'); s.begin(); let why = '', loops = 0;
  for (;;) { const r = s.step(); if (r.at === 'end') break; if (r.at === 'stop') { why = r.why; break; } if (r.at === 'act') { acts.push(r.cmd.name + (r.ask ? '?' : '')); r.go(); } if (r.at === 'delay') acts.push(`delay ${r.ms}`); if (r.at === 'again' && ++loops > 2) break; }
  const open = h.active?.cmd.name; s.finish(); return { d, h, s, why, logs, acts, open, line: s.line, es: d.list() };
}
it('treats spaces and newlines as Enter, keeps spaces in text, skips comments', () => {
  const r = go('; bản vẽ thử\r\n_.LINE 0,0 10,0\r\n10,5 _close\r\n;giữa chừng\r\n_CIRCLE 5,5 2\r\nTEXT 1,2 3.5 0 Hello  big world ; not a comment\r\nTEXT J MC 0,0\r\n2.5\r\n90\r\nA B\r\n');
  expect(r.why).toBe(''); expect(r.es.map(e => e.type)).toEqual(['line', 'line', 'line', 'circle', 'text', 'text']); expect(r.es.slice(4).map(e => (e as TextS).s)).toEqual(['Hello  big world ; not a comment', 'A B']); expect((r.es[4] as Entity & TextS).h).toBe(3.5);
});
it('undoes the whole run in one step, also past the usual undo limit', () => {
  const d = new Doc(); d.add({ type: 'circle', c: { x: 0, y: 0 }, r: 1 }); const n = d.depth, r = go(Array.from({ length: 500 }, (_, i) => `CIRCLE ${i},0 1`).join('\n'), d);
  expect(r.es.length).toBe(501); expect(d.depth).toBe(n + 1); d.undo(); expect(d.list().length).toBe(1); expect(d.limit).toBe(300); d.redo(); expect(d.list().length).toBe(501);
});
it('stops at the wrong line and can go on', () => {
  const r = go('CIRCLE 0,0 1\nNOSUCH\nCIRCLE 5,0 1\n'); expect([r.line, r.s.word, r.es.length]).toEqual([2, 'NOSUCH', 1]); expect(r.why).toContain('NOSUCH'); r.s.begin(); while (r.s.step().at !== 'end'); r.s.finish(); expect(r.d.list().length).toBe(2);
  expect(go('LINE 0,0\nabc\n').line).toBe(2); expect(go('LINE 0,0 5\n').why).not.toBe(''); expect(go('(command "LINE")').why).toContain('AutoLISP'); expect(go('OPEN x.dwg').why).toContain('OPEN'); expect(go('SCRIPT b.scr').why).toContain('SCRIPT');
});
it('asks before file commands and passes delays and repeats on', () => {
  expect(go('CIRCLE 0,0 1\nSAVE\nDELAY 200\nREGEN\n').acts).toEqual(['SAVE?', 'delay 200', 'REGEN']); expect(go('DELAY x').why).not.toBe('');
  const r = go('CIRCLE 0,0 1\nRSCRIPT\n'); expect([r.es.length, r.d.depth]).toEqual([3, 1]); expect(go('LINE 0,0 1,1').open).toBe('LINE');
});
it('selects by window, crossing, point, last and previous', () => {
  const base = 'CIRCLE 0,0 1\nCIRCLE 10,0 1\nCIRCLE 20,0 1\n', left = (s: string) => go(base + s).es.map(e => (e as unknown as { c: { x: number } }).c.x);
  expect(left('ERASE W -2,-2 11.5,2 \n')).toEqual([20]); expect(left('ERASE W -2,-2 10,2 \n')).toEqual([10, 20]); expect(left('ERASE _C -2,-2 10,2 \n')).toEqual([20]); expect(left('ERASE 11,0 \n')).toEqual([0, 20]); expect(left('ERASE L \n')).toEqual([0, 10]);
  expect(left('MOVE L  0,0 5,0\nMOVE P  0,0 5,0\n')).toEqual([0, 10, 30]); expect(left('ERASE ALL \nU\n')).toEqual([0, 10, 20]); expect(left('ERASE ALL \nUNDO 1\nUNDO _BE\nERASE L \nUNDO E\n')).toEqual([0, 10]); expect(left('UNDO 99\n')).toEqual([]);
});
it('repeats the last command on an empty line, like AutoCAD', () => { expect(go('\n\nCIRCLE 0,0 1\n\n5,0 1\n').es.length).toBe(2); });
it('runs the command line forms of LAYER, INSERT, BLOCK and LINETYPE', () => {
  const r = go('FILEDIA 0\nSETVAR CMDECHO 0\n-LAYER M WALL C 1 WALL N A1,A2 LW 0.5 A* L HIDDEN A1 OFF A2 LO A1 \nCIRCLE 0,0 1\n-LAYER S 0 F WALL \nCLAYER A1\nCLAYER 0\n-LINETYPE L HIDDEN acad.lin S HIDDEN \nLINE 0,0 4,0 \nCELTYPE BYLAYER\n-COLOR RED\n-BLOCK "my door" 0,0 L \n-INSERT "my door" 5,5 2 -2 90\n');
  expect(r.why).toBe(''); const l = (n: string) => r.d.layer(n); expect([l('WALL').color, l('WALL').frozen, l('A1').lw, l('A1').ltype, l('A1').locked, l('A2').visible, r.d.current, r.d.color]).toEqual([1, true, 50, 'HIDDEN', true, false, '0', 1]);
  const i = r.es.at(-1) as Entity & InsertS; expect([i.type, i.def.name, i.sx, i.sy, i.p.x]).toEqual(['insert', 'my door', 2, -2, 5]); expect(i.rot).toBeCloseTo(Math.PI / 2); expect(r.es.length).toBe(2); expect(r.logs.filter(m => m.includes('FILEDIA')).length).toBe(1);
  expect(go('-LAYER S NOPE \n').why).toContain('NOPE'); expect(go('-LAYER F 0 \n').why).not.toBe('');
});
it('reads UTF-8, UTF-16 and ANSI', () => {
  const s = 'TEXT 0,0 1 0 Cửa đi\n', u16 = (be: boolean, bom: boolean) => { const t = (bom ? '\uFEFF' : '') + s, b = new DataView(new ArrayBuffer(t.length * 2)); [...t].forEach((c, i) => b.setUint16(i * 2, c.charCodeAt(0), !be)); return b.buffer; };
  for (const b of [new TextEncoder().encode(s).buffer, new TextEncoder().encode('\uFEFF' + s).buffer, u16(false, true), u16(true, true), u16(false, false)]) expect(decodeScr(b as ArrayBuffer).replace('\uFEFF', '')).toBe(s);
  expect(decodeScr(new Uint8Array([0x54, 0xe9, 0xd8]).buffer)).toBe('TéØ'); expect(() => decodeScr(new Uint8Array([0, 0, 1, 0, 0, 0, 2, 5]).buffer)).toThrow();
});
it('matches option words only when they spell the option', () => { const o = { C: 'Đóng', U: 'Hoàn tác' }; expect([optOf(o, '_c'), optOf(o, 'close'), optOf(o, 'CIRCLE'), optOf(o, 'constructor'), optOf(o, '')]).toEqual(['C', 'C', null, null, null]); });
/** Hình trong file lệnh, gọn lại để so. */
const kinds = (t: string) => { const r = go(t); return [r.why, r.open, ...r.es.map(e => e.type)]; };
const at = (n: number) => Math.round(n * 1000) / 1000 + 0;
it('puts a typed-radius polygon on a flat bottom edge, like AutoCAD', () => {
  for (const [c, x, y] of [['4 0,0 i 10', 7.071, -7.071], ['6 0,0 i 10', 5, -8.66], ['6 0,0 c 10', 5.774, -10], ['5 0,0 i 10', 5.878, -8.09], ['5 0,0 c 10', 7.265, -10]] as const) {
    const v = (go(`POLYGON ${c}\n`).es[0] as PolyS).v, low = Math.min(...v.map(q => q.y)), b = v.filter(q => q.y < low + 1e-6).map(q => at(q.x)).sort((a, b) => a - b); expect([b, at(low)], c).toEqual([[-x, x], y]);
  }
});
it('ends commands where AutoCAD ends them in a script', () => {
  expect(kinds('PLINE 0,0 10,0 10,10 0,10 c\nFILLET r 2\nCIRCLE 0,0 1\n')).toEqual(['', undefined, 'poly', 'circle']); expect(kinds('CHAMFER d 2 3\nCIRCLE 0,0 1\n')).toEqual(['', undefined, 'circle']); expect(go('FILLET t n r 0\n').h.mem.noTrim).toBe(true);
  expect(kinds('CIRCLE 0,0 3\nCOPY L  0,0 10,5\nPOINT 1,1\nCIRCLE 9,9 1\n')).toEqual(['', undefined, 'circle', 'circle', 'point', 'circle']); expect(kinds('CIRCLE 0,0 3\nCOPY L  m 0,0 10,5 20,5 \n').slice(2).length).toBe(3);
  expect(kinds('PLINE 0,0 10,0 10,5 \nEXPLODE L\nCIRCLE 0,0 1\n')).toEqual(['', undefined, 'line', 'line', 'circle']); const r = go('CIRCLE 0,0 3\n'); expect(r.h.scripted).toBe(false);
});
it('accepts typed selections where AutoCAD does', () => {
  const L = (t: string) => { const r = go(t); expect(r.why, t).toBe(''); return r.es.filter(e => e.type === 'line').map(e => [e.a.x, e.b.x]); };
  expect(L('LINE 0,0 10,0 \nLINE 5,-5 5,5 \nTRIM L  8,0 \n')[0]).toEqual([0, 5]); expect(L('LINE 0,0 5,0 \nLINE 10,-5 10,5 \nEXTEND L  4,0 \n')[0]).toEqual([0, 10]); expect(L('LINE 0,0 10,0 \nSTRETCH c 8,-1 12,1  0,0 5,0\n')).toEqual([[0, 15]]);
  expect(go('LINE 0,0 5,0 \nLINE 5,0 5,5 \nPEDIT L y j ALL  \n').es.map(e => e.type)).toEqual(['poly']); expect(go('LINE 0,0 5,0 \nCHPROP L  c 3 \nCIRCLE 0,0 1\nMATCHPROP 2,0 L \n').es[1].color).toBe(3);
});
it('runs -ARRAY, -HATCH, SOLID, CHANGE and MTEXT with AutoCAD prompts', () => {
  expect(go('CIRCLE 0,0 1\n-ARRAY L  r 2 3 10 15\n').es.length).toBe(6); const p = go('CIRCLE 10,0 1\n-ARRAY L  p 0,0 6 360 y\n').es as (Entity & { c: { x: number } })[]; expect(p.map(e => at(e.c.x))).toEqual([10, 5, -5, -10, -5, 5]);
  const h = go('CIRCLE 0,0 5\nCIRCLE 20,0 5\n-HATCH p s 0,0 20,0 \n').es.filter(e => e.type === 'hatch'); expect([h.length, h[0].loops.length, h[0].pattern]).toEqual([1, 2, 'SOLID']); expect(go('CIRCLE 0,0 5\n-HATCH p ansi31 2 45 s L  \n').es.find(e => e.type === 'hatch')).toMatchObject({ pattern: 'ANSI31', scale: 2 }); expect(go('-HATCH p nosuch\n').why).toContain('NOSUCH');
  expect(go('SOLID 0,0 10,0 0,10 10,10 0,20 \n').es.map(e => e.type === 'hatch' && e.loops[0].map(v => [v.x, v.y]))).toEqual([[[0, 0], [10, 0], [10, 10], [0, 10]], [[0, 10], [10, 10], [0, 20]]]);
  expect(go('LINE 0,0 10,0 \nCHANGE L  p c 1 \n').es[0].color).toBe(1); expect(go('LINE 0,0 10,0 \nCHANGE L  9,5\n').es[0]).toMatchObject({ a: { x: 0, y: 0 }, b: { x: 9, y: 5 } });
  const m = go('MTEXT 0,0 h 2 j mc 40,-10 Dong mot\nDong hai\n\nCIRCLE 0,0 1\n'); expect([m.why, m.es.length]).toEqual(['', 2]); expect(m.es[0]).toMatchObject({ p: { x: 20, y: -5 }, h: 2, ha: 1, va: 2, s: 'Dong mot\nDong hai' });
});
it('asks SPLINE for both end directions in a script', () => {
  const c = (t: string) => (go(t).es[0] as SplineS).c.map(q => [at(q.x), at(q.y)]);
  expect(c('SPLINE 0,0 5,5 10,0   \n')).toEqual([[0, 0], [1.667, 2.5], [5, 7.5], [8.333, 2.5], [10, 0]]); expect(go('SPLINE 0,0 5,5 10,0   \nCIRCLE 0,0 1\n').es.length).toBe(2);
  c('SPLINE 0,0 5,5 10,0   @0.92363,0.38331\n').forEach((q, i) => q.forEach((v, k) => expect(v).toBeCloseTo([[0, 0], [1.74, 2.986], [5.219, 8.959], [7.823, -0.904], [10, 0]][i][k], 1))); // số của AutoCAD
});
it('keeps the reference point of each kind on the circle in an unrotated polar -ARRAY', () => {
  const last = (t: string, a = '0,0') => { const r = go(`${t}\n-ARRAY L  p ${a} 4 180 n\n`); expect(r.why, t).toBe(''); return r.es.at(-1)!; };
  const near = (p: { x: number; y: number }, x: number, y: number) => expect([at(p.x), at(p.y)]).toEqual([x, y]);
  const l = last('LINE 5,0 9,0 '); if (l.type === 'line') { near(l.a, -5, 0); near(l.b, -1, 0); } else expect(l.type).toBe('line');
  near((last('RECTANG 5,0 9,2') as PolyS).v[0], -5, 0); near((last('TEXT 5,0 1 0 ABC') as TextS).p, -5, 0); near((last('ARC c 5,0 7,0 5,2') as { c: { x: number; y: number } } & Entity).c, -5, 0);
  near((last('CIRCLE 5,0 1\n-BLOCK K1 4,0 L \n-INSERT K1 5,0 1 1 0') as InsertS).p, -5, 0); near((last('LINE 5,0 9,0 ', 'b 9,0 0,0') as Entity & { b: { x: number; y: number } }).b, -9, 0);
});
it('takes L, windows, DONUT and SOLID the way AutoCAD does', () => {
  expect(go('RECTANG 5,0 9,3\n-HATCH p s 6,1 \nERASE L \n').es.map(e => e.type)).toEqual(['poly']); // L là hatch vừa tạo dù nó nằm dưới đường biên
  expect(kinds('SOLID 5,0 9,0 5,2  \nCIRCLE 0,0 1\n')).toEqual(['', undefined, 'hatch', 'circle']);
  expect((go('DONUT 1 2 7,0 \n').es[0] as PolyS).v[0].x).toBeCloseTo(6.25);
  const r = go('LINE 5,0 9,0 \nCIRCLE 7,3 1\n-ARRAY W -14,-11 31,17  p 0,0 4 180 n\n'), l = r.es.filter(e => e.type === 'line').at(-1)!; expect([at(l.a.x), at(l.a.y)]).toEqual([-5, 0]);
});
