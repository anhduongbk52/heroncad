/** Dung sai hình học (TOLERANCE): khung ký hiệu sinh từ chuỗi định dạng của AutoCAD. */
import { tr } from './lang';
import { scaleW } from './width';
import { Pt, pt } from './geom';
import { Entity, InsertS, Shape, metrics, line, poly } from './entities';
import type { BlockDef } from './blocks';
import type { Doc } from './doc';
import { mkHatch } from './hatch';
import { G, askPt, circle, isPt } from './ask';
import type { Runner } from './runner';

const L = (...n: number[]) => line(pt(n[0], n[1]), pt(n[2], n[3])), C = (x: number, y: number, r: number) => circle(pt(x, y), r), A = (x: number, y: number, r: number): Shape => ({ type: 'arc', c: pt(x, y), r, a0: 0, a1: Math.PI });
const arrow = (x: number): Shape[] => [L(x - 0.35, -0.4, x + 0.35, 0.4), mkHatch([poly([pt(x + 0.35, 0.4), pt(x + 0.02, 0.2), pt(x + 0.2, 0.04)], true).v], 'SOLID', 1, 0)];
/** Mã chữ trong font gdt của AutoCAD, hình vẽ trong ô vuông cạnh 1 quanh gốc. */
export const SYMS: { id: string; name: string; g: Shape[] }[] = [
  { id: 'j', name: tr('Vị trí'), g: [C(0, 0, 0.3), L(-0.5, 0, 0.5, 0), L(0, -0.5, 0, 0.5)] },
  { id: 'r', name: tr('Đồng tâm'), g: [C(0, 0, 0.45), C(0, 0, 0.25)] },
  { id: 'i', name: tr('Đối xứng'), g: [L(-0.5, 0, 0.5, 0), L(-0.3, 0.25, 0.3, 0.25), L(-0.3, -0.25, 0.3, -0.25)] },
  { id: 'f', name: tr('Song song', 'tol'), g: [L(-0.35, -0.45, 0.05, 0.45), L(-0.05, -0.45, 0.35, 0.45)] },
  { id: 'b', name: tr('Vuông góc', 'tol'), g: [L(-0.5, -0.4, 0.5, -0.4), L(0, -0.4, 0, 0.45)] },
  { id: 'a', name: tr('Độ nghiêng'), g: [L(-0.5, -0.35, 0.5, -0.35), L(-0.5, -0.35, 0.4, 0.35)] },
  { id: 'g', name: tr('Độ trụ'), g: [C(0, 0, 0.27), L(-0.5, -0.45, -0.15, 0.45), L(0.15, -0.45, 0.5, 0.45)] },
  { id: 'c', name: tr('Độ phẳng'), g: [poly([pt(-0.55, -0.25), pt(0.25, -0.25), pt(0.55, 0.25), pt(-0.25, 0.25)], true)] },
  { id: 'e', name: tr('Độ tròn'), g: [C(0, 0, 0.42)] },
  { id: 'u', name: tr('Độ thẳng'), g: [L(-0.5, 0, 0.5, 0)] },
  { id: 'd', name: tr('Biên dạng mặt'), g: [A(0, -0.25, 0.5), L(-0.5, -0.25, 0.5, -0.25)] },
  { id: 'k', name: tr('Biên dạng đường'), g: [A(0, -0.25, 0.5)] },
  { id: 'h', name: tr('Độ đảo'), g: arrow(0) },
  { id: 't', name: tr('Độ đảo toàn phần'), g: [...arrow(-0.2), ...arrow(0.35), L(-0.55, -0.4, 0, -0.4)] },
];
export const MATS: [string, string][] = [['', tr('Không')], ['m', tr('M: vật liệu tối đa')], ['l', tr('L: vật liệu tối thiểu')], ['s', tr('S: bất kể kích thước')]];
export interface TolCell { dia?: boolean; v: string; m: string }
/** cells: dung sai 1, dung sai 2, chuẩn 1, 2, 3. */
export interface TolRow { sym: string; cells: TolCell[] }
export const emptyRow = (): TolRow => ({ sym: '', cells: Array.from({ length: 5 }, () => ({ v: '', m: '' })) });

const gdt = (c: string) => `{\\Fgdt;${c}}`;
const blank = (r: TolRow) => !r.sym && r.cells.every(c => !c.v.trim());
export const encodeTol = (rows: TolRow[]) => rows.filter(r => !blank(r)).map(r => [r.sym && gdt(r.sym), ...r.cells.map(c => (c.v.trim() ? (c.dia ? gdt('n') : '') + c.v.trim() + (c.m && gdt(c.m)) : ''))].join('%%v')).join('^J');
export function decodeTol(s: string): TolRow[] {
  const rows = s.split(/\^J|\n/).filter(Boolean).slice(0, 2).map((l): TolRow => {
    const f = l.split('%%v'), cell = (t = ''): TolCell => {
      const cs = [...t.matchAll(/\{\\F?gdt[^;]*;(.)\}/gi)].map(m => m[1].toLowerCase());
      return { v: t.replace(/\{\\F?gdt[^;]*;.\}/gi, '').replace(/%%c/gi, 'Ø').trim(), m: cs.find(c => 'mls'.includes(c)) ?? '', ...(cs.includes('n') && { dia: true }) };
    };
    return { sym: /;(.)\}/.exec(f[0])?.[1].toLowerCase() ?? '', cells: [1, 2, 3, 4, 5].map(i => cell(f[i])) };
  });
  return rows.length ? rows : [emptyRow()];
}

/** Gốc: giữa cạnh trái của khung thứ nhất, như AutoCAD. */
export function tolDef(name: string, s: string, h: number): BlockDef {
  const ents: Entity[] = [], put = (e: Shape) => ents.push({ ...e, layer: '0', id: ents.length + 1 } as Entity);
  const text = (t: string, x: number, y: number, k: number) => put({ type: 'text', p: pt(x, y), h: k, rot: 0, s: t, ha: 1, va: 2 });
  decodeTol(s).forEach((r, i) => {
    const y = -2 * h * i;
    let x = 0;
    const box = (w: number) => { put(poly([pt(x, y - h), pt(x + w, y - h), pt(x + w, y + h), pt(x, y + h)], true)); x += w; };
    const sym = SYMS.find(q => q.id === r.sym);
    if (sym) { for (const g of sym.g) put(scale(g, h * 1.25, x + h, y)); box(2 * h); }
    for (const c of r.cells) {
      if (!c.v) continue;
      const v = (c.dia ? 'Ø' : '') + c.v, w = metrics.width(v, h, {}), pad = h * 0.5;
      text(v, x + pad + w / 2, y, h);
      if (c.m) { const o = pt(x + pad + w + h * 0.9, y); put(circle(o, h * 0.72)); text(c.m.toUpperCase(), o.x, y, h * 0.75); }
      box(Math.max(2 * h, w + 2 * pad + (c.m ? h * 1.6 : 0)));
    }
  });
  return { name, base: pt(0, 0), ents, tol: { s, h } };
}
const scale = (e: Shape, k: number, x: number, y: number): Shape => {
  const P = (p: Pt) => pt(p.x * k + x, p.y * k + y);
  switch (e.type) {
    case 'line': return { ...e, a: P(e.a), b: P(e.b) };
    case 'circle': case 'arc': return { ...e, c: P(e.c), r: e.r * k };
    case 'poly': return { ...e, v: e.v.map(v => ({ ...P(v), b: v.b, ...scaleW(v, k) })) };
    case 'hatch': return { ...e, loops: e.loops.map(l => l.map(v => ({ ...P(v), b: v.b }))) };
    default: return e;
  }
};
/** Định nghĩa cho nội dung s, dùng lại nếu bản vẽ đã có. */
export function tolBlock(d: Doc, s: string, h: number): BlockDef {
  const own = d.blocks.find(b => b.tol?.s === s && b.tol.h === h);
  if (own) return own;
  let i = 1; while (d.block(`DUNG_SAI_${i}`)) i++;
  return tolDef(`DUNG_SAI_${i}`, s, h);
}
export function* tolCmd(h: Runner, s: string, edit?: number): G<void> {
  const d = h.doc, old = edit === undefined ? undefined : d.get(edit);
  if (old?.type === 'insert' && old.def.tol) {
    const name = old.def.name, def = tolBlock(d, s, old.def.tol.h);
    if (def.name === name) return;
    if (!d.block(def.name)) d.defineBlock(def);
    d.replace(old.id, { ...old, def }); d.removeBlock(name);
    return;
  }
  const def = tolBlock(d, s, h.mem.dimH), mk = (p: Pt): InsertS => ({ type: 'insert', def, p, sx: 1, sy: 1, rot: 0 });
  const p = yield* askPt(tr('Vị trí khung dung sai'), { preview: q => [mk(q)] });
  if (isPt(p)) d.add(mk(p));
}
