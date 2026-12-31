import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseSync } from 'rolldown/utils';
import { afterEach, expect, it, vi } from 'vitest';
import { EN } from '../src/core/en';
import { keyOf } from '../src/core/lang';

/** Chữ cái có dấu tiếng Việt; Ø, × và Δ không tính. */
const VN = /[À-ÖÙ-Ýà-öø-ɏḀ-ỹ]/, holes = (s: string) => [...new Set(s.match(/\{\d\}/g) ?? [])].sort().join();
/** Mọi câu trong mã nguồn: khóa dịch, có được bọc bằng tr() chưa, ngữ cảnh. */
function scan(dir: string, skip: RegExp) {
  const out: { at: string; key: string; wrapped: boolean; ctx?: string }[] = [];
  for (const f of readdirSync(dir)) {
    if (!/\.(ts|cjs)$/.test(f) || skip.test(f)) continue;
    const src = readFileSync(`${dir}/${f}`, 'utf8');
    const walk = (x: any, par: any) => {
      if (!x || typeof x !== 'object') return;
      if (Array.isArray(x)) { x.forEach(y => walk(y, par)); return; }
      const tpl = x.type === 'TemplateLiteral', key: string = tpl ? keyOf(x.quasis.map((q: any) => q.value.cooked)) : x.type === 'Literal' && typeof x.value === 'string' ? x.value : '';
      const wrapped = tpl ? par?.type === 'TaggedTemplateExpression' && par.tag.name === 'tr' : par?.type === 'CallExpression' && par.callee.name === 'tr' && par.arguments[0] === x;
      const isCtx = par?.type === 'CallExpression' && par.callee.name === 'tr' && par.arguments[1] === x;
      if (!isCtx && key && (wrapped || VN.test(key))) out.push({ at: `${f}:${src.slice(0, x.start).split('\n').length}`, key, wrapped, ctx: wrapped && !tpl ? par.arguments[1]?.value : undefined });
      for (const k in x) if (k !== 'type') walk(x[k], x);
    };
    walk(parseSync(f, src).program, null);
  }
  return out;
}
const web = [...scan('src/core', /^(en|lang|vn|spell)\.ts$/), ...scan('src/ui', /^$/)], main = scan('electron', /^lang\.cjs$/), mainEn: Record<string, string> = JSON.parse(readFileSync('electron/en.json', 'utf8'));
it('mọi câu tiếng Việt đều qua tr() và có bản tiếng Anh', () => {
  const both = 'Language / Ngôn ngữ';
  expect([...web, ...main].filter(s => !s.wrapped && s.key !== both).map(s => `${s.at} ${s.key}`)).toEqual([]);
  expect(web.filter(s => s.key !== both && !((s.ctx ? `${s.ctx}|${s.key}` : s.key) in EN)).map(s => `${s.at} ${s.key}`)).toEqual([]);
  expect(main.filter(s => !(s.key in mainEn)).map(s => `${s.at} ${s.key}`)).toEqual([]);
});
it('bản dịch giữ đủ chỗ điền, không còn tiếng Việt, không có câu thừa', () => {
  for (const [k, v] of [...Object.entries(EN), ...Object.entries(mainEn)]) { expect(holes(v), k).toBe(holes(k)); if (k !== 'Ngôn ngữ (Language)') expect(VN.test(v), v).toBe(false); expect(v.trim(), k).not.toBe(''); }
  const used = new Set(web.map(s => (s.ctx ? `${s.ctx}|${s.key}` : s.key))), usedMain = new Set(main.map(s => s.key));
  expect(Object.keys(EN).filter(k => !used.has(k))).toEqual([]); expect(Object.keys(mainEn).filter(k => !usedMain.has(k))).toEqual([]);
});
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
const boot = async (store: Record<string, string>) => {
  vi.resetModules(); vi.stubGlobal('localStorage', { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } });
  return import('../src/core/lang');
};
it('mặc định tiếng Anh, nhớ ngôn ngữ người dùng chọn', async () => {
  const a: Record<string, string> = { 'vicad.ui': '{}' }, m = await boot(a); expect(m.lang).toBe('en'); expect(m.nextLang()).toBe('en');
  m.saveLang('vi'); expect(m.lang).toBe('en'); expect(m.nextLang()).toBe('vi'); expect((await boot(a)).lang).toBe('vi');
});
it('lệnh chạy bằng tiếng Anh', async () => {
  const { tr } = await boot({}); const n = 3; expect(tr`Đã xóa ${n} đối tượng.`).toBe('Erased 3 object(s).'); expect(tr('Vuông góc')).toBe('Perpendicular'); expect(tr('Vuông góc', 'ortho')).toBe('Ortho');
  const { COMMANDS } = await import('../src/core/commands'); expect(COMMANDS.find(c => c.name === 'TRIM')!.label).toBe('Trim'); for (const c of COMMANDS) expect(VN.test(c.label + c.group), c.name).toBe(false);
});
it('cầu MCP trả lời theo ngôn ngữ', () => {
  const req = createRequire(import.meta.url); process.env.HERONCAD_LANG = 'en';
  try { const { TOOLS } = req('../electron/mcp-tools.cjs'); expect(TOOLS.length).toBeGreaterThan(10); expect(VN.test(JSON.stringify(TOOLS))).toBe(false); } finally { delete process.env.HERONCAD_LANG; }
});
