import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { defineConfig } from 'vite';
import { RELAY } from './src/ui/relay';

/** Trang chỉ chạy mã đi kèm phần mềm và không nối mạng, kể cả khi có lỗi để lọt HTML lạ. Khung cách ly thừa hưởng luật này nên phải cho phép mã của nó bằng mã băm. */
const csp = `default-src 'none'; script-src 'self' 'sha256-${createHash('sha256').update(RELAY).digest('base64')}'; worker-src blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; base-uri 'none'; form-action 'none'`;
/** Trang ẩn đọc PDF: chỉ thêm quyền chạy WebAssembly của pdf.js, cũng không nối mạng. */
const reader = `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; base-uri 'none'; form-action 'none'`;
/** Dữ liệu pdf.js cần khi đọc file: bảng mã chữ, font thay thế, bộ giải nén ảnh, kèm giấy phép của chúng. */
const PDFJS: Record<string, RegExp> = { '': /^LICENSE$/, cmaps: /./, standard_fonts: /./, wasm: /^(jbig2|openjpeg)\.wasm$|^LICENSE_.*(JBIG2|OPENJPEG)$/ };
export default defineConfig({
  base: './', server: { port: 5178, strictPort: true },
  build: { rolldownOptions: { input: ['index.html', 'reader.html'] } },
  plugins: [
    { name: 'csp', apply: 'build', transformIndexHtml: (_, c) => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: c.path.endsWith('reader.html') ? reader : csp }, injectTo: 'head-prepend' }] },
    { name: 'pdfjs-data', apply: 'build', generateBundle() { for (const [d, ok] of Object.entries(PDFJS)) { const dir = `node_modules/pdfjs-dist/${d}`; for (const f of readdirSync(dir)) if (ok.test(f)) this.emitFile({ type: 'asset', fileName: `pdfjs/${d && `${d}/`}${f}`, source: readFileSync(`${dir}/${f}`) }); } } },
  ],
});
