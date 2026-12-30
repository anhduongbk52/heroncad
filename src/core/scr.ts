/**
 * File lệnh .scr theo quy ước AutoCAD: dấu cách và xuống dòng đều là Enter (trong nội dung chữ thì chỉ xuống dòng), dòng bắt đầu bằng ; là ghi chú.
 * File có thể do người khác viết nên lệnh đụng tới file luôn phải hỏi, lệnh đổi bản vẽ bị chặn, và không có đường nào chạy chương trình ngoài.
 */
import { tr } from './lang';
import type { Doc } from './doc';
import type { Command, Runner } from './runner';

/** Giải mã theo BOM; không có BOM thì UTF-16 (nhiều byte 0), UTF-8, cuối cùng là bảng mã ANSI. */
export function decodeScr(buf: ArrayBuffer, ansi = 'windows-1252'): string {
  const u = new Uint8Array(buf), dec = (e: string) => new TextDecoder(e).decode(u); if (u[0] === 0xff && u[1] === 0xfe) return dec('utf-16le'); if (u[0] === 0xfe && u[1] === 0xff) return dec('utf-16be');
  let odd = 0, even = 0; const n = Math.min(u.length, 4000); for (let i = 0; i < n; i++) if (!u[i]) { if (i % 2) odd++; else even++; }
  if (odd > n / 5 && !even) return dec('utf-16le'); if (even > n / 5 && !odd) return dec('utf-16be'); if (odd || even) throw new Error(tr('Đây không phải file lệnh dạng chữ.'));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch { return dec(ansi); }
}
/** Lệnh đọc hoặc ghi file: chỉ chạy khi người dùng đồng ý. */
const FILES = new Set('SAVE SAVEAS PLOT PUBLISH MULTIPLOT PNGOUT JPGOUT WBLOCK ETRANSMIT XREF -XREF IMAGE -IMAGE XATTACH IMAGEATTACH DATAEXTRACTION DATALINKUPDATE BLOCKSPALETTE'.split(' '));
/** Lệnh rời bản vẽ đang chạy, hoặc tự chạy riêng nên file lệnh không đợi được. */
const BLOCKED = new Set('NEW OPEN CLOSE CLOSEALL RECOVER QUIT BEDIT BCLOSE REFEDIT REFSET REFCLOSE SCRIPT RESUME MYCOMMANDS AICHAT LANGUAGE MULTIPLE'.split(' '));
/** Biến của AutoCAD về hộp thoại, tiếng vọng: HeronCAD không có, bỏ qua thì kết quả không đổi. */
const IDLE = new Set('FILEDIA CMDDIA CMDECHO ATTDIA EXPERT BLIPMODE MENUECHO NOMUTT REGENMODE HIGHLIGHT'.split(' '));
export type Step = { at: 'next' | 'end' | 'again' } | { at: 'stop'; why: string } | { at: 'delay'; ms: number } | /** Lệnh của giao diện, hoặc lệnh cần hỏi trước; go() chạy nó. */ { at: 'act'; cmd: Command; ask: boolean; go: () => unknown };

export class Scr {
  private i = 0; private n = 1; private base = 0; private doc: Doc; private told = new Set<string>();
  /** Dòng của từ vừa đọc. */
  line = 1; word = ''; readonly total: number; private text: string;
  constructor(private h: Runner, text: string, readonly name = '', private mine = '') { this.text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\x1a[\s\S]*$/, ''); this.total = this.text.replace(/\n$/, '').split('\n').length; this.doc = h.doc; h.lastCmd = ''; }
  /** Từ kế tiếp, null khi hết file. free: cả dòng là nội dung chữ. */
  private next(free = false): string | null {
    const t = this.text;
    while ((this.i === 0 || t[this.i - 1] === '\n') && t[this.i] === ';') { const e = t.indexOf('\n', this.i); if (e < 0) { this.i = t.length; break; } this.i = e + 1; this.n++; }
    if (this.i >= t.length) return null; this.line = this.n; let e = this.i, s: string;
    const q = !free && t[e] === '"' ? /^"([^"\n]*)"(?=\s|$)/.exec(t.slice(e, e + 2000)) : null;
    if (q) { s = q[1]; e += q[0].length; } else { while (e < t.length && t[e] !== '\n' && (free || (t[e] !== ' ' && t[e] !== '\t'))) e++; s = t.slice(this.i, e); }
    if (t[e] === '\n') this.n++; this.i = e + 1; return s;
  }
  /** Bắt đầu, hoặc chạy tiếp sau khi dừng. */
  begin() { this.h.scripted = true; this.base = this.h.doc.depth; this.doc.limit = Infinity; this.h.sel.clear(); }
  get left() { return this.i < this.text.length; }
  get here() { return this.h.doc === this.doc; }
  /** Kết thúc hoặc dừng: cả lượt chạy thành một bước hoàn tác. */
  finish() { this.h.scripted = false; if (this.here && this.h.active) this.h.cancel(true); this.doc.squash(this.base); this.doc.limit = 300; this.h.sel.clear(); }
  private undo(k: number) { for (; k > 0; k--) { if (this.doc.depth <= this.base) { this.h.log(tr('Không hoàn tác quá chỗ file lệnh bắt đầu.')); return; } this.h.undo(); } }
  /** Đọc và chạy một từ. */
  step(): Step {
    const h = this.h, r = h.req, stop = (why: string): Step => ({ at: 'stop', why }); if (!this.here) return stop(tr('Bản vẽ đang mở đã đổi.'));
    const s = this.next(r?.kind === 'text' && !!(r.at || r.free)); if (s === null) return { at: 'end' };
    this.word = s.slice(0, 40); let bad: string | null = null; const log = h.log; h.log = (m, e) => { if (e) bad ??= m; else log(m); };
    try {
      if (r) { if (r.kind === 'point' && r.base) h.cursor = r.base; h.submit(s); return bad ? stop(bad) : { at: 'next' }; } // cự ly gõ một số cần hướng con trỏ, file lệnh thì không có
      if (/^[(!]/.test(s)) return stop(tr('HeronCAD không chạy được AutoLISP.'));
      const w = (s || h.lastCmd).toUpperCase().replace(/^['._]+/, ''); if (!w) return { at: 'next' };
      if (w === 'DELAY') { const ms = Number(this.next()); return ms >= 0 && ms <= 32767 ? { at: 'delay', ms } : stop(tr('DELAY cần số mili giây từ 0 đến 32767.')); }
      if (w === 'RSCRIPT') { this.i = 0; this.n = 1; this.doc.squash(this.base); return { at: 'again' }; }
      if (w === 'U') { h.lastCmd = 'U'; this.undo(1); return { at: 'next' }; }
      if (w === 'UNDO') { const o = (this.next() ?? '').toUpperCase().replace(/^_/, '') || '1'; if (/^\d+$/.test(o)) this.undo(+o); else if (!/^(BE(G|GI|GIN)?|E|EN|END)$/.test(o)) return stop(tr`UNDO trong file lệnh chỉ nhận số bước, BE và E, không nhận "${o}".`); return { at: 'next' }; }
      const va = w === 'SETVAR' ? this.peek() : w; if (IDLE.has(va)) { if (va !== w) this.next(); this.next(); if (!this.told.has(va)) { this.told.add(va); log(tr`Bỏ qua ${va}: HeronCAD không có biến này.`); } return { at: 'next' }; }
      const c = h.find(/^(MTEXT|MT|T)$/.test(w) ? '-MTEXT' : w); /* trong file lệnh, MTEXT hỏi ở dòng lệnh */ if (!c) return stop(tr`Không có lệnh "${s}".`);
      if (BLOCKED.has(c.name) || (this.mine && c.group === this.mine)) return stop(tr`Lệnh ${c.name} không dùng được trong file lệnh.`);
      const go = () => { h.sel.clear(); if (c.act) { h.lastCmd = c.name; return (c.act as () => unknown)(); } h.start(c.name); };
      if (c.act || FILES.has(c.name)) return { at: 'act', cmd: c, ask: FILES.has(c.name), go };
      go(); return bad ? stop(bad) : { at: 'next' };
    } finally { h.log = log; }
  }
  private peek() { const k = [this.i, this.n, this.line], s = this.next() ?? ''; [this.i, this.n, this.line] = k; return s.toUpperCase(); }
}
