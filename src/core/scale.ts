/** Tỷ lệ bản vẽ: mm trên giấy cho mỗi đơn vị bản vẽ (1 đơn vị = 1 mm). */
export const SCALES: [string, number][] = [['10:1', 10], ['5:1', 5], ['2:1', 2], ['1:1', 1], ...[2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].map((n): [string, number] => [`1:${n}`, 1 / n])];
export const scaleText = (k: number) => { const s = SCALES.find(([, v]) => Math.abs(v / k - 1) < 1e-6); return s ? s[0] : k >= 1 ? `${Number(k.toFixed(2))}:1` : `1:${Number((1 / k).toFixed(2))}`; };
/** Đọc "1:50", "1/50", "2:1" hoặc "0.02"; null nếu không hiểu. */
export function parseScale(s: string): number | null {
  const m = /^\s*(\d*[.,]?\d+)\s*(?:[:/]\s*(\d*[.,]?\d+)\s*)?$/.exec(s), f = (t: string) => +t.replace(',', '.'), v = m ? f(m[1]) / (m[2] ? f(m[2]) : 1) : NaN;
  return v > 0 && Number.isFinite(v) ? v : null;
}
