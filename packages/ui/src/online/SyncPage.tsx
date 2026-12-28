/** Behind the pill: where his changes are, what is still waiting, what was turned down, and signing out. */
import { formatDay, formatTime, toISODate } from '@fieldbook/core/dates';
import type { SyncNote } from '@fieldbook/core/sync/store';
import { type ReactNode, useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { SureButton } from '../components/Sure';
import { useRun } from '../team/context';
import type { PageProps } from '../team/pages';
import { type Online, useOnline, useSyncState } from './context';
import { count, headline, safeWords } from './words';

const clock = (d: Date) => formatTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);

function Why({ why, offline, waiting, isAdmin }: { why: string | null; offline: boolean; waiting: number; isAdmin: boolean }): ReactNode {
  const safe = safeWords(waiting);
  switch (why) {
    case 'device':
      return <p>This device couldn’t write to its own storage, so what you see is how it was before. It may be full. Free some space, then make the change again.</p>;
    case 'paused':
      return (
        <>
          <p>Free accounts go to sleep after about a week with nobody using them. Nothing is lost. {safe}</p>
          {isAdmin ? (
            <ol className="fb-team__steps">
              <li>Open supabase.com on a computer and sign in.</li>
              <li>Open the Fieldbook project and press Restore. It takes a few minutes.</li>
              <li>Then open dashboard.powersync.com. If that one says it is asleep too, wake it up there.</li>
              <li>Come back here. Fieldbook carries on by itself.</li>
            </ol>
          ) : (
            <p>Tell your admin it’s paused. They can wake it up in a few minutes, and you can keep working until then.</p>
          )}
        </>
      );
    case 'signin':
      return <p>Your sign-in ran out on this device. {safe} Close Fieldbook and open it again. If it asks, sign in with the same email.</p>;
    case 'setup':
      return (
        <p>
          {isAdmin ? 'Run the newest file from the setup list in Supabase’s SQL Editor (backend, SETUP.md, “Added later”).' : 'Your admin has one more setup step to do.'} {safe}
        </p>
      );
    case 'server':
      return (
        <p>
          It keeps trying. {safe} If this is still here tomorrow, {isAdmin ? 'look at status.supabase.com' : 'tell your admin'}.
        </p>
      );
    default:
      return offline ? <p>Carry on as normal. It all goes up by itself when there’s a signal, even if you close Fieldbook first.</p> : null;
  }
}

function Note({ note, store }: { note: SyncNote; store: Online['store'] }) {
  const { busy, problem, run } = useRun();
  const at = new Date(note.at);
  return (
    <div className="fb-team__row">
      <p>{note.words}</p>
      <span className="fb-muted">
        {formatDay(toISODate(at))} at {clock(at)}
      </span>
      <div className="fb-team__buttons">
        {note.kind === 'refused' ? (
          <>
            <Button disabled={busy} onClick={() => void run(() => store.tryAgain(note.id))}>
              Try again
            </Button>
            <SureButton disabled={busy} sure="Tap again: this change is lost" onSure={() => void run(() => store.letGo(note.id))}>
              Let it go
            </SureButton>
          </>
        ) : (
          <Button disabled={busy} onClick={() => void run(() => store.letGo(note.id))}>
            Got it
          </Button>
        )}
      </div>
      {problem ? (
        <p className="fb-settings__problem" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

export default function SyncPage({ data, device }: PageProps) {
  const online = useOnline();
  const s = useSyncState();
  // Photos count too, and they aren't rows.
  const [, look] = useState(0);
  useEffect(() => {
    const t = setInterval(() => look((n) => n + 1), 3000);
    return () => clearInterval(t);
  }, []);
  if (!online || !s)
    return (
      <div className="fb-team">
        <section className="fb-team__part">
          <h2>Everyone in here is made up</h2>
          <p>The account that keeps your real people isn’t set up yet, so this is Fieldbook with practice people. Try anything. What you change goes back to how it was when you close it, and nothing leaves this device.</p>
          <p>When the account is ready, a new Fieldbook starts empty and asks for your email. None of these people come along.</p>
        </section>
      </div>
    );
  const refused = s.notes.filter((n) => n.kind === 'refused');
  const seats = s.notes.filter((n) => n.kind === 'seat');
  const waiting = online.waiting() - refused.length;
  const isAdmin = data.profiles[0]?.role === 'admin';
  return (
    <div className="fb-team">
      <section className="fb-team__part" aria-label="How it is going">
        <h2 role="status">{headline(s, waiting)}</h2>
        <Why why={s.why} offline={s.is === 'offline'} waiting={waiting} isAdmin={isAdmin} />
        <p className="fb-muted">{s.lastSynced ? `Last up to date ${formatDay(toISODate(s.lastSynced))} at ${clock(s.lastSynced)}.` : 'Not up to date yet on this device.'}</p>
        {s.signal && s.said ? <p className="fb-muted fb-small">It keeps trying by itself. What it said: {s.said}</p> : null}
      </section>
      {refused.length ? (
        <section className="fb-team__part" aria-label="Turned down">
          <h2>Turned down</h2>
          <p>Your account wouldn’t take {refused.length === 1 ? 'this one' : 'these'}. Everything else carried on.</p>
          <div>
            {refused.map((n) => (
              <Note key={n.id} note={n} store={online.store} />
            ))}
          </div>
        </section>
      ) : null}
      {seats.length ? (
        <section className="fb-team__part" aria-label="Two people in one seat">
          <h2>Booked twice</h2>
          <div>
            {seats.map((n) => (
              <Note key={n.id} note={n} store={online.store} />
            ))}
          </div>
        </section>
      ) : null}
      <section className="fb-team__part" aria-label="Signed in">
        <h2>Signed in</h2>
        <p>{online.email}</p>
        <SignOut online={online} waiting={waiting + refused.length} files={device.kind === 'windows'} />
      </section>
    </div>
  );
}

function SignOut({ online, waiting, files }: { online: Online; waiting: number; /** Its backups are files of his own, which stay. */ files: boolean }) {
  const { busy, run } = useRun();
  return (
    <>
      <p>Signing out takes your people, photos and PIN off this device. They stay in your account, and come back when you sign in.{files ? ' Backup files stay in their folder on this PC until you delete them.' : ''}</p>
      {waiting ? (
        <p className="fb-teamnote fb-teamnote--stop">
          {count(waiting, 'change')} on this device {waiting === 1 ? 'isn’t' : 'aren’t'} in your account yet. If you sign out now, {waiting === 1 ? 'it is' : 'they are'} lost.
        </p>
      ) : null}
      <div>
        <SureButton disabled={busy} sure={waiting ? `Tap again: lose ${count(waiting, 'change')}` : 'Tap again to sign out'} onSure={() => void run(online.signOut)}>
          Sign out
        </SureButton>
      </div>
    </>
  );
}
