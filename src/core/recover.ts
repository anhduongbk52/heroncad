/** Cứu file DXF hỏng: tách từng bản ghi, bỏ bản ghi hỏng, dựng lại các phần rồi đọc như thường. */
import { tr } from './lang';
import { ImportResult, kindOf, readDxf } from './dxf';

export interface Rescued extends ImportResult { /** Những gì đã mất hoặc đã sửa ở mức file, kèm số lượng. */ lost: Record<string, number>; /** Đọc trọn vẹn, không phải sửa gì. */ clean: boolean }
interface Bit { type: string; a: number; z: number }
const NAMES = ['HEADER', 'CLASSES', 'TABLES', 'BLOCKS', 'ENTITIES', 'OBJECTS'] as const;
type Name = (typeof NAMES)[number];
/** Loại bản ghi chỉ có ở một phần: để đoán phần khi dòng mở đầu của nó đã hỏng. */
const HOME: Record<string, Name> = { CLASS: 'CLASSES', TABLE: 'TABLES', ENDTAB: 'TABLES', LAYER: 'TABLES', LTYPE: 'TABLES', STYLE: 'TABLES', DIMSTYLE: 'TABLES', APPID: 'TABLES', UCS: 'TABLES', VPORT: 'TABLES', BLOCK_RECORD: 'TABLES', BLOCK: 'BLOCKS', ENDBLK: 'BLOCKS', DICTIONARY: 'OBJECTS', LAYOUT: 'OBJECTS', XRECORD: 'OBJECTS', IMAGEDEF: 'OBJECTS', MLEADERSTYLE: 'OBJECTS', TABLESTYLE: 'OBJECTS', GROUP: 'OBJECTS', ACDBPLACEHOLDER: 'OBJECTS' };
const CODE = /^\s*-?\d{1,4}\s*$/, WORD = /^[A-Za-z_][A-Za-z0-9_$*-]*$/;

/** Dựng lại file từ các bản ghi còn lành. Trả về null khi không có bản ghi nào. */
export function mend(text: string): { text: string; lost: Record<string, number> } | null {
  const ls = text.split(/\r\n|\n|\r/), lost: Record<string, number> = {}, note = (k: string, n = 1) => { lost[k] = (lost[k] ?? 0) + n; }, bits: Bit[] = [];
  // Dòng "0" theo sau là một từ chỉ có thể là đầu bản ghi: sau giá trị "0" luôn là mã nhóm bằng số
  for (let i = 0; i + 1 < ls.length; i++) if (ls[i].length < 8 && ls[i].trim() === '0') { const t = ls[i + 1].trim(); if (WORD.test(t)) { if (bits.length) bits[bits.length - 1].z = i; bits.push({ type: t, a: i + 2, z: ls.length }); i++; } }
  if (!bits.length) return null;
  const pair = (i: number) => {
    if (!CODE.test(ls[i])) return false; const c = parseInt(ls[i], 10), v = ls[i + 1]; if (c < -5 || c > 1071 || v === undefined || v.includes('\0')) return false;
    const k = kindOf(c); return k === 's' || k === 'x' ? true : k === 'd' ? /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(v) && Number.isFinite(parseFloat(v)) : /^\s*[-+]?\d+(\.0*)?\s*$/.test(v);
  };
  const whole = (b: Bit) => { let z = b.z; while (z > b.a && !ls[z - 1].trim() && (z - b.a) % 2) z--; if ((z - b.a) % 2) return false; for (let i = b.a; i < z; i += 2) if (!pair(i)) return false; b.z = z; return true; };
  const out = Object.fromEntries(NAMES.map(n => [n, [] as string[]])) as Record<Name, string[]>, put = (n: Name, b: Bit) => { out[n].push('0', b.type); for (let i = b.a; i < b.z; i++) out[n].push(ls[i]); };
  let sec: Name | null = null, open: 'BLOCK' | 'lost' | null = null, table = false, poly: 'ok' | 'lost' | null = null, ended = false;
  const endBlock = () => { if (open === 'BLOCK') out.BLOCKS.push('0', 'ENDBLK'); open = null; }, endTable = () => { if (table) out.TABLES.push('0', 'ENDTAB'); table = false; };
  bits.forEach((b, i) => {
    const t = b.type, last = i === bits.length - 1, ok = whole(b) && !(last && t !== 'EOF');
    if (t === 'EOF') { ended = true; return; }
    if (t === 'SECTION') {
      if (sec) note(tr('Phần thiếu đoạn kết'));
      endBlock(); endTable(); poly = null; const n = CODE.test(ls[b.a] ?? '') && +ls[b.a] === 2 ? ls[b.a + 1]?.trim() : ''; sec = (NAMES as readonly string[]).includes(n) ? (n as Name) : null;
      if (sec === 'HEADER') { // nằm trọn trong bản ghi này; hỏng một biến thì bỏ riêng biến đó
        for (let j = b.a + 2; j < b.z;) { if (ls[j].trim() !== '9' || !/^\s*\$\w+\s*$/.test(ls[j + 1] ?? '')) { j++; continue; } let k = j + 2; const good = () => { while (k + 1 < b.z && ls[k].trim() !== '9') { if (!pair(k)) return false; k += 2; } return k > j + 2; }; if (good()) { out.HEADER.push(...ls.slice(j, k)); j = k; } else { note(tr('Biến trong phần đầu')); j += 2; } }
      } else if (!sec && n !== 'THUMBNAILIMAGE' && n !== 'ACDSDATA') note(tr('Dòng mở đầu của một phần'));
      return;
    }
    if (t === 'ENDSEC') { endBlock(); endTable(); sec = null; poly = null; return; }
    if (t === 'ACDSSCHEMA' || t === 'ACDSRECORD') return;
    let to: Name | null = sec === 'HEADER' ? null : sec; const own = HOME[t]; if (!to) to = own ?? (open ? 'BLOCKS' : 'ENTITIES'); else if (own && own !== to && own !== 'OBJECTS') to = own;
    if (to === 'BLOCKS') {
      if (t === 'BLOCK') { if (open) { note(tr('Khối thiếu đoạn kết')); endBlock(); } if (!ok) { note(tr('Khối hỏng')); open = 'lost'; return; } put(to, b); open = 'BLOCK'; poly = null; return; }
      if (t === 'ENDBLK') { if (open === 'BLOCK') { if (ok) put(to, b); else out.BLOCKS.push('0', 'ENDBLK'); } open = null; poly = null; return; }
      if (open === 'lost') { note(tr`${t} trong khối hỏng`); return; }
      if (!open) to = 'ENTITIES'; // đầu khối đã mất hẳn: giữ hình lại ở ngoài còn hơn bỏ
    }
    if (to === 'TABLES') { if (t === 'TABLE') { endTable(); if (!ok) { note(tr`${t} hỏng`); out.TABLES.push('0', 'TABLE', '2', 'LAYER'); } else put(to, b); table = true; return; } if (t === 'ENDTAB') { endTable(); return; } }
    if (t === 'SEQEND') { if (poly !== 'lost') out[to].push('0', 'SEQEND'); poly = null; return; }
    if (t === 'VERTEX' || t === 'ATTRIB') { if (poly === 'lost') { note(tr`${t} hỏng`); return; } } else poly = null;
    if (!ok) { note(tr`${t} hỏng`); if (t === 'POLYLINE' || t === 'INSERT') poly = 'lost'; return; }
    put(to, b);
  });
  endBlock(); endTable(); if (!ended) note(tr('File bị cụt phần cuối'));
  return { text: [...NAMES.flatMap(n => (out[n].length ? ['0', 'SECTION', '2', n, ...out[n], '0', 'ENDSEC'] : [])), '0', 'EOF', ''].join('\n'), lost };
}

/** Đọc được bao nhiêu hay bấy nhiêu; báo lỗi khi file không còn gì dùng được. */
export function recoverDxf(text: string): Rescued {
  const m = mend(text); if (!m) throw new Error(tr('Đây không phải file DXF.'));
  const { lost } = m, cut = (t: string, n: Name) => t.replace(new RegExp(`(^|\\n)0\\nSECTION\\n2\\n${n}\\n[^]*?\\n0\\nENDSEC(?=\\n0\\n(?:SECTION|EOF)\\n)`), '$1').replace(/^\n/, ''); let t = m.text, why: unknown;
  // Phần phụ hỏng nặng tới mức không dựng được thì bỏ dần, giữ hình vẽ tới cùng
  for (const n of [null, 'OBJECTS', 'CLASSES', 'TABLES', 'HEADER', 'BLOCKS'] as (Name | null)[]) {
    if (n) { const c = cut(t, n); if (c === t) continue; t = c; const k = tr`Cả phần ${n}`; lost[k] = 1; }
    try { const r = readDxf(t, true); return { ...r, lost, clean: !Object.keys(lost).length }; } catch (e) { why = e; }
  }
  throw why;
}
