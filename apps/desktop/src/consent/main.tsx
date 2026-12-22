/**
 * The page Supabase sends him to when Claude or Gemini asks to be let in.
 * The Windows app serves it on this PC only (electron/consent.cjs), because
 * Supabase leaves this page to the app's owner and can't host it.
 */
import '@fieldbook/ui/fonts';
import '@fieldbook/ui/fieldbook.css';
import { readPublicConfig } from '@fieldbook/core/sync/auth';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Consent } from './Consent';

const params = new URLSearchParams(location.search);

/** Made-up answers for looking at the page before the account exists. The built page leaves this out. */
function pretend(redirect_uri: string): SupabaseClient {
  const ok = async () => ({ data: { redirect_url: '#done' }, error: null });
  return {
    auth: {
      signInWithOtp: async () => ({ error: null }),
      verifyOtp: async () => ({ error: null }),
      oauth: {
        getAuthorizationDetails: async () => ({ data: { authorization_id: 'x', redirect_uri, client: { id: 'x', name: 'Claude' }, scope: 'openid' }, error: null }),
        approveAuthorization: ok,
        denyAuthorization: ok,
      },
    },
    from: () => ({ insert: async () => ({ error: null }) }),
  } as unknown as SupabaseClient;
}

const demo = import.meta.env.DEV ? params.get('demo') : null;
const cfg = readPublicConfig(import.meta.env);
// Nothing is remembered: this sign-in is gone when the page closes.
const supabase = demo ? pretend(demo) : cfg ? createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }) : null;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Consent supabase={supabase} authorizationId={demo ? 'x' : params.get('authorization_id')} go={(to) => location.assign(to)} />
  </StrictMode>,
);
