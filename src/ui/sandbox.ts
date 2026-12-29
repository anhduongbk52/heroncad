/** Vùng cách ly chạy mã của trợ lý AI: khung ẩn không nguồn gốc (sandbox), bên trong là một Worker; CSP chặn mạng. Bỏ khung là mã dừng ngay. */
import { tr } from '../core/lang';
import { McpError } from '../core/mcp';
import { Script, lineOf, workerSource } from '../core/script';

// Khung chỉ chuyển từng lời gọi một, lời sau đợi lời trước xong, nên mã không thể làm ngập cửa sổ chính.
const FRAME = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:"><script>
let w,q=[],busy=false;const up=m=>parent.postMessage(m,'*'),next=()=>{if(!busy&&q.length){busy=true;up(q.shift())}};
addEventListener('message',e=>{if(e.source!==parent)return;const m=e.data;
if(m.src!==undefined){w=new Worker(URL.createObjectURL(new Blob([m.src],{type:'text/javascript'})));w.onmessage=e=>{q.push(e.data);next()};w.onerror=e=>{e.preventDefault();q.push({k:'fail',s:String(e.message),line:e.lineno});next()}}
else{if(m.id!==undefined)w.postMessage(m);busy=false;next()}});up({k:'ready'});</script>`;

export interface Outcome { result: unknown; logs: string[] }
/** Chạy mã trên phiên s; ném lỗi kèm số dòng nếu mã hỏng hoặc quá giờ. */
export function runCode(code: string, s: Script, seconds: number, args: object = {}): Promise<Outcome> {
  return new Promise((res, rej) => {
    const f = document.createElement('iframe'), logs: string[] = [];
    let size = 0, begun = false;
    f.setAttribute('sandbox', 'allow-scripts'); f.hidden = true; f.srcdoc = FRAME;
    const end = (g: () => void) => { clearTimeout(t); removeEventListener('message', on); f.remove(); g(); };
    const note = () => (logs.length ? `\nconsole:\n${logs.join('\n').slice(-3000)}` : '');
    const fail = (m: string, line?: number | null) => end(() => rej(new McpError(`${line ? tr`Dòng ${line}: ` : ''}${m.slice(0, 2000)} ${tr('Bản vẽ chưa bị thay đổi.')}${note()}`)));
    const send = (m: object) => f.contentWindow?.postMessage(m, '*'); // khung không có nguồn gốc nên không ghi đích được
    const on = (e: MessageEvent) => {
      if (e.source !== f.contentWindow) return;
      const m = (e.data && typeof e.data === 'object' ? e.data : {}) as { k?: unknown; id?: unknown; name?: unknown; args?: unknown; s?: unknown; stack?: unknown; line?: unknown };
      if (!begun) { begun = true; send({ src: workerSource(code, args) }); } // khung luôn báo sẵn sàng trước khi có mã nào chạy
      else if (m.k === 'call') { let r: object; try { r = { id: m.id, value: s.call(m.name, m.args) }; } catch (x) { r = { id: m.id, error: (x as Error).message }; } send(r); }
      else if (m.k === 'log') { const l = String(m.s); if ((size += l.length) < 20000) logs.push(l); send({}); }
      else if (m.k === 'fail') fail(String(m.s), typeof m.line === 'number' && m.line > 1 ? Math.min(m.line - 1, code.split('\n').length) : lineOf(String(m.stack ?? ''), code));
      else if (m.k === 'done') { const v = String(m.s); if (v.length > 60000) return fail(tr('Kết quả trả về quá dài (hơn 60000 ký tự). Hãy trả về phần tóm tắt.')); let r: unknown = v; try { r = JSON.parse(v); } catch { /* chuỗi thường */ } end(() => res({ result: r, logs })); }
      else send({}); // tin lạ do mã tự gửi: bỏ qua, đi tiếp
    };
    const t = setTimeout(() => fail(tr`Mã chạy quá ${seconds} giây nên đã bị dừng.`), seconds * 1000);
    addEventListener('message', on); document.body.append(f);
  });
}
