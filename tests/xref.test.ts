import { describe, expect, it } from 'vitest';
import { Doc, mkLayer } from '../src/core/doc';
import { readDxf, writeDxf } from '../src/core/dxf';
import { line, bbox } from '../src/core/entities';
import { pt } from '../src/core/geom';
import { joinPath, refPath, relPath } from '../src/core/refs';
import { RefIO, bindRef, loadRefs, readRef, refIns } from '../src/core/xref';
import { Runner } from '../src/core/runner';
import { placeRef } from '../src/core/commands10';

const at = (l: string) => ({ layer: l });
/** nen.dxf chứa con.dxf (gắn) và phu.dxf (overlay). */
function files() {
  const con = new Doc(); con.addLayer(mkLayer('Truc', 3)); con.add({ type: 'circle', c: pt(0, 0), r: 5 }, at('Truc'));
  const phu = new Doc(); phu.add(line(pt(0, 0), pt(9, 9)));
  const nen = new Doc(); nen.addLayer(mkLayer('Tuong', 1, 'DASHED')); nen.add(line(pt(0, 0), pt(100, 0)), at('Tuong')); nen.add(line(pt(0, 0), pt(0, 50)), at('0'));
  nen.addLayer(mkLayer('Cua', 2)); nen.defineBlock({ name: 'CUA', base: pt(0, 0), ents: [{ type: 'circle', c: pt(0, 0), r: 3, layer: 'Cua', id: 1 }] }); nen.add(refIns(nen.block('CUA')!, pt(20, 20), 1, 0), at('0'));
  const has = (d: Doc, n: string, path: string, overlay = false) => { d.defineBlock({ name: n, base: pt(0, 0), ents: [], xref: { path, state: 'missing', ...(overlay && { overlay }) } }); d.add(refIns(d.block(n)!, pt(50, 20), 1, 0), at('0')); };
  has(nen, 'CON', 'con\\con.dxf'); has(nen, 'PHU', 'phu.dxf', true);
  const vong = new Doc(); vong.add(line(pt(0, 0), pt(1, 1))); has(vong, 'CHU', '.\\chu.dxf');
  return new Map(Object.entries({ 'c:\\v\\nen.dxf': writeDxf(nen), 'c:\\v\\con\\con.dxf': writeDxf(con), 'c:\\v\\phu.dxf': writeDxf(phu), 'c:\\v\\vong.dxf': writeDxf(vong), 'c:\\v\\chu.dxf': '' }));
}
const io = (fs: Map<string, string>, log: string[] = []): RefIO => ({
  find: async (host, ps) => ps.map(p => { const f = joinPath(host.replace(/\\[^\\]*$/, ''), p); log.push(f); return fs.has(f.toLowerCase()) ? f : null; }),
  dxf: async f => fs.get(f.toLowerCase())!,
});
const HOST = 'C:\\v\\chu.dxf';
async function host(path = '.\\nen.dxf', name = 'NEN') {
  const d = new Doc(), { part } = await readRef(name, { path }, HOST, io(files())); d.path = HOST; d.setRefs([part]); d.add(refIns(d.block(name)!, pt(10, 10), 1, 0), at('0')); return d;
}

describe('đường dẫn tham chiếu', () => {
  it('tương đối theo kiểu AutoCAD', () => {
    expect(relPath('C:\\a\\b', 'C:\\a\\b\\x.dwg')).toBe('.\\x.dwg'); expect(relPath('C:\\a\\b', 'c:\\A\\c\\x.dwg')).toBe('..\\c\\x.dwg');
    expect(relPath('C:\\a', 'D:\\x.dwg')).toBeNull(); expect(relPath('\\\\may\\chung\\a', '\\\\may\\chung\\b\\x.dwg')).toBe('..\\b\\x.dwg'); expect(relPath('\\\\may\\chung', '\\\\khac\\chung\\x.dwg')).toBeNull();
    expect(joinPath('C:\\a\\b', '..\\..\\..\\x.dwg')).toBe('C:\\x.dwg'); expect(joinPath('C:\\a', 'D:\\x.dwg')).toBe('D:\\x.dwg'); expect(joinPath('\\\\m\\s\\a', '..\\..\\..\\x')).toBe('\\\\m\\s\\x');
  });
  it('bản vẽ lưu sang thư mục khác thì vẫn trỏ đúng file', () => {
    const x = { path: '.\\n.dwg', home: 'C:\\a', file: 'C:\\a\\n.dwg' };
    expect(refPath(x, 'C:\\a\\m.dxf')).toBe('.\\n.dwg'); expect(refPath(x, 'C:\\b\\m.dxf')).toBe('..\\a\\n.dwg'); expect(refPath(x, 'D:\\m.dxf')).toBe('C:\\a\\n.dwg');
    expect(refPath({ path: '..\\n.dwg', home: 'C:\\a\\k' }, 'C:\\b\\m.dxf')).toBe('..\\a\\n.dwg'); expect(refPath(x, 'Drawing1.dxf')).toBe('C:\\a\\n.dwg'); expect(refPath({ path: 'C:\\q\\n.dwg', rel: true }, 'C:\\m.dxf')).toBe('.\\q\\n.dwg');
  });
});
describe('xref', () => {
  it('thiếu file vẫn giữ nguyên khi lưu', () => {
    const d = new Doc(); d.defineBlock({ name: 'MẶT', base: pt(1, 2), ents: [], xref: { path: '..\\bản vẽ\\x.dwg', overlay: true, state: 'missing' } }); d.add(refIns(d.block('MẶT')!, pt(5, 6), 2, 0.5));
    d.defineBlock({ name: 'TAT', base: pt(0, 0), ents: [], xref: { path: 'tat.dwg', state: 'unloaded' } }); d.add(refIns(d.block('TAT')!, pt(0, 0), 1, 0));
    const t = writeDxf(d), r = readDxf(t); expect(r.skipped).toEqual({}); expect(r.doc.every().length).toBe(2);
    expect(r.doc.block('MẶT')).toMatchObject({ base: pt(1, 2), xref: { path: '..\\bản vẽ\\x.dwg', overlay: true, state: 'missing' } }); expect(r.doc.block('TAT')!.xref!.state).toBe('unloaded');
    const u = writeDxf(r.doc); expect(writeDxf(readDxf(u).doc)).toBe(u);
  });
  it('nạp cả xref lồng, bỏ overlay của nó', async () => {
    const d = await host(), def = d.block('NEN')!;
    expect(d.layers.map(l => l.name).sort()).toEqual(['0', 'CON|Truc', 'NEN|Cua', 'NEN|Tuong']); expect(d.layer('NEN|Tuong')).toMatchObject({ color: 1, ltype: 'NEN|DASHED' }); expect(d.ltypes['NEN|DASHED']).toEqual([12, -6]);
    expect(def.ents.length).toBe(4); expect(d.blocks.map(b => b.name)).toEqual(['NEN']); expect(bbox(d.every()[0])).toMatchObject({ x0: 10, x1: 110, y1: 60 });
  });
  it('ghi đường dẫn, không ghi hình; đọc lại rồi nạp thì như cũ', async () => {
    const d = await host(); d.updateLayer('NEN|Tuong', { color: 5, visible: false }); d.updateLayer('CON|Truc', { frozen: true });
    const t = writeDxf(d); expect(t).toContain('NEN|Tuong'); expect(t).not.toContain('$0$'); expect(t.split('\r\n').filter(x => x === 'CIRCLE').length).toBe(0);
    const r = readDxf(t); expect(r.skipped).toEqual({}); const rep = await loadRefs(r.doc, HOST, io(files())); expect(rep.fails).toEqual([]);
    expect(r.doc.blocks.map(b => b.name)).toEqual(['NEN']); expect(r.doc.layer('NEN|Tuong')).toMatchObject({ color: 5, visible: false }); expect(r.doc.layer('CON|Truc').frozen).toBe(true);
    expect(bbox(r.doc.every()[0])).toEqual(bbox(d.every()[0])); r.doc.path = HOST; expect(writeDxf(r.doc)).toBe(t);
  });
  it('tham chiếu vòng thì dừng và báo', async () => {
    const d = new Doc(), { part, report } = await readRef('VONG', { path: 'vong.dxf' }, HOST, io(files())); d.setRefs([part]);
    expect(report.fails).toMatchObject([{ name: 'CHU', state: 'cycle' }]); expect(d.block('VONG')!.ents.length).toBe(1);
  });
  it('file hỏng không làm hỏng bản vẽ chính', async () => {
    const fs = files(); fs.set('c:\\v\\hong.dxf', 'rác'); const { part, report } = await readRef('HONG', { path: 'hong.dxf' }, HOST, io(fs)); expect(report.fails[0].state).toBe('bad'); expect(part.def.xref!.state).toBe('bad');
  });
  it('nhập hẳn kiểu Bind và Insert', async () => {
    const d = await host(); bindRef(d, 'NEN', 'bind'); expect(d.block('NEN')!.xref).toBeUndefined();
    expect(d.layers.map(l => l.name).sort()).toEqual(['0', 'CON$0$Truc', 'NEN$0$Cua', 'NEN$0$Tuong']); expect(d.layer('NEN$0$Tuong').ltype).toBe('NEN$0$DASHED'); expect(d.blocks.map(b => b.name).sort()).toEqual(['CON', 'NEN', 'NEN$0$CUA']);
    const r = readDxf(writeDxf(d)).doc; expect(bbox(r.every()[0])).toEqual(bbox(d.every()[0])); expect(r.block('NEN')!.ents.length).toBe(4);
    const e = await host(); e.addLayer(mkLayer('TUONG', 6)); bindRef(e, 'NEN', 'insert'); expect(e.layers.map(l => l.name).sort()).toEqual(['0', 'Cua', 'TUONG', 'Truc']); expect(e.layer('TUONG').color).toBe(6); expect(e.block('NEN')!.ents[0].layer).toBe('TUONG'); expect(e.block('CUA')).toBeTruthy();
    e.undo(); expect(e.block('NEN')!.xref!.state).toBe('ok');
  });
  it('gỡ thì mất cả chỗ chèn và layer, hoàn tác được', async () => {
    const d = await host(), t = writeDxf(d); expect(d.removeBlock('NEN')).toBeTruthy(); expect(d.dropRef('NEN')).toBeNull(); expect(d.every().length).toBe(0); expect(d.layers.map(l => l.name)).toEqual(['0']); expect(d.blocks).toEqual([]); d.undo(); expect(writeDxf(d)).toBe(t);
  });
  it('layer của xref không đổi tên, không xóa, không vẽ lên được', async () => {
    const d = await host(); expect(d.updateLayer('NEN|Tuong', { name: 'X' })).toBe(false); expect(d.removeLayer('NEN|Tuong')).toBeTruthy(); d.setCurrent('NEN|Tuong'); expect(d.current).toBe('0');
  });
});

it('gắn xref DXF thì báo AutoCAD không nạp được, xref DWG thì không', async () => {
  for (const [f, warn] of [['nen.DXF', true], ['nen.dwg', false]] as const) {
    const fs: RefIO = { find: async (_, ps) => ps.map(p => 'c:\\v\\' + p), dxf: async () => writeDxf(new Doc()) }, { part } = await readRef('NEN', { path: f }, HOST, fs), h = new Runner(new Doc()), said: string[] = [];
    h.log = s => { said.push(s); }; h.exec({ name: 'XATTACH', aliases: [], label: '', group: '' }, placeRef(h, part, { at: pt(0, 0) }));
    expect(h.doc.every().length).toBe(1); expect(said.some(s => s.includes('AutoCAD'))).toBe(warn);
  }
});
