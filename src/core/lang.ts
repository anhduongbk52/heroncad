/** Ngôn ngữ giao diện. Mã nguồn viết tiếng Việt, tr() đổi sang ngôn ngữ đang chọn; đổi ngôn ngữ có hiệu lực khi nạp lại cửa sổ. */
import { EN } from './en';

export type Lang = 'vi' | 'en';
export const LANGS: [Lang, string][] = [['vi', 'Tiếng Việt'], ['en', 'English']];
const KEY = 'vicad.language', isLang = (v: unknown): v is Lang => LANGS.some(([l]) => l === v);
/** Mặc định là tiếng Anh, cho tới khi người dùng tự chọn. */
function first(): Lang { try { const s = localStorage.getItem(KEY); return isLang(s) ? s : 'en'; } catch { return 'vi'; } } // không có trình duyệt (test) thì giữ nguyên câu gốc
export const lang: Lang = first();
/** Ngôn ngữ sẽ dùng từ lần nạp sau. */
export const nextLang = (): Lang => { try { const s = localStorage.getItem(KEY); return isLang(s) ? s : lang; } catch { return lang; } };
export function saveLang(l: Lang) { try { localStorage.setItem(KEY, l); } catch { /* không lưu được thì bỏ qua */ } }
export const locale = lang === 'vi' ? 'vi-VN' : 'en-GB';

export const fill = (s: string, v: readonly unknown[]) => s.replace(/\{(\d)\}/g, (_, i) => String(v[+i]));
export const keyOf = (s: readonly string[]) => s.reduce((a, b, i) => `${a}{${i - 1}}${b}`);
/** tr('câu', ngữ cảnh?) hoặc tr`câu có ${giá trị}`. Câu chưa dịch thì giữ tiếng Việt. */
export function tr(s: string, ctx?: string): string;
export function tr(s: TemplateStringsArray, ...v: unknown[]): string;
export function tr(s: string | TemplateStringsArray, ...v: unknown[]): string {
  if (typeof s === 'string') return lang === 'vi' ? s : (v[0] !== undefined ? EN[`${v[0]}|${s}`] : undefined) ?? EN[s] ?? s;
  const k = keyOf(s);
  return fill(lang === 'vi' ? k : EN[k] ?? k, v);
}
