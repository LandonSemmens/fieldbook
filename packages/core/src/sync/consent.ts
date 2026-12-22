/**
 * The page he sees when Claude or Gemini asks to be let in (apps/desktop,
 * src/consent). Which app it is comes from where the sign-in would be sent,
 * never from the name the app gives itself: anyone can call themselves Claude.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Assistant } from '../schema';

/** Exact hosts only. Google lets anyone publish on some of its other addresses. */
const HOSTS: Record<string, Assistant> = {
  'claude.ai': 'claude',
  'claude.com': 'claude',
  'gemini.google.com': 'gemini',
  'oauth-redirect.googleusercontent.com': 'gemini',
  'vertexaisearch.cloud.google.com': 'gemini',
};
const THIS_PC = new Set(['localhost', '127.0.0.1', '[::1]']);

export interface Asking {
  /** Null: not an app he uses, so it can't be let in. */
  assistant: Assistant | null;
  /** Where the sign-in would go. */
  host: string;
}
export function whoIsAsking(redirectUri: string): Asking {
  let url: URL;
  try {
    url = new URL(redirectUri);
  } catch {
    return { assistant: null, host: redirectUri.slice(0, 80) };
  }
  if (THIS_PC.has(url.hostname) && url.protocol === 'http:') return { assistant: 'claude_code', host: 'this PC' };
  const plain = url.protocol === 'https:' && !url.username && !url.port;
  return { assistant: (plain && HOSTS[url.hostname]) || null, host: url.host };
}

export type Request =
  | { kind: 'ask'; clientId: string; clientName: string; asking: Asking }
  /** He let this app in before. */
  | { kind: 'known'; go: string };

/** What is being asked. Needs him signed in. */
export async function readRequest(supabase: SupabaseClient, authorizationId: string): Promise<Request> {
  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
  if (error) throw error;
  if (!('authorization_id' in data)) return { kind: 'known', go: data.redirect_url };
  return { kind: 'ask', clientId: data.client.id, clientName: data.client.name, asking: whoIsAsking(data.redirect_uri) };
}

/** Lets it in, and remembers which app it is so AI changes can say so. Gives back where to go next. */
export async function allow(supabase: SupabaseClient, authorizationId: string, r: Extract<Request, { kind: 'ask' }>): Promise<string> {
  if (!r.asking.assistant) throw new Error('That app can’t be let in.');
  // First, so nothing is ever let in without a name.
  const saved = await supabase.from('ai_apps').insert({ client_id: r.clientId, name: r.clientName.slice(0, 80), assistant: r.asking.assistant });
  if (saved.error) throw new Error(`That couldn’t be saved: ${saved.error.message}`);
  const { data, error } = await supabase.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true });
  if (error) throw error;
  return data.redirect_url;
}

export async function refuse(supabase: SupabaseClient, authorizationId: string): Promise<string> {
  const { data, error } = await supabase.auth.oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
  if (error) throw error;
  return data.redirect_url;
}
