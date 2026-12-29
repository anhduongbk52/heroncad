/** Ghi file ZIP: từng mục một để gói lớn không ngốn bộ nhớ. */
const zlib = require('node:zlib'), fs = require('node:fs/promises'), { promisify } = require('node:util');
const deflate = promisify(zlib.deflateRaw), PACKED = /\.(png|jpe?g|gif|webp)$/i, MAX = 0xffffffff;
/** items: [{ name, data: () => Promise<Buffer> }]. Trả về số byte. */
module.exports = async function zip(file, items, now = new Date()) {
  const out = await fs.open(file, 'w'), dir = []; let at = 0;
  const put = async b => { await out.writeFile(b); at += b.length; };
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  try {
    for (const { name, data } of items) {
      const raw = await data(), small = PACKED.test(name) ? raw : await deflate(raw), use = small.length < raw.length ? small : raw, n = Buffer.from(name, 'utf8'), h = Buffer.alloc(26), from = at;
      if (at + use.length + n.length + 30 > MAX || raw.length > MAX || dir.length > 65000) throw new Error('ZIP > 4 GB');
      // Phần chung của hai loại đầu mục: phiên bản, cờ tên UTF-8, cách nén, giờ, mã kiểm tra, cỡ
      h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(use === raw ? 0 : 8, 4); h.writeUInt16LE(time, 6); h.writeUInt16LE(date, 8); h.writeUInt32LE(zlib.crc32(raw), 10); h.writeUInt32LE(use.length, 14); h.writeUInt32LE(raw.length, 18); h.writeUInt16LE(n.length, 22);
      await put(Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), h, n])); await put(use);
      const tail = Buffer.alloc(14); tail.writeUInt32LE(from, 10); dir.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, tail, n]));
    }
    const all = Buffer.concat(dir), end = Buffer.alloc(22); end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(dir.length, 8); end.writeUInt16LE(dir.length, 10); end.writeUInt32LE(all.length, 12); end.writeUInt32LE(at, 16);
    await put(all); await put(end); return at;
  } finally { await out.close(); }
};
