/** Soát chính tả tiếng Việt theo cấu tạo âm tiết, không cần từ điển hay mạng. Từ không dấu và tiếng nước ngoài thì bỏ qua. */
const RIMES = new Set(('a ac ach ai am an ang anh ao ap at au ay ăc ăm ăn ăng ăp ăt âc âm ân âng âp ât âu ây e ec em en eng eo ep et ê êc êch êm ên êng ênh êp êt êu i ia ich iêc iêm iên iêng iêp iêt iêu im in inh ip it iu ' +
  'o oa oac oach oai oam oan oang oanh oao oap oat oay oăc oăm oăn oăng oăt oe oen oeo oet oi om on ong ooc oong op ot ô ôc ôi ôm ôn ông ôp ôt ơ ơi ơm ơn ơp ơt u ua uân uâng uât uây uc uê uêch uên uênh uêt ui um un ung uôc uôi uôm uôn uông uôt up ut uơ uy uya uych uyên uyêt uynh uyp uyt uyu ' +
  'ư ưa ưc ưi ưm ưn ưng ươc ươi ươm ươn ương ươp ươt ươu ưt ưu y yêm yên yêng yêt yêu').split(' '));
const ONSETS = ['ngh', 'ng', 'gh', 'gi', 'ch', 'kh', 'nh', 'ph', 'th', 'tr', 'b', 'c', 'd', 'đ', 'g', 'h', 'k', 'l', 'm', 'n', 'p', 'q', 'r', 's', 't', 'v', 'x', ''];
const TONE = /[\u0300\u0301\u0303\u0309\u0323]/g;
/** Một âm tiết có viết đúng cấu tạo tiếng Việt hay không. */
export function syllable(w: string): boolean {
  const d = w.toLowerCase().normalize('NFD'), tones = d.match(TONE) ?? [], s = d.replace(TONE, '').normalize('NFC'); if (tones.length > 1) return false;
  return ONSETS.some(o => {
    if (!s.startsWith(o)) return false; const r = s.slice(o.length), soft = /^[eêiy]/.test(r); if (!r) return o === 'gi';
    if (/(c|ch|p|t)$/.test(r) && tones[0] !== '\u0301' && tones[0] !== '\u0323') return false;
    if (o === 'q') return r[0] === 'u' && r.length > 1 && (RIMES.has(r) || RIMES.has(r.slice(1)));
    if (o === 'k' || o === 'gh' || o === 'ngh') return soft && RIMES.has(r); if (o === 'c' || o === 'ng') return !soft && RIMES.has(r); if (o === 'g') return (!soft || r[0] === 'i') && RIMES.has(r);
    if (o === 'gi') return r[0] !== 'i' && RIMES.has(r); if (o && /^yê/.test(r)) return false; if (!o && /^iê/.test(r)) return false; return RIMES.has(r);
  });
}
const LOANS = new Set('bulông êcu môtơ côngtơ xilô bêtông xêmina kilôgam kilômét milimét xăngtimét amiăng gudông rơle êke phêrit epôxy pôlyme pôlime'.split(' '));
const MARKED = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/;
export const suspect = (w: string) => { const s = w.normalize('NFC').toLowerCase(); return s.length > 1 && !LOANS.has(s) && MARKED.test(s) && /[aeiouyăâêôơư]/.test(s.normalize('NFD')) && !syllable(s); };
/** Các từ cần xem trong một chuỗi, kèm vị trí. Mã định dạng %% và trường không tính. */
export function misspelt(s: string): { w: string; i: number }[] { const out: { w: string; i: number }[] = []; const t = s.normalize('NFC'); for (const m of t.matchAll(/[\p{L}\p{M}]+/gu)) { const i = m.index!; if (!/(\d|%%)$/.test(t.slice(Math.max(0, i - 2), i)) && !/^\d/.test(t.slice(i + m[0].length)) && suspect(m[0])) out.push({ w: m[0], i }); } return out; }
const VOWELS = ['aăâ', 'eê', 'iy', 'oôơ', 'uư', 'dđ'], TONES = ['', '\u0300', '\u0301', '\u0303', '\u0309', '\u0323'];
/** Vài cách viết gần nhất mà đúng cấu tạo. */
export function suggest(w: string): string[] {
  const s = w.normalize('NFC'), out = new Set<string>(), cap = (x: string) => (s === s.toUpperCase() ? x.toUpperCase() : s[0] === s[0].toUpperCase() ? x[0].toUpperCase() + x.slice(1) : x), l = s.toLowerCase(), tryIt = (x: string) => { if (x && x !== l && syllable(x)) out.add(cap(x.normalize('NFC'))); };
  for (let i = 0; i + 1 < l.length; i++) if (l[i] === l[i + 1]) tryIt(l.slice(0, i) + l.slice(i + 1)); for (let i = 0; i + 1 < l.length; i++) tryIt(l.slice(0, i) + l[i + 1] + l[i] + l.slice(i + 2));
  const cs = [...l]; cs.forEach((c, i) => { const d = c.normalize('NFD'), t = d.match(TONE)?.[0] ?? '', b = d.replace(TONE, '').normalize('NFC'); for (const g of VOWELS) if (g.includes(b)) for (const v of g) tryIt([...cs.slice(0, i), (v + t).normalize('NFC'), ...cs.slice(i + 1)].join('')); if (/[aăâeêiyoôơuư]/.test(b)) for (const n of TONES) tryIt([...cs.slice(0, i), (b + n).normalize('NFC'), ...cs.slice(i + 1)].join('')); });
  cs.forEach((_, i) => tryIt(l.slice(0, i) + l.slice(i + 1))); return [...out].slice(0, 5);
}
