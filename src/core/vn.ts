/** Bảng mã tiếng Việt cũ: chữ gõ bằng VNI, TCVN3 (ABC) đổi sang Unicode để hiển thị khi máy không có phông gốc. */
export type OldCode = 'vni' | 'tcvn' | 'tcvnH';
/** Phông dùng bảng mã cũ, nhận theo tên; tên khác thì không đoán. */
export const codeOf = (font: string): OldCode | undefined => (/vni/i.test(font) ? 'vni' : /^\.vn/i.test(font) ? (/h$/i.test(font.replace(/\.\w+$/, '')) ? 'tcvnH' : 'tcvn') : undefined);

const TONE = ['\u0301', '\u0300', '\u0309', '\u0303', '\u0323'], up = (s: string) => s.toUpperCase();
const pair = new Map<string, string>(), solo = new Map<string, string>([['ñ', 'đ'], ['ô', 'ơ'], ['ö', 'ư'], ['æ', 'ỉ'], ['ó', 'ĩ'], ['ò', 'ị'], ['î', 'ỵ']]), back = new Map<string, string>();
{
  const put = (a: string, b: string) => { b = b.normalize('NFC'); pair.set(a, b); pair.set(up(a), up(b)); pair.set(up(a[0]) + a.slice(1), up(b)); if (!back.has(b)) { back.set(b, a); back.set(up(b), up(a)); } };
  for (const [v, l] of [['a', 'a'], ['o', 'o'], ['u', 'u'], ['e', 'e'], ['y', 'y'], ['ô', 'ơ'], ['ö', 'ư']]) [...'ùøûõï'].forEach((m, i) => put(v + m, l + TONE[i]));
  for (const v of 'aeo') { put(v + 'â', v + '\u0302'); [...'áàåãä'].forEach((m, i) => put(v + m, v + '\u0302' + TONE[i])); }
  put('aê', 'a\u0306'); [...'éèúüë'].forEach((m, i) => put('a' + m, 'a\u0306' + TONE[i]));
  for (const [a, b] of [...solo]) { solo.set(up(a), up(b)); back.set(b, a); back.set(up(b), up(a)); }
}
function fromVni(s: string): string {
  let o = ''; const c = [...s.normalize('NFC')];
  for (let i = 0; i < c.length; i++) { const p = c[i + 1] && pair.get(c[i] + c[i + 1]); if (p) { o += p; i++; } else o += solo.get(c[i]) ?? c[i]; }
  return o;
}
/** Một chữ Unicode viết theo VNI; null: không có. */
export const toVni = (ch: string): string | null => back.get(ch) ?? null;

const ABC = new Map<string, string>();
[...'¸µ¶·¹¨¾»¼½Æ©ÊÇÈÉË®ÐÌÎÏÑªÕÒÓÔÖÝ×ØÜÞãßáâä«èåæçé¬íêëìîóïñòô\u00adøõö÷ùýúûüþ¡¢§£¤¥¦'].forEach((c, i) => ABC.set(c, [...'áàảãạăắằẳẵặâấầẩẫậđéèẻẽẹêếềểễệíìỉĩịóòỏõọôốồổỗộơớờởỡợúùủũụưứừửữựýỳỷỹỵĂÂĐÊÔƠƯ'][i]));
export function toUni(s: string, code: OldCode): string {
  if (code === 'vni') return fromVni(s);
  const o = [...s].map(c => ABC.get(c) ?? c).join(''); return code === 'tcvnH' ? up(o) : o;
}

const HIGH = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
/** Mã byte của chữ theo bảng Windows 1252, rồi 1258 cho chữ Việt. */
export const byteOf = (c: number, ch: string) => (c < 128 || (c > 159 && c < 256) ? c : (() => { const i = HIGH.indexOf(ch); if (i >= 0) return 128 + i; return { Ă: 0xc3, ă: 0xe3, Đ: 0xd0, đ: 0xf0, Ơ: 0xd5, ơ: 0xf5, Ư: 0xdd, ư: 0xfd, '₫': 0xfe, '\u0300': 0xcc, '\u0309': 0xd2, '\u0303': 0xde, '\u0301': 0xec, '\u0323': 0xf2 }[ch] ?? -1; })());
