import { expect, it } from 'vitest';
import { readDxf } from '../src/core/dxf';
import { InsertS, PolyS, TextS } from '../src/core/entities';
const dxf = (ents: string, tables = '', blocks = '') => ['0,SECTION,2,TABLES', tables, '0,ENDSEC,0,SECTION,2,BLOCKS', blocks, '0,ENDSEC,0,SECTION,2,ENTITIES', ents, '0,ENDSEC,0,EOF'].filter(Boolean).join(',').split(',').join('\n');
const DS = '0,TABLE,2,DIMSTYLE,0,DIMSTYLE,2,A,40,2,41,3,0,ENDTAB', L = '0,LEADER,8,0,3,A,71,1,72,0,10,0,20,0,10,50,20,0,10,80,20,30';
it('LEADER: cỡ mũi tên theo kiểu, ghi đè và không mũi tên', () => {
  const r = readDxf(dxf(L, DS)), es = r.doc.list(); expect(es.map(e => e.type)).toEqual(['hatch', 'poly']); expect((es[1] as PolyS & { id: number }).v).toHaveLength(3); expect(Math.max(...(es[0] as unknown as { loops: { x: number }[][] }).loops[0].map(v => v.x))).toBeCloseTo(6); expect(r.skipped).toEqual({});
  const o = readDxf(dxf(L + ',1001,ACAD,1000,DSTYLE,1002,{,1070,41,1040,5,1002,}', DS)).doc.list(); expect(Math.max(...(o[0] as unknown as { loops: { x: number }[][] }).loops[0].map(v => v.x))).toBeCloseTo(10);
  expect(readDxf(dxf(L.replace('71,1', '71,0'), DS)).doc.list().map(e => e.type)).toEqual(['poly']); expect(readDxf(dxf(L.replace('72,0', '72,1'), DS)).doc.list().map(e => e.type)).toEqual(['hatch', 'spline']);
});
it('MULTILEADER: hai nét, đoạn ngang và chữ', () => {
  const ln = (x: number) => `304,LEADER_LINE{,10,${x},20,-50,91,0,305,}`;
  const es = readDxf(dxf(`0,MULTILEADER,8,0,300,CONTEXT_DATA{,40,1,10,0,20,0,41,5,140,4,290,1,304,Bu lông\\PM16,12,20,22,3,13,1,23,0,171,1,302,LEADER{,290,1,291,1,10,10,20,0,11,1,21,0,40,8,${ln(-30)},${ln(-60)},303,},301,},170,1,342,0`)).doc.list();
  expect(es.map(e => e.type)).toEqual(['hatch', 'poly', 'hatch', 'poly', 'text']); expect((es[1] as unknown as PolyS).v.map(v => [v.x, v.y])).toEqual([[-30, -50], [10, 0], [18, 0]]); expect((es[3] as unknown as PolyS).v[0].x).toBe(-60); expect(es[4] as unknown as TextS).toMatchObject({ s: 'Bu lông\nM16', h: 5, p: { x: 20, y: 3 }, ha: 0, va: 3 });
});
it('ACAD_TABLE thành khối đặt đúng chỗ', () => {
  const e = readDxf(dxf('0,ACAD_TABLE,8,0,2,*T1,10,100,20,50,11,1,21,0', '', '0,BLOCK,2,*T1,70,1,10,0,20,0,0,LINE,8,0,10,0,20,0,11,30,21,0,0,ENDBLK')).doc.list()[0] as unknown as InsertS;
  expect(e).toMatchObject({ type: 'insert', p: { x: 100, y: 50 }, rot: 0 }); expect(e.def).toMatchObject({ name: 'BANG_ACAD_1' }); expect(e.def.ents).toHaveLength(1);
});
