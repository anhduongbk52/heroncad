/** Bộ thiết lập layer có tên, layer mặc định của kích thước và mặt cắt. */
import { ownState } from './views';
import { tr } from './lang';
import { LayerState } from './doc';
import { G, askNum, askPt, askText, isPt } from './ask';
import { isPick, pickOne } from './commands2';
import { Shape, line, poly } from './entities';
import { Pt, dist } from './geom';
import { badName } from './dimcmd';
import { OpError } from './ops';
import type { Cmd, Command, Runner } from './runner';

const err = (m: string): never => { throw new OpError(m); };
export const badState = (h: Runner, n: string, old?: string): string | null => (badName(n) ? tr('Tên trống hoặc có ký tự không dùng được.') : h.doc.states.some(s => s.name !== old && s.name.toLowerCase() === n.toLowerCase()) ? tr`Đã có bộ thiết lập "${n}".` : null);
/** Khôi phục và báo lại phần không khớp. */
export function restoreState(h: Runner, name: string) {
  const r = h.doc.restoreLayers(name); if (!r) return err(tr`Không có bộ thiết lập "${name}".`);
  h.prune(); h.log(tr`Đã khôi phục "${name}" cho ${r.n} layer.`);
  if (r.gone.length) h.log(tr`Bản vẽ không còn layer: ${r.gone.join(', ')}.`, true);
}
function* pick(h: Runner, msg: string): G<LayerState | null> {
  const l = h.doc.states.filter(s => !ownState(s.name)); if (!l.length) return err(tr('Bản vẽ chưa có bộ thiết lập layer nào.'));
  const n = yield* askText(`${msg} (${l.slice(0, 30).map(s => s.name).join(', ')})`); if (!n) return null;
  return l.find(s => s.name.toLowerCase() === n.toLowerCase()) ?? err(tr`Không có bộ thiết lập "${n}".`);
}
function* cState(h: Runner): Cmd {
  for (;;) {
    const a = yield { kind: 'value', msg: tr('Bộ thiết lập layer'), opts: { S: tr('Lưu'), R: tr('Khôi phục', 'layer'), D: tr('Xóa', 'kiểu'), N: tr('Đổi tên'), L: tr('Liệt kê') } };
    if (!a || !('opt' in a)) return;
    if (a.opt === 'L') { const l = h.doc.states.filter(s => !ownState(s.name)); h.log(l.length ? l.map(s => `${s.name}${s.desc ? ` (${s.desc})` : ''}`).join(', ') : tr('Bản vẽ chưa có bộ thiết lập layer nào.')); continue; }
    if (a.opt === 'S') {
      const n = yield* askText(tr('Tên bộ thiết lập (trùng tên thì ghi đè)')); if (!n) continue; if (badName(n)) err(badState(h, n)!);
      const old = h.doc.states.find(s => s.name.toLowerCase() === n.toLowerCase()), d = yield* askText(tr('Mô tả, có thể để trống'), old?.desc ?? '');
      h.doc.saveLayers(old?.name ?? n, d ?? ''); h.log(tr`Đã lưu bộ thiết lập "${old?.name ?? n}" gồm ${h.doc.layers.length} layer.`); return;
    }
    const s = yield* pick(h, a.opt === 'R' ? tr('Khôi phục bộ nào') : a.opt === 'D' ? tr('Xóa bộ nào') : tr('Đổi tên bộ nào')); if (!s) return;
    if (a.opt === 'R') return restoreState(h, s.name);
    if (a.opt === 'D') { h.doc.setStates(h.doc.states.filter(x => x !== s)); h.log(tr`Đã xóa bộ thiết lập "${s.name}".`); return; }
    const n = yield* askText(tr('Tên mới'), s.name); if (!n || n === s.name) return; const bad = badState(h, n, s.name); if (bad) err(bad);
    h.doc.setStates(h.doc.states.map(x => (x === s ? { ...x, name: n } : x))); h.log(tr`Đã đổi tên ${s.name} thành ${n}.`); return;
  }
}
/** DIMLAYER, HPLAYER: dấu chấm là theo layer hiện hành. */
const defLayer = (kind: 'dim' | 'hatch', name: string, label: string): Command => ({ name, aliases: [], label, group: tr('Biến'), run: function* (h) {
  const n = yield* askText(tr`${label}, dấu chấm là theo layer hiện hành`, h.doc.layerFor[kind] || '.'); if (n === null) return;
  if (n === '.' || !n) h.doc.setLayerFor(kind, ''); else { const l = h.doc.layers.find(l => l.name.toLowerCase() === n.toLowerCase()) ?? err(tr`Không có layer "${n}".`); h.doc.setLayerFor(kind, l.name); }
  h.log(`${name} = ${h.doc.layerFor[kind] || '.'}`);
} });
/** Vẽ đa giác hoặc lấy đa tuyến kín làm vùng che. */
function* cWipeout(h: Runner): Cmd {
  const ps: Pt[] = [], shown = (q: Pt): Shape[] => (ps.length > 1 ? [poly([...ps, q], true)] : [line(ps[0], q)]);
  while (true) {
    const n = ps.length, opts: Record<string, string> = n ? { ...(n > 2 && { C: tr('Khép kín') }), U: tr('Lùi một điểm') } : { F: tr('Khung'), P: tr('Đa tuyến') };
    const a = yield* askPt(n ? (n > 2 ? tr('Điểm tiếp theo, Enter để khép kín') : tr('Điểm tiếp theo')) : tr('Điểm đầu của vùng che, Enter để chọn đa tuyến'), { opts, ...(n && { base: ps[n - 1], preview: shown }) });
    if (isPt(a)) { if (!n || dist(a, ps[n - 1]) > 1e-9) ps.push(a); continue; }
    const k = a && 'opt' in a ? a.opt : '';
    if (k === 'U') { ps.pop(); continue; }
    if (k === 'F') return yield* cFrame(h);
    if (n) { if (n > 2) h.doc.add({ type: 'wipe', v: ps }); else h.log(tr('Cần ít nhất 3 điểm.'), true); return; }
    const s = yield* pickOne(h, tr('Chọn đa tuyến kín')); if (!isPick(s)) return;
    if (s.e.type !== 'poly' || !s.e.closed || s.e.v.length < 3 || s.e.v.some(v => v.b)) return err(tr('Đa tuyến phải kín và chỉ gồm các đoạn thẳng.'));
    const v = s.e.v.map(p => ({ x: p.x, y: p.y })), del = yield { kind: 'value', msg: tr('Xóa đa tuyến gốc?'), opts: { Y: tr('Có'), N: tr('Không') }, def: 'N' };
    h.doc.add({ type: 'wipe', v }); if (del && 'opt' in del && del.opt === 'Y') h.doc.remove(s.e.id); return;
  }
}
function* cFrame(h: Runner): Cmd {
  const v = yield* askNum(tr('Khung vùng che: 0 ẩn, 1 hiện và in, 2 hiện mà không in'), h.doc.wipeFrame, n => n === 0 || n === 1 || n === 2);
  if (v !== null) { h.doc.setWipeFrame(v as 0 | 1 | 2); h.prune(); h.log(`WIPEOUTFRAME = ${v}`); }
}
export const MORE9: Command[] = [
  { name: 'WIPEOUT', aliases: [], label: tr('Vùng che'), group: tr('Vẽ'), run: cWipeout }, { name: 'WIPEOUTFRAME', aliases: [], label: tr('Khung vùng che'), group: tr('Biến'), run: cFrame },
  { name: '-LAYERSTATE', aliases: ['-LAS'], label: tr('Bộ thiết lập layer (dòng lệnh)'), group: 'Layer', run: cState },
  defLayer('dim', 'DIMLAYER', tr('Layer mặc định của kích thước')), defLayer('hatch', 'HPLAYER', tr('Layer mặc định của mặt cắt')),
];
