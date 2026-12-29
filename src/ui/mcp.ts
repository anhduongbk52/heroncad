/** Phía cửa sổ của MCP: ghép phần lõi với thẻ bản vẽ, file và ảnh chụp. */
import { tr } from '../core/lang';
import { CORE, Ctx, McpError } from '../core/mcp';
import { Doc } from '../core/doc';
import { boundsOf } from '../core/ops';
import { sheetOf } from '../core/vport';
import { PAPERS, plot, plotHtml, plotLayout, scaleText } from '../core/plot';
import { THEMES, View } from './view';
import { mcpOn } from './config';
import { Script } from '../core/script';
import { runCode } from './sandbox';
import type { UserCmds } from './usercmd';
import { checkArgs, plainCmd } from '../core/usercmd';

export interface McpTab { id: number; doc: Doc; name: string; path?: string; dirty: boolean; current: boolean; /** Lệnh hoặc việc người dùng đang làm dở trên bản vẽ này. */ busy: string | null }
export interface McpApp {
  user: UserCmds;
  tabs(): McpTab[]; mem(): Ctx['mem']; changed(tab: McpTab): void; log(s: string): void; create(): number;
  open(path: string): Promise<{ id: number; notes: string }>;
  save(id: number, path?: string): Promise<string>;
}
type Bridge = Window & { desktop?: { onMcp?(f: (name: string, args: Record<string, unknown>) => Promise<unknown>): void } };

const windowOf = (v: unknown) => { if (v === undefined || v === null) return null; if (!Array.isArray(v) || v.length !== 4 || !v.every(n => typeof n === 'number' && Number.isFinite(n)) || v[0] === v[2] || v[1] === v[3]) throw new McpError(tr('"window" có dạng [x0, y0, x1, y1] và phải có diện tích.')); return { x0: Math.min(v[0], v[2]), y0: Math.min(v[1], v[3]), x1: Math.max(v[0], v[2]), y1: Math.max(v[1], v[3]) }; };
/** Ảnh nền sáng, không lưới, để mô hình đọc rõ nét. */
function shot(doc: Doc, a: Record<string, unknown>) {
  const w = windowOf(a.window), b = w ?? (doc.layout ? sheetOf(doc.layout) : boundsOf(doc.visible()));
  if (!b) throw new McpError(tr('Bản vẽ chưa có gì để xem.'));
  const W = Math.round(Math.min(2000, Math.max(200, typeof a.width === 'number' && Number.isFinite(a.width) ? a.width : 1200))), k = (b.y1 - b.y0) / Math.max(b.x1 - b.x0, 1e-9), H = Math.round(Math.min(W * 1.4, Math.max(W * 0.3, W * k)));
  const c = document.createElement('canvas'), v = new View(); c.width = W; c.height = H; v.w = W; v.h = H; v.theme = { ...THEMES.light, bg: '#ffffff' }; v.fit(b, w ? 1 : 0.94);
  v.render(c.getContext('2d')!, doc, { grid: false, lw: false });
  const x = v.box; return { image: c.toDataURL('image/png').split(',')[1], shown: [x.x0, x.y0, x.x1, x.y1].map(n => Number(n.toFixed(3))), pixels: [W, H] };
}
const TITLES: Record<string, string> = { heroncad_draw: tr('vẽ'), heroncad_update: tr('sửa'), heroncad_delete: tr('xóa'), heroncad_run: tr('chạy lệnh'), heroncad_layer: tr('sửa layer'), heroncad_undo: tr('hoàn tác') };
export async function handle(app: McpApp, name: string, a: Record<string, unknown>): Promise<unknown> {
  if (!mcpOn()) throw new McpError(tr('Người dùng đã tắt kết nối AI trong HeronCAD (lệnh OP, trang AI).'));
  const ts = app.tabs();
  if (name === 'heroncad_drawings') return ts.map(({ doc, busy, path, ...t }) => ({ ...t, ...(path && { path }), entities: doc.list().length, ...(busy && { busy }) }));
  if (name === 'heroncad_command_list') {
    app.user.reload(); const w = typeof a.name === 'string' ? a.name.trim().toUpperCase() : null, l = app.user.list.filter(c => !w || c.name === w || c.aliases.includes(w));
    if (w && !l.length) throw new McpError(tr`Chưa cài lệnh "${w}".`);
    return l.map(plainCmd).map(({ code, ...c }) => (w ? { ...c, code } : c));
  }
  if (name === 'heroncad_command_save') {
    const busy = ts.find(t => t.current)?.busy; if (busy) throw new McpError(tr`Người dùng đang làm dở trên bản vẽ này: ${busy}. Hãy đợi hoặc nhờ họ nhấn Esc.`);
    const r = await app.user.propose(a);
    if (!r.installed) throw new McpError(tr('Người dùng không cài lệnh này. Đừng đề nghị lại nếu họ không yêu cầu.'));
    app.log(r.updated ? tr`Đã cập nhật lệnh ${r.name}.` : tr`Đã cài lệnh ${r.name}. Gõ ${r.name} để chạy.`); return r;
  }
  if (name === 'heroncad_new') { const id = app.create(); app.log(tr('AI: mở bản vẽ mới.')); return { drawing: id }; }
  if (name === 'heroncad_open') { const r = await app.open(String(a.path)); app.log(tr`AI: mở ${a.path}.`); return { drawing: r.id, ...(r.notes && { notes: r.notes }) }; }
  const t = a.drawing === undefined ? ts.find(x => x.current) : ts.find(x => x.id === a.drawing);
  if (!t) throw new McpError(tr`Không có bản vẽ "${a.drawing}" trong cửa sổ này. Xem heroncad_drawings.`);
  if (name === 'heroncad_view') return shot(t.doc, a);
  if (name === 'heroncad_pdf') {
    const paper = a.paper === undefined ? 'A4' : String(a.paper), scale = a.scale === undefined ? null : Number(a.scale);
    if (!(paper in PAPERS) || (scale !== null && !(scale > 0 && Number.isFinite(scale)))) throw new McpError(tr('Khổ giấy hoặc tỷ lệ không hợp lệ.'));
    const lay = a.layout === undefined ? undefined : t.doc.layouts.find(l => l.name.toLowerCase() === String(a.layout).toLowerCase());
    if (a.layout !== undefined && !lay) throw new McpError(tr`Không có layout "${a.layout}".`);
    const p = lay ? plotLayout(t.doc, lay, a.mono !== false) : plot(t.doc, { paper, landscape: a.landscape !== false, margin: 10, window: windowOf(a.window), scale, mono: a.mono !== false });
    if (!p) throw new McpError(tr('Bản vẽ chưa có gì để in.'));
    app.log(tr`AI: xuất PDF ${a.path}.`);
    return { html: plotHtml(p, t.name), scale: scaleText(p.scale), clipped: p.clipped };
  }
  if (t.busy && (name === 'heroncad_save' || name === 'heroncad_code' || CORE[name]?.write)) throw new McpError(tr`Người dùng đang làm dở trên bản vẽ này: ${t.busy}. Hãy đợi hoặc nhờ họ nhấn Esc.`);
  if (name === 'heroncad_save') { const to = await app.save(t.id, a.path as string | undefined); app.log(tr`AI: lưu ${to}.`); return { path: to }; }
  if (name === 'heroncad_code') {
    let code = a.code, args: object = a.args && typeof a.args === 'object' ? a.args : {}, mine = '';
    if (a.command !== undefined) {
      app.user.reload(); const w = String(a.command).trim().toUpperCase(), c = app.user.list.find(c => c.name === w || c.aliases.includes(w));
      if (code !== undefined) throw new McpError(tr('Chỉ truyền "code" hoặc "command", không truyền cả hai.'));
      if (!c) throw new McpError(tr`Chưa cài lệnh "${w}".`);
      code = c.code; args = checkArgs(c, args); mine = c.label;
    }
    if (typeof code !== 'string' || !code.trim()) throw new McpError(tr('"code" phải là chuỗi.'));
    const secs = a.seconds === undefined ? 30 : Number(a.seconds), title = String(a.title ?? mine).replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!(secs >= 1 && secs <= 120)) throw new McpError(tr('"seconds" phải từ 1 đến 120.'));
    const s = new Script(t.doc, app.mem()), r = await runCode(code, s, secs, args), now = app.tabs().find(x => x.id === t.id);
    if (!now || now.doc !== t.doc) throw new McpError(tr('Bản vẽ đã bị đóng trong lúc mã đang chạy.'));
    if (now.busy && a.dry !== true) throw new McpError(tr`Người dùng đang làm dở trên bản vẽ này: ${now.busy}. Hãy đợi hoặc nhờ họ nhấn Esc.`);
    const v = t.doc.version, d = s.finish(a.dry === true);
    if (t.doc.version !== v) { app.log(tr`AI: chạy mã${title ? ` "${title}"` : ''}${now.current ? '' : tr` ở ${t.name}`}. Ctrl+Z để hoàn tác.`); app.changed(now); }
    return { result: r.result, ...(r.logs.length && { console: r.logs }), ...d };
  }
  const c = CORE[name];
  if (!c) throw new McpError(tr`Không có công cụ ${name}.`);
  const v = t.doc.version;
  try { const r = c.run({ doc: t.doc, mem: app.mem() }, a); if (c.write && t.doc.version !== v) app.log(tr`AI: ${TITLES[name]}${Array.isArray(a.steps) ? ` ${String(a.steps[0])}` : ''}${t.current ? '' : tr` ở ${t.name}`}. Ctrl+Z để hoàn tác.`); return r; }
  finally { if (t.doc.version !== v) app.changed(t); }
}
export function startMcp(app: McpApp) { (window as Bridge).desktop?.onMcp?.((n, a) => handle(app, n, a)); }
