import { ASSISTANT_NAMES } from '@fieldbook/core/ai-changes';
import { isEmail, sendCode, verifyCode } from '@fieldbook/core/sync/auth';
import { allow, readRequest, refuse, type Request } from '@fieldbook/core/sync/consent';
import type { SupabaseClient } from '@supabase/supabase-js';
import { type FormEvent, type ReactNode, useState } from 'react';
import { Button } from '../components/Button';
import { Logo } from '../components/Logo';

type Ask = Extract<Request, { kind: 'ask' }>;

/** Sign in with an emailed code, see who is asking, then Allow or Don't allow. */
export function Consent({ supabase, authorizationId, go }: { supabase: SupabaseClient | null; authorizationId: string | null; go: (url: string) => void }) {
  const [step, setStep] = useState<'email' | 'code' | 'ask' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (!supabase)
    return (
      <Page title="Not set up yet">
        <p>The online account for Fieldbook isn’t set up yet, so no AI app can be let in. That is your admin’s job, and the steps are in backend/SETUP.md.</p>
      </Page>
    );
  if (!authorizationId)
    return (
      <Page title="Start from Claude or Gemini">
        <p>This page opens by itself when you add Fieldbook in Claude or Gemini. Start there.</p>
      </Page>
    );

  const run = (work: () => Promise<void>) => async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (x) {
      setProblem(x instanceof Error && x.message ? x.message : 'That didn’t work. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const leave = (url: string) => {
    setStep('done');
    go(url);
  };
  const said = problem ? (
    <div className="fb-result fb-result--bad" role="alert">
      {problem}
    </div>
  ) : null;

  if (step === 'done')
    return (
      <Page title="Done">
        <p>Taking you back. You can close this page if it stays open.</p>
      </Page>
    );

  if (step === 'ask' && ask) {
    const { assistant, host } = ask.asking;
    if (!assistant)
      return (
        <Page title="Fieldbook doesn’t know this app">
          <p>
            It calls itself “{ask.clientName}”, and your sign-in would go to <b className="fb-mono">{host}</b>. That isn’t Claude, Gemini or this PC, so it can’t be let in.
          </p>
          <p className="fb-muted">If you were adding Gemini, copy that address and tell Claude. Google may have changed it.</p>
          {said}
          <Button block disabled={busy} onClick={run(async () => leave(await refuse(supabase, authorizationId)))}>
            Don’t allow
          </Button>
        </Page>
      );
    const name = ASSISTANT_NAMES[assistant];
    return (
      <Page title={`Let ${name} into your Fieldbook?`}>
        <p>
          Only allow this if you just added Fieldbook in {name} yourself. Your sign-in goes to <b className="fb-mono">{host}</b>.
        </p>
        <ul className="fb-consent__list">
          <li>It can see your people, bookings, callbacks, doors, sales, facts, scripts and sheet photos.</li>
          <li>It can add and change them. Every change shows in AI changes, with Undo.</li>
          <li>It can’t delete anything, and it can’t take off Do not call.</li>
        </ul>
        {said}
        <Button variant="action" block disabled={busy} onClick={run(async () => leave(await allow(supabase, authorizationId, ask)))}>
          Allow {name}
        </Button>
        <Button block disabled={busy} onClick={run(async () => leave(await refuse(supabase, authorizationId)))}>
          Don’t allow
        </Button>
      </Page>
    );
  }

  return (
    <Page title="An AI app wants into your Fieldbook">
      <p>Sign in first, so it’s sure to be you.</p>
      {step === 'email' ? (
        <form
          className="fb-consent__form"
          onSubmit={run(async () => {
            await sendCode(supabase, email);
            setStep('code');
          })}
        >
          <label className="fb-field-label" htmlFor="email">
            Email
          </label>
          <input id="email" className="fb-field" type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          {said}
          <Button type="submit" variant="action" block disabled={busy || !isEmail(email)}>
            Email me a code
          </Button>
        </form>
      ) : (
        <form
          className="fb-consent__form"
          onSubmit={run(async () => {
            await verifyCode(supabase, email, code);
            const r = await readRequest(supabase, authorizationId);
            if (r.kind === 'known') return leave(r.go);
            setAsk(r);
            setStep('ask');
          })}
        >
          <label className="fb-field-label" htmlFor="code">
            6-digit code sent to {email}
          </label>
          <input id="code" className="fb-field fb-mono" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
          {said}
          <Button type="submit" variant="action" block disabled={busy || code.replace(/\D/g, '').length !== 6}>
            Sign in
          </Button>
        </form>
      )}
    </Page>
  );
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="fb-consent">
      <section className="fb-card fb-consent__card">
        <Logo size={32} />
        <h1 className="fb-consent__title">{title}</h1>
        {children}
      </section>
    </main>
  );
}
