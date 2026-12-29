import { createHash } from 'node:crypto';
import { defineConfig } from 'vite';
import { RELAY } from './src/ui/relay';

/** Trang chỉ chạy mã đi kèm phần mềm và không nối mạng, kể cả khi có lỗi để lọt HTML lạ. Khung cách ly thừa hưởng luật này nên phải cho phép mã của nó bằng mã băm. */
const csp = `default-src 'none'; script-src 'self' 'sha256-${createHash('sha256').update(RELAY).digest('base64')}'; worker-src blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; base-uri 'none'; form-action 'none'`;
export default defineConfig({
  base: './', server: { port: 5178, strictPort: true },
  plugins: [{ name: 'csp', apply: 'build', transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' }] }],
});
