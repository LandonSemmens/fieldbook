/**
 * The online connector, for Claude and Gemini. It runs as a Supabase Edge
 * Function named "fieldbook"; `npm run build:connector` turns this file into
 * backend/supabase/functions/fieldbook/index.ts.
 *
 * Every request must carry a sign-in token from the project's own OAuth
 * server. The database client is made with that same token, so the row rules
 * decide everything. The service key is never read: no code path here has it.
 */
import { useTimeZone } from '@fieldbook/core/dates';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { pipeline } from '@supabase/middleware';
import { withOAuthProtectedResource } from '@supabase/server/oauth-protected-resource';
import { withRequiredClaims } from '@supabase/server/middleware/required-claims';
import { withSupabaseClient } from '@supabase/server/middleware/client';
import type { SupabaseClient } from '@supabase/supabase-js';
import { makeServer } from './server';
import { assistantFor, supabaseStore } from './supabase-store';
import { runTool } from './tools';

// The server's clock is on UTC. "Today" and every slot are his own local time.
useTimeZone('America/Chicago');

export default {
  fetch: pipeline([withOAuthProtectedResource(), withRequiredClaims({ audience: 'authenticated', errors: { detailed: false } }), withSupabaseClient()], async (req, ctx) => {
    const claims = ctx.jwtClaims;
    // Only a token he gave to an AI app. The app's own sign-in doesn't belong here.
    if (typeof claims.client_id !== 'string') return Response.json({ message: 'Connect through Claude or Gemini.' }, { status: 403 });
    const client = ctx.supabase as unknown as SupabaseClient;
    const store = async () => supabaseStore(client, { ownerId: claims.sub, assistant: await assistantFor(client, claims.client_id as string) });
    const handler = createMcpHandler(() => makeServer(async (name, args) => runTool(await store(), name, args)), {
      // Kinds of errors only. What was in the call never goes to the log.
      onerror: (e) => console.error('fieldbook connector:', e.name),
    });
    return handler.fetch(req);
  }),
};
