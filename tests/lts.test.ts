/** Tỷ lệ kiểu nét riêng (mã 48), độ trong suốt (440) và liên kết đường bao của hatch khi mở rồi lưu. */
import { expect, it } from 'vitest';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { MORE } from '../src/core/commands2';
import { MORE8 } from '../src/core/commands8';
import { HatchS, LineS, line } from '../src/core/entities';
import { readDxf, writeDxf } from '../src/core/dxf';
import { boundOf } from '../src/core/hatch';
import { matches } from '../src/core/filter';
import { pt } from '../src/core/geom';

const run = (doc = new Doc()) => { const h = new Runner(doc), log: string[] = [], errs: string[] = []; h.register([...COMMANDS, ...MORE, ...MORE8]); h.log = (s, e) => { log.push(s); if (e) errs.push(s); }; return { h, d: doc, log, errs, go: (c: string, ...a: string[]) => { h.start(c); a.forEach(s => h.submit(s)); } }; };
const again = (d: Doc) => readDxf(writeDxf(d)).doc;

it('keeps the own linetype scale through editing, blocks and files', () => {
  const { h, d, go, errs } = run(), a = d.add(line(pt(0, 0), pt(100, 0)), { layer: '0', ltype: 'HIDDEN', lts: 2.5, tra: 33554559 });
  go('CELTSCALE', '0.5'); expect(d.lts).toBe(0.5); const b = d.add(line(pt(0, 50), pt(100, 50))); expect(d.get(b)!.lts).toBe(0.5);
  h.sel = new Set([a]); go('COPY', '0,0', '0,10', ''); expect(d.list().filter(e => e.lts === 2.5)).toHaveLength(2);
  h.sel = new Set([b]); go('CHPROP', 'S', '3', 'X'); expect(d.get(b)!.lts).toBe(3); expect(matches(d.get(b)!, { prop: 'lts', op: '=', num: 3 })).toBe(true);
  h.sel = new Set([b]); go('CHPROP', 'S', '1', 'X'); expect('lts' in d.get(b)!).toBe(false);
  d.defineBlock({ name: 'KHOI', base: pt(0, 0), ents: [{ ...d.get(a)!, id: 1 }] });
  const r = again(d), s = again(r); for (const x of [r, s]) { expect(x.lts).toBe(0.5); expect(x.list().filter(e => e.lts === 2.5 && e.tra === 33554559)).toHaveLength(2); expect(x.block('KHOI')!.ents[0]).toMatchObject({ lts: 2.5, tra: 33554559 }); } expect(errs).toEqual([]);
});
it('does not take the text box data of MTEXT for a linetype scale', () => {
  const t = (x: string) => `0\nSECTION\n2\nENTITIES\n0\nMTEXT\n5\nA1\n100\nAcDbEntity\n8\n0\n${x}100\nAcDbMText\n10\n0\n20\n0\n40\n5\n71\n1\n1\nabc\n48\n7.5\n440\n12\n0\nENDSEC\n0\nEOF\n`;
  const p = readDxf(t('')).doc.list()[0], q = readDxf(t('48\n2\n')).doc.list()[0]; expect([p.lts, p.tra, q.lts]).toEqual([undefined, undefined, 2]);
});

const box = (h: string, x: number, w: number) => `0\nLWPOLYLINE\n5\n${h}\n330\n1F\n100\nAcDbEntity\n8\n0\n100\nAcDbPolyline\n90\n4\n70\n1\n10\n${x}\n20\n0\n10\n${x + w}\n20\n0\n10\n${x + w}\n20\n${w}\n10\n${x}\n20\n${w}\n`;
const file = `0\nSECTION\n2\nENTITIES\n0\nHATCH\n5\nB0\n100\nAcDbEntity\n8\n0\n100\nAcDbHatch\n10\n0\n20\n0\n30\n0\n2\nSOLID\n70\n1\n71\n1\n91\n1\n92\n7\n72\n0\n73\n1\n93\n4\n10\n0\n20\n0\n10\n10\n20\n0\n10\n10\n20\n10\n10\n0\n20\n10\n97\n1\n330\nB1\n75\n0\n76\n1\n98\n0\n${box('B1', 0, 10)}${box('B2', 50, 5)}0\nENDSEC\n0\nEOF\n`;
const bound = (d: Doc) => { const e = d.list().find(e => e.type === 'hatch') as HatchS; return boundOf(e, i => d.get(i))?.flat().map(x => x.type) ?? null; };
it('keeps a hatch tied to its boundary and lets it follow', () => {
  const d = readDxf(file).doc; expect(bound(d)).toEqual(['poly']); const out = writeDxf(d).replace(/\r/g, '');
  const at = out.slice(out.indexOf('AcDbHatch')), h = /\n\s*97\n\s*1\n\s*330\n(\w+)\n/.exec(at)![1]; expect(at).toMatch(/\n\s*71\n\s*1\n/); expect(out).toMatch(new RegExp(`LWPOLYLINE\\n\\s*5\\n${h}\\n\\s*102\\n\\{ACAD_REACTORS`));
  expect(bound(again(again(d)))).toEqual(['poly']);
  const p = d.list().find(e => e.type === 'poly')!, was = p; d.setProps([p.id], { color: 3 }); expect(bound(d)).toEqual(['poly']);
  d.replace(p.id, { ...(was as never as LineS), v: [pt(0, 0), pt(20, 0), pt(20, 10), pt(0, 10)].map(q => ({ ...q, b: 0 })) } as never); const o = again(d); for (const x of [d, o]) { expect(bound(x)).toEqual(['poly']); expect((x.list().find(e => e.type === 'hatch') as HatchS).loops[0].map(v => v.x)).toEqual([0, 20, 20, 0]); } expect(o.list()).toHaveLength(3);
  const d2 = readDxf(file).doc; d2.remove(d2.list().find(e => e.type === 'poly')!.id); expect(bound(d2)).toBeNull(); expect(again(d2).list()).toHaveLength(2);
});
it('draws and prints dashes at the own scale', async () => {
  const { plot } = await import('../src/core/plot'); const d = new Doc(); d.add(line(pt(0, 0), pt(100, 0)), { layer: '0', ltype: 'HIDDEN' }); d.add(line(pt(0, 9), pt(100, 9)), { layer: '0', ltype: 'HIDDEN', lts: 3 });
  const p = plot(d, { paper: 'A4', landscape: true, margin: 10, window: null, scale: 1, mono: false })!, dash = [...JSON.stringify(p).matchAll(/stroke-dasharray=\\?"([\d. ,]+)/g)].map(m => parseFloat(m[1])); expect(dash).toHaveLength(2); expect(dash[1] / dash[0]).toBeCloseTo(3);
});
it('writes the picked-point flag only together with a pixel size and an inner point', () => {
  const tail = (s: string) => { const o = writeDxf(readDxf(s).doc).replace(/\r/g, ''), at = o.slice(o.indexOf('AcDbHatch')); return { flag: Number(/\n\s*92\n\s*(\d+)/.exec(at)![1]), tied: /\n\s*71\n\s*1\n/.test(at), px: /\n\s*47\n[^A-Z]*\n\s*98\n/.test(at) }; };
  expect(tail(file.replace('\n98\n0\n', '\n47\n0.0625\n98\n1\n10\n4\n20\n5\n'))).toEqual({ flag: 7, tied: true, px: true }); expect(tail(file.replace('\n92\n7\n', '\n92\n19\n'))).toEqual({ flag: 19, tied: true, px: false });
});
it('keeps the part of the drawing that was on screen', () => {
  const d = new Doc(); d.add(line(pt(0, 0), pt(1000, 0))); expect(readDxf(writeDxf(d)).doc.eye!.c).toEqual(pt(500, 0)); d.eye = { c: pt(-20.5, 40), h: 12.25, k: 1.5 }; const o = writeDxf(d); expect(readDxf(o).doc.eye).toEqual(d.eye);
  const vp = (x: string) => readDxf(o.replace(/\r/g, '').replace(/\n\s*16\n0\.0\n/, `\n${x}16\n0.0\n`)).doc.eye; expect(vp('17\n100.0\n27\n5.0\n')!.c).toEqual(pt(79.5, 45)); const e = vp('51\n30.0\n')!; expect(e.tw).toBeCloseTo(Math.PI / 6, 9); expect(e.c.x).toBeCloseTo(-20.5 * Math.cos(Math.PI / 6) + 40 * 0.5, 6); // màn hình xoay: tâm ghi theo trục màn hình
});
