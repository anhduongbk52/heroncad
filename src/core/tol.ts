/** Dung sai hình học (TOLERANCE): khung ký hiệu sinh từ chuỗi định dạng của AutoCAD. */
import { tr } from './lang';
import { scaleW } from './width';
import { Pt, pt } from './geom';
import { Entity, InsertS, Shape, TextS, line, poly, styled, textBox } from './entities';
import { layout } from './mtext';
import type { TextStyle } from './style';
import type { BlockDef } from './blocks';
import type { Doc } from './doc';
import { G, askPt, circle, isPt } from './ask';
import type { Runner } from './runner';

const L = (...n: number[]) => line(pt(n[0], n[1]), pt(n[2], n[3])), C = (x: number, y: number, r: number) => circle(pt(x, y), r), A = (x: number, y: number, r: number): Shape => ({ type: 'arc', c: pt(x, y), r, a0: 0, a1: Math.PI });
const arrow = (x: number): Shape[] => [L(x - 0.5, -0.5, x + 0.123, 0.118), poly([pt(x + 0.123, 0.118), pt(x - 0.025, 0.26), pt(x + 0.5, 0.495), pt(x + 0.265, -0.022)], true)];
/** Mã chữ trong font gdt của AutoCAD, hình vẽ quanh gốc, cao 1. */
export const SYMS: { id: string; name: string; g: Shape[]; /** Bề ngang nét, nếu khác 1. */ w?: number }[] = [
  { id: 'j', name: tr('Vị trí'), g: [C(0, 0, 1 / 3), L(-0.5, 0, 0.5, 0), L(0, -0.5, 0, 0.5)] },
  { id: 'r', name: tr('Đồng tâm'), g: [C(0, 0, 0.5), C(0, 0, 1 / 3)] },
  { id: 'i', name: tr('Đối xứng'), g: [L(-0.5, 0, 0.5, 0), L(-0.2, 0.333, 0.2, 0.333), L(-0.2, -0.333, 0.2, -0.333)] },
  { id: 'f', name: tr('Song song', 'tol'), g: [L(-0.483, -0.5, 0.088, 0.5), L(-0.088, -0.5, 0.483, 0.5)], w: 0.967 },
  { id: 'b', name: tr('Vuông góc', 'tol'), g: [L(-0.667, -0.5, 0.667, -0.5), L(0, -0.5, 0, 0.5)], w: 1.333 },
  { id: 'a', name: tr('Độ nghiêng'), g: [L(-0.5, -0.343, 0.5, -0.343), L(-0.5, -0.343, 0.5, 0.23)] },
  { id: 'g', name: tr('Độ trụ'), g: [C(0, 0, 1 / 3), L(-0.667, -0.5, -0.095, 0.5), L(0.095, -0.5, 0.667, 0.5)], w: 1.333 },
  { id: 'c', name: tr('Độ phẳng'), g: [poly([pt(-0.691, -0.333), pt(0.31, -0.333), pt(0.691, 0.333), pt(-0.31, 0.333)], true)], w: 1.372 },
  { id: 'e', name: tr('Độ tròn'), g: [C(0, 0, 0.5)] },
  { id: 'u', name: tr('Độ thẳng'), g: [L(-0.667, 0, 0.667, 0)], w: 1.333 },
  { id: 'd', name: tr('Biên dạng mặt'), g: [A(0, -1 / 3, 2 / 3), L(-0.667, -0.333, 0.667, -0.333)], w: 1.333 },
  { id: 'k', name: tr('Biên dạng đường'), g: [A(0, -1 / 3, 2 / 3)], w: 1.333 },
  { id: 'h', name: tr('Độ đảo'), g: arrow(0) },
  { id: 't', name: tr('Độ đảo toàn phần'), g: [...arrow(-0.367), ...arrow(0.367), L(-0.867, -0.5, -0.133, -0.5)], w: 1.717 },
];
export const MATS: [string, string][] = [['', tr('Không')], ['m', tr('M: vật liệu tối đa')], ['l', tr('L: vật liệu tối thiểu')], ['s', tr('S: bất kể kích thước')]];
export interface TolCell { dia?: boolean; v: string; m: string }
/** cells: dung sai 1, dung sai 2, chuẩn 1, 2, 3. */
export interface TolRow { sym: string; cells: TolCell[] }
export const emptyRow = (): TolRow => ({ sym: '', cells: Array.from({ length: 5 }, () => ({ v: '', m: '' })) });

const gdt = (c: string) => `{\\Fgdt;${c}}`;
const blank = (r: TolRow) => !r.sym && r.cells.every(c => !c.v.trim());
export const encodeTol = (rows: TolRow[]) => rows.filter(r => !blank(r)).map(r => [r.sym && gdt(r.sym), ...r.cells.map(c => (c.v.trim() ? (c.dia ? gdt('n') : '') + c.v.trim() + (c.m && gdt(c.m)) : ''))].join('%%v')).join('\n');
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
export function tolDef(name: string, s: string, h: number, st?: TextStyle): BlockDef {
  const ents: Entity[] = [], put = (e: Shape) => ents.push({ ...e, layer: '0', id: ents.length + 1 } as Entity);
  const mk = (t: string, x: number, y: number, k: number, ha: 0 | 1 = 1): TextS => ({ type: 'text', mt: true, p: pt(x, y), h: k, rot: 0, s: t, ha, va: 2, ...styled(st) }), pad = h * 0.5;
  decodeTol(s).forEach((r, i) => {
    const y = -2 * h * i;
    let x = 0;
    const box = (w: number) => { put(poly([pt(x, y - h), pt(x + w, y - h), pt(x + w, y + h), pt(x, y + h)], true)); x += w; };
    const sym = SYMS.find(q => q.id === r.sym);
    if (sym) { const w = 1.5 * h * (sym.w ?? 1); for (const g of sym.g) put(scale(g, h * 1.5, x + w / 2 + pad, y)); box(w + 2 * pad); }
    for (const c of r.cells) {
      if (!c.v) continue;
      // Dấu đường kính là ký hiệu của phông gdt, to hơn chữ
      const d = c.dia ? h * 1.225 : 0, t = mk(c.v, 0, 0, h, 0), b = textBox(t), l = x + pad; let w = d + b.x1 - b.x0;
      if (d) put(circle(pt(l + h / 2, y), h / 2)), put(L(l + h * 0.08, y - h * 0.76, l + h * 0.92, y + h * 0.76));
      put(mk(c.v, l + d, y, h, 0));
      if (c.m) { // ký hiệu của phông gdt, đứng ngay sau bề rộng đầy đủ của chữ
        const q = layout(t)[0], z = q.runs[q.runs.length - 1], r = h * 0.746, o = pt(l + d + q.x + z.x + z.w + h * 0.1 + r, y), P = (...v: [number, number][]) => put(poly(v.map(([a, b]) => pt(o.x + a * h, o.y + b * h)), false)); put(circle(o, r));
        if (c.m === 'm') P([-0.3, -0.4], [-0.3, 0.4], [0, -0.4], [0.3, 0.4], [0.3, -0.4]); else if (c.m === 'l') P([-0.26, 0.4], [-0.26, -0.4], [0.195, -0.4]); else put(mk(c.m.toUpperCase(), o.x, y, h * 0.8));
        w = o.x + r - l;
      }
      box(w + 2 * pad);
    }
  });
  return { name, base: pt(0, 0), ents, tol: { s, h, ...(st && { st }) } };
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
export function tolBlock(d: Doc, s: string, h: number, st?: TextStyle): BlockDef {
  const own = d.blocks.find(b => b.tol?.s === s && b.tol.h === h && b.tol.st?.name === st?.name);
  if (own) return own;
  let i = 1; while (d.block(`DUNG_SAI_${i}`)) i++;
  return tolDef(`DUNG_SAI_${i}`, s, h, st);
}
export function* tolCmd(h: Runner, s: string, edit?: number): G<void> {
  const d = h.doc, old = edit === undefined ? undefined : d.get(edit);
  if (old?.type === 'insert' && old.def.tol) {
    const name = old.def.name, def = tolBlock(d, s, old.def.tol.h, old.def.tol.st);
    if (def.name === name) return;
    if (!d.block(def.name)) d.defineBlock(def);
    d.replace(old.id, { ...old, def }); d.removeBlock(name);
    return;
  }
  const def = tolBlock(d, s, h.dimH, d.dimProps('linear').st), mk = (p: Pt): InsertS => ({ type: 'insert', def, p, sx: 1, sy: 1, rot: h.ucs.a });
  const p = yield* askPt(tr('Vị trí khung dung sai'), { preview: q => [mk(q)] });
  if (isPt(p)) d.add(mk(p));
}
