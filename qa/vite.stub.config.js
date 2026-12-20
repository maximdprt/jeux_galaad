import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  resolve: {
    alias: [{ find: /^\.\/ui\/ui\.js$/, replacement: fileURLToPath(new URL('./ui-stub.js', import.meta.url)) }],
  },
  server: { host: true },
});
