/**
 * Email sign-in with a 6-digit code (More > Sign in), for the iPhone app and the web version. Loaded only when opened,
 * so supabase-js stays out of the first screen's bundle.
 */
import { isEmail, readPublicConfig, sendCode, verifyCode } from '@fieldbook/core/sync/auth';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useState } from 'react';
import { Button } from '../components/Button';

let client: SupabaseClient | null = null;
type Env = Record<string, string | undefined>;
function supabase(env: Env): SupabaseClient | null {
  if (client) return client;
  const cfg = readPublicConfig(env);
  if (!cfg) return null;
  client = createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, detectSessionInUrl: false } });
  return client;
}

type Step = 'email' | 'code' | 'done';

/** `env`: the shell's import.meta.env, with the two public addresses. */
export default function SignIn({ env }: { env: Env }) {
  const sb = supabase(env);
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  if (!sb) {
    return (
      <section className="fb-card">
        <div className="fb-label">Sign in</div>
        <p className="fb-muted fb-phone__small" style={{ margin: '6px 0 0' }}>
          The sync account is not set up yet. Everything you see is made-up demo data, and it stays on this device.
        </p>
      </section>
    );
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setMsg('');
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="fb-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="fb-label">Sign in</div>
      {step === 'email' ? (
        <>
          <label className="fb-field-label" htmlFor="si-email">
            Email
          </label>
          <input id="si-email" className="fb-field" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button
            variant="action"
            disabled={busy || !isEmail(email)}
            onClick={() => run(async () => {
              await sendCode(sb, email);
              setStep('code');
            })}
          >
            Email me a code
          </Button>
        </>
      ) : step === 'code' ? (
        <>
          <label className="fb-field-label" htmlFor="si-code">
            6-digit code from the email
          </label>
          <input id="si-code" className="fb-field fb-mono" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
          <Button
            variant="action"
            disabled={busy || code.replace(/\D/g, '').length !== 6}
            onClick={() => run(async () => {
              await verifyCode(sb, email, code);
              setStep('done');
            })}
          >
            Sign in
          </Button>
        </>
      ) : (
        <div className="fb-result fb-result--ok">Signed in as {email}.</div>
      )}
      {msg ? <div className="fb-result fb-result--bad">{msg}</div> : null}
    </section>
  );
}
