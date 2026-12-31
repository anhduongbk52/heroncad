import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const { filesOf } = createRequire(import.meta.url)('../electron/openargs.cjs') as { filesOf(argv: string[], cwd: string): string[] };
it('lấy đúng bản vẽ từ dòng lệnh của Windows', () => {
  const a = resolve('thư mục', 'Bản vẽ 1.DWG'), cwd = resolve('.');
  expect(filesOf(['HeronCAD.exe', a, a.toUpperCase(), '--flag=x.dxf', '-psn.dwg', 'ghi chú.txt', '.', 'b.dxf'], cwd)).toEqual([a, resolve(cwd, 'b.dxf')]);
  expect(filesOf(['x.dwg'], cwd)).toEqual([]); // tên chương trình không phải bản vẽ
});
it('bộ cài không giành file của AutoCAD và gỡ chỉ phần của mình', () => {
  const s = readFileSync('build/installer.nsh', 'utf8'), pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  expect(s).not.toMatch(/WriteReg\w+ SHELL_CONTEXT "Software\\Classes\\\.[^"\\]+" /); expect(s).not.toMatch(/DeleteRegKey[^\n]*Classes\\\./); expect(pkg.build.fileAssociations ?? pkg.build.win.fileAssociations).toBeUndefined();
});
