import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { fieldStandIns } from '../../packages/ui/dev/stand-ins';
import { defineConfig } from 'vite';

/**
 * The "native key": a hash of the native plugins and Fieldbook's own Swift in this IPA. An over-the-air
 * web bundle is applied only when its key matches the running app's, so an
 * update can never call native code the installed IPA does not have.
 */
function nativeKey(): string {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
    dependencies: Record<string, string>;
  };
  const native = Object.entries(pkg.dependencies)
    .filter(([name]) => name.startsWith('@capacitor/') || name.startsWith('@capgo/') || name === '@fieldbook/foundation-models')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([n, v]) => `${n}@${v}`)
    .join('\n');
  const hash = createHash('sha256').update(native);
  for (const folder of ['plugins/foundation-models/ios/Sources/FoundationModelsPlugin', 'ios/App/App', 'ios/App/Shared', 'ios/App/FieldbookWidgets', 'ios/App/FieldbookCallers']) {
    const dir = new URL(`./${folder}/`, import.meta.url);
    // Line endings differ between Windows and the build Mac; the key must not.
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.swift')).sort()) hash.update(readFileSync(new URL(f, dir), 'utf8').replaceAll('\r\n', '\n'));
  }
  return hash.digest('hex').slice(0, 12);
}

const key = nativeKey();
const build = process.env.GITHUB_RUN_NUMBER ?? 'local';

export default defineConfig({
  plugins: [
    react(),
    fieldStandIns(),
    {
      // CI reads this to write bundle.json for over-the-air updates.
      name: 'fieldbook-build-info',
      apply: 'build',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'build-info.json', source: JSON.stringify({ nativeKey: key, build }) });
      },
    },
  ],
  base: './',
  envDir: '../..',
  // The local database runs in a worker of its own, and brings its own wasm file.
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@powersync/web'] },
  // theme.js, shared by both apps.
  publicDir: '../../packages/ui/public',
  define: {
    __NATIVE_KEY__: JSON.stringify(key),
    __BUILD__: JSON.stringify(build),
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
