/** Đọc Excel ở luồng riêng: file cố tình phá chỉ làm dừng luồng này, chương trình không đứng. */
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const { tr, getLang } = require('./lang.cjs');

if (!isMainThread && workerData?.xlsx) { let r; try { r = { text: require('./xlsx.cjs')(Buffer.from(workerData.xlsx)) }; } catch (e) { r = { error: e.message }; } parentPort.postMessage(r); }
module.exports = (bytes, wait = 15000) => new Promise((res, rej) => {
  const w = new Worker(__filename, { workerData: { xlsx: Uint8Array.from(bytes) }, env: { ...process.env, HERONCAD_LANG: getLang() }, resourceLimits: { maxOldGenerationSizeMb: 768 } });
  const end = (f, v) => { clearTimeout(t); void w.terminate(); f(v); }, bad = () => end(rej, new Error(tr('Không đọc được file: file hỏng hoặc quá nặng.')));
  const t = setTimeout(() => end(rej, new Error(tr('Đọc file quá lâu nên đã dừng.'))), wait);
  w.once('message', r => (r.error ? end(rej, new Error(r.error)) : end(res, r.text))); w.once('error', bad); w.once('exit', bad);
});
