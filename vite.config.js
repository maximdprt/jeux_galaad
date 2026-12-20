import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  base: './',
  plugins: [viteSingleFile(), {
    name: 'separate-inline-model-data',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        // Keep a single offline file without making V8 parse 40 MB of model
        // strings when it compiles new gameplay functions during the match.
        const html = bundle['index.html'];
        if (!html) return;
        const data = [];
        html.source = String(html.source).replace(/(<script type="module"[^>]*>)([\s\S]*?)<\/script>/g, (_, tag, js) => {
          const code = js.replace(/(["'\x60])(data:[\w.+/-]+;base64,[A-Za-z0-9+/=]{8192,})\1/g, (_, quote, url) => {
            const id = 'payload-' + data.length;
            data.push('<script type="application/octet-stream" id="' + id + '">' + url + '</script>');
            return 'document.getElementById("' + id + '").textContent';
          });
          return data.splice(0).join('') + tag + code + '</script>';
        });
      }
    }
  }],
  build: {
    target: 'es2020',
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 5000,
  },
  server: { host: true },
});
