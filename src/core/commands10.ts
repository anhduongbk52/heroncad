/** Bản vẽ tham chiếu: gắn, quản lý bằng dòng lệnh, điểm gốc bản vẽ. */
import { tr } from './lang';
import { G, askNum, askOpt, askPt, askText, deg, isPt, num, askAng, askDist } from './ask';
import { BlockDef, same } from './blocks';
import { OpError } from './ops';
import { Pt, ang, dot, mul, perp, polar, pt, sub } from './geom';
import { Entity, area, poly } from './entities';
import { ImageS, ImgDef, UNIT, imgKey, imgUv } from './image';
import { isPick, pickOne } from './commands2';
import { combine } from './commands4';
import { audit } from './audit';
import type { Cmd, Command, Runner } from './runner';
import { STATE, RefPart, bindRef, refIns, refsOf, unitScale } from './xref';
import { isDxf, refPath } from './refs';

const err = (m: string): never => { throw new OpError(m); };
export interface AttachOpts { /** Rỗng là hỏi trên bản vẽ. */ k?: number; rot?: number; at?: Pt }
/** Đặt xref vừa đọc vào bản vẽ. Hủy giữa chừng thì bản vẽ không đổi. */
export const dxfNote = () => tr('AutoCAD không nạp được bản vẽ tham chiếu là DXF, chỉ nhận DWG. Nếu bản vẽ này sẽ mở bằng AutoCAD, hãy lưu file tham chiếu thành DWG rồi gắn file đó.');
export function* placeRef(h: Runner, part: RefPart, o: AttachOpts = {}): Cmd {
  const u = h.ucs.a; let k = o.k ?? 1, rot = (o.rot ?? 0) + u; const def = part.def;
  for (;;) {
    const a = o.at ?? (yield* askPt(tr`Điểm chèn "${def.name}"`, { opts: { S: tr('Tỷ lệ'), R: tr('Góc xoay') }, preview: q => [refIns(def, q, k, rot)] }));
    if (!a) return;
    if (isPt(a)) { h.doc.setRefs([part]); h.sel = new Set([h.doc.add(refIns(h.doc.block(def.name)!, a, k, rot))]); h.log(tr`Đã gắn "${def.name}" từ ${def.xref!.file ?? def.xref!.path}.`); if (isDxf(def.xref!.file ?? def.xref!.path)) h.log(dxfNote(), true); return; }
    if ('opt' in a) { if (a.opt === 'S') k = (yield* askNum(tr('Tỷ lệ'), k, v => v > 0)) ?? k; else rot = ((yield* askAng(h, tr('Góc xoay (độ)'), (rot - u) / deg)) ?? (rot - u) / deg) * deg + u; }
  }
}
export const typeName = (d: BlockDef) => (d.xref!.overlay ? 'Overlay' : 'Attach');
/** Gỡ, tắt nạp, nhập hẳn: dùng chung cho dòng lệnh và bảng quản lý. */
export function detach(h: Runner, names: string[]) { for (const n of names) { const why = h.doc.dropRef(n); if (why) h.log(why, true); else h.log(tr`Đã gỡ "${n}".`); } h.prune(); }
export function unload(h: Runner, names: string[]) { for (const n of names) h.doc.unloadRef(n); h.log(tr`Đã tắt nạp ${names.join(', ')}. Chỗ chèn vẫn còn, nạp lại lúc nào cũng được.`); }
export function bind(h: Runner, names: string[], how: 'bind' | 'insert') {
  for (const n of names) {
    const x = h.doc.block(n)?.xref; if (!x) continue; if (x.state !== 'ok') { h.log(tr`"${n}" chưa nạp được (${STATE[x.state]}) nên không nhập được.`, true); continue; }
    bindRef(h.doc, n, how); h.log(tr`Đã nhập hẳn "${n}" vào bản vẽ thành khối.`);
  }
}
export function setOverlay(h: Runner, names: string[], on: boolean) { for (const n of names) h.doc.editRef(n, d => { const { overlay: _, ...x } = d.xref!; return { ...d, xref: { ...x, ...(on && { overlay: true }) } }; }); }

function* pick(h: Runner, msg: string): G<string[]> {
  const l = refsOf(h.doc).map(b => b.name); if (!l.length) return err(tr('Bản vẽ không có bản vẽ tham chiếu nào.'));
  const t = yield* askText(tr`${msg}, * là tất cả (${l.slice(0, 30).join(', ')})`); if (!t) return [];
  if (t.trim() === '*') return l;
  return t.split(',').map(s => s.trim()).filter(Boolean).map(s => l.find(n => same(n, s)) ?? err(tr`Không có bản vẽ tham chiếu "${s}".`));
}
function* cXref(h: Runner): Cmd {
  const o = yield* askOpt(tr('Bản vẽ tham chiếu'), { '?': tr('Liệt kê'), B: tr('Nhập hẳn'), D: tr('Gỡ', 'xref'), P: tr('Đường dẫn', 'file'), U: tr('Tắt nạp'), R: tr('Nạp lại'), O: 'Overlay', A: 'Attach' }, 'A');
  const host = h.refs ?? err(tr('Chỗ này không đọc được file tham chiếu.'));
  if (o === '?') { const l = refsOf(h.doc); if (!l.length) h.log(tr('Bản vẽ không có bản vẽ tham chiếu nào.')); for (const b of l) h.log(`${b.name}: ${typeName(b)}, ${STATE[b.xref.state]}, ${refPath(b.xref, h.doc.path)}`); return; }
  if (o === 'A' || o === 'O') { const p = yield* askText(tr('Đường dẫn file DWG, DXF, Enter để chọn trong hộp thoại')); if (p === null) return; host.attach({ overlay: o === 'O', ...(p && { path: p.replace(/^"|"$/g, '') }) }); return; }
  if (o === 'P') { const [n] = yield* pick(h, tr('Tên cần đổi đường dẫn')); if (!n) return; const p = yield* askText(tr('Đường dẫn mới'), refPath(h.doc.block(n)!.xref!, h.doc.path)); if (p) host.relink(n, p.replace(/^"|"$/g, '')); return; }
  const ns = yield* pick(h, { B: tr('Tên cần nhập hẳn'), D: tr('Tên cần gỡ'), U: tr('Tên cần tắt nạp'), R: tr('Tên cần nạp lại') }[o]!); if (!ns.length) return;
  if (o === 'D') detach(h, ns); else if (o === 'U') unload(h, ns); else if (o === 'R') host.reload(ns);
  else { const how = yield* askOpt(tr('Cách nhập'), { B: tr('Bind: tên có tiền tố'), I: tr('Insert: gộp tên trùng') }, 'B'); bind(h, ns, how === 'I' ? 'insert' : 'bind'); }
}
function* cBase(h: Runner): Cmd {
  const b = h.doc.base, p = yield* askPt(tr`Điểm gốc của bản vẽ khi được chèn hay tham chiếu <${num(b.x)},${num(b.y)}>`);
  if (isPt(p)) { h.doc.setBase(p); h.log(`INSBASE = ${num(p.x)},${num(p.y)}`); }
}
export const MORE10: Command[] = [
  { name: '-XREF', aliases: ['-XR'], label: tr('Bản vẽ tham chiếu (dòng lệnh)'), group: tr('Chèn'), run: cXref },
  { name: 'BASE', aliases: [], label: tr('Điểm gốc bản vẽ'), group: tr('Chèn'), run: cBase },
];

// ---------- Ảnh ----------
/** Bề ngang mặc định trên bản vẽ: đúng cỡ in của ảnh theo mật độ điểm, đổi sang đơn vị bản vẽ. */
export const imgWidth = (h: Runner, w: number, dpi = 96) => (w / dpi) * 25.4 * unitScale(4, h.doc.units);
export const mkImage = (def: ImgDef, o: Pt, width: number, rot: number): ImageS => { const u = polar(pt(0, 0), width, rot); return { type: 'image', def, o, u, v: mul(perp(u), def.h / def.w) }; };
/** Đặt ảnh: điểm chèn là góc dưới trái, rồi kéo góc đối diện để định cỡ. */
export function* placeImage(h: Runner, def: ImgDef, width: number, o: AttachOpts = {}): Cmd {
  const u = h.ucs.a; let w = width, rot = (o.rot ?? 0) + u;
  const put = (p: Pt) => { h.sel = new Set([h.doc.add(mkImage(def, p, w, rot))]); h.log(tr`Đã gắn "${def.name}" từ ${def.file ?? def.path}.`); };
  for (;;) {
    const a = o.at ?? (yield* askPt(tr`Điểm chèn "${def.name}"`, { opts: { W: tr('Bề ngang'), R: tr('Góc xoay') }, preview: q => [mkImage(def, q, w, rot)] }));
    if (!a) return;
    if (isPt(a)) {
      if (o.at) return put(a); const dir = polar(pt(0, 0), 1, rot), wide = (q: Pt) => Math.max(dot(sub(q, a), dir), dot(sub(q, a), perp(dir)) * (def.w / def.h));
      const b = yield* askPt(tr`Góc đối diện để định cỡ, Enter để giữ ${num(w)} × ${num((w * def.h) / def.w)}`, { base: a, preview: q => [mkImage(def, a, wide(q) > 0 ? wide(q) : w, rot)] });
      if (isPt(b) && wide(b) > 0) w = wide(b); return put(a);
    }
    if ('opt' in a) { if (a.opt === 'W') w = (yield* askDist(h, tr('Bề ngang'), w, v => v > 0)) ?? w; else rot = ((yield* askAng(h, tr('Góc xoay (độ)'), (rot - u) / deg)) ?? (rot - u) / deg) * deg + u; }
  }
}
function* pickImage(h: Runner): G<(ImageS & Entity) | null> {
  const one = [...h.sel].map(i => h.doc.get(i)!); if (one.length === 1 && one[0]?.type === 'image') return one[0];
  const a = yield* pickOne(h, tr('Chọn khung ảnh')); if (!isPick(a)) return null; return a.e.type === 'image' && !a.e.def.ole ? a.e : err(tr('Đối tượng này không phải ảnh.'));
}
function* cClip(h: Runner): Cmd {
  const e = yield* pickImage(h); if (!e) return; const set = (n: ImageS) => { h.doc.replace(e.id, n); h.sel.clear(); }, { clip: _, uncut: _u, ...bare } = e;
  const o = yield* askOpt(tr('Cắt ảnh'), { ON: tr('Bật'), OFF: tr('Tắt'), D: tr('Bỏ vùng cắt'), N: tr('Vùng cắt mới') }, 'N');
  if (o === 'ON' || o === 'OFF') { if (!e.clip) return err(tr('Ảnh này chưa có vùng cắt.')); return set({ ...bare, clip: e.clip, ...(o === 'OFF' && { uncut: true }) } as ImageS); }
  if (o === 'D') return set(bare as ImageS);
  const how = yield* askOpt(tr('Kiểu vùng cắt'), { P: tr('Đa giác'), S: tr('Chọn đa tuyến'), R: tr('Chữ nhật') }, 'R'); let v: Pt[] = [];
  if (how === 'R') {
    const a = yield* askPt(tr('Góc thứ nhất')); if (!isPt(a)) return; const b = yield* askPt(tr('Góc đối diện'), { rect: a, rot: ang(e.u) }); if (!isPt(b)) return;
    const p = imgUv(e, a), q = imgUv(e, b); v = [p, pt(q.x, p.y), q, pt(p.x, q.y)];
  } else if (how === 'S') {
    const s = yield* pickOne(h, tr('Chọn đa tuyến kín')); if (!isPick(s)) return; if (s.e.type !== 'poly' || !s.e.closed || s.e.v.some(v => v.b)) return err(tr('Đa tuyến phải kín và chỉ gồm các đoạn thẳng.')); v = s.e.v.map(p => imgUv(e, p));
  } else {
    const ps: Pt[] = [];
    for (;;) { const n = ps.length, a = yield* askPt(n > 2 ? tr('Điểm tiếp theo, Enter để khép kín') : n ? tr('Điểm tiếp theo') : tr('Điểm đầu'), { ...(n && { base: ps[n - 1], opts: { U: tr('Lùi một điểm') }, preview: (q: Pt) => [poly([...ps, q], n > 1)] }) }); if (isPt(a)) { ps.push(a); continue; } if (a && 'opt' in a) { ps.pop(); continue; } break; }
    v = ps.map(p => imgUv(e, p));
  }
  // Phần vùng cắt lọt ra ngoài ảnh không có nghĩa
  const x = v.length > 2 ? combine([[poly(v, true).v]], [[poly(UNIT, true).v]], 'and')[0] : null; if (!x || (area(poly(x, true)) ?? 0) < 1e-9) return err(tr('Vùng cắt phải có ít nhất 3 điểm và nằm trên ảnh.'));
  set({ ...bare, clip: x.map(p => pt(p.x, p.y)) } as ImageS);
}
function* cImgFrame(h: Runner): Cmd {
  const v = yield* askNum(tr('Khung ảnh: 0 ẩn, 1 hiện và in, 2 hiện mà không in'), h.doc.imageFrame, n => n === 0 || n === 1 || n === 2);
  if (v !== null) { h.doc.setImageFrame(v as 0 | 1 | 2); h.prune(); h.log(`IMAGEFRAME = ${v}`); }
}
function* cAdjust(h: Runner): Cmd {
  const e = yield* pickImage(h); if (!e) return; let n: ImageS & Entity = e; const ok = (v: number) => v >= 0 && v <= 100;
  for (;;) {
    const o = yield* askOpt(tr`Chỉnh ảnh: tương phản ${n.con ?? 50}, mờ ${n.fade ?? 0}, sáng ${n.bri ?? 50}`, { C: tr('Tương phản'), F: tr('Độ mờ'), B: tr('Độ sáng'), X: tr('Xong') }, 'X'); if (o === 'X') return;
    const k = ({ C: 'con', F: 'fade', B: 'bri' } as const)[o as 'C' | 'F' | 'B'], v = yield* askNum(tr('Giá trị 0 tới 100'), n[k] ?? (k === 'fade' ? 0 : 50), ok); if (v === null) continue; n = { ...n, [k]: Math.round(v) }; h.doc.replace(e.id, n);
  }
}
export const IMG_STATE = { ok: STATE.ok, missing: STATE.missing, unloaded: STATE.unloaded, bad: STATE.bad };
export function detachImages(h: Runner, ds: ImgDef[]) { h.doc.dropImages(ds); h.prune(); h.log(tr`Đã gỡ ${ds.map(d => d.name).join(', ')}.`); }
export function unloadImages(h: Runner, ds: ImgDef[]) { const k = new Set(ds.map(imgKey)); h.doc.editImages(d => (k.has(imgKey(d)) ? { ...d, state: 'unloaded' } : d)); h.log(tr`Đã tắt nạp ${ds.map(d => d.name).join(', ')}. Chỗ chèn vẫn còn, nạp lại lúc nào cũng được.`); }
function* cImage(h: Runner): Cmd {
  const o = yield* askOpt(tr('Ảnh', 'img'), { '?': tr('Liệt kê'), D: tr('Gỡ', 'xref'), R: tr('Nạp lại'), U: tr('Tắt nạp'), A: tr('Gắn') }, 'A'), l = h.doc.images();
  if (o === 'A') { const host = h.refs ?? err(tr('Chỗ này không đọc được file tham chiếu.')), p = yield* askText(tr('Đường dẫn file ảnh, Enter để chọn trong hộp thoại')); if (p !== null) host.attachImage(p.replace(/^"|"$/g, '') || undefined); return; }
  if (!l.length) return void h.log(tr('Bản vẽ không có ảnh nào.')); if (o === '?') { for (const d of l) h.log(`${d.name}: ${IMG_STATE[d.state]}, ${d.w} × ${d.h}, ${refPath(d, h.doc.path)}`); return; }
  const t = yield* askText(tr`${tr('Tên ảnh')}, * là tất cả (${l.map(d => d.name).join(', ')})`); if (!t) return;
  const ds = t.trim() === '*' ? l : t.split(',').map(s => l.find(d => same(d.name, s.trim())) ?? err(tr`Không có ảnh "${s.trim()}".`));
  if (o === 'D') detachImages(h, ds); else if (o === 'U') unloadImages(h, ds); else (h.refs ?? err(tr('Chỗ này không đọc được file tham chiếu.'))).reloadImages(ds);
}
MORE10.push({ name: '-IMAGE', aliases: ['-IM'], label: tr('Ảnh (dòng lệnh)'), group: tr('Chèn'), run: cImage }, { name: 'IMAGECLIP', aliases: ['ICL'], label: tr('Cắt ảnh'), group: tr('Chèn'), run: cClip },
  { name: 'IMAGEADJUST', aliases: ['IAD'], label: tr('Chỉnh ảnh'), group: tr('Chèn'), run: cAdjust }, { name: 'IMAGEFRAME', aliases: [], label: tr('Khung ảnh'), group: tr('Biến'), run: cImgFrame });

// ---------- Kiểm tra bản vẽ ----------
/** Ghi kết quả ra dòng lệnh; trả về số lỗi. */
export function tellAudit(h: Runner, fix: boolean): number {
  const { issues, seen } = audit(h.doc, fix), n = issues.reduce((s, i) => s + i.n, 0);
  for (const i of issues.slice(0, 60)) h.log(`${i.what}${i.n > 1 ? ` (× ${i.n})` : ''} → ${i.fix}`, true);
  if (issues.length > 60) h.log(tr`... và ${issues.length - 60} loại lỗi nữa`, true);
  h.log(tr`Đã kiểm tra ${seen} đối tượng. Tìm thấy ${n} lỗi, đã sửa ${fix ? n : 0}.`); if (n && !fix) h.log(tr('Chạy lại AUDIT và chọn Y để sửa.'));
  h.prune(); return n;
}
function* cAudit(h: Runner): Cmd { tellAudit(h, (yield* askOpt(tr('Sửa các lỗi tìm thấy?'), { Y: tr('Có'), N: tr('Không') }, 'N')) === 'Y'); }
MORE10.push({ name: 'AUDIT', aliases: [], label: tr('Kiểm tra bản vẽ'), group: tr('Tệp'), run: cAudit });
