/**
 * Mã do trợ lý AI viết: chạy trong vùng cách ly (ui/sandbox.ts), gọi vào đây qua JSON.
 * Mọi thay đổi làm trên bản sao; finish() mới nhập vào bản vẽ, thành đúng một bước hoàn tác.
 * Mọi thứ nhận từ vùng cách ly đều coi là không tin được, nên chỉ đi qua các hàm có kiểm tra của CORE.
 */
import { tr } from './lang';
import { Doc } from './doc';
import { CORE, Ctx, McpError } from './mcp';

type J = Record<string, unknown>;
const obj = (v: unknown): J => (v && typeof v === 'object' && !Array.isArray(v) ? (v as J) : {});
const list = (v: unknown) => (Array.isArray(v) ? v : [v]);
const tool = (name: string) => (c: Ctx, a: J) => CORE[`heroncad_${name}`].run(c, a);
/** Hàm có trong biến cad của mã; tham số là danh sách đối số. */
const API = new Map<string, (c: Ctx, a: unknown[]) => unknown>([
  ['info', c => tool('info')(c, {})],
  ['query', (c, [f]) => (tool('query')({ ...c, all: true }, { ...obj(f), summary: false }) as { entities: unknown }).entities],
  ['summary', (c, [f]) => tool('query')(c, { ...obj(f), summary: true })],
  ['draw', (c, [es]) => { const l = list(es), ids: unknown[] = []; for (let i = 0; i < l.length; i += 5000) ids.push(...(tool('draw')(c, { entities: l.slice(i, i + 5000) }) as { ids: unknown[] }).ids); return ids; }],
  ['update', (c, [l]) => (list(l).length ? tool('update')(c, { changes: list(l) }) : { changed: 0 })],
  ['delete', (c, [l]) => (list(l).length ? tool('delete')(c, { ids: list(l) }) : { deleted: 0 })],
  ['run', (c, a) => tool('run')(c, { steps: a.length === 1 && Array.isArray(a[0]) ? a[0] : a })],
  ['layer', (c, [l]) => tool('layer')(c, typeof l === 'string' ? { name: l } : obj(l))],
  ['commands', (c, [s]) => tool('commands')(c, s === undefined ? {} : { search: s })],
]);
export const NAMES = [...API.keys()];

export class Script {
  private copy: Doc;
  private ver: number;
  calls = 0;
  constructor(private doc: Doc, private mem: Ctx['mem']) { this.copy = doc.fork(); this.ver = doc.version; }
  /** args là chuỗi JSON của danh sách đối số; trả về chuỗi JSON. */
  call(name: unknown, args: unknown): string {
    const f = typeof name === 'string' ? API.get(name) : undefined;
    if (!f) throw new McpError(tr`Không có hàm cad.${name}. Có: ${NAMES.join(', ')}.`);
    const a: unknown = JSON.parse(String(args));
    this.calls++;
    return JSON.stringify(f({ doc: this.copy, mem: this.mem }, Array.isArray(a) ? a : [])) ?? 'null';
  }
  /** Nhập kết quả vào bản vẽ; dry thì chỉ cho biết sẽ đổi gì. */
  finish(dry = false) {
    const some = (l: number[]) => (l.length > 200 ? { count: l.length, first: l.slice(0, 200) } : l);
    if (this.doc.version !== this.ver || this.doc.inTx) throw new McpError(tr('Người dùng vừa sửa bản vẽ trong lúc mã đang chạy nên kết quả không được nhập vào. Hãy đọc lại bản vẽ rồi chạy lại.'));
    const r = dry ? this.doc.compare(this.copy) : this.doc.absorb(this.copy);
    return { applied: !dry, added: some(r.added), changed: some(r.changed), deleted: some(r.deleted) };
  }
}

/** Mã của luồng cách ly. Dòng 1 là phần dựng sẵn, mã của trợ lý bắt đầu từ dòng 2 để số dòng báo lỗi tính được. Lời gọi quên await vẫn được đợi, lỗi của nó vẫn làm hỏng cả lượt. */
/** args: tham số của lệnh, mã đọc qua biến args. */
export const workerSource = (code: string, args: object = {}) => `const args=${JSON.stringify(args)};const cad=(()=>{const post=self.postMessage.bind(self),wait=new Map(),live=new Set(),pend=new Set();let n=0,size=0;const show=v=>{if(typeof v==='string')return v;try{return JSON.stringify(v)??String(v)}catch{return String(v)}};self.onmessage=e=>{const m=e.data,w=wait.get(m.id);if(!w)return;wait.delete(m.id);if(m.error===undefined)w[0](JSON.parse(m.value));else{w[2].message=m.error;w[1](w[2])}};const call=(name,args)=>{const er=new Error(),p=new Promise((a,b)=>{const id=++n;wait.set(id,[a,b,er]);post({k:'call',id,name,args:JSON.stringify(args)})});live.add(p);pend.add(p);p.then(()=>{live.delete(p);pend.delete(p)},()=>live.delete(p));const own=k=>(...a)=>{pend.delete(p);return p[k](...a)};return{then:own('then'),catch:own('catch'),finally:own('finally')}};const log=(...a)=>{const s=a.map(show).join(' ');if((size+=s.length)<20000)post({k:'log',s})};self.console={log,info:log,warn:log,error:log,debug:log};const fail=e=>post({k:'fail',s:String(e&&e.message||e),stack:String(e&&e.stack||'')});self.__end=p=>p.then(async v=>{while(live.size||pend.size){await Promise.allSettled(live);await Promise.all(pend)}post({k:'done',s:show(v===undefined?null:v)})}).catch(fail);return Object.freeze(Object.fromEntries(${JSON.stringify(NAMES)}.map(k=>[k,(...a)=>call(k,a)])))})();self.__end((async()=>{
${code}
})());`;
/** Dòng trong mã của trợ lý ứng với vết lỗi; null nếu không rõ. */
export function lineOf(stack: string, code: string): number | null {
  const max = code.split('\n').length;
  for (const m of stack.matchAll(/blob:[^\s)]*?:(\d+):\d+/g)) if (+m[1] > 1) return +m[1] - 1 <= max ? +m[1] - 1 : null;
  return null;
}
