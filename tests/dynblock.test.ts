import { describe, expect, it } from 'vitest';
import { type Pt, pt } from '../src/core/geom';
import { type Entity, type InsertS, type Shape, bbox, line } from '../src/core/entities';
import { type BlockDef, nameOf } from '../src/core/blocks';
import type { Keep, Raw } from '../src/core/dynkeep';
import type { Pair } from '../src/core/dynnode';
import { dragDyn, dynOf, gripsOf, place, setDyn, whyDyn } from '../src/core/dyneval';
import { bring, openBlock, pack, saveBlock, unpack } from '../src/core/clip';
import { mkBond } from '../src/core/bond';
import { explode } from '../src/core/ops';
import { Doc } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { COMMANDS, GRIP, gripCmd } from '../src/core/commands';
import { Runner } from '../src/core/runner';
import { CORE } from '../src/core/mcp';

// Khối động tự dựng, theo cách viết bằng mã DXF
const circle = (c: Pt, r: number): Shape => ({ type: 'circle', c, r });
type Cell = [number, string | number];
interface Node { id: number; t: string; name: string; c: Cell[]; from?: number[] }
const P = (k: number, p: Pt): Cell[] => [[k, p.x], [k + 10, p.y], [k + 20, 0]], sub = (n: string): Cell => [100, 'AcDb' + n], hx = (i: number) => (0xa00 + i).toString(16).toUpperCase();
const SET0: Cell[] = [[307, ''], [96, 0], [141, 0], [142, 0], [143, 0], [175, 0]];
const two = (a: Pt, b: Pt, g: number[], end = g[1] ? [[1, g[1]]] : []): Cell[] => [sub('Block2PtParameter'), ...P(1010, a), ...P(1011, b), [170, 4], ...[g[0] ?? 0, g[1] ?? 0, 0, 0].map((x): Cell => [91, x]), ...(g[0] ? [[171, 1], [92, g[0]], [301, 'UpdatedX'], [172, 1], [93, g[0]], [302, 'UpdatedY']] as Cell[] : [[171, 0], [172, 0]] as Cell[]), ...(end.length ? [[173, 1], [94, g[1]], [303, 'UpdatedX'], [174, 1], [95, g[1]], [304, 'UpdatedY']] as Cell[] : [[173, 0], [174, 0]] as Cell[]), [177, 0]];
const one = (p: Pt, g: number): Cell[] => [sub('Block1PtParameter'), ...P(1010, p), [93, g], ...(g ? [[170, 1], [91, g], [301, 'UpdatedX'], [171, 1], [92, g], [302, 'UpdatedY']] as Cell[] : [[170, 0], [171, 0]] as Cell[])], par = (chain = 0): Cell[] => [sub('BlockParameter'), [280, 1], [281, chain]];
const act = (ents: number[], p = pt(0, 0)): Cell[] => [sub('BlockAction'), [70, 0], [71, ents.length], ...ents.map((e): Cell => [330, hx(e)]), ...P(1010, p)];
/** Điểm nắm kèm hai nút đọc tọa độ của nó. */
const grip = (id: number, cls: string, p: Pt, of: number, what: string, more: Cell[] = []): Node[] => [{ id, t: cls + 'GRIP', name: 'Grip', c: [sub('BlockGrip'), [91, id + 1], [92, id + 2], ...P(1010, p), [280, 0], [93, 0], ...more] }, ...['X', 'Y'].map((a, i): Node => ({ id: id + 1 + i, t: 'GRIPLOCATIONCOMPONENT', name: '', from: [of], c: [sub('BlockGripExpr'), [91, of], [300, what + a]] }))];
/** ents[i] có handle hx(i); nút thứ i có handle hx(500 + i). */
function dynDef(name: string, shapes: Shape[], nodes: Node[], hidden: number[] = []): BlockDef {
  const D = (0x900 + name.length * 16 + name.charCodeAt(0)).toString(16).toUpperCase(), X = '8' + D, G = '7' + D, h = (i: number) => hx(500 + i), at = new Map(nodes.map((n, i) => [n.id, i])), edges = nodes.flatMap((n, i) => (n.from ?? []).map(f => [at.get(f)!, i])), io = (i: number) => { const a = edges.flatMap((e, k) => (e[1] === i ? [k] : [])), b = edges.flatMap((e, k) => (e[0] === i ? [k] : [])); return [a[0] ?? -1, a.at(-1) ?? -1, b[0] ?? -1, b.at(-1) ?? -1]; };
  const next = (k: number, end: 0 | 1, step: number) => { for (let j = k + step; j >= 0 && j < edges.length; j += step) if (edges[j][end] === edges[k][end]) return j; return -1; }, top = Math.max(...nodes.map(n => n.id));
  const graph: Cell[] = [[5, G], [102, '{ACAD_REACTORS'], [330, X], [102, '}'], [330, X], sub('EvalGraph'), [96, top], [97, top], ...nodes.flatMap((n, i): Cell[] => [[91, i], [93, 32], [95, n.id], [360, h(i)], ...io(i).map((x): Cell => [92, x])]), ...edges.flatMap(([a, b], k): Cell[] => [[92, k], [93, 0], [94, 1], [91, a], [91, b], [92, next(k, 1, -1)], [92, next(k, 1, 1)], [92, next(k, 0, -1)], [92, next(k, 0, 1)], [92, -1]])];
  const S = (c: Cell[]): Pair[] => c.map(([k, v]) => [k, typeof v === 'number' && ((k >= 10 && k < 60) || (k >= 140 && k < 150) || k >= 1010) && Number.isInteger(v) ? v + '.0' : String(v)]), k = (dxf: string) => ({ k: { dxf, cpp: 'AcDb' + dxf, app: 'ObjectDBX Classes', fl: '1153', ent: '0' } });
  const CPP: Record<string, string> = { LOOKUPPARAMETER: 'LookupParameter' }, camel = (t: string) => CPP[t] ?? t.toLowerCase().replace(/^(xy|[a-z])/, s => s.toUpperCase()).replace(/(parameter|action|grip|component|location)/g, s => s[0].toUpperCase() + s.slice(1));
  const raws: Raw[] = [{ t: 'ACAD_EVALUATION_GRAPH', c: S(graph), k: { dxf: 'ACAD_EVALUATION_GRAPH', cpp: 'AcDbEvalGraph', app: 'ObjectDBX Classes', fl: '1153', ent: '0' } }, ...nodes.map((n, i): Raw => ({ t: 'BLOCK' + n.t, c: S([[5, h(i)], [330, G], sub('EvalExpr'), [90, n.id], [98, 33], [99, 427], ...(n.name ? [sub('BlockElement'), [300, n.name], [98, 33], [99, 427], [1071, 0]] as Cell[] : []), ...n.c]), ...k('BLOCK' + n.t), ...{ k: { dxf: 'BLOCK' + n.t, cpp: 'AcDbBlock' + camel(n.t), app: 'ObjectDBX Classes', fl: '1153', ent: '0' } } }))];
  const dyn: Keep = { h: D, x: X, roots: [['ACAD_ENHANCEDBLOCK', G]], raws }; return { name, base: pt(0, 0), dyn, ents: shapes.map((s, i) => ({ ...s, id: i + 1, layer: '0', tie: { d: D, h: hx(i), i: i + 1 }, ...(hidden.includes(i) && { inv: true }) }) as Entity) };
}
const box = (x: number, y: number, w: number, h: number): Shape => ({ type: 'poly', closed: true, v: [pt(x, y), pt(x + w, y), pt(x + w, y + h), pt(x, y + h)].map(p => ({ ...p, b: 0 })) });
const linear = (id: number, label: string, a: Pt, b: Pt, g: number, set = SET0, chain = 0): Node[] => [{ id, t: 'LINEARPARAMETER', name: label, from: [g], c: [...par(chain), ...two(a, b, [0, g]), sub('BlockLinearParameter'), [305, label], [306, ''], [140, 0], ...set] }, ...grip(g, 'LINEAR', b, id, 'UpdatedEnd', [sub('BlockLinearGrip'), [140, 1], [141, 0], [142, 0]])];
const stretch = (id: number, of: number, ents: number[], idx: [number, number[]][], nodes: [number, number[]][] = []): Node => ({ id, t: 'STRETCHACTION', name: 'Stretch', from: [of], c: [...act(ents), sub('BlockStretchAction'), [92, of], [301, 'EndXDelta'], [93, of], [302, 'EndYDelta'], [72, 2], [1011, 90], [1021, -10], [1011, 110], [1021, 60], [73, idx.length], ...idx.flatMap(([e, l]): Cell[] => [[331, hx(e)], [74, l.length], ...l.map((x): Cell => [94, x])]), [75, nodes.length], ...nodes.flatMap(([n, l]): Cell[] => [[95, n], [76, l.length], ...l.map((x): Cell => [94, x])]), [140, 1], [141, 0], [280, 0]] });
const flip = (id: number, a: Pt, b: Pt, g: number, ents: number[]): Node[] => [{ id, t: 'FLIPPARAMETER', name: 'Flip', from: [g], c: [...par(), ...two(a, b, [g]), sub('BlockFlipParameter'), [305, 'Side'], [306, ''], [307, 'Left'], [308, 'Right'], ...P(1012, pt(0, 0)), [309, 'Flip'], [96, g]] }, ...grip(g, 'FLIP', a, id, 'UpdatedBase', [sub('BlockFlipGrip'), [140, 0], [141, 1], [142, 0], [93, g + 1]]), { id: id + 100, t: 'FLIPACTION', name: 'FlipAct', from: [id], c: [...act(ents), sub('BlockFlipAction'), [92, id], [93, id], [94, id], [95, id], [301, 'Flip'], [302, 'UpdatedFlip'], [303, 'UpdatedBase'], [304, 'UpdatedEnd']] }];
const vis = (id: number, g: number, all: number[], states: [string, number[]][]): Node[] => [{ id, t: 'VISIBILITYPARAMETER', name: 'Visibility', from: [g], c: [...par(), ...one(pt(0, -20), g), sub('BlockVisibilityParameter'), [281, 1], [301, 'View'], [302, ''], [91, 0], [93, all.length], ...all.map((e): Cell => [331, hx(e)]), [92, states.length], ...states.flatMap(([n, l]): Cell[] => [[303, n], [94, l.length], ...l.map((e): Cell => [332, hx(e)]), [95, 0]])] }, ...grip(g, 'VISIBILITY', pt(0, -20), id, 'Updated', [sub('BlockVisibilityGrip')])];

// Như thói quen khi làm khối động: phần chọn của phép lật gồm cả tham số chiều rộng, điểm nắm và hành động kéo giãn của nó
/** Cửa: khung kéo dài được (bước 10, từ 50 đến 200), lật quanh trục đứng, hai cách hiện. */
const DOOR = () => dynDef('DOOR', [box(0, 0, 100, 50), line(pt(0, 0), pt(100, 50)), circle(pt(20, 25), 5)], [
  ...linear(1, 'Width', pt(0, 0), pt(100, 0), 10, [[307, ''], [96, 7], [141, 50], [142, 200], [143, 10], [175, 0]]), stretch(2, 1, [0, 1], [[0, [1, 2]], [1, [1]]]), ...flip(3, pt(0, 0), pt(0, 50), 20, [0, 1, 2, 500, 501, 504]), ...vis(4, 30, [1, 2], [['Plain', []], ['Full', [1, 2]]])]);
const setup = (def: BlockDef, at = pt(500, 100), more: Partial<InsertS> = {}) => { const d = new Doc(); d.defineBlock(def); const id = d.add({ type: 'insert', def: d.block(def.name)!, p: at, sx: 1, sy: 1, rot: 0, ...more } as Shape); return { d, id, get: (i = id) => d.get(i) as Entity & InsertS }; };
const val = (e: InsertS, l: string) => dynOf(e)!.props.find(p => p.label === l)!, put = (d: Doc, id: number, l: string, v: string | number) => { const e = d.get(id) as Entity & InsertS, p = val(e, l), n = setDyn(e, p.id, p.key, v); expect(n, `${l}=${v}`).toBeTruthy(); place(d, id, n!); };
const size = (e: Shape) => { const b = bbox(e as Entity)!; return [b.x0, b.y0, b.x1, b.y1].map(v => +v.toFixed(6)); };

describe('khối động', () => {
  it('đọc tham số viết bằng mã DXF', () => {
    const { get } = setup(DOOR()); expect(whyDyn(get().def)).toBe(''); expect(dynOf(get())!.props.map(p => [p.label, p.v])).toEqual([['Width', 100], ['Side', 'Left'], ['View', 'Full']]);
    expect(dynOf(get())!.grips.map(g => [g.kind, g.p.x, g.p.y])).toEqual([['move', 600, 100], ['flip', 500, 100], ['list', 500, 80]]);
  });
  it('kéo giãn, lật, đổi cách hiện chỉ đổi đúng lần chèn đó', () => {
    const { d, id, get } = setup(DOOR()), other = d.add({ type: 'insert', def: d.block('DOOR')!, p: pt(0, 0), sx: 1, sy: 1, rot: 0 });
    put(d, id, 'Width', 150); expect(size(get())).toEqual([500, 100, 650, 150]); expect(size(get(other))).toEqual([0, 0, 100, 50]); expect(nameOf(get().def)).toBe('DOOR');
    put(d, id, 'Side', 'Right'); expect(size(get())).toEqual([350, 100, 500, 150]); expect(val(get(), 'Width').v).toBe(150);
    put(d, id, 'Width', 80); expect(size(get())).toEqual([420, 100, 500, 150]);
    put(d, id, 'View', 'Plain'); expect(get().def.ents.map(e => !!e.inv)).toEqual([false, true, true]); expect(d.blocks.filter(b => b.of)).toHaveLength(1); expect(d.blockCount('DOOR')).toBe(2);
    d.undo(); expect(get().def.ents.some(e => e.inv)).toBe(false); expect(val(get(), 'Width').v).toBe(80);
  });
  it('giá trị theo bước và giới hạn; giá trị sai bị từ chối', () => {
    const { d, id, get } = setup(DOOR()); put(d, id, 'Width', 143); expect(val(get(), 'Width').v).toBe(140); put(d, id, 'Width', 999); expect(val(get(), 'Width').v).toBe(200); put(d, id, 'Width', 1); expect(val(get(), 'Width').v).toBe(50);
    const p = val(get(), 'View'); expect(setDyn(get(), p.id, p.key, 'không có')).toBeNull(); expect(setDyn(get(), 1, 'd', 'abc')).toBeNull();
  });
  it('kéo điểm nắm ở lần chèn đã xoay và phóng to', () => {
    const { d, id, get } = setup(DOOR(), pt(0, 0), { sx: 2, sy: 2, rot: Math.PI / 2 }), g = dynOf(get())!.grips[0]; expect([g.p.x, g.p.y].map(v => +v.toFixed(6))).toEqual([0, 200]); place(d, id, dragDyn(get(), g.id, pt(37, 301))!); expect(val(get(), 'Width').v).toBe(150); expect(size(get())).toEqual([-100, 0, 0, 300]); expect(gripsOf(get())).toHaveLength(4);
  });
  it('xoay, dời điểm, mảng, tra bảng', () => {
    const rot = dynDef('ROT', [line(pt(0, 0), pt(10, 0)), line(pt(0, 0), pt(0, 3))], [{ id: 1, t: 'ROTATIONPARAMETER', name: 'Rot', from: [10], c: [...par(), ...two(pt(0, 0), pt(10, 0), [0, 10]), sub('BlockRotationParameter'), ...P(1011, pt(10, 0)), [305, 'Angle'], [306, ''], [140, 0], ...SET0] }, ...grip(10, 'ROTATION', pt(10, 0), 1, 'UpdatedEnd', [sub('BlockRotationGrip')]), { id: 2, t: 'ROTATEACTION', name: 'R', from: [1], c: [...act([0]), sub('BlockActionWithBasePt'), ...P(1011, pt(0, 0)), [92, 1], [301, 'UpdatedBaseX'], [93, 1], [302, 'UpdatedBaseY'], [280, 1], ...P(1012, pt(0, 0)), sub('BlockRotationAction'), [94, 1], [303, 'AngleDelta']] }]);
    const a = setup(rot, pt(0, 0)); put(a.d, a.id, 'Angle', Math.PI / 2); expect(size(a.get().def.ents[0])).toEqual([0, 0, 0, 10]); expect(size(a.get().def.ents[1])).toEqual([0, 0, 0, 3]);
    const mv = dynDef('MOVES', [circle(pt(5, 5), 1), circle(pt(0, 0), 1)], [{ id: 1, t: 'POINTPARAMETER', name: 'Pt', from: [10], c: [...par(), ...one(pt(5, 5), 10), sub('BlockPointParameter'), [303, 'Pos'], [304, ''], ...P(1011, pt(6, 6))] }, ...grip(10, 'XY', pt(5, 5), 1, 'Updated', [sub('BlockXYGrip')]), { id: 2, t: 'MOVEACTION', name: 'M', from: [1], c: [...act([0]), sub('BlockMoveAction'), [92, 1], [301, 'XDelta'], [93, 1], [302, 'YDelta'], [140, 1], [141, 0], [280, 0]] }]);
    const b = setup(mv, pt(100, 0)); place(b.d, b.id, dragDyn(b.get(), 10, pt(120, 30))!); expect(size(b.get().def.ents[0])).toEqual([19, 29, 21, 31]); expect(size(b.get().def.ents[1])).toEqual([-1, -1, 1, 1]);
    const ar = dynDef('ARRAY', [circle(pt(0, 0), 1), line(pt(0, -5), pt(10, -5))], [...linear(1, 'Run', pt(0, 0), pt(10, 0), 10), { id: 2, t: 'ARRAYACTION', name: 'A', from: [1], c: [...act([0]), sub('BlockArrayAction'), [92, 1], [93, 1], [94, 1], [95, 1], [301, 'Base'], [302, 'End'], [303, 'UpdatedBase'], [304, 'UpdatedEnd'], [140, 5], [141, 10]] }]);
    const c = setup(ar, pt(0, 0)); put(c.d, c.id, 'Run', 45); expect(c.get().def.ents.filter(e => e.type === 'circle').map(e => (e as unknown as { c: Pt }).c.x)).toEqual([0, 10, 20, 30]); put(c.d, c.id, 'Run', 10); expect(c.get().def.ents.filter(e => e.type === 'circle')).toHaveLength(1);
    const lk = dynDef('LOOK', [box(0, 0, 100, 50)], [...linear(1, 'Width', pt(0, 0), pt(100, 0), 10), stretch(2, 1, [0], [[0, [1, 2]]]), { id: 3, t: 'LOOKUPPARAMETER', name: 'Look', from: [30, 4], c: [...par(), ...one(pt(0, -9), 30), sub('BlockLookUpParameter'), [94, 4], [303, 'Size'], [304, '']] }, ...grip(30, 'LOOKUP', pt(0, -9), 3, 'Updated', [sub('BlockLookupGrip')]), { id: 4, t: 'LOOKUPACTION', name: 'L', from: [1], c: [...act([]), sub('BlockLookupAction'), [92, 2], [93, 2], [301, ''], [302, '100'], [302, 'Small'], [302, '180'], [302, 'Large'], [303, ''], [94, 1], [95, 40], [96, 1], [282, 0], [305, ''], [281, 0], [304, 'UpdatedDistance'], [303, ''], [94, 3], [95, 1], [96, 0], [282, 1], [305, 'Custom'], [281, 1], [304, 'lookupString'], [280, 1]] }]);
    const e = setup(lk, pt(0, 0)); expect(val(e.get(), 'Size').v).toBe('Small'); put(e.d, e.id, 'Size', 'Large'); expect(size(e.get())).toEqual([0, 0, 180, 50]); put(e.d, e.id, 'Width', 120); expect(val(e.get(), 'Size').v).toBe('Custom');
  });
  it('ghi DXF rồi đọc lại vẫn là khối động, sửa tiếp được', () => {
    const { d, id } = setup(DOOR()); d.add({ type: 'insert', def: d.block('DOOR')!, p: pt(0, 0), sx: 1, sy: 1, rot: 0 }); put(d, id, 'Width', 150); put(d, id, 'Side', 'Right'); put(d, id, 'View', 'Plain');
    const t = writeDxf(d);
    const hs = [...t.matchAll(/^ *5\r?\n([0-9A-F]+)\r?$/gm)].map(m => m[1]); expect(hs.length).toBeGreaterThan(20);
    const r = readDxf(t).doc, es = r.list().filter(e => e.type === 'insert') as (Entity & InsertS)[], x = es.find(e => e.def.of)!; expect(es).toHaveLength(2); expect(nameOf(x.def)).toBe('DOOR'); expect(dynOf(x)!.props.map(p => p.v)).toEqual([150, 'Right', 'Plain']); expect(size(x)).toEqual([350, 100, 500, 150]);
    put(r, x.id, 'Width', 100); put(r, x.id, 'Side', 'Left'); put(r, x.id, 'View', 'Full'); const y = r.get(x.id) as Entity & InsertS; expect(size(y)).toEqual([500, 100, 600, 150]); expect(y.def.ents.some(e => e.inv)).toBe(false);
  });
  it('chép sang bản vẽ khác, đổi tên, xóa', () => {
    const { d, id, get } = setup(DOOR()); put(d, id, 'Width', 150); d.begin(); d.renameBlock('DOOR', 'GATE'); d.commit(); expect(nameOf(get().def)).toBe('GATE');
    const t = new Doc(); t.defineBlock(DOOR()); const n = t.add(get() as Shape); expect(nameOf((t.get(n) as Entity & InsertS).def)).toBe('GATE'); put(t, n, 'Width', 60); expect(size(t.get(n)!)).toEqual([500, 100, 560, 150]); expect(size(get())).toEqual([500, 100, 650, 150]);
    const r = readDxf(writeDxf(t)).doc.list()[0] as Entity & InsertS; expect(val(r, 'Width').v).toBe(60);
    expect(d.removeBlock('GATE')).toBeTruthy(); d.remove([id]); expect(d.removeBlock('GATE')).toBeNull(); expect(d.blocks).toHaveLength(0);
  });
  it('sửa khối gốc: các lần chèn giữ giá trị, đối tượng chép thêm không trùng dấu', () => {
    const { d, id, get } = setup(DOOR()); put(d, id, 'Width', 150); put(d, id, 'Side', 'Right');
    const t = openBlock(d, d.block('DOOR')!), c = t.list().find(e => e.type === 'circle')!; t.add({ ...c, c: pt(40, 25) } as Shape); t.remove([t.list().find(e => e.type === 'line')!.id]); expect(saveBlock(d, t, 'DOOR')).toBeNull();
    expect(val(get(), 'Width').v).toBe(150); expect(get().def.ents.map(e => e.type)).toEqual(['poly', 'circle', 'circle']); expect(get().def.ents.map(e => size(e))).toEqual([[-150, 0, 0, 50], [-25, 20, -15, 30], [35, 20, 45, 30]]); const hs = d.block('DOOR')!.ents.map(e => e.tie!.h); expect(new Set(hs).size).toBe(3); expect(d.blocks.filter(b => b.of)).toHaveLength(1);
    const r = readDxf(writeDxf(d)).doc.list()[0] as Entity & InsertS; expect(val(r, 'Width').v).toBe(150);
  });
  it('khối nằm trong khối khác cũng được dựng lại khi sửa khối gốc', () => {
    const { d, id, get } = setup(DOOR(), pt(0, 0)); put(d, id, 'Width', 150); d.defineBlock({ name: 'ROOM', base: pt(0, 0), ents: [{ ...get(), id: 1 } as Entity] }); const r = d.add({ type: 'insert', def: d.block('ROOM')!, p: pt(0, 0), sx: 1, sy: 1, rot: 0 }); d.remove([id]);
    const t = openBlock(d, d.block('DOOR')!); t.add(box(0, 0, 10, 70), { layer: '0' }); saveBlock(d, t, 'DOOR'); expect(size(d.get(r)!)).toEqual([0, 0, 150, 70]);
  });
  it('RESETBLOCK trả về ban đầu; phá khối ra hình đang thấy', () => {
    const { d, id, get } = setup(DOOR()); put(d, id, 'Width', 150); const h = new Runner(d); h.register(COMMANDS); h.sel = new Set([id]); h.start('RESETBLOCK'); expect(get().def.name).toBe('DOOR'); expect(get().rep).toBeUndefined(); expect(d.blocks).toHaveLength(1);
    put(d, id, 'Width', 150); h.sel = new Set([id]); h.start('EXPLODE'); expect(d.list().some(e => e.tie)).toBe(false); expect(Math.max(...d.list().map(e => size(e)[2]))).toBe(650);
  });
  it('AI đọc và đổi được tham số động', () => {
    const { d, id, get } = setup(DOOR()), call = (n: string, a: object) => CORE[n].run({ doc: d } as never, a as never) as { entities: Record<string, unknown>[] };
    expect(call('heroncad_query', { ids: [id] }).entities[0]).toMatchObject({ block: 'DOOR', dynamic: { Width: 100, Side: 'Left', View: 'Full' }, choices: { View: ['Plain', 'Full'] } });
    call('heroncad_update', { changes: [{ id, dynamic: { width: 150, View: 'Plain' } }] }); expect(size(get())).toEqual([500, 100, 650, 150]); call('heroncad_update', { changes: [{ id, at: [0, 0] }] }); expect(size(get())).toEqual([0, 0, 150, 50]); expect(val(get(), 'Width').v).toBe(150);
    expect(() => call('heroncad_update', { changes: [{ id, dynamic: { View: 'X' } }] })).toThrow(/Plain/); expect(() => call('heroncad_update', { changes: [{ id, dynamic: { Cao: 1 } }] })).toThrow(/Cao/);
  });
  it('PURGE giữ khối gốc của lần chèn đã đổi hình, dọn khối động không dùng', () => {
    const { d, id } = setup(DOOR()); put(d, id, 'Width', 150); d.defineBlock({ ...dynDef('SPARE', [circle(pt(0, 0), 1)], linear(1, 'L', pt(0, 0), pt(9, 0), 10)) }); const h = new Runner(d); h.register(COMMANDS); h.start('PURGE'); expect(d.blocks.map(b => b.name).sort()).toEqual(['*U1', 'DOOR']);
    d.remove([id]); h.start('PURGE'); expect(d.blocks).toHaveLength(0);
  });
  it('chép dán qua cửa sổ khác vẫn đổi được', () => {
    const { d, id, get } = setup(DOOR()); put(d, id, 'Width', 150); const t = new Doc(), [e] = bring(t, unpack(pack(d, [get()], pt(0, 0), 'k'))!.clip), n = t.add(e as Shape), x = () => t.get(n) as Entity & InsertS;
    expect(nameOf(x().def)).toBe('DOOR'); expect(val(x(), 'Width').v).toBe(150); put(t, n, 'Width', 70); expect(size(x())).toEqual([500, 100, 570, 150]); expect(val(readDxf(writeDxf(t)).doc.list()[0] as Entity & InsertS, 'Width').v).toBe(70);
  });
  it('điểm nắm trong lệnh: lật ngay, chọn trong danh sách, kéo tới điểm', () => {
    const { d, id, get } = setup(DOOR()), h = new Runner(d), grip = (k: string) => { const i = gripsOf(get()).findIndex(g => g.dyn?.kind === k); h.exec(GRIP, gripCmd(h, get(), i)); };
    grip('flip'); expect(val(get(), 'Side').v).toBe('Right'); grip('list'); h.submit('1'); expect(val(get(), 'View').v).toBe('Plain'); grip('move'); h.point(pt(380, 100)); expect(val(get(), 'Width').v).toBe(120); expect(h.active).toBeNull(); h.undo(); expect(val(get(), 'Width').v).toBe(100);
  });
  it('loại tham số chưa tính được: giữ hình và nói rõ', () => {
    const b = DOOR(), k = b.dyn!, def = { ...b, dyn: { ...k, raws: [...k.raws, { t: 'BLOCKUSERPARAMETER', c: [[5, 'FFF'], [330, k.roots[0][1]], [100, 'AcDbEvalExpr'], [90, '99']] as Pair[] }] } }, { get } = setup(def); expect(dynOf(get())).toBeNull(); expect(whyDyn(def)).toContain('DOOR'); expect(gripsOf(get())).toHaveLength(1);
  });
  it('xóa lần chèn đã sửa thì vẫn lưu được, kể cả khối có kích thước', () => {
    const { d, id } = setup(DOOR()), def = d.block('DOOR')!; d.defineBlock({ ...def, ents: [...def.ents, { type: 'dim', kind: 'linear', p1: pt(0, 0), p2: pt(100, 0), p3: pt(50, -10), rot: 0, ...d.dimProps('linear'), layer: '0', id: 99, tie: { d: def.dyn!.h, h: 'AFF', i: 99 } } as unknown as Entity] });
    put(d, id, 'Width', 150); d.remove([id]); const t = writeDxf(d); expect(t).toMatch(/\$ACADVER\r?\n *1\r?\nAC1032/); const r = readDxf(t).doc; expect(whyDyn(r.block('DOOR')!)).toBe(''); expect(r.blocks.filter(b => b.of)).toHaveLength(0);
  });
  it('tên trạng thái có dấu giữ nguyên qua DXF, kể cả viết bằng mã \\U+', () => {
    const { d, id } = setup(dynDef('CUA', [box(0, 0, 100, 50), circle(pt(20, 25), 5)], vis(4, 30, [1], [['Mở 90º', [1]], ['Đóng', []]]))); put(d, id, 'View', 'Đóng'); const t = writeDxf(d); expect(t).toContain('Mở 90º');
    for (const x of [t, t.replaceAll('Mở 90º', 'M\\U+1EDF 90\\U+00BA').replaceAll('Đóng', '\\U+0110óng')]) { const e = readDxf(x).doc.list()[0] as Entity & InsertS; expect(val(e, 'View')).toMatchObject({ v: 'Đóng', opts: ['Mở 90º', 'Đóng'] }); }
  });
  it('EXPLODE bỏ nét đang ẩn của khối động', () => {
    const { d, id, get } = setup(DOOR()); put(d, id, 'View', 'Plain'); expect(explode(get())!.map(e => e.type)).toEqual(['poly']);
  });
  it('gạch mặt cắt đi theo đường bao khi kéo giãn', () => {
    const v = (box(0, 0, 100, 50) as { v: { x: number; y: number; b: number }[] }).v, def = dynDef('HATCH', [box(0, 0, 100, 50), { type: 'hatch', pattern: 'SOLID', scale: 1, ang: 0, loops: [v] } as unknown as Shape], [...linear(1, 'Width', pt(0, 0), pt(100, 0), 10), stretch(2, 1, [0], [[0, [1, 2]]])]);
    const h = def.ents[1] as Entity & { loops: typeof v[] }; def.ents[1] = { ...h, bond: mkBond(h.loops, [{ v, of: [def.ents[0]] }]) } as Entity; const { d, id, get } = setup(def); put(d, id, 'Width', 160); expect(get().def.ents.map(e => size(e))).toEqual([[0, 0, 160, 50], [0, 0, 160, 50]]); put(d, id, 'Width', 70); expect(size(get().def.ents[1])).toEqual([0, 0, 70, 50]);
  });
  it('lật không đổi giá trị góc; góc nhập sau khi lật quay ngược lại; tham số nối chuỗi chạy theo', () => {
    const rotp = (ents: number[]): Node[] => [{ id: 1, t: 'ROTATIONPARAMETER', name: 'Rot', from: [10], c: [...par(), ...two(pt(0, 0), pt(10, 0), [0, 10]), sub('BlockRotationParameter'), ...P(1011, pt(10, 0)), [305, 'Angle'], [306, ''], [140, 0], ...SET0] }, ...grip(10, 'ROTATION', pt(10, 0), 1, 'UpdatedEnd', [sub('BlockRotationGrip')]), { id: 2, t: 'ROTATEACTION', name: 'R', from: [1], c: [...act(ents), sub('BlockActionWithBasePt'), ...P(1011, pt(0, 0)), [92, 1], [301, 'UpdatedBaseX'], [93, 1], [302, 'UpdatedBaseY'], [280, 1], ...P(1012, pt(0, 0)), sub('BlockRotationAction'), [94, 1], [303, 'AngleDelta']] }];
    const a = setup(dynDef('ARROW', [line(pt(0, 0), pt(10, 0))], [...rotp([0]), ...flip(3, pt(0, 0), pt(0, 50), 20, [0, 500])]), pt(0, 0)); put(a.d, a.id, 'Angle', Math.PI / 2); put(a.d, a.id, 'Side', 'Right'); expect(val(a.get(), 'Angle').v).toBeCloseTo(Math.PI / 2, 9); put(a.d, a.id, 'Angle', Math.PI / 6); expect(val(a.get(), 'Angle').v).toBeCloseTo(Math.PI / 6, 9); expect(size(a.get().def.ents[0])).toEqual([-8.660254, 0, 0, 5]);
    // Đường thẳng quay mang theo điểm có phép nối chuỗi, điểm đó lại dời hình tròn
    const c = setup(dynDef('CHAIN', [line(pt(0, 0), pt(10, 0)), circle(pt(10, 0), 1)], [...rotp([0, 505]), { id: 5, t: 'POINTPARAMETER', name: 'Pt', from: [50], c: [...par(1), ...one(pt(10, 0), 50), sub('BlockPointParameter'), [303, 'Tip'], [304, ''], ...P(1011, pt(12, 2))] }, { id: 6, t: 'MOVEACTION', name: 'M', from: [5], c: [...act([1]), sub('BlockMoveAction'), [92, 5], [301, 'XDelta'], [93, 5], [302, 'YDelta'], [140, 1], [141, 0], [280, 0]] }, ...grip(50, 'XY', pt(10, 0), 5, 'Updated', [sub('BlockXYGrip')])]), pt(0, 0));
    put(c.d, c.id, 'Angle', Math.PI / 2); expect(size(c.get().def.ents[1])).toEqual([-1, 9, 1, 11]);
  });
  it('bảng tra không cho tra ngược thì chỉ đọc; bản chép của mảng mang dấu của AutoCAD', () => {
    const lk = (rev: 0 | 1) => dynDef('LOOK', [box(0, 0, 100, 50)], [...linear(1, 'Width', pt(0, 0), pt(100, 0), 10), stretch(2, 1, [0], [[0, [1, 2]]]), { id: 3, t: 'LOOKUPPARAMETER', name: 'Look', from: [30, 4], c: [...par(), ...one(pt(0, -9), 30), sub('BlockLookUpParameter'), [94, 4], [303, 'Size'], [304, '']] }, ...grip(30, 'LOOKUP', pt(0, -9), 3, 'Updated', [sub('BlockLookupGrip')]), { id: 4, t: 'LOOKUPACTION', name: 'L', from: [1], c: [...act([]), sub('BlockLookupAction'), [92, 2], [93, 2], [301, ''], [302, '100'], [302, 'Small'], [302, '180'], [302, 'Large'], [303, ''], [94, 1], [95, 40], [96, 1], [282, 0], [305, ''], [281, 0], [304, 'UpdatedDistance'], [303, ''], [94, 3], [95, 1], [96, 0], [282, 1], [305, 'Custom'], [281, rev], [304, 'lookupString'], [280, 1]] }]);
    const { d, id, get } = setup(lk(0)), p = val(get(), 'Size'); expect(p).toMatchObject({ v: 'Small', ro: true }); expect(p.opts).toBeUndefined(); expect(setDyn(get(), p.id, p.key, 'Large')).toBeNull(); expect(dynOf(get())!.grips.map(g => g.kind)).toEqual(['move']); put(d, id, 'Width', 180); expect(val(get(), 'Size').v).toBe('Large');
    const ar = setup(dynDef('ARR', [circle(pt(0, 0), 1)], [...linear(1, 'Run', pt(0, 0), pt(10, 0), 10), { id: 2, t: 'ARRAYACTION', name: 'A', from: [1], c: [...act([0]), sub('BlockArrayAction'), [92, 1], [93, 1], [94, 1], [95, 1], [301, 'Base'], [302, 'End'], [303, 'UpdatedBase'], [304, 'UpdatedEnd'], [140, 5], [141, 10]] }]));
    put(ar.d, ar.id, 'Run', 30); const t = writeDxf(ar.d); expect(t.match(/1001\r?\nAcDbBlockArrayActionTag/g)).toHaveLength(2); const r = readDxf(t).doc, e = r.list()[0] as Entity & InsertS; expect(e.def.ents.map(x => !!x.tie!.arr)).toEqual([false, true, true]); put(r, e.id, 'Run', 10); expect((r.get(e.id) as Entity & InsertS).def.ents).toHaveLength(1);
  });
});

// Khối có ràng buộc: mạng ràng buộc của khối và hai phụ thuộc bám vào hai cạnh của cùng một polyline, viết dạng proxy như AutoCAD
const withNet = (def: BlockDef, n: string): BlockDef => {
  const k = (dxf: string, cpp: string) => ({ dxf, cpp, app: 'ObjectDBX Classes', fl: '1025', ent: '0' }), px = (h: string, own: string, bits: number, hex: string, refs: [number, string][], kl: ReturnType<typeof k>): Raw => ({ t: 'ACAD_PROXY_OBJECT', k: kl, c: ([[5, h], [330, own], [100, 'AcDbProxyObject'], [90, '499'], [91, '500'], [71, '33'], [97, '175'], [70, '0'], [161, String(bits)], [310, hex], ...refs, [94, '0']] as Pair[]) });
  const dep = k('ACDBASSOCGEOMDEPENDENCY', 'AcDbAssocGeomDependency'), e = hx(0), [box, net, d1, d2] = ['1', '2', '3', '4'].map(x => n + x), dyn = def.dyn!;
  const raws: Raw[] = [...dyn.raws, { t: 'DICTIONARY', c: [[5, box], [330, dyn.x], [100, 'AcDbDictionary'], [281, '1'], [3, 'ACAD_ASSOCNETWORK'], [360, net]] }, px(net, box, 58, '40A61EAAA44083', [[330, 'FFF1'], [360, '0'], [360, d1], [360, d2]], k('ACDBASSOCNETWORK', 'AcDbAssocNetwork')), px(d1, net, 98, '40AF3C363FFFC83520721E8800', [[330, e], [330, d2], [330, '0'], [360, '0']], dep), px(d2, net, 98, '40AF3C363FFFC82D20721C8780', [[330, e], [330, '0'], [330, d1], [360, '0']], dep)];
  return { ...def, dyn: { ...dyn, roots: [...dyn.roots, ['ACAD_ASSOCNETWORK', box]], raws, br: [[70, '4'], [280, '1'], [281, '0']] }, ents: def.ents.map((x, i) => (i || x.type !== 'poly' ? x : { ...x, v: x.v.map((q, j) => ({ ...q, id: 13 + j })), tie: { ...x.tie!, re: [d2, d1] } })) };
};
interface Rc { t: string; c: [number, string][] }
const recsOf = (t: string) => { const l = t.split(/\r?\n/), out: Rc[] = []; for (let i = 0; i + 1 < l.length; i += 2) { const c = +l[i], v = l[i + 1].trim(); if (!c) out.push({ t: v, c: [] }); else out[out.length - 1].c.push([c, v]); } return out; };
const got = (r: Rc, c: number) => r.c.filter(p => p[0] === c).map(p => p[1]), after = (r: Rc, c: number) => r.c.slice(r.c.map(p => p[0]).lastIndexOf(310)).filter(p => p[0] === c).map(p => p[1]);
const assoc = (t: string) => { const R = recsOf(t), cls = R.filter(r => r.t === 'CLASS').map(r => got(r, 1)[0]), of = (n: string) => R.filter(r => r.t === 'ACAD_PROXY_OBJECT' && cls[+got(r, 91)[0] - 500] === n); return { R, nets: of('ACDBASSOCNETWORK'), deps: of('ACDBASSOCGEOMDEPENDENCY') }; };

describe('khối động có ràng buộc và lật', () => {
  it('giữ số hiệu đỉnh (mã 91), thứ tự liên kết và mạng ràng buộc của bản vẽ', () => {
    const { d } = setup(withNet(DOOR(), 'C')), t = writeDxf(readDxf(writeDxf(d)).doc), { R, nets, deps } = assoc(t);
    const pl = R.find(r => r.t === 'LWPOLYLINE' && got(r, 91).length)!; expect(got(pl, 91)).toEqual(['13', '14', '15', '16']); expect(got(pl, 43)).toEqual(['0.0']);
    // Polyline trỏ tới các phụ thuộc theo đúng thứ tự cũ, mắt đầu chuỗi đứng trước
    const [d1, d2] = deps.map(r => got(r, 5)[0]), i = pl.c.findIndex(p => p[1] === '{ACAD_REACTORS'); expect(pl.c.slice(i + 1, i + 3)).toEqual([[330, d2], [330, d1]]); expect(deps.map(r => after(r, 330).slice(0, 3))).toEqual([[got(pl, 5)[0], d2, '0'], [got(pl, 5)[0], '0', d1]]);
    // Mạng chung nằm trong từ điển gốc và là chủ của mạng trong khối
    expect(nets).toHaveLength(2); const root = nets.find(r => after(r, 330)[0] === '0')!, kid = nets.find(r => r !== root)!, h = (r: Rc) => got(r, 5)[0]; expect(after(root, 330)).toEqual(['0', h(kid)]); expect(after(kid, 330)).toEqual([h(root)]);
    const nod = R[R.findIndex(r => r.t === 'SECTION' && got(r, 2)[0] === 'OBJECTS') + 1], j = nod.c.findIndex(p => p[1] === 'ACAD_ASSOCNETWORK'); expect(R.find(r => r.t === 'DICTIONARY' && h(r) === nod.c[j + 1][1])!.c.at(-1)).toEqual([350, h(root)]);
    const br = R.find(r => r.t === 'BLOCK_RECORD' && got(r, 2)[0] === 'DOOR')!; expect([70, 280, 281].map(c => got(br, c)[0])).toEqual(['4', '1', '0']);
  });
  it('mắt chuỗi của biến thể không được giữ thì chuỗi nối thẳng qua nó', () => {
    const { d } = setup(withNet(DOOR(), 'C')), t = writeDxf(d), { deps } = assoc(t), [d1, d2] = deps.map(r => got(r, 5)[0]), obj = after(deps[0], 330)[0], cls = got(deps[0], 91)[0], L = (...x: (string | number)[]) => x.join('\r\n') + '\r\n';
    // Chèn thêm phụ thuộc FFE1 của một biến thể vào giữa hai mắt
    const more = t.replace(L('', 330, obj, 330, d2, 330, 0), L('', 330, obj, 330, 'FFE1', 330, 0)).replace(L('', 330, obj, 330, 0, 330, d1), L('', 330, obj, 330, 0, 330, 'FFE1')).replace(/0\r\nENDSEC\r\n0\r\nEOF/, L(0, 'ACAD_PROXY_OBJECT', 5, 'FFE1', 330, 'FFE0', 100, 'AcDbProxyObject', 90, 499, 91, cls, 70, 0, 161, 8, 310, '40', 330, obj, 330, d2, 330, d1, 360, 0, 94, 0) + '0\r\nENDSEC\r\n0\r\nEOF'); expect(more.split('FFE1')).toHaveLength(4);
    const now = assoc(writeDxf(readDxf(more).doc)).deps, [a, b] = now.map(r => got(r, 5)[0]); expect(now.map(r => after(r, 330).slice(1, 3))).toEqual([[b, '0'], ['0', a]]);
  });
  it('khối ràng buộc từ hai file trùng số hiệu mạng: khối sau được số mới', () => {
    const d = setup(withNet(DOOR(), 'C')).d; d.defineBlock({ ...withNet(dynDef('GATES', [box(0, 0, 10, 5)], linear(1, 'W', pt(0, 0), pt(10, 0), 10)), 'E'), name: 'GATES' }); d.add({ type: 'insert', def: d.block('GATES')!, p: pt(0, 0), sx: 1, sy: 1, rot: 0 });
    const { nets } = assoc(writeDxf(d)), hex = nets.map(r => got(r, 310).join('')); expect(nets).toHaveLength(3); expect(hex).toContain('40A61EAAA44083'); expect(hex).toContain('40A622AAA44083');
    // Mạng chung: số lớn nhất đã dùng là 0x88, có hai mạng con
    expect(hex).toContain('40AAAAA6210220');
  });
  it('mạng ràng buộc riêng của biến thể được giữ; mất chỗ bám hoặc biến thể bị xóa thì bỏ gọn', () => {
    const make = (lost = false) => {
      const { d, id } = setup(withNet(DOOR(), 'C')); put(d, id, 'Width', 150); const r = readDxf(writeDxf(d)).doc, b = r.blocks.find(x => x.of)!, home = b.of!.dyn!, h = (o: Raw) => o.c.find(p => p[0] === 5)![1], par = h(home.raws.find(o => o.t === 'BLOCKLINEARPARAMETER')!), src = withNet(DOOR(), 'E').dyn!, e = b.ents[0].tie!;
      // d1 bám vào cạnh của biến thể, d2 bám vào tham số của khối gốc
      const raws = src.raws.slice(-4).map((o): Raw => ({ ...o, c: o.c.map((p): Pair => (p[1] === src.x ? [p[0], 'EE'] : p[1] !== hx(0) || p[0] !== 330 ? p : [330, h(o) === 'E3' ? (lost ? 'FFFF' : e.h) : par])) }));
      r.defineBlock({ ...b, net: { h: e.d, x: 'EE', to: home.h, roots: [['ACAD_ASSOCNETWORK', 'E1']], raws } }); return r;
    };
    const r = make(), one = assoc(writeDxf(r)); expect([one.nets.length, one.deps.length]).toEqual([3, 4]);
    // Đọc rồi ghi lần nữa vẫn đủ, mọi liên kết trỏ tới đối tượng có thật
    const two = assoc(writeDxf(readDxf(writeDxf(r)).doc)), all = new Set(two.R.map(x => got(x, 5)[0])); expect([two.nets.length, two.deps.length]).toEqual([3, 4]); for (const x of two.deps) { const l = after(x, 330); expect(all.has(l[0])).toBe(true); for (const v of l) expect(v === '0' || all.has(v)).toBe(true); }
    expect(two.deps.map(x => two.R.find(y => got(y, 5)[0] === after(x, 330)[0])!.t).sort()).toEqual(['BLOCKLINEARPARAMETER', 'LWPOLYLINE', 'LWPOLYLINE', 'LWPOLYLINE']);
    const gone = make(true), a = assoc(writeDxf(gone)); expect([a.nets.length, a.deps.length]).toEqual([2, 2]);
    r.remove(r.list().map(x => x.id)); const c = assoc(writeDxf(r)); expect([c.nets.length, c.deps.length]).toEqual([2, 2]);
  });
  it('khung sửa khối: nét bị ràng buộc mà xóa hay đổi hình thì không lưu, phần khác vẫn sửa được', () => {
    const { d } = setup(withNet(DOOR(), 'C')), b = d.block('DOOR')!, n0 = writeDxf(d), t = openBlock(d, b), poly = t.list().find(e => e.type === 'poly')!, ln = t.list().find(e => e.type === 'line')!;
    t.add(circle(pt(5, 5), 2)); t.remove([ln.id]); expect(saveBlock(d, t, 'DOOR')).toBeNull(); expect(d.block('DOOR')!.ents).toHaveLength(3); const ok = assoc(writeDxf(d)); expect([ok.nets.length, ok.deps.length]).toEqual([2, 2]); for (const x of ok.deps) expect(after(x, 330)[0]).not.toBe('0');
    d.undo(); expect(writeDxf(d)).toBe(n0);
    const cut = openBlock(d, b); cut.remove([poly.id]); expect(saveBlock(d, cut, 'DOOR')).toMatch(/ràng buộc hình học và 1 /); const mv = openBlock(d, b); mv.replace(poly.id, box(0, 0, 90, 50)); expect(saveBlock(d, mv, 'DOOR')).toMatch(/ràng buộc/); expect(writeDxf(d)).toBe(n0);
    expect(d.defineBlock({ ...b, ents: b.ents.slice(1) })).toMatch(/ràng buộc/); expect(d.block('DOOR')).toBe(b);
    // Bản tự lưu: khối gốc nguyên vẹn, phần đang sửa thành khối thường
    const f = d.fork(); expect(saveBlock(f, cut, 'DOOR', true)).toBeNull(); expect(f.block('DOOR')!.ents).toHaveLength(3); const s = f.block('DOOR_1')!; expect([s.ents.length, !!s.dyn, s.ents.some(e => e.tie)]).toEqual([2, false, false]); expect(d.block('DOOR_1')).toBeFalsy();
  });
  it('khối chưa tính lại được tham số: chỗ chèn có hình riêng vẫn nhận phần vừa sửa, chỗ nào không theo được thì đếm', () => {
    const make = () => { const { d, id } = setup(DOOR()); put(d, id, 'Width', 150); const r = readDxf(writeDxf(d)).doc; (r.block('DOOR')!.dyn!.raws as Raw[]).push({ t: 'BLOCKHORIZONTALCONSTRAINTPARAMETER', c: [[5, 'EEEE'], [330, '0']] }); const e = () => r.list()[0] as Entity & InsertS; expect(whyDyn(e().def)).not.toBe(''); return { r, e }; };
    const { r, e } = make(), kind = (t: string) => e().def.ents.filter(x => x.type === t), t = openBlock(r, r.block('DOOR')!), at = (k: string) => t.list().find(x => x.type === k)!, was = kind('poly')[0];
    // Thêm hình tròn, xóa hình tròn cũ, đổi màu khung đang giãn: hình riêng theo đủ, khung vẫn rộng 150
    const gone = at('circle'); t.add(circle(pt(5, 5), 2)); t.remove([gone.id]); t.swapIn(at('poly').id, { ...at('poly'), color: 3 } as Entity); expect(saveBlock(r, t, 'DOOR')).toBeNull(); expect(r.behind).toBe(0);
    expect(kind('circle')).toMatchObject([{ c: { x: 5, y: 5 }, r: 2 }]); expect(size(kind('poly')[0] as Shape)).toEqual([0, 0, 150, 50]); expect(kind('poly')[0].color).toBe(3); expect(new Set(e().def.ents.map(x => x.id)).size).toBe(e().def.ents.length);
    // Ghi, đọc rồi sửa tiếp vẫn nối đúng
    const q = readDxf(writeDxf(r)).doc, f = (q.list()[0] as Entity & InsertS).def; expect(f.of?.name).toBe('DOOR'); expect(f.ents.filter(x => x.type === 'circle')).toMatchObject([{ r: 2 }]);
    r.undo(); expect(kind('circle')).toMatchObject([{ r: 5 }]); expect(kind('poly')[0]).toMatchObject({ v: (was as Entity & { v: Pt[] }).v });
    // Đổi hình của khung đang giãn: không đoán, giữ hình cũ và đếm
    const m = make(), o = openBlock(m.r, m.r.block('DOOR')!); o.replace(o.list().find(x => x.type === 'poly')!.id, box(0, 0, 100, 70)); expect(saveBlock(m.r, o, 'DOOR')).toBeNull(); expect(m.r.behind).toBe(1); expect(size(m.e().def.ents.find(x => x.type === 'poly') as Shape)).toEqual([0, 0, 150, 50]);
  });
  it('bản tự lưu khi đang sửa khối động vẫn giữ dấu của đối tượng', () => {
    const { d } = setup(DOOR()), t = openBlock(d, d.block('DOOR')!); t.add(circle(pt(5, 5), 2)); const f = d.fork(); expect(saveBlock(f, t, 'DOOR', true)).toBeNull(); expect(d.block('DOOR')!.ents).toHaveLength(3);
    const r = readDxf(writeDxf(f)).doc, id = r.list()[0].id; put(r, id, 'Width', 150); expect(size(r.get(id)!)).toEqual([500, 100, 650, 150]);
  });
  it('lật thì đổi dấu trục trong dữ liệu lần chèn', () => {
    const { d, id } = setup(DOOR()), z = () => { const e = d.get(id) as Entity & InsertS; return e.rep!.raws.filter(r => r.t === 'XRECORD' && r.c.some(p => p[0] === 1071 && p[1] === '18597260')).flatMap(r => r.c.filter(p => p[0] === 30).map(p => +p[1])); };
    put(d, id, 'Width', 150); expect(z()).toEqual([0, 0, -1]); put(d, id, 'Side', 'Right'); expect(z()).toEqual([0, 0, 1]); put(d, id, 'Side', 'Left'); expect(z()).toEqual([0, 0, -1]);
  });
});
