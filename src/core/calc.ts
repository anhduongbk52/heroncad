/** Số gõ vào lệnh: "50", "50/2", "24*2", "(100-20)/2". null nếu không hiểu, chia cho 0 hoặc tràn số. */
export function parseNum(s: string): number | null {
  const t = s.trim(); if (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return +t;
  if (!/\d/.test(t) || !/^[-+*/().\d\se]+$/i.test(t)) return null;
  const NUM = /\s*(?:(\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/iy; let i = 0;
  const eat = (cs: string) => { while (/\s/.test(t[i] ?? '')) i++; return t[i] && cs.includes(t[i]) ? t[i++] : ''; };
  const atom = (d: number): number => {
    if (d > 50) return NaN;
    const sign = eat('+-'); if (sign) return sign === '-' ? -atom(d + 1) : atom(d + 1);
    if (eat('(')) { const v = sum(d + 1); return eat(')') ? v : NaN; }
    NUM.lastIndex = i; const m = NUM.exec(t); if (!m) return NaN; i = NUM.lastIndex; return +m[0];
  };
  const prod = (d: number): number => { let v = atom(d); for (let o = eat('*/'); o; o = eat('*/')) { const b = atom(d); v = o === '*' ? v * b : v / b; } return v; };
  const sum = (d: number): number => { let v = prod(d); for (let o = eat('+-'); o; o = eat('+-')) { const b = prod(d); v = o === '+' ? v + b : v - b; } return v; };
  const v = sum(0); eat(''); return i === t.length && Number.isFinite(v) ? v : null;
}
