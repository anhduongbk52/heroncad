/** Kiểm tra và sửa lỗi bên trong bản vẽ (AUDIT). */
import { tr } from './lang';
import { Doc, LWEIGHTS, mkLayer, nearLw } from './doc';
import { Entity, Shape, TYPE_NAMES } from './entities';
import { BlockDef, same, uses } from './blocks';
import { finite } from './dxf';

export interface Issue { what: string; fix: string; n: number }
/** Hình không còn nghĩa: không vẽ được và phần mềm khác từ chối. */
function broken(e: Shape): string | null {
  if (!finite(e)) return tr('tọa độ hỏng');
  if (huge(e)) return tr('tọa độ quá lớn');
  switch (e.type) {
    case 'circle': case 'arc': return e.r > 0 ? null : tr('bán kính bằng 0');
    case 'ellipse': return Math.hypot(e.mj.x, e.mj.y) > 0 && e.ratio > 0 ? null : tr('bán trục bằng 0');
    case 'poly': return e.v.length > 1 ? null : tr('thiếu đỉnh'); case 'wipe': return e.v.length > 2 ? null : tr('thiếu đỉnh');
    case 'spline': return e.c.length > e.deg ? null : tr('thiếu đỉnh');
    case 'hatch': return e.loops.some(l => l.length > 1) ? null : tr('thiếu đường biên');
    case 'text': return e.h > 0 ? null : tr('chiều cao chữ bằng 0');
    case 'image': return Math.abs(e.u.x * e.v.y - e.u.y * e.v.x) > 0 ? null : tr('cỡ bằng 0');
    case 'viewport': return e.w > 0 && e.h > 0 && e.k > 0 ? null : tr('cỡ bằng 0');
    default: return null;
  }
}
const BIG = 1e15;
function huge(o: object): boolean { for (const k in o) { if (k === 'def' || k === 'st' || k === 'ds' || k === 'fld') continue; const v = (o as Record<string, unknown>)[k]; if (typeof v === 'number' ? Math.abs(v) > BIG : v && typeof v === 'object' && huge(v)) return true; } return false; }

/** Tìm lỗi; fix: sửa luôn, cả lượt là một bước hoàn tác. */
export function audit(d: Doc, fix: boolean): { issues: Issue[]; seen: number } {
  const found = new Map<string, Issue>(), hit = (what: string, how: string) => { const k = `${what}\n${how}`, i = found.get(k); if (i) i.n++; else found.set(k, { what, fix: how, n: 1 }); };
  const layers = new Map(d.layers.map(l => [l.name.toLowerCase(), l.name])), lt = new Map(Object.keys(d.ltypes).map(k => [k.toUpperCase(), k])), need = new Set<string>(); let seen = 0;
  const goodLt = (n: string) => n.toUpperCase() === 'CONTINUOUS' || lt.has(n.toUpperCase());
  /** null là bỏ đối tượng; trả lại chính nó là không có gì để sửa. */
  const check = (e: Entity, home?: BlockDef): Entity | null => {
    seen++; const t = TYPE_NAMES[e.type]; let n = e;
    const bad = broken(e as Shape); if (bad) { hit(`${t}: ${bad}`, tr('xóa')); return null; }
    if (e.type === 'insert') {
      const own = d.block(e.def.name);
      if (home && (same(e.def.name, home.name) || uses(e.def, home.name))) { hit(tr`Khối "${home.name}" chứa chính nó`, tr('xóa chỗ chèn bên trong')); return null; }
      if (!own && !e.def.tab) { hit(tr`Chỗ chèn trỏ tới khối "${e.def.name}" không có trong bản vẽ`, tr('đưa khối vào lại')); need.add(e.def.name); }
      if (!e.sx || !e.sy) { hit(tr`${t}: tỷ lệ bằng 0`, tr('đặt bằng 1')); n = { ...e, sx: e.sx || 1, sy: e.sy || 1 }; }
    }
    if (!layers.has(e.layer.toLowerCase())) { hit(tr`Layer "${e.layer}" không có trong bảng layer`, tr('tạo lại layer')); layers.set(e.layer.toLowerCase(), e.layer); if (fix) d.addLayer(mkLayer(e.layer)); }
    if (e.ltype && e.ltype !== 'BYBLOCK' && !goodLt(e.ltype)) { hit(tr`Kiểu nét "${e.ltype}" không có`, tr('đặt theo layer')); n = { ...n, ltype: undefined }; }
    if (typeof e.color === 'number' && !(Number.isInteger(e.color) && e.color >= 0 && e.color <= 255)) { hit(tr`Mã màu ${e.color} không hợp lệ`, tr('đặt theo layer')); n = { ...n, color: undefined }; }
    if (e.lw !== undefined && !(e.lw >= -3 && e.lw < 0) && !LWEIGHTS.includes(e.lw)) { hit(tr`Bề dày nét ${e.lw} không hợp lệ`, tr('lấy giá trị gần nhất')); n = { ...n, lw: e.lw < 0 ? undefined : nearLw(e.lw) }; }
    return n;
  };
  const work = () => {
    if (!(d.ltscale > 0 && Number.isFinite(d.ltscale))) { hit(tr('LTSCALE không hợp lệ'), tr('đặt bằng 1')); if (fix) d.setLtscale(1); }
    for (const l of d.layers) {
      if (!goodLt(l.ltype)) { hit(tr`Layer "${l.name}" dùng kiểu nét "${l.ltype}" không có`, tr('đổi sang Continuous')); if (fix) d.updateLayer(l.name, { ltype: 'CONTINUOUS' }); }
      if (typeof l.color === 'number' && !(Number.isInteger(l.color) && l.color >= 1 && l.color <= 255)) { hit(tr`Layer "${l.name}" có mã màu ${l.color} không hợp lệ`, tr('đổi sang màu 7')); if (fix) d.updateLayer(l.name, { color: 7 }); }
    }
    if (!d.layers.some(l => l.name === d.current)) { hit(tr`Layer hiện hành "${d.current}" không có`, tr('đặt về layer 0')); if (fix) d.setCurrent('0'); }
    for (const b of [...d.blocks]) {
      if (b.xref || b.tab) continue; const ents = b.ents.map(e => check(e, b)); if (fix && ents.some((e, i) => e !== b.ents[i])) d.redefine(b.name, ents.filter((e): e is Entity => !!e));
    }
    const lost: Entity[] = [];
    for (const e of d.every()) { const n = check(e); if (!n) { lost.push(e); if (fix) d.remove(e.id); } else if (fix && n !== e) d.swapIn(e.id, n); }
    if (fix) for (const n of need) { const e = d.every().find(e => e.type === 'insert' && same(e.def.name, n)); if (e?.type === 'insert') d.defineBlock(e.def); }
    const dead = new Set(lost.map(e => e.id)), alive = (i: number) => !!d.get(i) && !dead.has(i);
    const gs = d.groups.map(g => (g.ids.every(alive) ? g : (hit(tr`Nhóm "${g.name}" có đối tượng không còn`, tr('bỏ khỏi nhóm')), { ...g, ids: g.ids.filter(alive) }))).filter(g => g.ids.length || (hit(tr`Nhóm "${g.name}" rỗng`, tr('xóa')), false));
    if (fix && (gs.length !== d.groups.length || gs.some((g, i) => g !== d.groups[i]))) d.setGroups(gs);
  };
  if (fix) d.run(work); else work();
  return { issues: [...found.values()], seen };
}
