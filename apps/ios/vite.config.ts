import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * The "native key": a hash of the native plugins in this IPA. An over-the-air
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
  const swift = readFileSync(
    new URL('./plugins/foundation-models/ios/Sources/FoundationModelsPlugin/FoundationModelsPlugin.swift', import.meta.url),
    'utf8',
  );
  return createHash('sha256').update(native).update(swift).digest('hex').slice(0, 12);
}

const key = nativeKey();
const build = process.env.GITHUB_RUN_NUMBER ?? 'local';

export default defineConfig({
  plugins: [
    react(),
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
  define: {
    __NATIVE_KEY__: JSON.stringify(key),
    __BUILD__: JSON.stringify(build),
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
