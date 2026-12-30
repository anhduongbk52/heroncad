/** Bản vẽ cần những phông nào, phông nào thiếu và ảnh hưởng tới bao nhiêu chữ. */
import type { Doc } from './doc';
import type { Entity } from './entities';
import { runsOf } from './mtext';
import { FONTS, type Styled, faceOf, isTtf, shxKey, wantOf } from './style';
import { isTab } from './table';

/** Phông được nhắc tới trong nội dung DXF, đọc trước khi dựng bản vẽ: chữ phải đo bằng đúng phông ngay từ đầu. */
export function fontsIn(dxf: string): { files: string[]; families: string[] } {
  const files = new Map<string, string>(), fams = new Map<string, string>(), file = (s = '') => { const n = s.replace(/^.*[\\/]/, '').trim(); if (n && n.length < 200) { const k = isTtf(n) ? n : shxKey(n); files.set(k.toLowerCase(), k); } };
  // Giá trị 0 đứng riêng một dòng rất giống mã 0, nên phải đi từng cặp mã và giá trị
  for (const m of dxf.matchAll(/\n[ \t]*0\r?\nSTYLE\r?\n/g)) {
    const l = dxf.slice(m.index + m[0].length, m.index + m[0].length + 4000).split(/\r?\n/);
    for (let i = 0; i + 1 < l.length && +l[i] !== 0; i += 2) { const c = +l[i]; if (c === 3 || c === 4) file(l[i + 1]); else if (c === 1000 && l[i + 1].trim()) fams.set(l[i + 1].trim().toLowerCase(), l[i + 1].trim()); }
  }
  for (const m of dxf.matchAll(/\\([fF])([^;|{}\\\r\n]{1,120})[|;]/g)) { if (m[1] === 'f') fams.set(m[2].trim().toLowerCase(), m[2].trim()); else m[2].split(',').forEach(file); }
  return { files: [...files.values()], families: [...fams.values()] };
}
/** Mọi chữ của bản vẽ cùng phông của nó; chữ trong khối chỉ tính một lần. */
function* textsOf(doc: Doc): Generator<{ s: string; look: Styled }[]> {
  const text = (s: string, t: Styled, raw?: string, h = 1) => (raw && /\\[fF]/.test(raw) ? runsOf(raw, h, t.st).flat().map(r => ({ s: r.s, look: { ...t, ff: r.ff } })) : [{ s, look: t }]);
  const one = function* (e: Entity): Generator<{ s: string; look: Styled }[]> {
    if (e.type === 'text') yield text(e.s, e, e.rich?.raw, e.h);
    else if (e.type === 'dim') yield text(e.code?.raw ?? e.text ?? '0', { st: e.st }, e.code?.raw);
    else if (e.type === 'leader') { if (e.text) yield text(e.text.s, e.text, e.text.rich?.raw, e.text.h); }
    else if (e.type === 'insert') { for (const a of e.att ?? []) yield text(a.s, a); if (isTab(e)) for (const k of e.def.ents as Entity[]) yield* one(k); }
  };
  for (const e of doc.every()) yield* one(e);
  for (const b of doc.blocks) for (const e of b.ents as Entity[]) yield* one(e);
}
export interface FontUse { /** Tên file SHX, TTF hoặc tên họ. */ name: string; n: number; /** Phông đang vẽ. */ by: string; lost: boolean }
/** Các phông chữ của bản vẽ đang dùng, phông thiếu đứng trước. */
export function fontUse(doc: Doc): FontUse[] {
  const out = new Map<string, FontUse>(), add = (name: string, by: string, lost: boolean) => { const k = name.toLowerCase(), o = out.get(k); if (o) o.n++; else out.set(k, { name, n: 1, by, lost }); };
  for (const rs of textsOf(doc)) {
    const seen = new Set<string>();
    for (const { s, look } of rs) {
      if (!s.trim()) continue; const f = faceOf(look), w = wantOf(look.ff, look.st ?? { name: '', font: '' } as never), name = f.lost ?? w.family ?? (w.file ? (isTtf(w.file) ? w.file : shxKey(w.file)) : f.family);
      if (!seen.has(name)) { seen.add(name); add(name, f.lost && !f.shx && !FONTS.have(f.family) ? 'Arial' : f.family, !!f.lost); }
      if (w.big && !f.big && /[^\x00-\xff]/.test(s)) { const b = shxKey(w.big); if (!seen.has(b)) { seen.add(b); add(b, f.family, true); } }
    }
  }
  return [...out.values()].sort((a, b) => +b.lost - +a.lost || b.n - a.n);
}
