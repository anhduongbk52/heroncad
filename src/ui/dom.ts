type Kid = Node | string | null | undefined | false;
type P<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'style'>> & { style?: string; html?: string };
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: P<K> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag), { style, html, ...rest } = props;
  if (style) n.style.cssText = style;
  if (html) n.innerHTML = html; // chỉ dùng cho biểu tượng tĩnh
  Object.assign(n, rest);
  n.append(...kids.filter((k): k is Node | string => !!k || k === ''));
  return n;
}
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Hộp thoại; trả về khóa của nút được bấm, null nếu nhấn Esc. */
export function ask(title: string, body: string, buttons: [string, string][]): Promise<string | null> {
  return new Promise(res => {
    const d = el('dialog', {}, el('h2', {}, title), el('p', {}, body));
    const f = el('form', { method: 'dialog' }, ...buttons.map(([v, l], i) => el('button', { value: v, className: i === buttons.length - 1 ? 'main' : '' }, l)));
    d.append(f); document.body.append(d);
    d.onclose = () => { d.remove(); res(d.returnValue || null); };
    d.showModal(); (f.lastElementChild as HTMLElement).focus();
  });
}
