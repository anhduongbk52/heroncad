/** Phía cửa sổ của MCP: ghép phần lõi với thẻ bản vẽ, file và ảnh chụp. */
import { tr } from '../core/lang';
import { CORE, Ctx, McpError, toJson } from '../core/mcp';
import { Doc } from '../core/doc';
import { boundsOf } from '../core/ops';
import { sheetOf } from '../core/vport';
import { donePlot, preparePlot, settled } from './images';
import { PAPERS, plot, plotHtml, plotLayout, scaleText } from '../core/plot';
import { THEMES, View } from './view';
import { mcpOn } from './config';
import { Script } from '../core/script';
import { runCode } from './sandbox';
import type { UserCmds } from './usercmd';
import { Args, Param, checkArgs, parseParams, plainCmd } from '../core/usercmd';
import type { Entity } from '../core/entities';
import type { Box } from '../core/geom';

export interface McpTab { id: number; doc: Doc; name: string; path?: string; dirty: boolean; current: boolean; /** Lệnh hoặc việc người dùng đang làm dở trên bản vẽ này. */ busy: string | null; /** Đang chọn; view: vùng đang nhìn, chỉ có ở bản đang hiện; prompt: câu lệnh đang hỏi. */ sel: number[]; view: Box | null; prompt?: string }
export interface McpApp {
  user: UserCmds;
  tabs(): McpTab[]; mem(): Ctx['mem']; changed(tab: McpTab): void; log(s: string, cls?: string): void; create(): number;
  /** Hỏi người dùng trên bản vẽ đang hiện; null khi họ bỏ qua. */
  ask(message: string, params: Param[]): Promise<Args | null>;
  /** Đưa người dùng tới một vùng và chọn sẵn đối tượng. */
  show(id: number, ids: number[], box: Box, select: boolean): void;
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
const some = (doc: Doc, es: Entity[], n: number) => ({ total: es.length, objects: es.slice(0, n).map(e => toJson(e, doc)), ...(es.length > n && { otherIds: es.slice(n, n + 2000).map(e => e.id) }) });
const corners = (b: Box) => [b.x0, b.y0, b.x1, b.y1].map(n => Number(n.toFixed(3)));
function context(t: McpTab) {
  const d = t.doc, u = d.userEdits(), any = u.added.length + u.changed.length + u.deleted.length;
  return {
    drawing: t.id, name: t.name, current: t.current, space: d.space ? d.layout?.name : 'Model', layer: d.current, ...(t.view && { view: corners(t.view) }), ...(t.busy && { busy: t.busy }), ...(t.prompt && { prompt: t.prompt }),
    selected: some(d, t.sel.map(i => d.get(i)).filter((e): e is Entity => !!e), 50),
    userEdits: any ? { added: some(d, u.added, 20), changed: some(d, u.changed, 20), deleted: some(d, u.deleted, 20) } : null,
  };
}
const TITLES: Record<string, string> = { heroncad_draw: tr('vẽ'), heroncad_update: tr('sửa'), heroncad_delete: tr('xóa'), heroncad_run: tr('chạy lệnh'), heroncad_layer: tr('sửa layer'), heroncad_undo: tr('hoàn tác') };
export async function handle(app: McpApp, name: string, a: Record<string, unknown>): Promise<unknown> {
  if (!mcpOn()) throw new McpError(tr('Người dùng đã tắt kết nối AI trong HeronCAD (lệnh OP, trang AI).'));
  const ts = app.tabs();
  if (name === 'heroncad_drawings') return ts.map(({ doc, busy, path, sel: _s, view: _v, prompt: _p, ...t }) => ({ ...t, ...(path && { path }), entities: doc.list().length, ...(busy && { busy }) }));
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
  const pics = name === 'heroncad_view' || name === 'heroncad_pdf' ? t.doc.images(true) : [];
  if (name === 'heroncad_view') { if (pics.length) await settled(pics); return shot(t.doc, a); }
  if (name === 'heroncad_context') return context(t);
  if (name === 'heroncad_ask' || name === 'heroncad_show') {
    const now = ts.find(x => x.current)!, message = String(a.message ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (now.busy || t.busy) throw new McpError(tr`Người dùng đang làm dở trên bản vẽ này: ${now.busy ?? t.busy}. Hãy đợi hoặc nhờ họ nhấn Esc.`);
    if (name === 'heroncad_ask') {
      if (!t.current) throw new McpError(tr('Chỉ hỏi được trên bản vẽ người dùng đang mở. Dùng heroncad_show để đưa họ sang bản vẽ khác.'));
      const ps = parseParams(a.params);
      if (!message || !ps.length) throw new McpError(tr('Cần "message" và ít nhất một mục trong "params".'));
      const r = await app.ask(message, ps);
      if (!r) throw new McpError(tr('Người dùng đã bỏ qua câu hỏi hoặc chưa trả lời. Hãy hỏi lại trong cuộc trò chuyện.'));
      return { answers: r };
    }
    const ids = (Array.isArray(a.ids) ? a.ids : []) as number[], es = ids.map(i => t.doc.get(i) ?? (() => { throw new McpError(tr`Không có đối tượng id ${i}.`); })()), w = windowOf(a.window);
    if (new Set(es.map(e => e.sp ?? 0)).size > 1) throw new McpError(tr('Các đối tượng nằm ở nhiều không gian khác nhau. Hãy chỉ từng nhóm.'));
    const b = w ?? boundsOf(es);
    if (!b) throw new McpError(tr('Cần "ids" hoặc "window".'));
    app.show(t.id, ids, b, a.select !== false);
    app.log(message ? `AI: ${message}` : tr`AI: chỉ ${ids.length} đối tượng.`, 'ai');
    const got = app.tabs().find(x => x.id === t.id)!;
    return { shown: got.view && corners(got.view), selected: got.sel.length };
  }
  if (name === 'heroncad_pdf') {
    const paper = a.paper === undefined ? 'A4' : String(a.paper), scale = a.scale === undefined ? null : Number(a.scale);
    if (!(paper in PAPERS) || (scale !== null && !(scale > 0 && Number.isFinite(scale)))) throw new McpError(tr('Khổ giấy hoặc tỷ lệ không hợp lệ.'));
    const lay = a.layout === undefined ? undefined : t.doc.layouts.find(l => l.name.toLowerCase() === String(a.layout).toLowerCase());
    if (a.layout !== undefined && !lay) throw new McpError(tr`Không có layout "${a.layout}".`);
    if (pics.length) await preparePlot(pics, true);
    try {
    const p = lay ? plotLayout(t.doc, lay, a.mono !== false) : plot(t.doc, { paper, landscape: a.landscape !== false, margin: 10, window: windowOf(a.window), scale, mono: a.mono !== false });
    if (!p) throw new McpError(tr('Bản vẽ chưa có gì để in.'));
    app.log(tr`AI: xuất PDF ${a.path}.`);
    return { html: plotHtml(p, t.name), scale: scaleText(p.scale), clipped: p.clipped };
    } finally { if (pics.length) donePlot(); }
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
    const v = t.doc.version, d = t.doc.asAi(() => s.finish(a.dry === true));
    if (t.doc.version !== v) { app.log(tr`AI: chạy mã${title ? ` "${title}"` : ''}${now.current ? '' : tr` ở ${t.name}`}. Ctrl+Z để hoàn tác.`); app.changed(now); }
    return { result: r.result, ...(r.logs.length && { console: r.logs }), ...d };
  }
  const c = CORE[name];
  if (!c) throw new McpError(tr`Không có công cụ ${name}.`);
  const v = t.doc.version;
  try { const r = t.doc.asAi(() => c.run({ doc: t.doc, mem: app.mem() }, a) as object); if (c.write && t.doc.version !== v) app.log(tr`AI: ${TITLES[name]}${Array.isArray(a.steps) ? ` ${String(a.steps[0])}` : ''}${t.current ? '' : tr` ở ${t.name}`}. Ctrl+Z để hoàn tác.`); return r; }
  finally { if (t.doc.version !== v) app.changed(t); }
}
export function startMcp(app: McpApp) { (window as Bridge).desktop?.onMcp?.((n, a) => handle(app, n, a)); }
