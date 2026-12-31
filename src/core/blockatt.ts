/** BATTMAN: quản lý thuộc tính của khối; SPELL: soát chính tả. */
import { tr } from './lang';
import { Entity, InsertS, TextS, bbox } from './entities';
import { G, askDist, askOpt, askText, num, select } from './ask';
import { BlockDef, makeAtts, nameOf, same, tagsOf } from './blocks';
import { isPick, pickOne } from './commands2';
import { misspelt, suggest } from './spell';
import { pt } from './geom';
import { retyped } from './mtext';
import * as O from './ops';
import { resetDyn } from './dyneval';
import type { Cmd, Command, Runner } from './runner';

const err = (s: string): never => { throw new O.OpError(s); };
/** Dựng lại thuộc tính của mọi lần chèn theo định nghĩa, giữ giá trị đã điền; from: tag mới → tag cũ. */
function sync(h: Runner, name: string, from: Map<string, string>, was: Map<number, InsertS['att']>) { for (const e of h.doc.every()) if (e.type === 'insert' && same(nameOf(e.def), name)) { const old = was.get(e.id); h.doc.replace(e.id, { ...e, att: makeAtts(e, (t, v) => old?.find(x => x.tag === (from.get(t) ?? t))?.s ?? v) }); } }
/** Thay danh sách thuộc tính của khối, đối tượng khác giữ nguyên thứ tự. */
export function setTags(h: Runner, d: BlockDef, tags: (Entity & TextS)[], from = new Map<string, string>()) {
  const was = new Map(h.doc.every().flatMap(e => (e.type === 'insert' && same(nameOf(e.def), d.name) ? [[e.id, e.att] as const] : []))), rest = d.ents.filter(e => !(e.type === 'text' && e.tag)), e = h.doc.defineBlock({ ...d, ents: [...rest, ...tags].map((e, i) => (e.id === i + 1 ? e : { ...e, id: e.id })) }); if (e) return err(e); sync(h, d.name, from, was);
}
function* cBattman(h: Runner): Cmd {
  const bs = h.doc.blocks.filter(b => !b.xref && !b.tab && tagsOf(b).length); if (!bs.length) return err(tr('Bản vẽ không có khối nào có thuộc tính.'));
  const own = h.sel.size === 1 ? h.doc.get([...h.sel][0]) : undefined; let name = own?.type === 'insert' && tagsOf(own.def).length ? nameOf(own.def) : ''; h.sel.clear();
  if (!name) { const a = yield* pickOne(h, tr('Chọn khối có thuộc tính'), { opts: { N: tr('Gõ tên') } }); if (!a) return; if (isPick(a)) { if (a.e.type !== 'insert' || !tagsOf(a.e.def).length) return err(tr('Khối này không có thuộc tính.')); name = nameOf(a.e.def); } else { const n = yield* askText(tr`Tên khối (${bs.slice(0, 12).map(b => b.name).join(', ')})`, bs[0].name); if (!n) return; name = bs.find(b => same(b.name, n))?.name ?? err(tr`Không có khối "${n}".`); } }
  const askTag = function* (tags: (Entity & TextS & { tag: string })[]): G<number> { const n = tags.length > 1 ? yield* askText(tr`Mã thuộc tính (${tags.map(t => t.tag).join(', ')})`, tags[0].tag) : tags[0].tag; const i = tags.findIndex(t => t.tag.toLowerCase() === (n ?? '').toLowerCase()); if (i < 0) h.log(tr`Không có thuộc tính "${n ?? ''}".`, true); return i; };
  for (;;) {
    const d = h.doc.block(name)!, tags = tagsOf(d); if (!tags.length) return; h.log(tr`Khối ${name}: ${tags.map((t, i) => `${i + 1}. ${t.tag} = "${t.s}" (${t.prompt || t.tag}, ${num(t.h)}${t.hid ? tr(', ẩn') : ''})`).join('; ')}`);
    const o = yield* askOpt(tr('Quản lý thuộc tính'), { E: tr('Sửa'), U: tr('Lên'), D: tr('Xuống'), R: tr('Bỏ'), S: tr('Đồng bộ các chỗ chèn'), X: tr('Xong') }, 'X'); if (o === 'X') return;
    if (o === 'S') { setTags(h, d, tags); h.log(tr`Đã cập nhật thuộc tính của ${h.doc.blockCount(name)} lần chèn khối ${name}.`); continue; }
    const i = yield* askTag(tags); if (i < 0) continue; const t = tags[i];
    if (o === 'U' || o === 'D') { const j = i + (o === 'U' ? -1 : 1); if (j < 0 || j >= tags.length) continue; const l = [...tags]; [l[i], l[j]] = [l[j], l[i]]; setTags(h, d, l); continue; }
    if (o === 'R') { if (tags.length < 2) { h.log(tr('Khối phải còn ít nhất một thuộc tính. Dùng BEDIT để bỏ hết.'), true); continue; } setTags(h, d, tags.filter(x => x !== t)); continue; }
    const k = yield* askOpt(tr`Sửa ${t.tag}`, { T: tr('Mã'), P: tr('Câu hỏi'), V: tr('Giá trị mặc định'), H: tr('Cỡ chữ'), I: tr('Ẩn, hiện'), L: 'Layer' }, 'P'), put = (p: Partial<TextS> & { layer?: string }, from?: Map<string, string>) => setTags(h, d, tags.map(x => (x === t ? { ...x, ...p } as typeof t : x)), from);
    const free = function* (msg: string, def: string): G<string | null> { const a = yield { kind: 'text', free: true, msg, def }; return a && 'text' in a ? a.text.trim() : null; };
    if (k === 'T') { const n = (yield* askText(tr('Mã mới'), t.tag))?.toUpperCase(); if (!n || n === t.tag) continue; if (/\s/.test(n) || tags.some(x => x.tag === n)) { h.log(tr('Mã thuộc tính trùng hoặc có dấu cách.'), true); continue; } put({ tag: n }, new Map([[n, t.tag]])); }
    else if (k === 'P') { const s = yield* free(tr('Câu hỏi khi chèn khối'), t.prompt || t.tag); if (s) put({ prompt: s }); } else if (k === 'V') { const s = yield* free(tr('Giá trị mặc định'), t.s); if (s !== null) { const { pc, fld, ...g } = t; setTags(h, d, tags.map(x => (x === t ? { ...g, s } as typeof t : x))); } }
    else if (k === 'H') { const v = yield* askDist(h, tr('Chiều cao chữ'), t.h, v => v > 0); if (v) put({ h: v }); } else if (k === 'I') put({ hid: t.hid ? undefined : true });
    else { const n = yield* askText('Layer', t.layer), l = h.doc.layers.find(l => l.name.toLowerCase() === n?.toLowerCase()); if (l) put({ layer: l.name }); else h.log(tr`Không có layer "${n ?? ''}".`, true); }
  }
}
function* cSpell(h: Runner): Cmd {
  const pre = [...h.sel], ids = pre.length ? pre : h.doc.list().map(e => e.id), skip = new Set<string>(), swap = new Map<string, string>(); let seen = 0, fixed = 0; h.sel.clear();
  const go = function* (t: TextS, at: Entity): G<TextS | null> { // null: người dùng dừng
    let s = t.s.normalize('NFC'), from = 0;
    for (;;) {
      const b = misspelt(s).find(m => m.i >= from); if (!b) break; from = b.i + b.w.length; if (skip.has(b.w)) continue; let to = swap.get(b.w);
      if (to === undefined) {
        seen++; const x = bbox(at), g = Math.max(x.x1 - x.x0, x.y1 - x.y0, 1); h.view.window(pt(x.x0 - g, x.y0 - g), pt(x.x1 + g, x.y1 + g)); h.sel = new Set([at.id]); const like = suggest(b.w);
        const a = yield { kind: 'text', msg: tr`"${b.w}" trong "${s.slice(Math.max(0, b.i - 20), from + 20).replace(/\n/g, ' ')}"${like.length ? tr`, có thể là: ${like.map((x, i) => `${i + 1}. ${x}`).join(', ')}` : ''}. Gõ số hoặc từ đúng, Enter để bỏ qua, * bỏ qua mọi chỗ, 0 để dừng` }, w = a && 'text' in a ? a.text.trim() : ''; h.sel.clear();
        if (w === '0') return null; if (!w) continue; if (w === '*') { skip.add(b.w); continue; } to = like[Number(w) - 1] ?? w; swap.set(b.w, to);
      }
      s = s.slice(0, b.i) + to + s.slice(b.i + b.w.length); from = b.i + to.length; fixed++;
    }
    return s === t.s.normalize('NFC') ? t : retyped(t, s);
  };
  for (const id of ids) {
    const e = h.doc.get(id); if (!e || !h.doc.isEditable(e)) continue;
    if (e.type === 'text' && !e.fld) { const n = yield* go(e, e); if (!n) break; if (n !== e) h.doc.replace(id, n); }
    else if (e.type === 'insert' && e.att) { const att = [...e.att]; let stop = false; for (let i = 0; i < att.length && !stop; i++) if (!att[i].fld) { const n = yield* go(att[i], e); if (n) att[i] = n as typeof att[0]; else stop = true; } if (att.some((a, i) => a !== e.att![i])) h.doc.replace(id, { ...e, att }); if (stop) break; }
  }
  h.log(seen ? tr`Đã xem ${seen} từ, sửa ${fixed} chỗ.` : tr('Không thấy từ tiếng Việt nào viết sai. Tiếng Anh và từ không dấu chưa được soát.'));
}
function* cReset(h: Runner): Cmd {
  const es = yield* select(h, tr('Chọn khối động cần trả về ban đầu, Enter để tiếp tục')); let n = 0;
  h.doc.begin(); for (const e of es) { const r = e.type === 'insert' && resetDyn(e); if (!r || e.type !== 'insert') continue; const was = e.def; h.doc.replace(e.id, r); if (was.of) h.doc.removeBlock(was.name); n++; } h.doc.commit(); h.sel.clear();
  h.log(n ? tr`Đã trả ${n} khối động về ban đầu.` : tr('Phần chọn không có khối động nào đã đổi hình.'), !n);
}
export const BLOCKATT: Command[] = [
  { name: 'RESETBLOCK', aliases: [], label: tr('Trả khối động về ban đầu'), group: tr('Vẽ'), run: cReset },
  { name: 'BATTMAN', aliases: ['BATTMGR'], label: tr('Quản lý thuộc tính khối'), group: tr('Vẽ'), run: cBattman },
  { name: 'SPELL', aliases: ['SP'], label: tr('Soát chính tả tiếng Việt'), group: tr('Công cụ'), run: cSpell },
];
