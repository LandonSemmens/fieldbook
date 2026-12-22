/**
 * Puts the connector in one file each:
 *   backend/supabase/functions/fieldbook/index.ts   the online one. One file, so it can
 *       also be pasted into Supabase's editor. Big packages stay as npm: imports.
 *   apps/desktop/connector/fieldbook-connector.mjs  the one Claude Code starts on the PC.
 * Run with `npm run build:connector`. A test fails if either is out of date.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';

const here = dirname(fileURLToPath(import.meta.url));
export const root = join(here, '../../..');
const NPM = ['@modelcontextprotocol/server', '@supabase/middleware', '@supabase/server', '@supabase/supabase-js', 'zod'];

function version(name) {
  let dir = dirname(createRequire(import.meta.url).resolve(name));
  for (;;) {
    try {
      const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
      if (p.name === name) return p.version;
    } catch {}
    dir = dirname(dir);
  }
}
/** "@supabase/server/middleware/client" -> "npm:@supabase/server@1.10.0/middleware/client" */
function npm(spec) {
  const name = NPM.find((n) => spec === n || spec.startsWith(`${n}/`));
  return name && `npm:${name}@${version(name)}${spec.slice(name.length)}`;
}

async function bundle(input, external, banner) {
  const b = await rolldown({ cwd: root, input: join(here, input), external, platform: external ? 'neutral' : 'node', resolve: { conditionNames: ['import', 'node'] } });
  const { output } = await b.generate({ format: 'esm', paths: external ? npm : undefined, banner, codeSplitting: false, minify: !external });
  await b.close();
  return output[0].code.replace(/\r\n/g, '\n');
}

export const outputs = {
  'backend/supabase/functions/fieldbook/index.ts': () =>
    bundle('remote.ts', (id) => Boolean(npm(id)), '// @ts-nocheck\n// Built by `npm run build:connector` from packages/connector and packages/core. Do not edit here.'),
  'apps/desktop/connector/fieldbook-connector.mjs': () => bundle('local.ts', undefined, '// Built by `npm run build:connector` from packages/connector. Do not edit here.'),
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  for (const [file, make] of Object.entries(outputs)) {
    const code = await make();
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), code);
    console.log(file, `${Math.round(code.length / 1024)} KB`);
  }
