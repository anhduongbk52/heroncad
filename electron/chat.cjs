/**
 * Khung chat: nối giao diện với trợ lý người dùng chọn, Claude Code hoặc Codex, đã tự cài và tự đăng nhập trên máy.
 * HeronCAD không đọc, không giữ thông tin đăng nhập nào; việc đăng nhập do chính các chương trình đó làm.
 */
const { tr } = require('./lang.cjs');
const { app, ipcMain, shell } = require('electron');
const fs = require('node:fs'), path = require('node:path');

/** Một cuộc trò chuyện cho mỗi cửa sổ: trợ lý đang chọn, phần đang chạy và mã phiên để nối lại. */
const talks = new Map();
module.exports = function chat({ owns }) {
  const cwd = path.join(app.getPath('userData'), 'chat'); fs.mkdirSync(cwd, { recursive: true });
  const ais = { claude: require('./chat-claude.cjs')({ cwd }), codex: require('./chat-codex.cjs')({ cwd, version: app.getVersion(), browse: u => shell.openExternal(u) }) };
  const end = t => { const r = t.run; t.run = null; t.busy = t.stopped = false; r?.end(); };
  const mine = e => { if (!owns(e.sender)) throw new Error('chat'); let t = talks.get(e.sender.id); if (!t) { talks.set(e.sender.id, (t = { ai: 'claude', run: null, session: null, busy: false, stopped: false })); const id = e.sender.id; e.sender.once('destroyed', () => { end(t); talks.delete(id); }); } return t; };
  function start(wc, t) {
    const tell = e => { if (!wc.isDestroyed()) wc.send('chat', e); };
    const run = ais[t.ai].talk({ window: wc.id, session: t.session, on: e => {
      if (t.run !== run) return;
      if (e.t === 'session') { t.session = e.id; return; }
      const gone = e.t === 'gone'; if (gone) t.run = null;
      if (!gone && e.t !== 'end') return tell(e);
      const { busy, stopped } = t; t.busy = t.stopped = false;
      if (busy) tell(stopped ? { t: 'end', error: null, stopped: true } : { t: 'end', error: e.error });
    } });
    t.run = run;
  }
  ipcMain.handle('chat-status', (e, ai) => { const t = mine(e); if (!Object.hasOwn(ais, ai)) throw new Error('chat'); if (t.ai !== ai) { end(t); t.ai = ai; t.session = null; } return ais[ai].status(); });
  ipcMain.handle('chat-login', e => ais[mine(e).ai].login());
  ipcMain.handle('chat-new', e => { const t = mine(e); end(t); t.session = null; });
  ipcMain.handle('chat-list', e => ais[mine(e).ai].list());
  ipcMain.handle('chat-open', async (e, id) => {
    const t = mine(e), ai = t.ai, old = await ais[ai].load(id); if (!old || t.ai !== ai) throw new Error(tr('Không tìm thấy cuộc chat này.'));
    if ([...talks.values()].some(x => x !== t && x.session === id)) throw new Error(tr('Cuộc chat này đang mở ở cửa sổ khác.'));
    end(t); t.session = id; return old;
  });
  ipcMain.handle('chat-send', (e, { text, state }) => {
    const t = mine(e); if (typeof text !== 'string' || !text.trim() || text.length > 100000) throw new Error(tr('Tin nhắn trống hoặc quá dài.'));
    if (t.busy) throw new Error(tr('AI đang trả lời. Hãy đợi hoặc bấm Dừng.'));
    if (!t.run) start(e.sender, t);
    t.busy = true; t.run.send(text, state);
  });
  ipcMain.handle('chat-stop', e => { const t = mine(e); if (!t.run || !t.busy || t.stopped) return; t.stopped = true; t.run.stop(); });
  app.on('will-quit', () => { talks.forEach(end); for (const a of Object.values(ais)) a.close(); });
};
