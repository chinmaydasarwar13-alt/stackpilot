import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'node:fs';
import zlib from 'node:zlib';

/**
 * Emits pre-compressed Brotli (.br) and Gzip (.gz) copies of built JS/CSS/HTML/SVG assets.
 * Uses Node's built-in zlib so no extra npm dependencies are required.
 */
function brotliPrecompressPlugin(minBytes = 1024): Plugin {
  const compressible = /\.(js|css|html|svg|json|txt)$/i;
  let outDir = 'dist';

  return {
    name: 'stackpilot-brotli-precompress',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const walk = (dir: string) => {
        if (!fs.existsSync(dir)) return;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else if (compressible.test(entry.name) && !entry.name.endsWith('.br') && !entry.name.endsWith('.gz')) {
            const raw = fs.readFileSync(full);
            if (raw.length < minBytes) continue;
            const br = zlib.brotliCompressSync(raw, {
              params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 },
            });
            fs.writeFileSync(`${full}.br`, br);
            const gz = zlib.gzipSync(raw, { level: 9 });
            fs.writeFileSync(`${full}.gz`, gz);
            console.log(
              `[compress] ${path.relative(outDir, full)}: ${(raw.length / 1024).toFixed(1)} kB -> .br ${(br.length / 1024).toFixed(1)} kB | .gz ${(gz.length / 1024).toFixed(1)} kB`
            );
          }
        }
      };
      walk(outDir);
    },
  };
}

export default defineConfig({
  plugins: [react(), brotliPrecompressPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    open: false,
    proxy: {
      '/api': {
        target: process.env.VITE_DEV_PROXY_TARGET || 'http://localhost:4000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
});
