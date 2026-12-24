// npm run stand-in: pretend accounts on this PC, for trying the real apps signed in (packages/core/test/stand-in.ts).
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: null }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const { standIn } = await vite.ssrLoadModule('/packages/core/test/stand-in.ts');
const s = await standIn(Number(process.env.PORT ?? 5990));
console.log(`Pretend accounts are up. Sign in as me@example.com (admin) or somebody@example.com. Every code is 123456.

VITE_SUPABASE_URL=${s.url}
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_pretend
VITE_POWERSYNC_URL=${s.powersync}`);
