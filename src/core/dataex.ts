/** Trích số liệu: đếm khối, đọc thuộc tính, layer, chiều dài, diện tích rồi lọc, gộp, xếp thành bảng, XLSX hoặc CSV. */
import { trueArea, trueLen } from './true3';
import { flatOf } from './lift';
import { netArea } from './bool';
import { tr } from './lang';
import { Entity, InsertS, Props, Shape, TYPE_NAMES, area, curveLen } from './entities';
import { insertMat, nameOf } from './blocks';
import { flatLoops, inside } from './hatch';
import { generated } from './clip';
import { compose, transform, type Mat } from './ops';
import { unitScale } from './xref';
import { Tab, TableData, fromData, isTab } from './table';
import type { TextStyle } from './style';
import type { Doc } from './doc';

export type Val = string | number | null;
/** Một đối tượng đã đọc: k là loại (t:line, b:tên khối), v là các giá trị theo mã cột. */
export interface Obj { k: string; v: Record<string, Val> }
export type Op = '=' | '!=' | 'has' | 'no' | '>' | '<';
export interface Col { k: string; /** Tiêu đề tự đặt. */ t?: string; /** Cộng dồn khi gộp. */ sum?: boolean }
export interface Spec {
  src: 'doc' | 'sel' | 'files'; files?: string[];
  /** Model và layout, chỉ Model, hoặc chỉ không gian đang mở. */
  space: 'all' | 'model' | 'here';
  /** Cả đối tượng nằm trong khối; cả nội dung bản vẽ tham chiếu; cả layer đang tắt hoặc đóng băng. */
  nested?: boolean; xref?: boolean; hidden?: boolean;
  only: 'blocks' | 'all' | string[];
  cols: Col[]; where: { k: string; op: Op; v: string }[]; sort?: { k: string; desc?: boolean };
  merge?: boolean; total?: boolean; title: string; dec: number;
}
export const ATT = 'att:';
/** Các cột có sẵn; cột thuộc tính có mã att:TAG. */
export const FIELDS: Record<string, string> = {
  no: tr('STT'), count: tr('Số lượng'), name: tr('Tên', 'cột'), type: tr('Loại', 'cột'), layer: 'Layer', len: tr('Chiều dài'), area: tr('Diện tích'), text: tr('Nội dung chữ'), color: tr('Màu'), ltype: tr('Kiểu nét'), lw: tr('Bề dày nét'), lts: tr('Tỷ lệ kiểu nét'),
  x: tr('Tọa độ X'), y: tr('Tọa độ Y'), rot: tr('Góc xoay'), sx: tr('Tỷ lệ X'), sy: tr('Tỷ lệ Y'), mirror: tr('Lật gương'), space: tr('Nằm ở'), file: tr('Bản vẽ', 'cột'),
};
export const NUMERIC = new Set(['no', 'count', 'len', 'area', 'x', 'y', 'rot', 'sx', 'sy', 'lw', 'lts']);
export const fieldName = (k: string) => (k.startsWith(ATT) ? k.slice(ATT.length) : FIELDS[k] ?? k);
export const headOf = (c: Col) => c.t || fieldName(c.k);
export const firstSpec = (blocks: boolean): Spec => ({ src: 'doc', space: 'model', only: blocks ? 'blocks' : 'all', cols: blocks ? [{ k: 'no' }, { k: 'name' }, { k: 'count' }] : [{ k: 'no' }, { k: 'type' }, { k: 'layer' }, { k: 'count' }, { k: 'len', sum: true }], where: [], sort: { k: 'name' }, merge: true, title: blocks ? tr('THỐNG KÊ KHỐI') : tr('THỐNG KÊ'), dec: 2 });

const LIMIT = 1e6;
/** Diện tích phần được gạch: vòng nằm trong vòng khác là lỗ. */
function hatchArea(e: Extract<Shape, { type: 'hatch' }>): number {
  const f = flatLoops(e), ls = e.loops.map((v, i) => ({ a: area({ type: 'poly', closed: true, v }) ?? 0, f: f[i] })).filter(l => l.a > 0);
  return Math.abs(ls.reduce((s, l) => s + (ls.filter(o => o !== l && o.a > l.a && inside([o.f], l.f[0])).length % 2 ? -l.a : l.a), 0));
}
const byLayer = tr('Theo layer'), shut = /^BANG_ACAD_\d+$/i;
/** Số viết đúng dạng chuẩn thì là số; 007 hay 1.10 có thể là mã hiệu nên giữ là chữ. */
export const typed = (s: string): Val => { const t = s.trim(); return t && /^-?\d+(\.\d+)?$/.test(t) && String(Number(t)) === t ? Number(t) : s; };

/** Đọc các đối tượng của doc. es: chỉ những đối tượng này; units: đơn vị cần đổi về. */
export function collect(doc: Doc, s: Pick<Spec, 'space' | 'nested' | 'xref' | 'hidden'>, file: string, es?: Entity[], units = doc.units): Obj[] {
  const out: Obj[] = [], q = unitScale(doc.units, units), on = new Map<string, boolean>(), name = new Map(doc.layouts.map(l => [l.id, l.name]));
  const shown = (l: string) => { let r = on.get(l); if (r === undefined) { const y = doc.layer(l); on.set(l, (r = y.visible && !y.frozen)); } return r; };
  const add = (e: Shape & Props, where: string, m: Mat | null, layer: string, by: string) => {
    if (out.length >= LIMIT) throw new Error(tr`Có hơn ${LIMIT} đối tượng, hãy thu hẹp phạm vi.`);
    const g = m ? (transform(e as Shape, m) as Shape) : (e as Shape), v: Obj['v'] = { type: TYPE_NAMES[e.type], name: TYPE_NAMES[e.type], layer, space: where, file, color: e.color === undefined || e.color === 256 ? byLayer : e.color === 0 ? by : typeof e.color === 'number' ? e.color : String(e.color), ltype: e.ltype ?? byLayer, lw: e.lw === undefined || e.lw < 0 ? byLayer : e.lw / 100, lts: e.lts ?? 1 };
    let k = `t:${e.type}`;
    if (g.type === 'insert') {
      k = `b:${nameOf(g.def)}`; Object.assign(v, { name: nameOf(g.def), x: g.p.x * q, y: g.p.y * q, rot: (((g.rot * 180) / Math.PI) % 360 + 360) % 360, sx: Math.abs(g.sx), sy: Math.abs(g.sy), mirror: g.sx * g.sy < 0 ? tr('Có') : tr('Không') });
      for (const a of (e as InsertS).att ?? []) if (a.tag !== 'HERONPART') v[ATT + a.tag] = typed(a.s);
    } else if (g.type === 'text') { v.text = g.s; v.x = g.p.x * q; v.y = g.p.y * q; v.rot = (((g.rot * 180) / Math.PI) % 360 + 360) % 360; }
    else if (g.type === 'hatch') v.area = hatchArea(flatOf(g) as typeof g) * q * q;
    else if (g.type !== 'point' && g.type !== 'dim' && g.type !== 'leader' && g.type !== 'xline') { if (g.type !== 'image' && g.type !== 'wipe') v.len = trueLen(g) * q; const a = trueArea(g); if (a !== null && (g.type !== 'poly' || g.closed)) v.area = a * q * q; }
    if (g.type === 'circle' || g.type === 'arc') { v.x = g.c.x * q; v.y = g.c.y * q; } else if (g.type === 'point') { v.x = g.p.x * q; v.y = g.p.y * q; }
    out.push({ k, v });
  };
  const walk = (list: readonly Entity[], where: string, m: Mat | null, up: string, by: string, depth: number) => {
    for (const e of list) {
      if (e.type === 'viewport' || (e.type === 'text' && e.tag && depth)) continue;
      if (e.inv && !s.hidden) continue;
      const layer = depth && e.layer === '0' ? up : e.layer; if (!s.hidden && (depth ? !shown(layer) && (e.type !== 'insert' || doc.layer(layer).frozen) : !doc.isVisible(e))) continue;
      if (e.type !== 'insert') { add(e, where, m, layer, by); continue; }
      if (generated(e.def) || shut.test(e.def.name)) continue; // bảng và khung dung sai không phải khối của người dùng
      if (!e.def.xref && (s.hidden || shown(layer) || !depth)) add(e, where, m, layer, by);
      if (depth < 20 && (e.def.xref ? s.xref : s.nested)) walk(e.def.ents, where, m ? compose(m, insertMat(e)) : insertMat(e), layer, e.color === undefined || e.color === 256 || e.color === 0 ? byLayer : String(e.color), depth + 1);
    }
  };
  const lists: [readonly Entity[], string][] = es ? [[es, name.get(es[0]?.sp ?? 0) ?? 'Model']] : s.space === 'model' ? [[doc.list(0), 'Model']] : s.space === 'here' ? [[doc.list(), name.get(doc.space) ?? 'Model']] : [[doc.list(0), 'Model'], ...doc.layouts.map((l): [Entity[], string] => [doc.list(l.id), l.name])];
  for (const [l, w] of lists) walk(l, w, null, '0', byLayer, 0);
  return out;
}

export const picks = (s: Spec, o: Obj) => (s.only === 'all' ? true : s.only === 'blocks' ? o.k.startsWith('b:') : s.only.includes(o.k));
const cmpStr = (a: string, b: string) => a.localeCompare(b, 'vi', { numeric: true, sensitivity: 'base' });
const cmp = (a: Val, b: Val) => (a === b ? 0 : a === null || a === '' ? 1 : b === null || b === '' ? -1 : typeof a === 'number' && typeof b === 'number' ? a - b : cmpStr(String(a), String(b)));
const numOf = (v: Val | undefined): number | null => { if (typeof v === 'number') return v; const t = v?.trim(); return t && Number.isFinite(+t) ? +t : null; };
function test(v: Val, op: Op, w: string): boolean {
  const s = String(v ?? '').toLowerCase(), t = w.trim().toLowerCase(), a = numOf(v), b = numOf(w);
  switch (op) {
    case '=': return a !== null && b !== null ? Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)) : s === t;
    case '!=': return !test(v, '=', w);
    case 'has': return s.includes(t);
    case 'no': return !s.includes(t);
    default: { if (v === null || v === '') return false; const d = a !== null && b !== null ? a - b : cmpStr(s, t); return op === '>' ? d > 0 : d < 0; }
  }
}
const tidy = (v: number) => Math.round(v * 1e9) / 1e9;
export interface Grid { cols: Col[]; head: string[]; rows: Val[][]; total?: Val[]; /** Số đối tượng đã tính. */ n: number }
/** Lọc, gộp, xếp thứ tự. Gộp: hai hàng giống nhau ở mọi cột không cộng dồn thì thành một. */
export function tabulate(objs: Obj[], s: Spec): Grid {
  const got = objs.filter(o => picks(s, o) && s.where.every(w => test(o.v[w.k] ?? null, w.op, w.v))), rows: { v: Val[]; n: number; o: Obj }[] = [], by = new Map<string, (typeof rows)[number]>();
  const r9 = (v: Val) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
  for (const o of got) {
    const v = s.cols.map(c => (c.k === 'no' || c.k === 'count' ? null : c.k.startsWith(ATT) ? o.v[c.k] ?? null : r9(o.v[c.k] ?? null)));
    const key = s.merge ? JSON.stringify(s.cols.map((c, i) => (c.sum || c.k === 'no' || c.k === 'count' ? 0 : typeof v[i] === 'number' && !c.k.startsWith(ATT) ? (v[i] as number).toFixed(s.dec) : v[i]))) : '', old = s.merge ? by.get(key) : undefined;
    if (!old) { const r = { v, n: 1, o }; rows.push(r); if (s.merge) by.set(key, r); continue; }
    old.n++; s.cols.forEach((c, i) => { if (!c.sum) return; const a = numOf(old.v[i]), b = numOf(v[i]); if (b !== null) old.v[i] = tidy((a ?? 0) + b); });
  }
  const ci = s.cols.findIndex(c => c.k === 'count'), ni = s.cols.findIndex(c => c.k === 'no');
  for (const r of rows) if (ci >= 0) r.v[ci] = r.n;
  if (s.sort) { const { k, desc } = s.sort, i = s.cols.findIndex(c => c.k === k), at = (r: (typeof rows)[number]) => (i >= 0 ? r.v[i] : k === 'count' ? r.n : r.o.v[k] ?? null); rows.sort((a, b) => { const x = at(a), y = at(b), e = (v: Val) => v === null || v === ''; return e(x) || e(y) ? cmp(x, y) : desc ? cmp(y, x) : cmp(x, y); }); }
  if (ni >= 0) rows.forEach((r, i) => { r.v[ni] = i + 1; });
  const sums = s.cols.map(c => c.k === 'count' || !!c.sum), out: Grid = { cols: s.cols, head: s.cols.map(headOf), rows: rows.map(r => r.v), n: got.length };
  if (s.total && sums.some(Boolean) && rows.length) { let said = false; out.total = s.cols.map((_, i) => { if (sums[i]) return tidy(rows.reduce((t, r) => t + (numOf(r.v[i]) ?? 0), 0)); if (said) return null; said = true; return tr('Tổng'); }); }
  return out;
}
/** Số đo làm tròn dec chữ số; số nguyên và số ghi trong thuộc tính giữ nguyên. */
export const fmt = (v: Val, dec: number, k = '') => (v === null ? '' : typeof v === 'number' ? (Number.isInteger(v) || k.startsWith(ATT) ? String(v) : v.toFixed(dec).replace(/^-(?=0(\.0*)?$)/, '')) : v);
export const allRows = (g: Grid) => (g.total ? [...g.rows, g.total] : g.rows);
export const toTable = (g: Grid, s: Spec, h: number): TableData => ({ title: s.title, h, cols: g.cols.map((c, i) => ({ w: null, al: c.k === 'no' ? 1 : g.rows.some(r => typeof r[i] === 'number') ? 2 : 0 })), rows: [g.head, ...allRows(g).map(r => r.map((v, i) => fmt(v, s.dec, g.cols[i].k)))] });

// ---------- CSV ----------
/** Chữ mở đầu như công thức sẽ bị Excel tính khi mở; chữ lấy từ bản vẽ của người khác nên phải chặn. */
export const formulaLike = (s: string) => /^\s*[=+\-@＝＋－＠]/.test(s) || /^[\t\r]/.test(s);
/** comma: máy dùng dấu phẩy thập phân, khi đó Excel tách cột bằng dấu chấm phẩy. Có BOM để Excel hiện đúng tiếng Việt. */
export function toCsv(g: Grid, dec: number, comma = false): string {
  const sep = comma ? ';' : ',', cell = (v: Val, i: number) => { let s = fmt(v, dec, g.cols[i].k); if (typeof v === 'number') return comma ? s.replace('.', ',') : s; if (formulaLike(s)) s = `'${s}`; return /[",;\r\n\t]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\ufeff' + [g.head, ...allRows(g)].map(r => r.map(cell).join(sep)).join('\r\n') + '\r\n';
}

// ---------- XLSX ----------
const xml = (s: string) => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function colName(i: number): string { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; }
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org', MAIN = `${NS}/spreadsheetml/2006/main`, REL = `${NS}/officeDocument/2006/relationships`, PKG = `${NS}/package/2006`;
export const MAX_ROWS = 1048576;
/** Các file bên trong XLSX. Ô chữ luôn là inlineStr nên không bao giờ thành công thức. */
export function toXlsx(g: Grid, s: Pick<Spec, 'title' | 'dec'>): { name: string; text: string }[] {
  const rows = allRows(g); if (rows.length >= MAX_ROWS) throw new Error(tr('Quá nhiều hàng cho một trang Excel.'));
  // Kiểu ô: 0 thường, 1 tiêu đề, 2 số lẻ, 3 chữ trông như công thức, 4-6 hàng tổng
  const plain = (v: number, c: number) => Number.isInteger(v) || g.cols[c].k.startsWith(ATT);
  const cell = (v: Val, r: number, c: number, kind: 'head' | 'data' | 'total') => {
    const at = `${colName(c)}${r}`; if (v === null || v === '') return kind === 'total' ? `<c r="${at}" s="4"/>` : '';
    if (typeof v === 'number') return Number.isFinite(v) ? `<c r="${at}" s="${kind === 'total' ? (plain(v, c) ? 4 : 5) : plain(v, c) ? 0 : 2}"><v>${v}</v></c>` : '';
    return `<c r="${at}" t="inlineStr" s="${kind === 'head' ? 1 : kind === 'total' ? 4 : formulaLike(v) ? 3 : 0}"><is><t xml:space="preserve">${xml(v.slice(0, 32767))}</t></is></c>`;
  };
  const line = (r: Val[], i: number, kind: 'head' | 'data' | 'total') => `<row r="${i}">${r.map((v, c) => cell(v, i, c, kind)).join('')}</row>`, last = `${colName(g.head.length - 1)}${g.rows.length + 1}`;
  const width = g.head.map((t, c) => Math.min(60, Math.max(t.length, ...rows.slice(0, 2000).map(r => fmt(r[c], s.dec, g.cols[c].k).length)) + 3)), sheet = xml((s.title.replace(/[\\/?*[\]:]/g, ' ').trim().replace(/^'+|'+$/g, '') || 'HeronCAD').slice(0, 31)), nf = s.dec > 0 ? `0.${'0'.repeat(s.dec)}` : '0';
  const font = (b: string) => `<font>${b}<sz val="11"/><name val="Calibri"/><family val="2"/></font>`, xf = (n: number, f: number, x = '') => `<xf numFmtId="${n}" fontId="${f}" fillId="0" borderId="0" xfId="0"${n ? ' applyNumberFormat="1"' : ''}${f ? ' applyFont="1"' : ''}${x}/>`;
  return [
    { name: '[Content_Types].xml', text: `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[['workbook', 'sheet.main'], ['worksheets/sheet1', 'worksheet'], ['styles', 'styles']].map(([p, t]) => `<Override PartName="/xl/${p}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${t}+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', text: `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', text: `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="${sheet}" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', text: `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', text: `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="${nf}"/></numFmts><fonts count="2">${font('')}${font('<b/>')}</fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6">${xf(0, 0)}${xf(0, 1)}${xf(164, 0)}${xf(0, 0, ' quotePrefix="1"')}${xf(0, 1)}${xf(164, 1)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
    { name: 'xl/worksheets/sheet1.xml', text: `${HEAD}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${width.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${line(g.head, 1, 'head')}${g.rows.map((r, i) => line(r, i + 2, 'data')).join('')}${g.total ? line(g.total, g.rows.length + 2, 'total') : ''}</sheetData>${g.rows.length ? `<autoFilter ref="A1:${last}"/>` : ''}</worksheet>` },
  ];
}

// ---------- Ghi cách trích vào bảng ----------
const OPS: Op[] = ['=', '!=', 'has', 'no', '>', '<'];
/** Đọc lại cách trích ghi trong bảng; bản vẽ có thể của người khác nên kiểm từng phần. */
export function parseSpec(s: string): Spec | null {
  try {
    const o = JSON.parse(s), str = (v: unknown, n = 1000): v is string => typeof v === 'string' && v.length <= n, key = (k: unknown): k is string => str(k, 260) && (Object.hasOwn(FIELDS, k) || k.startsWith(ATT));
    if (!['doc', 'sel', 'files'].includes(o.src) || !['all', 'model', 'here'].includes(o.space) || !Array.isArray(o.cols) || !Array.isArray(o.where) || !str(o.title)) return null;
    const cols: Col[] = o.cols.filter((c: Col) => c && key(c.k)).slice(0, 200).map((c: Col) => ({ k: c.k, ...(str(c.t) && c.t && { t: c.t }), ...(c.sum && { sum: true }) })); if (!cols.length) return null;
    const files = Array.isArray(o.files) ? o.files.filter((f: unknown) => str(f)).slice(0, 2000) : undefined; if (o.src === 'files' && !files?.length) return null;
    return { src: o.src, ...(o.src === 'files' && { files }), space: o.space, ...(o.nested && { nested: true }), ...(o.xref && { xref: true }), ...(o.hidden && { hidden: true }), only: Array.isArray(o.only) ? o.only.filter((k: unknown) => str(k)) : o.only === 'all' ? 'all' : 'blocks', cols, where: o.where.filter((w: Spec['where'][number]) => w && key(w.k) && OPS.includes(w.op) && str(w.v)).slice(0, 50).map((w: Spec['where'][number]) => ({ k: w.k, op: w.op, v: w.v })), ...(key(o.sort?.k) && { sort: { k: o.sort.k, ...(o.sort.desc && { desc: true }) } }), ...(o.merge && { merge: true }), ...(o.total && { total: true }), title: o.title, dec: Math.min(8, Math.max(0, Math.round(+o.dec) || 0)) };
  } catch { return null; }
}
/** Chỉ ASCII, không có dấu cách và ^ để đi qua mọi chương trình đọc DXF mà không đổi. */
export const packSpec = (s: Spec) => JSON.stringify(s).replace(/[^\x21-\x7e]|\^/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
/** Bảng mới theo số liệu vừa trích; old: giữ kiểu, chỗ ghi tiêu đề và bề rộng cột của bảng đang có. */
export function extractTab(g: Grid, s: Spec, h: number, st?: TextStyle, old?: Tab): Tab {
  const n = fromData(toTable(g, s, old?.style.data.h ?? h), st, old?.style), ex = packSpec(s); if (!old) return { ...n, ex };
  const { mh, mv, up } = old; return { ...n, ex, ...(mh !== undefined && { mh }), ...(mv !== undefined && { mv }), ...(up !== undefined && { up }), ...(old.noHead !== undefined && { noHead: old.noHead }), cols: old.cols.length === n.cols.length ? old.cols.map((w, i) => Math.max(w, n.cols[i])) : n.cols };
}
/** Các bảng trích số liệu trong bản vẽ (hoặc trong phần chọn). */
export const extracts = (es: readonly Entity[]) => es.flatMap(e => { const s = isTab(e) && e.def.tab.ex ? parseSpec(e.def.tab.ex) : null; return s && isTab(e) ? [{ e, s }] : []; });
/** Bảng cần cập nhật: những bảng đang chọn; trong vùng chọn không có bảng trích nào thì là mọi bảng. */
export const toRefresh = (all: readonly Entity[], sel: ReadonlySet<number>) => { const l = extracts(all), on = l.filter(x => sel.has(x.e.id)); return on.length ? on : l; };
