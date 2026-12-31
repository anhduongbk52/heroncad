import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ISSUES, issueUrl } from '../src/core/issue';
import { Runner } from '../src/core/runner';
import { Doc } from '../src/core/doc';

const { makeFilter, makeLog, wordsOf } = createRequire(import.meta.url)('../electron/errlog.cjs') as any;
const words = wordsOf('function readDxf(a){ return a.loops.map(x => x.name) } class Doc { commit() {} } h.doc.put(1)'), files = new Set(['index-AbC123.js', 'main.cjs']);
const templates = [['Khối "{0}" không có trong bản vẽ.', 'Block "{0}" is not in the drawing.'], ['{0}: {1}', '{0}: {1}'], ['Block "{0}" is not in the drawing.', 'Block "{0}" is not in the drawing.']];
const dirs: string[] = [], open = (o = {}) => { const dir = mkdtempSync(join(tmpdir(), 'heron-log-')); dirs.push(dir); return { dir, log: makeLog({ dir: join(dir, 'logs'), version: '9.9.9', load: () => ({ words, files, templates }), ...o }) }; };
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
// Tên bịa, không có trong mã nguồn
const SECRET = ['NguyenVanBi', 'Bản vẽ nhà máy', 'ban-ve', 'KHOI_BIMAT', 'TuongLop', 'MAY-CUA-BI', 'du an', 'gõ gì đó'];
const errors = () => { const st = `\n    at readDxf (file:///C:/Users/NguyenVanBi/AppData/Local/HeronCAD/resources/app.asar/dist/assets/index-AbC123.js:12:3456)\n    at KHOI_BIMAT (C:\\Users\\NguyenVanBi\\du an\\ban-ve.js:1:2)\n    at Object.commit [as TuongLop] (file:///C:/du an (cũ)/main.cjs:5:6)\n    at Array.map (<anonymous>)\n    at async KHOI_BIMAT.TuongLop (index-AbC123.js:7:8)`;
  return [["ENOENT: no such file or directory, open 'C:\\Users\\NguyenVanBi\\Bản vẽ nhà máy.dxf'", 'ENOENT'], ["Cannot read properties of undefined (reading 'TuongLop')"], ['a.KHOI_BIMAT.map is not a function'], ['TuongLop is not defined'], ['Khối "KHOI_BIMAT" không có trong bản vẽ.'], ['Block "KHOI_BIMAT" is not in the drawing.'], [`Unexpected token 'B', "Bản vẽ nhà máy" is not valid JSON`], ['gõ gì đó'], ['KHOI_BIMAT: TuongLop'], ["Cannot access 'KHOI_BIMAT' before initialization"], ["Failed to execute 'TuongLop' on 'NguyenVanBi': gõ gì đó"], ["Cannot destructure property 'TuongLop' of 'KHOI_BIMAT' as it is undefined."], ['spawn C:\\du an\\MAY-CUA-BI.exe ENOENT', 'ENOENT'], ['Uncaught Error: gõ gì đó\n    at KHOI_BIMAT (C:\\du an\\TuongLop.js:1:1)'], ['NguyenVanBi']].map(([m, code]) => ({ name: 'KHOI_BIMAT', message: m, code: code ?? 'NguyenVanBi', stack: `Error: ${m}${st}` })); };

describe('log lỗi', () => {
  it('không để lọt đường dẫn, tên file, tên khối, tên layer, tên người dùng, chữ đã gõ', async () => {
    const { log } = open(); log.init(templates, ['LINE']); for (const error of errors()) expect(log.add({ kind: 'open', error, cmds: ['LINE', 'KHOI_BIMAT', 'gõ gì đó'] })).toBeTruthy();
    log.add({ kind: 'crash', extra: { type: 'GPU', reason: 'crashed', exitCode: 5, name: 'NguyenVanBi', serviceName: 'C:\\du an' } }); await log.flush();
    const t = readFileSync(log.file, 'utf8') + log.report(100); for (const s of [...SECRET, 'Users', 'C:']) expect(t.toLowerCase(), s).not.toContain(s.toLowerCase()); expect(t).toContain('type GPU, reason crashed, exitCode 5');
  });
  it('giữ phần cần để sửa lỗi', () => {
    const f = makeFilter({ words, files, templates }), [a, b, , , c] = errors();
    expect(f.message(a.message)).toBe('ENOENT, open'); expect(f.message("Cannot read properties of undefined (reading 'name')")).toBe("Cannot read properties of undefined (reading 'name')"); expect(f.message(b.message)).toBe("Cannot read properties of undefined (reading '?')"); expect(f.message('h.doc.put is not a function')).toBe('?.doc.put is not a function'); expect(f.message(c.message)).toBe('Block "{0}" is not in the drawing.'); expect(f.message('Maximum call stack size exceeded')).toBe('Maximum call stack size exceeded');
    expect(f.stack(a.stack)).toEqual(['readDxf (index-AbC123.js:12:3456)', '? ((other))', 'Object.commit (main.cjs:5:6)', 'Array.map (<anonymous>)', 'async ?.? (index-AbC123.js:7:8)']);
  });
  it('tên hai ký tự trùng tên trong mã đã rút gọn thì bỏ khỏi câu báo, vẫn giữ trong ngăn xếp', () => {
    const f = makeFilter({ words: new Set([...words, 'C1', 'An', 'x']), files, templates }); for (const n of ['C1', 'An']) { expect(f.message(`Cannot read properties of undefined (reading '${n}')`)).toBe("Cannot read properties of undefined (reading '?')"); expect(f.message(`${n}.x is not a function`)).toBe('?.x is not a function'); expect(f.message(`Cannot access '${n}' before initialization`)).toBe("Cannot access '?' before initialization"); }
    expect(f.message("Cannot read properties of null (reading 'x')")).toBe("Cannot read properties of null (reading 'x')"); expect(f.stack('Error\n    at An (file:///x/index-AbC123.js:12:3456)')).toEqual(['An (index-AbC123.js:12:3456)']);
  });
  it('gộp lỗi lặp, chỉ mời báo lỗi của chương trình, một lần mỗi loại', () => {
    const { log } = open(), error = new TypeError("Cannot read properties of null (reading 'name')"); expect(log.add({ kind: 'window', error })).toEqual({ fresh: true, bug: true }); expect(log.add({ kind: 'window', error, n: 500 })).toEqual({ fresh: false, bug: true }); expect(log.count()).toBe(1); expect(log.report()).toContain('x501');
    expect(log.add({ kind: 'save', error: errors()[0] }).bug).toBe(false); expect(log.add({ kind: 'lạ', error })).toBeNull();
  });
  it('giới hạn dung lượng, bỏ mục cũ, đọc lại được, xóa được', async () => {
    const { dir, log } = open(); for (let i = 0; i < 130; i++) log.add({ kind: 'open', error: { name: 'TypeError', message: 'x', stack: `at readDxf (main.cjs:${i}:1)` } }); expect(log.count()).toBe(100); await log.flush();
    const again = makeLog({ dir: join(dir, 'logs'), version: '9.9.9', load: () => ({ words, files }) }); expect(again.count()).toBe(100); expect(again.report(1)).toContain('main.cjs:129:1'); await again.clear(); expect(existsSync(again.file)).toBe(false); expect(again.count()).toBe(0);
  });
  it('log hỏng hoặc không ghi được thì vẫn chạy tiếp', async () => {
    const { dir, log } = open(); mkdirSync(join(dir, 'logs')); writeFileSync(log.file, 'hỏng\n{"a":1}\nnull\n'); expect(log.count()).toBe(0); expect(log.add({ kind: 'main', error: null })).toBeTruthy(); expect(log.add({ kind: 'main', error: 'x' })).toBeTruthy();
    writeFileSync(join(dir, 'file'), ''); const bad = makeLog({ dir: join(dir, 'file', 'logs'), version: '1', load: () => ({ words, files }) }); expect(bad.add({ kind: 'main', error: new Error('x'), sync: true })).toBeTruthy(); await bad.flush();
    expect(makeLog({ dir, version: '1', load() { throw new Error('x'); } }).add({ kind: 'main', error: new Error('x') })).toBeNull();
  });
  it('lệnh ném lỗi thì báo ra ngoài và hoàn lại bản vẽ', () => {
    const d = new Doc(), h = new Runner(d), got: unknown[] = [], ran: string[] = []; h.onError = e => got.push(e); h.onRun = n => ran.push(n); const old = console.error; console.error = () => {};
    try { h.register([{ name: 'HONG', label: '', aliases: [], group: '', run: function* () { throw new TypeError('x'); } }] as never); h.start('HONG'); } finally { console.error = old; } expect(got).toHaveLength(1); expect(ran).toEqual(['HONG']); expect(h.active).toBeNull();
  });
});
it('địa chỉ báo lỗi: vừa giới hạn của Windows, phần cắt có lời nhắc', () => {
  const s = issueUrl({ lang: 'en', what: 'a & b', log: 'x\ny', more: '(more)' }); expect(s.cut).toBe(false); const q = new URL(s.url).searchParams; expect(s.url.startsWith(ISSUES)).toBe(true); expect([q.get('template'), q.get('what'), q.get('log')]).toEqual(['bug_report.yml', 'a & b', 'x\ny']);
  for (const [what, log] of [['ế'.repeat(3000), 'dòng\n'.repeat(900)], ['', 'a\n'.repeat(4000)], ['😀'.repeat(900), ''], ['\ud800', 'x'.repeat(5000)]]) { const u = issueUrl({ lang: 'vi', what, log, more: '(Đã rút gọn, hãy dán phần đầy đủ vào đây)' }); expect(u.cut).toBe(true); expect(u.url.length).toBeLessThanOrEqual(2000); expect(u.url).toContain(encodeURIComponent('Đã rút gọn')); expect(new URL(u.url).searchParams.get('template')).toBe('bao_loi.yml'); }
});
