/** Địa chỉ trang báo lỗi trên GitHub với nội dung điền sẵn. Người dùng xem lại và tự bấm gửi ở đó. */
export const ISSUES = 'https://github.com/anhduongbk52/heroncad/issues/new?';
/** Windows chỉ nhận địa chỉ tới 2081 ký tự; chữ có dấu tốn tới 9 ký tự mỗi chữ. */
const LIMIT = 2000;
/** Phần đầu của s mà khi mã hóa không quá max ký tự, cắt ở cuối dòng nếu được. */
function head(s: string, max: number): string {
  if (encodeURIComponent(s).length <= max) return s;
  let out = '', n = 0; for (const c of s) { n += encodeURIComponent(c).length; if (n > max) break; out += c; }
  const i = out.lastIndexOf('\n'); return i > out.length / 2 ? out.slice(0, i) : out;
}
/** cut: có phần không vừa địa chỉ, người dùng phải dán thêm. more: câu nhắc đặt ở chỗ bị cắt. */
export function issueUrl(o: { lang: string; what: string; log: string; more: string }): { url: string; cut: boolean } {
  const well = (s: string) => s.replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '?'), what = well(o.what).trim(), log = well(o.log).trim();
  const make = (w: string, l: string) => `${ISSUES}template=${o.lang === 'vi' ? 'bao_loi.yml' : 'bug_report.yml'}&what=${encodeURIComponent(w)}&log=${encodeURIComponent(l)}`, full = make(what, log);
  if (full.length <= LIMIT) return { url: full, cut: false };
  const room = LIMIT - make('', '').length - 2 * encodeURIComponent('\n' + o.more).length, fit = (s: string, max: number) => { const t = head(s, max); return t === s ? s : `${t}\n${o.more}`; };
  const w = fit(what, Math.max(room / 2, room - encodeURIComponent(log).length)); return { url: make(w, fit(log, Math.max(0, room - encodeURIComponent(w).length))), cut: true };
}
