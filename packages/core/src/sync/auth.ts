/**
 * Email sign-in with a 6-digit code. No links to tap: under SideStore and
 * LiveContainer universal links do not work, and a code typed into the app
 * works the same on the iPhone and on Windows.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export interface PublicConfig {
  supabaseUrl: string;
  /** The publishable (anon) key. Never the secret / service_role key. */
  supabaseKey: string;
  powersyncUrl: string;
}

/** An older-style Supabase key says inside what it is. */
function roleIn(key: string): string {
  try {
    return String((JSON.parse(atob(key.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as { role?: string }).role ?? '');
  } catch {
    return '';
  }
}

/** Reads the public config Vite baked in. Null until all three values are there: the app then runs on made-up people. */
export function readPublicConfig(env: Record<string, string | undefined>): PublicConfig | null {
  const supabaseUrl = env.VITE_SUPABASE_URL?.trim() ?? '';
  const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
  const powersyncUrl = env.VITE_POWERSYNC_URL?.trim() ?? '';
  if (!supabaseKey) return null;
  if (/service_role|sb_secret_/i.test(supabaseKey) || roleIn(supabaseKey) === 'service_role') throw new Error('A secret key was put in the app config. Use the publishable key.');
  if (!supabaseUrl || !powersyncUrl) return null;
  return { supabaseUrl, supabaseKey, powersyncUrl };
}

/**
 * What supabase-js uses to reach the server. It ends the sign-in when keeping it fresh fails for good, and it counts a
 * paused project (540) and a busy one (429) as for good. After a week's pause that would sign everyone out, so for those
 * two this says "couldn't reach it" and it tries again later.
 */
export async function patientFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init);
  if (res.status !== 540 && res.status !== 429) return res;
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!url.includes('/auth/v1/token')) return res;
  throw new TypeError(res.status === 540 ? 'Project paused' : 'Too busy, try again');
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEmail(s: string): boolean {
  return EMAIL_RE.test(s.trim());
}

/**
 * Step 1: email a code. Someone the admin invited gets their account here, the first time.
 * Anyone else is turned away by the database (the team migration), whatever this asks for.
 */
export async function sendCode(supabase: SupabaseClient, email: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
  if (error) throw error;
}

/** Step 2: the 6-digit code from the email. */
export async function verifyCode(supabase: SupabaseClient, email: string, code: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.replace(/\s/g, ''), type: 'email' });
  if (error) throw error;
}
