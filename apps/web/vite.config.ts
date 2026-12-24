import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const read = (path: string) => readFileSync(new URL(path, import.meta.url));
const THEME = '../../packages/ui/public/theme.js';

/** theme.js, shared by all three apps. This one's public folder has its own files. */
const sharedTheme: Plugin = {
  name: 'fieldbook-shared-theme',
  configureServer(server) {
    server.middlewares.use('/theme.js', (_req, res) => {
      res.setHeader('content-type', 'text/javascript');
      res.end(read(THEME));
    });
  },
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'theme.js', source: read(THEME) });
  },
};

/** Writes sw.js with every file the app needs offline, and a version that changes when any of them does. */
const offline: Plugin = {
  name: 'fieldbook-offline',
  apply: 'build',
  enforce: 'post',
  generateBundle: {
    order: 'post',
    handler(_options, bundle) {
      const hash = createHash('sha256');
      // Fonts come in two kinds; every browser that can do this uses woff2. The AI sign-in page needs a signal anyway.
      // The database package also brings kinds of storage Fieldbook never opens (online/open.ts picks two).
      const spare = /consent|mc-wa-sqlite|AccessHandlePoolVFS|OPFSWriteAheadVFS|SimpleOpfs/;
      const built = Object.values(bundle).filter((f) => !/\.(woff|map)$/.test(f.fileName) && !spare.test(f.fileName));
      for (const f of built) hash.update(f.fileName).update(f.type === 'chunk' ? f.code : f.source);
      const own = readdirSync(new URL('./public/', import.meta.url)).filter((f) => /\.(png|webmanifest)$/.test(f));
      for (const f of own) hash.update(read(`./public/${f}`));
      // "/" and not index.html: the host sends one on to the other, and a page can't be opened from a redirect.
      const files = [...built.map((f) => (f.fileName === 'index.html' ? '/' : `/${f.fileName}`)), ...own.map((f) => `/${f}`)].sort();
      const sw = read('./src/sw.js').toString().replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw });
    },
  },
};

export default defineConfig({
  plugins: [react(), sharedTheme, offline],
  base: '/',
  // One .env.local at the repo root serves every shell.
  envDir: '../..',
  // The local database runs in a worker of its own, and brings its own wasm file.
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@powersync/web'] },
  build: { outDir: 'dist', emptyOutDir: true, rolldownOptions: { input: ['index.html', 'oauth/consent.html'] } },
});
