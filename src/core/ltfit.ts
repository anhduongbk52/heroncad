/** Kiểu nét có nhìn ra được trên các đối tượng hay không. */
import { tr } from './lang';
import type { Doc } from './doc';
import { Entity, bbox } from './entities';
import { num } from './ask';

/** Số đẹp gần v: 1, 2, 5 nhân lũy thừa của 10. */
const nice = (v: number) => { const p = 10 ** Math.floor(Math.log10(v)), m = v / p; return Number(((m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p).toPrecision(3)); };
/** Lời nhắc khi mẫu nét quá nhỏ hoặc dài hơn cả đối tượng nên trông như nét liền; null là nhìn rõ. */
export function ltHint(d: Doc, es: readonly Entity[]): string | null {
  let bad: { n: string; k: number } | null = null, fine = false;
  for (const e of es) {
    if (e.type === 'text' || e.type === 'hatch' || e.type === 'dim' || e.type === 'insert' || e.type === 'xline' || e.type === 'point') continue;
    const n = d.ltypeOf(e), len = (d.ltypes[n] ?? []).reduce((a, v) => a + Math.abs(v), 0) * d.ltscale * (e.lts ?? 1), b = bbox(e), size = Math.max(b.x1 - b.x0, b.y1 - b.y0);
    if (!len || !(size > 0)) continue;
    const r = size / len; if (r >= 1 && r <= 300) return null;
    if (!bad) { bad = { n, k: nice((d.ltscale * r) / 20) }; fine = r > 300; }
  }
  if (!bad) return null;
  return fine ? tr`Nét ${bad.n} quá nhỏ so với đối tượng nên trông như nét liền. Gõ LTSCALE (đang là ${num(d.ltscale)}) và thử ${num(bad.k)}.` : tr`Nét ${bad.n} dài hơn cả đối tượng nên trông như nét liền. Gõ LTSCALE (đang là ${num(d.ltscale)}) và thử ${num(bad.k)}.`;
}
