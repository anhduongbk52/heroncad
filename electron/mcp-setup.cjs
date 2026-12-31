/** Đoạn khai báo cầu MCP cho trợ lý ngoài HeronCAD, ghi sẵn đường dẫn thật của bản đang chạy. */
const os = require('node:os'), path = require('node:path');

/** Chuỗi TOML: nháy đơn giữ nguyên dấu \, chỉ dùng nháy kép khi đường dẫn có nháy đơn. */
const toml = s => (s.includes("'") ? JSON.stringify(s) : `'${s}'`);
/** Tham số cho PowerShell hoặc sh, không ký tự nào bên trong bị hiểu là biến. */
const shell = (s, win) => `'${s.replace(/'/g, win ? "''" : "'\\''")}'`;
const configFile = () => path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'config.toml');
const setup = (exe, script, win = process.platform === 'win32') => ({
  file: configFile(),
  codex: `[mcp_servers.heroncad]\ncommand = ${toml(exe)}\nargs = [${toml(script)}]\nenv = { ELECTRON_RUN_AS_NODE = "1" }\ntool_timeout_sec = 330\n`,
  claude: `claude mcp add --scope user heroncad --env ELECTRON_RUN_AS_NODE=1 -- ${shell(exe, win)} ${shell(script, win)}`,
});
module.exports = { setup, configFile };
