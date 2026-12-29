import { expect, it } from 'vitest';
import { pt } from '../src/core/geom';
import { line } from '../src/core/entities';
import { Doc } from '../src/core/doc';
import { Runner } from '../src/core/runner';
import { COMMANDS } from '../src/core/commands';
import { DEFAULTS, VARS, clean } from '../src/ui/config';
import { lookOf } from '../src/ui/cursor';

it('cấu hình hỏng hoặc thiếu quay về mặc định', () => {
  expect(clean(null)).toEqual(DEFAULTS); expect(clean({ cursor: 0, pickbox: 5.5, polar: 'x', bg: 'red', rclick: 'zz', grips: 1, saveMin: NaN })).toEqual(DEFAULTS);
  expect(clean({ cursor: 100, bg: '#000000', polar: 22.5, grips: false, rclick: 'menu', la: 1 })).toEqual({ ...DEFAULTS, cursor: 100, bg: '#000000', polar: 22.5, grips: false, rclick: 'menu' });
  expect(clean({ ortho: true, polarOn: true })).toMatchObject({ ortho: true, polarOn: false });
  const names = new Set(COMMANDS.flatMap(c => [c.name, ...c.aliases])); for (const [n] of VARS) expect(names.has(n)).toBe(false); expect(names.has('OP')).toBe(false);
});
it('con trỏ đổi theo bước của lệnh', () => {
  const h = new Runner(new Doc()); h.register(COMMANDS); h.doc.add(line(pt(0, 0), pt(9, 0))); h.doc.add(line(pt(0, 5), pt(9, 5)));
  expect(lookOf(h)).toEqual({ cross: true, box: true });
  h.submit('MA'); expect(lookOf(h)).toEqual({ cross: false, box: true, badge: undefined }); h.pick(1, pt(5, 0)); expect(lookOf(h)).toEqual({ cross: false, box: true, badge: 'brush' }); h.submit('S'); expect(lookOf(h)).toMatchObject({ cross: false, box: false }); h.cancel();
  h.submit('L'); expect(lookOf(h)).toEqual({ cross: true, box: false, badge: undefined }); h.cancel(); h.submit('E'); expect(lookOf(h).badge).toBe('erase'); h.cancel();
  h.submit('M'); expect(lookOf(h)).toMatchObject({ cross: false, box: true, badge: undefined }); h.sel.add(1); h.submit(''); expect(lookOf(h)).toMatchObject({ cross: true, box: false, badge: 'move' });
});
it('đổi tên từ VICAD: thiết lập và bản tự lưu được chép sang một lần, thư mục cũ giữ nguyên', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path'), { moveIn } = (await import('node:module')).createRequire(import.meta.url)('../electron/lang.cjs');
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'heroncad-test-')), old = path.join(base, 'vicad'), dir = path.join(base, 'heroncad'), put = (d: string, f: string, s: string) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), s); }, get = (d: string, f: string) => fs.readFileSync(path.join(d, f), 'utf8');
  try {
    expect(moveIn(dir)).toBe(false); expect(fs.existsSync(dir)).toBe(false);
    put(old, 'lang', 'vi'); put(old, 'autosave/1-1-1.json', '{}'); put(old, 'Local Storage/leveldb/1.log', 'a'); put(old, 'Local Storage/leveldb/LOCK', ''); put(old, 'Cache/x', 'x');
    expect(moveIn(dir)).toBe(true); expect([get(dir, 'lang'), get(dir, 'autosave/1-1-1.json'), get(dir, 'Local Storage/leveldb/1.log')]).toEqual(['vi', '{}', 'a']); expect(fs.existsSync(path.join(dir, 'Cache'))).toBe(false); expect(get(old, 'lang')).toBe('vi');
    put(dir, 'Local Storage/leveldb/1.log', 'b'); expect(moveIn(dir)).toBe(false); expect(get(dir, 'Local Storage/leveldb/1.log')).toBe('b');
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});
