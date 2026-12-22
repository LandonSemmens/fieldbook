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

/** Reads the public config Vite baked in. Empty when the backend is not set up yet. */
export function readPublicConfig(env: Record<string, string | undefined>): PublicConfig | null {
  const supabaseUrl = env.VITE_SUPABASE_URL?.trim() ?? '';
  const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
  const powersyncUrl = env.VITE_POWERSYNC_URL?.trim() ?? '';
  if (!supabaseUrl || !supabaseKey) return null;
  if (/service_role|sb_secret_/i.test(supabaseKey)) throw new Error('A secret key was put in the app config. Use the publishable key.');
  return { supabaseUrl, supabaseKey, powersyncUrl };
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
