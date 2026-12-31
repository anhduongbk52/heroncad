import { describe, expect, it } from 'vitest';
import { COMMANDS } from '../src/core/commands';
import { Doc } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { line } from '../src/core/entities';
import { pt } from '../src/core/geom';
import { Runner } from '../src/core/runner';
import { MIN_TILE, aimed, fits, joinTiles, moveSeam, oneTile, plainRec, recut, seamTo, seams } from '../src/core/tiles';
import { badSet, divide, openSet, storeSet } from '../src/core/vports';

const setup = () => { const d = new Doc(); d.add(line(pt(0, 0), pt(100, 50))); d.eye = { c: pt(50, 25), h: 60, k: 2 }; const h = new Runner(d), log: string[] = []; h.register(COMMANDS); h.log = s => { log.push(s); }; const run = (...a: string[]) => { h.start(a[0]); for (const s of a.slice(1)) h.submit(s); }; return { d, h, log, run }; };
const cams = (d: Doc) => d.tiles!.map(t => [t.c.x, t.c.y, +t.h.toFixed(6), +t.k.toFixed(6)]);
/** Các bản ghi VPORT trong file: tên, các cặp mã. */
const vports = (s: string) => { const l = s.split(/\r?\n/), out: { n: string; c: [number, string][] }[] = []; let on: [number, string][] | null = null; for (let i = 0; i + 1 < l.length; i += 2) { const k = +l[i], v = l[i + 1]; if (k === 0) { on = v === 'VPORT' ? [] : null; if (on) out.push({ n: '', c: on }); continue; } if (on) { on.push([k, v]); if (k === 2) out.at(-1)!.n = v; } } return out; };

describe('Chia ô trong Model', () => {
  it('chia, chia tiếp, ghép, về một ô; chỗ đang nhìn không mất', () => {
    const { d, run, log } = setup();
    run('-VPORTS', '2', 'V'); expect(d.tiles!.map(t => t.r)).toEqual([{ x0: 0, y0: 0, x1: 0.5, y1: 1 }, { x0: 0.5, y0: 0, x1: 1, y1: 1 }]); expect(cams(d)).toEqual([[50, 25, 120, 1], [50, 25, 120, 1]]); expect(d.tile).toBe(0);
    run('-VPORTS', '2', 'H'); expect(d.tiles).toHaveLength(3); expect(fits(d.tiles!.map(t => t.r))).toBe(true); expect(cams(d)[0]).toEqual([50, 25, 120, 2]);
    d.tile = 2; run('-VPORTS', 'J'); expect(log.at(-1)).toMatch(/không ghép được/); expect(d.tiles).toHaveLength(3);
    d.tile = 1; run('-VPORTS', 'J'); expect(d.tiles).toHaveLength(2); expect(d.tile).toBe(0);
    d.tiles![0] = { ...d.tiles![0], c: pt(10, 20), h: 8, k: 1 }; run('-VPORTS', 'SI'); expect(d.tiles).toBeUndefined(); expect(d.eye).toEqual({ c: pt(10, 20), h: 8, k: 2 });
    run('-VPORTS', '4'); expect(d.tiles).toHaveLength(4); expect(cams(d)[3]).toEqual([10, 20, 8, 2]); for (let i = 0; i < 4; i++) run('-VPORTS', '4'); expect(log.at(-1)).toMatch(/quá nhỏ/); expect(fits(d.tiles!.map(t => t.r))).toBe(true);
  });
  it('trong layout thì VPORTS tạo khung nhìn như MVIEW', () => { const { d, h, run } = setup(); h.go(1); const n = d.viewports().length; run('-VPORTS', 'F'); expect(d.viewports().length).toBe(n + 1); expect(d.tiles).toBeUndefined(); });
  it('ghi và đọc lại: ô đang làm việc đứng đầu, đúng góc và chỗ nhìn', () => {
    const { d, run } = setup(); run('-VPORTS', '3', 'R'); d.tile = 1; d.tiles![1] = { ...d.tiles![1], c: pt(5, 6), h: 7 };
    const s = writeDxf(d), v = vports(s); expect(v.map(x => x.n)).toEqual(['*Active', '*Active', '*Active']); expect(new Set(v.map(x => x.c.find(p => p[0] === 5)![1])).size).toBe(3);
    const r = readDxf(s).doc; expect(r.tile).toBe(0); expect(r.tiles![0]).toMatchObject({ r: { x0: 0, y0: 0.5, x1: 0.5, y1: 1 }, c: pt(5, 6), h: 7 }); expect(r.tiles).toHaveLength(3); expect(r.dirty).toBe(false); expect(writeDxf(r)).toBe(s);
    const one = readDxf(writeDxf(setup().d)).doc; expect(one.tiles).toBeUndefined(); expect(one.eye).toEqual({ c: pt(50, 25), h: 60, k: 2 });
  });
  it('các ô không phủ kín vùng vẽ thì mở thành một ô; ô nhìn nghiêng thì xem cả bản vẽ', () => {
    const { d, run } = setup(); run('-VPORTS', '2', 'V'); const s = writeDxf(d);
    const bad = readDxf(s.replace(/(\n *10\r?\n)0\.5(\r?\n *20)/, '$10.7$2')).doc; expect(bad.tiles).toBeUndefined(); expect(bad.eye?.h).toBe(120);
    const tilt = readDxf(s.replace(/(\n *16\r?\n)0\.0/, '$11.0')).doc; expect(tilt.tiles![0].h).toBe(0); const a = aimed(tilt.tiles!, { x0: 0, y0: 0, x1: 100, y1: 50 }); expect(a[0]).toMatchObject({ c: pt(50, 25) }); expect(a[0].h).toBeCloseTo(110); expect(a[1]).toBe(tilt.tiles![1]);
  });
  it('cách chia đã đặt tên: lưu, mở, xóa, hoàn tác; từ file khác thì giữ nguyên mọi mã', () => {
    const { d, run, log } = setup(); run('-VPORTS', '2', 'H'); d.tile = 1; d.tiles![1] = { ...d.tiles![1], c: pt(1, 2), h: 3 }; run('-VPORTS', 'S', 'Hai ô'); expect(d.tileSets).toHaveLength(1);
    run('-VPORTS', 'SI'); run('-VPORTS', 'S', 'a*b'); expect(log.at(-1)).toMatch(/không dùng được/);
    const r = readDxf(writeDxf(d)).doc; expect(r.tileSets).toEqual(d.tileSets); const h2 = new Runner(r); h2.register(COMMANDS); h2.start('-VPORTS'); h2.submit('R'); h2.submit('hai Ô'); expect(r.tiles).toHaveLength(2); expect(r.tiles![0]).toMatchObject({ r: { x0: 0, y0: 0, x1: 1, y1: 0.5 }, c: pt(1, 2), h: 3 });
    run('-VPORTS', 'D', 'Hai ô'); expect(d.tileSets).toHaveLength(0); d.undo(); expect(d.tileSets).toHaveLength(1);
    const more = writeDxf(d).replace(/(VPORT\r?\n[^]*?Hai [^]*?\n *42\r?\n50\.0)/, '$1\n 281\n     3\n348\n9F\n 65\n     1'), k = readDxf(more).doc.tileSets[0].recs[0]; expect(k).toContainEqual([281, '3']); expect(k).toContainEqual([65, '1']); expect(k.some(p => p[0] === 348)).toBe(false);
  });
  it('bản sao để tự lưu giữ các ô và chỗ nhìn', () => { const { d, run } = setup(); run('-VPORTS', '4'); const f = d.fork(); f.tiles![0] = { ...f.tiles![0], h: 1 }; expect(d.tiles![0].h).toBe(60); expect(vports(writeDxf(f))).toHaveLength(4); });
  it('phép tính trên ô', () => {
    const t = oneTile({ c: pt(0, 0), h: 10, k: 2 }), w = recut(t, { x0: 0, y0: 0, x1: 0.25, y1: 1 }); expect([w.h, w.k]).toEqual([40, 0.5]);
    expect(joinTiles([t, t], 0, 0)).toBeNull(); expect(fits([])).toBe(false); expect(plainRec([[102, '{ACAD_XDICTIONARY'], [360, '5'], [102, '}'], [40, ' 3 '], [1001, 'X']])).toEqual([[40, '3']]);
  });
  it('đường ranh: đoạn thẳng hàng là một đường, chữ T chỉ kéo phần của nó', () => {
    const cut = (...a: string[]) => { const { d, run } = setup(); run('-VPORTS', ...a); return d.tiles!; };
    expect(seams([oneTile({ c: pt(0, 0), h: 10, k: 2 })])).toEqual([]);
    const four = seams(cut('4')); expect(four.map(m => [m.up, m.at, m.from, m.to, m.a.length, m.b.length])).toEqual([[true, 0.5, 0, 1, 2, 2], [false, 0.5, 0, 1, 2, 2]]);
    const tee = seams(cut('3', 'R')); expect(tee.map(m => [m.up, m.from, m.to, m.a.length, m.b.length])).toEqual([[true, 0, 1, 2, 1], [false, 0, 0.5, 1, 1]]);
    expect(seams(cut('3', 'V')).map(m => +m.at.toFixed(4))).toEqual([0.3333, 0.6667]);
  });
  it('kéo đường ranh: vẫn phủ kín, không ô nào quá nhỏ, hình không to nhỏ đi, kéo về chỗ cũ thì như cũ', () => {
    for (const a of [['4'], ['3', 'R'], ['3', 'A'], ['3', 'V'], ['2', 'H']]) {
      const { d, run } = setup(); run('-VPORTS', ...a); const ts = d.tiles!;
      for (const m of seams(ts)) for (const v of [-1, 0.1, 0.45, 0.9, 2]) {
        const n = moveSeam(ts, m, v); expect(fits(n.map(t => t.r))).toBe(true);
        for (const [i, t] of n.entries()) { const w = t.r.x1 - t.r.x0, e = t.r.y1 - t.r.y0, o = ts[i]; expect(Math.min(w, e)).toBeGreaterThan(MIN_TILE - 1e-9); expect(t.h / e).toBeCloseTo(o.h / (o.r.y1 - o.r.y0)); expect((t.h * t.k) / w).toBeCloseTo((o.h * o.k) / (o.r.x1 - o.r.x0)); expect(t.c).toEqual(o.c); }
        const same = seams(n).find(q => q.up === m.up && m.a.every(i => q.a.includes(i)))!, back = moveSeam(n, same, m.at); for (const [i, t] of back.entries()) { expect(t.h).toBeCloseTo(ts[i].h); expect(t.k).toBeCloseTo(ts[i].k); }
      }
    }
    const { d, run } = setup(); run('-VPORTS', '2', 'V'); const m = seams(d.tiles!)[0]; expect([seamTo(d.tiles!, m, -5), seamTo(d.tiles!, m, 5)]).toEqual([MIN_TILE, 1 - MIN_TILE]);
    d.tiles = moveSeam(d.tiles!, m, 0.3); const s = writeDxf(d), r = readDxf(s).doc; expect(r.tiles!.map(t => t.r.x1)).toEqual([0.3, 1]); expect(writeDxf(r)).toBe(s);
  });
  it('chia cho hộp thoại: cả vùng vẽ hay chỉ ô đang làm việc', () => {
    const { d, run } = setup(); run('-VPORTS', '2', 'V'); const ts = d.tiles!;
    expect(divide(ts, 1, '4', true)).toHaveLength(4); expect(divide(ts, 1, '4', false)).toHaveLength(5); expect(divide(ts, 1, '1', false)).toEqual(ts); expect(divide(ts, 1, '1', true)!.map(t => t.r)).toEqual([{ x0: 0, y0: 0, x1: 1, y1: 1 }]);
    let small = ts; for (let i = 0; i < 9; i++) small = divide(small, 0, '2V', false) ?? small; expect(divide(small, 0, '2V', false)).toBeNull(); expect(fits(small.map(t => t.r))).toBe(true);
    expect(badSet('*Active')).toMatch(/không dùng được/); expect(badSet('Hai ô')).toBeNull();
    d.run(() => storeSet(d, 'A', ts, 1)); d.run(() => storeSet(d, 'a', ts, 0)); expect(d.tileSets.map(s => s.name)).toEqual(['a']); expect(openSet(d, d.tileSets[0])!.map(t => t.r)).toEqual(ts.map(t => t.r)); expect(openSet(d, { name: 'x', recs: [d.tileSets[0].recs[0]] })).toBeNull();
  });
});
