/** Đếm đối tượng ở mọi không gian của một DXF dạng chữ, không kể khung nhìn: so trước và sau khi đổi định dạng để biết có mất gì. */
const PART = new Set(['VIEWPORT', 'VERTEX', 'SEQEND', 'ATTRIB']);
function countEntities(text) {
  let i = 0, n = 0, sec = '', block = null, fresh = false;
  const line = () => { let j = text.indexOf('\n', i); if (j < 0) j = text.length; const s = text.slice(i, j).trim(); i = j + 1; return s; };
  while (i < text.length) {
    const c = line(), v = line();
    if (c === '0') {
      fresh = v === 'SECTION' || v === 'BLOCK';
      if (v === 'SECTION') sec = ''; else if (v === 'BLOCK') block = null; else if (v === 'ENDBLK' || v === 'ENDSEC' || v === 'EOF') block = null;
      else if ((sec === 'ENTITIES' || (sec === 'BLOCKS' && block)) && !PART.has(v)) n++;
    } else if (c === '2' && fresh) { fresh = false; if (!sec) sec = v; else block = /^\*(paper|model)_space/i.test(v) ? v : null; }
  }
  return n;
}
module.exports = { countEntities };
