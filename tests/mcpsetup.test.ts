import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
const { setup } = createRequire(import.meta.url)('../electron/mcp-setup.cjs') as { setup(exe: string, script: string, win?: boolean): { file: string; codex: string; claude: string } };
it('khai báo MCP giữ nguyên đường dẫn có dấu cách, $ và nháy đơn', () => {
  const a = setup('C:\\Users\\A B\\HeronCAD.exe', 'C:\\Users\\A B\\mcp.cjs', true);
  expect(a.codex).toBe(`[mcp_servers.heroncad]\ncommand = 'C:\\Users\\A B\\HeronCAD.exe'\nargs = ['C:\\Users\\A B\\mcp.cjs']\nenv = { ELECTRON_RUN_AS_NODE = "1" }\ntool_timeout_sec = 330\n`);
  expect(a.claude).toBe(`claude mcp add --scope user heroncad --env ELECTRON_RUN_AS_NODE=1 -- 'C:\\Users\\A B\\HeronCAD.exe' 'C:\\Users\\A B\\mcp.cjs'`);
  const b = setup("C:\\O'Neil\\$x.exe", 'm.cjs', true); expect(b.codex).toContain(`command = "C:\\\\O'Neil\\\\$x.exe"`); expect(b.claude).toContain(`'C:\\O''Neil\\$x.exe'`);
  expect(setup("/o'n/h", 'm', false).claude).toContain(`'/o'\\''n/h'`);
  expect(a.file).toMatch(/config\.toml$/);
});
