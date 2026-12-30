/** Lệnh do người dùng cài, thường do trợ lý AI viết: hỏi tham số như lệnh có sẵn rồi chạy mã trong vùng cách ly. */
import { tr } from './lang';
import { Pt } from './geom';
import { G, askNum, askOpt, askPt, isPt, select } from './ask';
import { isPick, pickOne } from './commands2';
import { McpError } from './mcp';
import type { Cmd, Command, Runner } from './runner';

export type Param = { key: string; prompt: string } & (
  | { type: 'point'; /** Tên tham số điểm trước đó để kéo dây từ đó. */ base?: string }
  | { type: 'number'; def?: number; min?: number; max?: number; integer?: boolean }
  | { type: 'text'; def?: string }
  | { type: 'choice'; options: Record<string, string>; def: string }
  | { type: 'select' } | { type: 'pick' });
export interface UserCmd { name: string; aliases: string[]; label: string; description: string; params: Param[]; code: string }
export type Args = Record<string, unknown>;

const bad = (m: string): never => { throw new McpError(m); };
const WORD = /^[A-Z][A-Z0-9_-]{0,30}$/, KEY = /^[A-Za-z_][A-Za-z0-9_]{0,30}$/, OPT = /^[A-Z0-9]{1,8}$/;
const TYPES = ['point', 'number', 'text', 'choice', 'select', 'pick'];
type J = Record<string, unknown>;
const text = (o: J, k: string, max: number, def?: string) => { const v = o[k] ?? def; return typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : bad(tr`"${k}" phải là chuỗi không trống, dài tối đa ${max} ký tự.`); };
const line = (o: J, k: string, max: number, def?: string) => text(o, k, max, def).replace(/\s+/g, ' ');
const optNum = (o: J, k: string) => { const v = o[k]; return v === undefined || v === null ? undefined : typeof v === 'number' && Number.isFinite(v) ? v : bad(tr`"${k}" phải là số.`); };

function param(v: unknown, before: Param[]): Param {
  const o = (v && typeof v === 'object' && !Array.isArray(v) ? v : bad(tr('Tham số phải là một đối tượng JSON.'))) as J, key = String(o.key ?? ''), type = String(o.type ?? ''), prompt = line(o, 'prompt', 120, key || undefined);
  if (!KEY.test(key) || key in Object.prototype || before.some(p => p.key === key)) bad(tr`Tên tham số "${key}" không hợp lệ hoặc bị trùng.`);
  if (type === 'point') { const b = o.base ?? undefined; if (b !== undefined && !before.some(p => p.key === b && p.type === 'point')) bad(tr`"base" phải là tên một tham số điểm đứng trước.`); return { key, prompt, type, ...(b !== undefined && { base: String(b) }) }; }
  if (type === 'number') {
    const p = { key, prompt, type, def: optNum(o, 'default'), min: optNum(o, 'min'), max: optNum(o, 'max'), integer: o.integer === true } as const;
    if (p.def !== undefined && wrong(p, p.def)) bad(tr`Giá trị mặc định của "${key}" không hợp lệ.`);
    return p;
  }
  if (type === 'text') return { key, prompt, type, ...(o.default !== undefined && { def: String(o.default).slice(0, 500) }) };
  if (type === 'choice') {
    const e = Object.entries((o.options ?? {}) as J).map(([k, l]) => [k.toUpperCase(), String(l).slice(0, 60)] as const), def = String(o.default ?? e[0]?.[0] ?? '').toUpperCase();
    if (e.length < 2 || e.length > 12 || !e.every(([k]) => OPT.test(k)) || !e.some(([k]) => k === def)) bad(tr`"options" của "${key}" phải có 2-12 lựa chọn dạng {"A": "nhãn"}, phím là chữ hoặc số.`);
    return { key, prompt, type, options: Object.fromEntries(e), def };
  }
  return type === 'select' || type === 'pick' ? { key, prompt, type } : bad(tr`Kiểu tham số "${type}" không có. Dùng một trong: ${TYPES.join(', ')}.`);
}
export function parseParams(v: unknown): Param[] {
  const ps: Param[] = [], raw = Array.isArray(v) ? v : [];
  if (raw.length > 20) bad(tr('Tối đa 20 tham số.'));
  for (const p of raw) ps.push(param(p, ps));
  return ps;
}
/** Kiểm tra định nghĩa lệnh từ bên ngoài; taken: từ đã là lệnh có sẵn hoặc của lệnh khác. */
export function parseCmd(v: unknown, taken: (w: string) => boolean = () => false): UserCmd {
  const o = (v && typeof v === 'object' ? v : {}) as J, name = String(o.name ?? '').trim().toUpperCase(), aliases = [...new Set((Array.isArray(o.aliases) ? o.aliases : []).map(a => String(a).trim().toUpperCase()))].filter(a => a !== name);
  if (aliases.length > 3) bad(tr('Tối đa 3 tên viết tắt.'));
  for (const w of [name, ...aliases]) { if (!WORD.test(w)) bad(tr`Tên lệnh "${w}" chỉ gồm chữ không dấu, số, - và _, bắt đầu bằng chữ.`); if (taken(w)) bad(tr`"${w}" đã là tên của một lệnh khác. Hãy chọn tên khác.`); }
  const ps = parseParams(o.params);
  return { name, aliases, label: line(o, 'label', 60), description: text(o, 'description', 500), params: ps, code: text(o, 'code', 100000) };
}
/** Dạng JSON như lúc cài: đọc lại được bằng parseCmd. */
export const plainCmd = (c: UserCmd) => ({ ...c, params: c.params.map(p => { if (!('def' in p)) return p; const { def, ...r } = p; return { ...r, ...(def !== undefined && { default: def }) }; }) });
/** Lời báo nếu n không hợp với tham số số p. */
function wrong(p: Param & { type: 'number' }, n: number): string | null {
  if (p.integer && !Number.isInteger(n)) return tr('Hãy nhập số nguyên.');
  if (p.min !== undefined && n < p.min) return tr`Giá trị phải từ ${p.min} trở lên.`;
  return p.max !== undefined && n > p.max ? tr`Giá trị phải từ ${p.max} trở xuống.` : null;
}
/** Tham số do trợ lý truyền thẳng, không qua dòng lệnh. */
export function checkArgs(c: UserCmd, v: unknown): Args {
  const o = (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as J, out: Args = {}, id = (n: unknown) => Number.isInteger(n);
  for (const k of Object.keys(o)) if (!c.params.some(p => p.key === k)) bad(tr`Lệnh ${c.name} không có tham số "${k}". Có: ${c.params.map(p => p.key).join(', ') || '-'}.`);
  for (const p of c.params) {
    const x = o[p.key] ?? ('def' in p ? p.def : undefined), no = (m: string) => bad(`${p.key}: ${m}`);
    if (x === undefined) no(tr('thiếu giá trị.'));
    if (p.type === 'number') { const m = typeof x === 'number' && Number.isFinite(x) ? wrong(p, x) : tr`"${p.key}" phải là số.`; if (m) no(m); }
    else if (p.type === 'point' ? !(Array.isArray(x) && x.length >= 2 && x.every(Number.isFinite)) : p.type === 'select' ? !(Array.isArray(x) && x.every(id)) : p.type === 'pick' ? !id(x) : p.type === 'choice' ? !(typeof x === 'string' && Object.hasOwn(p.options, x)) : typeof x !== 'string') no(tr('giá trị không đúng kiểu.'));
    out[p.key] = x;
  }
  return out;
}

/** Hỏi lần lượt các tham số; null khi người dùng nhấn Enter ở chỗ bắt buộc phải nhập. mem giữ giá trị lần trước làm mặc định. */
export function* gather(h: Runner, c: Pick<UserCmd, 'params'>, mem: Args): G<Args | null> {
  const out: Args = {}, pts = new Map<string, Pt>();
  for (const p of c.params) {
    if (p.type === 'point') { const a = yield* askPt(p.prompt, p.base ? { base: pts.get(p.base) } : {}); if (!isPt(a)) return null; pts.set(p.key, a); out[p.key] = [a.x, a.y]; }
    else if (p.type === 'number') for (;;) { const n = yield* askNum(p.prompt, (mem[p.key] as number | undefined) ?? p.def); if (n === null) return null; const m = wrong(p, n); if (m) { h.log(m, true); continue; } out[p.key] = mem[p.key] = n; break; }
    else if (p.type === 'choice') out[p.key] = mem[p.key] = yield* askOpt(p.prompt, p.options, (mem[p.key] as string | undefined) ?? p.def);
    else if (p.type === 'text') { const a = yield { kind: 'text', free: true, msg: p.prompt, def: (mem[p.key] as string | undefined) ?? p.def }; if (!a || !('text' in a)) return null; out[p.key] = mem[p.key] = a.text; }
    else if (p.type === 'select') { const es = yield* select(h, p.prompt); if (!es.length) return null; out[p.key] = es.map(e => e.id); }
    else { const a = yield* pickOne(h, p.prompt); if (!isPick(a)) return null; out[p.key] = a.e.id; }
  }
  return out;
}
/** Lệnh gõ được ở dòng lệnh. launch chạy mã sau khi lệnh đã kết thúc và bản vẽ rảnh. */
export function toCommand(c: UserCmd, launch: (c: UserCmd, a: Args) => void): Command {
  const mem: Args = {};
  return { name: c.name, aliases: c.aliases, label: c.label, group: MINE, run: function* (h: Runner): Cmd { const a = yield* gather(h, c, mem); if (a) queueMicrotask(() => launch(c, a)); } };
}
export const MINE = tr('Lệnh của tôi');
