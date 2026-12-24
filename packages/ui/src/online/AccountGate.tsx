/** Signing in, the first copy coming down, and the ends of the road: another agent's device, and being taken off the team. */
import { toISODate } from '@fieldbook/core/dates';
import { isEmail, type PublicConfig, sendCode, verifyCode } from '@fieldbook/core/sync/auth';
import { type FormEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '../components/Button';
import { Logo } from '../components/Logo';
import { SureButton } from '../components/Sure';
import type { AppData } from '../data';
import type { DeviceBridge } from '../device';
import { useRun } from '../team/context';
import { AccountController, type AccountState } from './account';
import { type Online, OnlineContext } from './context';
import { signInProblem } from './problems';
import type { StartProps } from './Start';
import { count } from './words';

let one: AccountController | null = null;

export default function AccountGate({ config, device, children }: { config: PublicConfig; device: DeviceBridge; children: StartProps['children'] }) {
  const c = (one ??= new AccountController(config, device));
  const s = useSyncExternalStore(c.subscribe, c.get);
  if (s.at === 'in') return <Inside key={s.account.id} c={c} s={s} device={device} children={children} />;
  return (
    <main className="fb-lock">
      <div className="fb-lock__form" style={{ width: 'min(100%, 400px)' }}>
        <Logo size={44} />
        {s.at === 'signin' ? <SignIn c={c} s={s} /> : <Other c={c} s={s} />}
      </div>
    </main>
  );
}

function Inside({ c, s, device, children }: { c: AccountController; s: Extract<AccountState, { at: 'in' }>; device: DeviceBridge; children: StartProps['children'] }) {
  const { account, store, team } = s;
  const online = useMemo<Online>(() => ({ email: account.email, store, waiting: () => c.waiting(), signOut: c.signOut }), [account, store, c]);
  // The board's two days are worked out from today in live.ts.
  const [initial] = useState(() => ({ ...store.all(), ownerId: account.id, boardDays: [toISODate(new Date())] }) as unknown as AppData);
  return <OnlineContext.Provider value={online}>{children({ initial, team, device })}</OnlineContext.Provider>;
}

function Other({ c, s }: { c: AccountController; s: Exclude<AccountState, { at: 'in' | 'signin' }> }): ReactNode {
  const [busy, setBusy] = useState(false);
  const go = (work: () => Promise<void>) => () => {
    setBusy(true);
    void work();
  };
  switch (s.at) {
    case 'opening':
      return (
        <p className="fb-muted" role="status">
          Opening…
        </p>
      );
    case 'first':
      return (
        <>
          <h1 className="fb-headline">Getting your people</h1>
          <p role="status">{s.offline ? 'There’s no signal, and this device needs one the first time. It carries on by itself when there is.' : 'The first time takes up to a minute. After this, Fieldbook opens right away, signal or not.'}</p>
          <p className="fb-muted">{s.account.email}</p>
          <SureButton disabled={busy} sure="Tap again to stop and sign out" onSure={go(c.signOut)}>
            Use a different email
          </SureButton>
        </>
      );
    case 'other':
      return (
        <>
          <h1 className="fb-headline">Someone else’s people are on this device</h1>
          <p>
            {s.was.email} is still on here. To carry on as {s.now.email}, Fieldbook takes their copy off first. What they synced stays in their account.
          </p>
          {s.changes ? (
            <p className="fb-teamnote fb-teamnote--stop">
              {count(s.changes, 'change')} of theirs {s.changes === 1 ? 'was' : 'were'} never sent and would be lost. Ask them to sign in here first, with a signal.
            </p>
          ) : null}
          <SureButton disabled={busy} sure={s.changes ? `Tap again: ${count(s.changes, 'change')} lost` : 'Tap again to take their copy off'} onSure={go(() => c.takeOver(s.now))}>
            Carry on as {s.now.email}
          </SureButton>
          <Button block disabled={busy} onClick={go(() => c.neverMind())}>
            Leave it as it is
          </Button>
        </>
      );
    case 'gone':
      return (
        <>
          <h1 className="fb-headline">Your access is turned off</h1>
          <p>Your admin has taken you off the team, so Fieldbook won’t open here. If that is a mistake, ask them to let you back in.</p>
          <p className="fb-teamnote fb-teamnote--stop">
            {count(s.changes, 'change')} on this device never reached your account. {s.changes === 1 ? 'It goes' : 'They go'} when this device is cleared, which happens now or the next time Fieldbook opens.
          </p>
          <SureButton disabled={busy} sure="Tap again to clear this device" onSure={go(c.eraseGone)}>
            Clear this device
          </SureButton>
        </>
      );
    case 'trouble':
      return (
        <>
          <h1 className="fb-headline">That didn’t open</h1>
          <p role="alert">{s.words}</p>
          <Button variant="primary" block onClick={() => location.reload()}>
            Try again
          </Button>
        </>
      );
  }
}

function SignIn({ c, s }: { c: AccountController; s: Extract<AccountState, { at: 'signin' }> }) {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(s.waiting?.email ?? '');
  const [code, setCode] = useState('');
  const { busy, problem, run } = useRun();
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), [step]);
  const send = () =>
    run(async () => {
      await sendCode(c.supabase, email).catch((e: unknown) => Promise.reject(signInProblem(e)));
      setCode('');
      setStep('code');
    });
  const enter = (value: string) =>
    run(async () => {
      await verifyCode(c.supabase, email, value).catch((e: unknown) => Promise.reject(signInProblem(e)));
      await c.signedIn();
    });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (step === 'code') {
      if (code.length === 6) void enter(code);
    } else if (isEmail(email)) void send();
  };
  return (
    <form onSubmit={submit} className="fb-team__part">
      <h1 className="fb-headline" style={{ margin: '8px 0' }}>
        Sign in to Fieldbook
      </h1>
      {s.said ? <p role="status">{s.said}</p> : null}
      {s.waiting ? (
        <p className="fb-teamnote">
          Your sign-in ended. {count(s.waiting.changes, 'change')} {s.waiting.changes === 1 ? 'is' : 'are'} still waiting on this device. Sign in with the same email and {s.waiting.changes === 1 ? 'it goes' : 'they go'} up.
        </p>
      ) : null}
      {step === 'email' ? (
        <>
          <label className="fb-field-label" htmlFor={id}>
            Your email, the one your admin invited
          </label>
          <input ref={box} key="email" id={id} className="fb-field" style={{ minHeight: 52 }} type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" variant="primary" block disabled={busy || !isEmail(email)}>
            {busy ? 'Sending…' : 'Email me a code'}
          </Button>
          <p className="fb-muted">There is no password. You get a 6-digit code each time you sign in on a new device.</p>
        </>
      ) : (
        <>
          <label className="fb-field-label" htmlFor={id}>
            The 6 digits sent to {email.trim()}
          </label>
          <input
            ref={box}
            key="code"
            id={id}
            className="fb-field fb-mono fb-lock__pin"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
              setCode(digits);
              if (digits.length === 6 && !busy) void enter(digits);
            }}
          />
          <Button type="submit" variant="primary" block disabled={busy || code.length !== 6}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
          <p className="fb-muted">It can take a minute, and it may be in junk mail.</p>
          <div className="fb-team__buttons">
            <Button disabled={busy} onClick={() => void send()}>
              Send another
            </Button>
            <Button disabled={busy} onClick={() => setStep('email')}>
              Change the email
            </Button>
          </div>
        </>
      )}
      <p className="fb-settings__problem" role="alert">
        {problem}
      </p>
      {s.waiting ? (
        <SureButton disabled={busy} sure={`Tap again: ${count(s.waiting.changes, 'change')} lost`} onSure={() => void c.startOver()}>
          Clear this device instead
        </SureButton>
      ) : null}
    </form>
  );
}
