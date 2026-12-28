/**
 * An agent's first minutes: their own copy of the admin's starter pack, their
 * name, then the few settings worth a look on day one. Every step can be
 * skipped, and all of it opens again from Settings, Getting started.
 */
import { needsPack, packRows, readPack } from '@fieldbook/core/starter';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '../components/Button';
import { type AppData, makeCtx } from '../data';
import type { DeviceBridge } from '../device';
import { useLock } from '../lock';
import { SettingsGroupPage } from '../screens/SettingsPage';
import { CHATGPT_WARNING } from '../sheet/chatgpt';
import { BringBack } from './BringBack';
import { useTeam, withProfile } from './context';
import type { PageProps } from './pages';
import { PinForm } from './SecurityPage';
import { NameField } from './YouPage';

interface Step {
  id: string;
  title: string;
  body: ReactNode;
}

/** Puts the pack in once, for someone who has no scripts or messages of their own. */
function usePack({ data, live }: Pick<PageProps, 'data' | 'live'>): 'getting' | 'here' | 'none' | 'lost' {
  const { api } = useTeam();
  const need = needsPack(data);
  const [state, setState] = useState<'getting' | 'none' | 'lost'>('getting');
  useEffect(() => {
    if (!need || !api) return;
    let on = true;
    api.starter().then(
      (raw) => {
        const pack = readPack(raw);
        if (!on) return;
        if (!pack || (!pack.scripts.length && !pack.messages.length)) return setState('none');
        // Looked at again inside, so it can never go in twice.
        live.update((d): AppData => (needsPack(d) ? { ...d, ...packRows(pack, d, makeCtx(d, live.now())) } : d));
      },
      () => on && setState('lost'),
    );
    return () => void (on = false);
  }, [api, need, live]);
  return need ? state : 'here';
}

export function Walkthrough({ inside = false, onDone, ...p }: PageProps & { /** Opened again from Settings, inside its page. */ inside?: boolean; onDone: () => void }) {
  const pack = usePack(p);
  const { lock } = useLock();
  const [at, setAt] = useState(0);
  const top = useRef<HTMLHeadingElement>(null);
  const group = (g: 'schedule' | 'look' | 'reminders' | 'hours') => <SettingsGroupPage group={g} data={p.data} now={p.now} live={p.live} layout={p.layout} />;
  const steps: Step[] = [
    { id: 'name', title: 'What do people call you?', body: <NameField data={p.data} live={p.live} onSaved={() => go(1)} /> },
    { id: 'pack', title: 'Your scripts are ready', body: <PackStep state={pack} data={p.data} /> },
    ...(!p.live.practice ? [{ id: 'bring', title: 'Anything to bring back?', body: <div className="fb-team"><BringBack {...p} first /></div> }] : []),
    { id: 'schedule', title: 'When do you see people?', body: group('schedule') },
    { id: 'look', title: 'Make it easy to read', body: group('look') },
    { id: 'reminders', title: 'What should it remind you about?', body: <>{group('reminders')}{group('hours')}</> },
    { id: 'ai', title: 'Using your own AI app', body: <AiStep /> },
    {
      id: 'pin',
      title: 'Keep it to yourself',
      body: lock ? <p>The PIN is on. Change it, or when it locks, in Settings, Lock and devices.</p> : (
        <>
          <p>Your clients’ names and numbers are in here. A PIN keeps them private if someone picks up this device.</p>
          <PinForm first />
        </>
      ),
    },
    { id: 'install', title: p.device.kind === 'web' ? 'Put it on your home screen' : 'You’re set', body: <InstallStep kind={p.device.kind} /> },
  ];
  const step = steps[at]!;
  const last = at === steps.length - 1;
  function go(by: number) {
    setAt((n) => Math.min(steps.length - 1, Math.max(0, n + by)));
    requestAnimationFrame(() => {
      top.current?.scrollIntoView({ block: 'start' });
      top.current?.focus({ preventScroll: true });
    });
  }
  return (
    <div className={inside ? 'fb-welcome fb-welcome--inside' : p.layout === 'phone' ? 'fb-phone fb-welcome' : 'fb-welcome'}>
      <main className="fb-welcome__scroll">
        <div className="fb-welcome__in">
          <p className="fb-muted">
            Step {at + 1} of {steps.length}
          </p>
          <h1 className="fb-headline" ref={top} tabIndex={-1} style={{ outline: 'none' }}>
            {step.title}
          </h1>
          {step.body}
        </div>
      </main>
      <div className="fb-welcome__bar">
        {at > 0 ? <Button onClick={() => go(-1)}>Back</Button> : null}
        {last ? null : <Button onClick={onDone}>{inside ? 'Close' : 'Skip all this'}</Button>}
        <Button variant="action" style={{ flex: 1 }} onClick={() => (last ? onDone() : step.id === 'name' ? saveName() : go(1))}>
          {last ? (inside ? 'Done' : 'Start using Fieldbook') : 'Next'}
        </Button>
      </div>
    </div>
  );
  // The name is typed in a form of its own, so Next sends that form. Left empty, it just moves on.
  function saveName() {
    const form = document.querySelector<HTMLFormElement>('.fb-welcome form');
    if (form?.querySelector('input')?.value.trim()) form.requestSubmit();
    else go(1);
  }
}

function PackStep({ state, data }: { state: ReturnType<typeof usePack>; data: AppData }) {
  if (state === 'getting') return <p className="fb-muted">Getting your team’s starter pack…</p>;
  if (state === 'none') return <p>Your admin hasn’t made a starter pack yet. You can write your own scripts in More, Call scripts.</p>;
  if (state === 'lost') return <p>The starter pack needs a signal, and there isn’t one right now. Carry on. Open Getting started from More later and it comes in then.</p>;
  return (
    <>
      <p>These came from your admin. They are your own copy now, so change anything you like. Nobody else’s changes.</p>
      <ul className="fb-team__steps">
        {data.scripts.map((s) => (
          <li key={s.id}>{s.name}</li>
        ))}
      </ul>
      <p className="fb-muted">Plus the GroupMe wording and the week’s schedule. Find them in Call scripts and Settings.</p>
    </>
  );
}

function AiStep() {
  return (
    <>
      <p>Fieldbook has no AI of its own. If you have Claude, Gemini or ChatGPT, it can read a photo of your paper sheet, or change things when you say what you want. You see every change first, and you can undo it.</p>
      <p>
        <b>If you use ChatGPT:</b> {CHATGPT_WARNING.replace(/^In ChatGPT, turn/, 'turn')}
      </p>
      <p className="fb-muted">No AI app? Skip it. Everything else works without one.</p>
    </>
  );
}

export function InstallSteps() {
  const ua = navigator.userAgent;
  const phone = /iPhone|iPad/.test(ua) ? 'iphone' : /Android/.test(ua) ? 'android' : 'pc';
  const all: [string, string, string[]][] = [
    ['iphone', 'iPhone, in Safari', ['Tap the Share button, a square with an arrow. If you don’t see it, tap the three dots first.', 'Tap Add to Home Screen, then Add.', 'Open Fieldbook from the new icon, and sign in there.']],
    ['android', 'Android, in Chrome', ['Tap the three dots at the top right.', 'Tap Add to Home screen, then Install.', 'Open Fieldbook from the new icon.']],
    ['pc', 'Computer, in Chrome or Edge', ['Look at the right end of the address bar.', 'Click the install icon, then Install.', 'Fieldbook opens in its own window from now on.']],
  ];
  // The one he is holding comes first.
  return (
    <>
      {[...all].sort((a, b) => Number(b[0] === phone) - Number(a[0] === phone)).map(([id, title, steps]) => (
        <section key={id} className="fb-team__part">
          <h2>{title}</h2>
          <ol className="fb-team__steps">
            {steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </section>
      ))}
    </>
  );
}

function InstallStep({ kind }: { kind: DeviceBridge['kind'] }) {
  if (kind === 'web')
    return (
      <div className="fb-team">
        <p>Then it opens like any other app, and works with no signal after the first time.</p>
        <InstallSteps />
      </div>
    );
  if (kind === 'iphone')
    return (
      <>
        <p>Fieldbook is already on this phone. For your next visit on the Home Screen, hold your finger on an empty spot, tap Edit, then Add Widget, and pick Fieldbook.</p>
        <p>Sign in with the same email on a computer and everything is there too.</p>
      </>
    );
  return <p>Fieldbook is already on this PC. On your phone, open the address your admin sent you and sign in with the same email. Everything is there too.</p>;
}

/** From More: the same steps, inside a page. Closing it goes back to the start of the list of steps. */
export function WalkthroughAgain(p: PageProps) {
  const [round, setRound] = useState(0);
  const [done, setDone] = useState(false);
  if (done)
    return (
      <div className="fb-team">
        <p>That’s all of it.</p>
        <Button style={{ alignSelf: 'flex-start' }} onClick={() => (setRound((n) => n + 1), setDone(false))}>
          Go through it again
        </Button>
      </div>
    );
  return <Walkthrough key={round} {...p} inside onDone={() => setDone(true)} />;
}

/** First time only. Finishing or skipping both count, on every device they use. */
export function FirstTime(p: PageProps) {
  return <Walkthrough {...p} onDone={() => p.live.update((d) => withProfile(d, { welcome_done_at: p.live.now().toISOString() }, p.live.now()))} />;
}

/** Their access was turned off. Nothing behind this is made. */
export function RemovedScreen() {
  return (
    <main className="fb-lock">
      <div className="fb-lock__form">
        <h1 className="fb-headline">Your access is turned off</h1>
        <p>Your admin has taken you off the team, so Fieldbook won’t open here. If that is a mistake, ask them to let you back in.</p>
      </div>
    </main>
  );
}
