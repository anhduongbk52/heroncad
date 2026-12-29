import type { Color } from './entities';
const BASE = ['#000000', '#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#ffffff', '#808080', '#c0c0c0'];
const GRAY = [51, 80, 105, 130, 190, 255];
const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map(v => Math.floor(v).toString(16).padStart(2, '0')).join('');
/** Bảng màu ACI của AutoCAD. */
export const ACI: string[] = Array.from({ length: 256 }, (_, i) => {
  if (i < 10) return BASE[i];
  if (i >= 250) { const g = GRAY[i - 250]; return hex(g, g, g); }
  const h = Math.floor(i / 10 - 1) * 15, v = [1, 0.65, 0.5, 0.3, 0.15][(i % 10) >> 1] * 255, s = i % 2 ? 0.5 : 1;
  const f = (n: number) => { const k = (n + h / 60) % 6; return v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))); };
  return hex(f(5), f(3), f(1));
});
export const cssColor = (c: Color) => (typeof c === 'string' ? c : ACI[c] ?? '#ffffff');
export function nearestAci(c: Color): number {
  if (typeof c === 'number') return c;
  const p = (s: string) => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), t = p(c);
  let best = 7, bd = Infinity;
  for (let i = 1; i < 256; i++) { const q = p(ACI[i]), d = q.reduce((s, v, k) => s + (v - t[k]) ** 2, 0); if (d < bd) { bd = d; best = i; } }
  return best;
}
