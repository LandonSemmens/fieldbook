import react from '@vitejs/plugin-react';
import { fieldStandIns } from '../../packages/ui/dev/stand-ins';
import { defineConfig, type Plugin } from 'vite';

/** The CSP meta tag is for the built app; the dev server needs inline scripts for hot reload. */
const dropCspInDev: Plugin = {
  name: 'fieldbook-drop-csp-in-dev',
  apply: 'serve',
  transformIndexHtml: (html) => html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\s*/, ''),
};

export default defineConfig({
  plugins: [react(), dropCspInDev, fieldStandIns()],
  // Relative paths so Electron can load dist/index.html from disk.
  base: './',
  // One .env.local at the repo root serves both shells.
  envDir: '../..',
  // The local database runs in a worker of its own, and brings its own wasm file.
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@powersync/web'] },
  // theme.js, shared by both apps.
  publicDir: '../../packages/ui/public',
  build: { outDir: 'dist', emptyOutDir: true, rolldownOptions: { input: ['index.html', 'lab.html', 'consent.html'] } },
});
