/** VPORTS trong tab Model: chia vùng vẽ thành nhiều ô, ghép lại, đặt tên cách chia để dùng lại. */
import { tr } from './lang';
import { askOpt, askText } from './ask';
import { same } from './blocks';
import type { Doc } from './doc';
import { OpError, boundsOf } from './ops';
import type { Cmd, Runner } from './runner';
import { MAX_TILES, MIN_TILE, Tile, TileSet, aimed, cutTile, fits, joinTiles, oneTile, recOf, recut, tileOf, WHOLE } from './tiles';
import { split } from './commands7';

const err = (s: string): never => { throw new OpError(s); };
/** Bản vẽ giữ các ô: sửa khối tại chỗ thì vẫn là bản vẽ chính. */
export const tileDoc = (h: Runner): Doc => h.ref?.main ?? h.doc;
const num = (v: number) => String(+v.toPrecision(15));
/** Các ô đang hiện; vùng vẽ chưa chia là một ô. */
export function tilesOf(h: Runner): { d: Doc; ts: Tile[]; i: number } {
  h.view.keep?.(); const d = tileDoc(h);
  if (d.tiles) return { d, ts: d.tiles, i: d.tile };
  const e = d.eye, b = h.view.box(), w = b.x1 - b.x0, t = b.y1 - b.y0;
  return { d, ts: [oneTile(e ?? { c: { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 }, h: t, k: w / t })], i: 0 };
}
export function putTiles(d: Doc, ts: Tile[], i: number) {
  if (ts.length > 1) { d.tiles = [...ts]; d.tile = Math.min(i, ts.length - 1); return; }
  d.tiles = undefined; d.tile = 0; d.eye = { c: ts[0].c, h: ts[0].h, k: ts[0].k, ...(ts[0].tw && { tw: ts[0].tw }) };
}
export const named = (d: Doc, n: string) => d.tileSets.find(s => same(s.name, n));
export const badSet = (n: string) => (/^\*|[<>/\\":;?*|,=`]/.test(n) ? tr`Tên "${n}" có ký tự không dùng được.` : null);
/** Lưu cách chia với tên n, thay cách cùng tên; ô đang làm việc đứng đầu. */
export function storeSet(d: Doc, n: string, ts: readonly Tile[], i: number) { d.tileSets = [...d.tileSets.filter(s => !same(s.name, n)), { name: n, recs: [ts[i], ...ts.filter((_, j) => j !== i)].map(t => recOf(t, num)) }]; }
/** Các ô của một cách chia đã lưu; null nếu nó hỏng. */
export function openSet(d: Doc, s: TileSet): Tile[] | null { const got = s.recs.map(tileOf); return fits(got.map(t => t.r)) ? aimed(got, boundsOf(d.visible(0))) : null; }
/** Chia theo kiểu how ('1' là một ô): cả vùng vẽ nếu whole, không thì chỉ ô thứ i. null nếu ô sẽ quá nhỏ. */
export function divide(ts: readonly Tile[], i: number, how: string, whole: boolean): Tile[] | null {
  const from = whole ? [recut(ts[i], WHOLE)] : [...ts], n = whole ? 0 : i, rs = split(from[n].r, how);
  return from.length + rs.length - 1 > MAX_TILES || (rs.length > 1 && rs.some(r => r.x1 - r.x0 < MIN_TILE || r.y1 - r.y0 < MIN_TILE)) ? null : cutTile(from, n, rs);
}
export function* cVports(h: Runner): Cmd {
  const { d, ts, i } = tilesOf(h), names = () => d.tileSets.map(s => s.name).join(', ');
  const o = yield* askOpt(tr`Chia ô màn hình (đang có ${ts.length} ô)`, { '2': tr('2 ô'), '3': tr('3 ô'), '4': tr('4 ô'), SI: tr('Về một ô'), J: tr('Ghép ô'), S: tr('Lưu cách chia'), R: tr('Mở cách chia đã lưu'), D: tr('Xóa cách chia đã lưu') }, '3');
  if (o === 'SI') { if (ts.length > 1) putTiles(d, [recut(ts[i], WHOLE)], 0); return; }
  if (o === 'J') {
    if (ts.length < 2) return h.log(tr('Vùng vẽ chỉ có một ô.'), true);
    const near = ts.flatMap((_, j) => (joinTiles(ts, i, j) ? [j] : [])); if (!near.length) return h.log(tr('Ô đang làm việc không ghép được với ô nào thành hình chữ nhật.'), true);
    const side = (j: number) => { const a = ts[i].r, b = ts[j].r; return b.x0 >= a.x1 - 1e-6 ? 'R' : b.x1 <= a.x0 + 1e-6 ? 'L' : b.y0 >= a.y1 - 1e-6 ? 'A' : 'B'; }, word: Record<string, string> = { L: tr('Ô bên trái'), R: tr('Ô bên phải'), A: tr('Ô phía trên'), B: tr('Ô phía dưới') };
    const to = near.length === 1 ? near[0] : yield* (function* () { const a = yield* askOpt(tr('Ghép ô đang làm việc với'), Object.fromEntries(near.map(j => [side(j), word[side(j)]])), side(near[0])); return near.find(j => side(j) === a)!; })();
    putTiles(d, joinTiles(ts, i, to)!, i > to ? i - 1 : i); return;
  }
  if (o === 'S') {
    const n = yield* askText(tr('Tên cách chia')); if (!n) return; const bad = badSet(n); if (bad) err(bad);
    if (named(d, n) && (yield* askOpt(tr`Đã có cách chia "${n}". Ghi đè?`, { Y: tr('Có'), N: tr('Không') }, 'N')) !== 'Y') return;
    storeSet(d, n, ts, i); h.log(tr`Đã lưu cách chia "${n}".`); return;
  }
  if (o === 'R' || o === 'D') {
    if (!d.tileSets.length) return h.log(tr('Bản vẽ chưa có cách chia nào được lưu.'), true);
    const n = yield* askText(tr`Tên cách chia (${names()})`, d.tileSets.length === 1 ? d.tileSets[0].name : undefined); if (!n) return; const s = named(d, n) ?? err(tr`Không có cách chia "${n}".`);
    if (o === 'D') { d.tileSets = d.tileSets.filter(x => x !== s); h.log(tr`Đã xóa cách chia "${s.name}".`); return; }
    putTiles(d, openSet(d, s) ?? err(tr`Cách chia "${s.name}" bị hỏng, không mở được.`), 0); return;
  }
  const how = o === '2' ? '2' + (yield* askOpt(tr('Cách chia'), { H: tr('Trên dưới'), V: tr('Trái phải') }, 'V')) : o === '4' ? '4' : '3' + (yield* askOpt(tr('Cách chia'), { H: tr('Ba hàng'), V: tr('Ba cột'), A: tr('Khung lớn ở trên'), B: tr('Khung lớn ở dưới'), L: tr('Khung lớn bên trái'), R: tr('Khung lớn bên phải') }, 'R'));
  putTiles(d, divide(ts, i, how, false) ?? err(tr('Ô đang làm việc quá nhỏ, không chia thêm được.')), i);
}
