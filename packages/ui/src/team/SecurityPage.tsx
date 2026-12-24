import { formatDay, formatTime, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import { AUTO_LOCK, type AutoLock, pinProblem } from '@fieldbook/core/lock';
import type { Device } from '@fieldbook/core/team';
import { useCallback, useEffect, useId, useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { SureButton } from '../components/Sure';
import { SwitchRow } from '../components/Switch';
import type { Biometrics } from '../device';
import { useLock } from '../lock';
import { useRun, useTeam } from './context';
import type { PageProps } from './pages';

const LOCK_WORDS: Record<AutoLock, string> = { 0: 'When I leave', 1: '1 min', 5: '5 min', 15: '15 min', 30: '30 min' };

export function PinForm({ onDone, first }: { onDone?: () => void; first: boolean }) {
  const { setPin } = useLock();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const { busy, problem, run } = useRun();
  const id = useId();
  const field = { type: 'password', inputMode: 'numeric', autoComplete: 'new-password', maxLength: 8, className: 'fb-field fb-mono', style: { minHeight: 'var(--fb-target)' } } as const;
  const typed = a.length >= 4 ? pinProblem(a) : null;
  return (
    <form
      className="fb-team__part"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          if (a !== b) throw new Error('The two don’t match. Type it again.');
          await setPin(a);
          setA('');
          setB('');
          onDone?.();
        });
      }}
    >
      <div className="fb-two">
        <div>
          <label className="fb-field-label" htmlFor={`${id}a`}>
            {first ? 'Pick a PIN' : 'New PIN'}
          </label>
          <input id={`${id}a`} {...field} value={a} onChange={(e) => setA(e.target.value.replace(/\D/g, ''))} />
        </div>
        <div>
          <label className="fb-field-label" htmlFor={`${id}b`}>
            Same again
          </label>
          <input id={`${id}b`} {...field} value={b} onChange={(e) => setB(e.target.value.replace(/\D/g, ''))} />
        </div>
      </div>
      <p className={typed || problem ? 'fb-settings__problem' : 'fb-muted'} role={problem ? 'alert' : undefined}>
        {problem ?? typed ?? '4 to 8 numbers. This device only: your other devices have their own.'}
      </p>
      <Button type="submit" variant="primary" style={{ alignSelf: 'flex-start' }} disabled={busy || a.length < 4 || b.length < 4 || typed !== null}>
        {first ? 'Turn on the PIN' : 'Change it'}
      </Button>
    </form>
  );
}

const when = (iso: string, now: Date) => {
  const d = parseTimestamp(iso);
  const time = formatTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
  return toISODate(d) === toISODate(now) ? `today at ${time}` : `${formatDay(toISODate(d))} at ${time}`;
};

function Devices({ now }: { now: Date }) {
  const { api } = useTeam();
  const [list, setList] = useState<Device[] | null>(null);
  const { busy, problem, run } = useRun();
  const load = useCallback(() => run(async () => setList(await api!.devices())), [api, run]);
  useEffect(() => void (api && load()), [api, load]);
  if (!api) return null;
  const others = list?.filter((d) => !d.thisOne) ?? [];
  return (
    <section className="fb-team__part" aria-label="Where you are signed in">
      <h2>Lost a phone?</h2>
      <p>Sign it out here. It can’t get or change anything from that moment. The next time it is online, everything on it is erased, along with anything it hadn’t sent yet. Until then the PIN and the phone’s own passcode are what protect it.</p>
      {problem ? (
        <p className="fb-settings__problem" role="alert">
          {problem}
        </p>
      ) : null}
      {list === null && !problem ? <p className="fb-muted">Looking…</p> : null}
      <div>
        {list?.map((d) => (
          <div key={d.id} className="fb-team__row">
            <div className="fb-team__top">
              <span className="fb-team__name">{d.kind}</span>
              {d.thisOne ? <Chip tone="spot">This device</Chip> : null}
            </div>
            <span className="fb-muted">Last used {when(d.seen, now)}</span>
            {d.thisOne ? null : (
              <div>
                <SureButton sure="Tap again to sign it out" disabled={busy} onSure={() => void run(async () => (await api.signOutDevice(d.id), setList(await api.devices())))}>
                  Sign out
                </SureButton>
              </div>
            )}
          </div>
        ))}
      </div>
      {others.length > 1 ? (
        <div>
          <SureButton sure="Tap again to sign them all out" disabled={busy} onSure={() => void run(async () => (await api.signOutOthers(), setList(await api.devices())))}>
            Sign out all the others
          </SureButton>
        </div>
      ) : null}
      <p className="fb-muted fb-small">Claude and Gemini show here too if you connected them. Signing them out disconnects them until you connect them again.</p>
    </section>
  );
}

export default function SecurityPage({ now }: PageProps) {
  const { lock, device, lockNow, remove, change } = useLock();
  const [changing, setChanging] = useState(false);
  const [bio, setBio] = useState<Biometrics | null>(null);
  const { problem, run } = useRun();
  useEffect(() => {
    let on = true;
    void device.biometrics().then((b) => on && setBio(b));
    return () => void (on = false);
  }, [device]);
  return (
    <div className="fb-team">
      <section className="fb-team__part" aria-label="PIN">
        <h2>PIN</h2>
        {lock ? (
          <>
            <p>The PIN is on. While Fieldbook is locked nothing about your clients shows, and reminders{device.kind === 'iphone' ? ', the widget and the live card' : ''} leave names out.</p>
            <div className="fb-team__buttons">
              <Button variant="primary" onClick={lockNow}>
                Lock now
              </Button>
              <Button aria-expanded={changing} onClick={() => setChanging((c) => !c)}>
                Change PIN
              </Button>
              <SureButton sure="Tap again to turn it off" onSure={remove}>
                Turn off PIN
              </SureButton>
            </div>
            {changing ? <PinForm first={false} onDone={() => setChanging(false)} /> : null}
          </>
        ) : (
          <>
            <p>Off. Anyone who picks up this device while it’s open can read your clients.</p>
            <PinForm first />
          </>
        )}
      </section>
      {lock ? (
        <section className="fb-team__part" aria-label="When it locks">
          <h2>Lock by itself after</h2>
          <div className="fb-choices" role="group" aria-label="Lock by itself after">
            {AUTO_LOCK.map((m) => (
              <button key={m} type="button" className="fb-choice" aria-pressed={lock.after === m} onClick={() => change({ after: m })}>
                {LOCK_WORDS[m]}
              </button>
            ))}
          </div>
          <p className="fb-muted">{lock.after === 0 ? 'Locks the moment you leave Fieldbook, even to make a call.' : 'Counts time away from Fieldbook and time without a touch. It always opens locked after being closed.'}</p>
          {bio ? (
            <SwitchRow
              label={`Open with ${bio.name}`}
              hint={lock.face ? `On. The PIN still works when ${bio.name} doesn’t.` : 'Off. Only the PIN opens it.'}
              on={lock.face}
              onChange={(face) =>
                void run(async () => {
                  if (face && !(await bio.check())) throw new Error(`${bio.name} didn’t say yes, so it stays off.`);
                  change({ face });
                })
              }
            />
          ) : null}
          {problem ? (
            <p className="fb-settings__problem" role="alert">
              {problem}
            </p>
          ) : null}
        </section>
      ) : null}
      <Devices now={now} />
      <p className="fb-muted fb-small">The PIN keeps people out of the app. It doesn’t scramble what is stored on the device, so keep a passcode on the device too.</p>
    </div>
  );
}
