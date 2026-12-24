/**
 * The PIN screen in front of the app. While it is up, nothing behind it can be
 * seen, clicked, read out or printed. If the app opens locked, the screens
 * behind it are not even made until it is opened.
 */
import { type AutoLock, type LockState, newLock, readLock, shouldLock, tryPin } from '@fieldbook/core/lock';
import { createContext, type FormEvent, type ReactNode, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button } from './components/Button';
import { Logo } from './components/Logo';
import { SureButton } from './components/Sure';
import { type Biometrics, type DeviceBridge, WEB_DEVICE } from './device';
import { useOnline } from './online/context';
import { count } from './online/words';
import './team/team.css';

const KEY = 'fieldbook.lock';
const read = (): LockState | null => {
  try {
    return readLock(localStorage.getItem(KEY));
  } catch {
    return null;
  }
};
const write = (l: LockState | null) => (l ? localStorage.setItem(KEY, JSON.stringify(l)) : localStorage.removeItem(KEY));

export interface LockApi {
  lock: LockState | null;
  locked: boolean;
  device: DeviceBridge;
  lockNow(): void;
  /** Sets a first PIN or a new one. Throws a plain sentence when it's too easy. */
  setPin(pin: string): Promise<void>;
  /** Checks the PIN, counting wrong tries. */
  check(pin: string): Promise<boolean>;
  remove(): void;
  change(patch: { after?: AutoLock; face?: boolean }): void;
}

const NONE: LockApi = { lock: null, locked: false, device: WEB_DEVICE, lockNow: () => {}, setPin: async () => {}, check: async () => true, remove: () => {}, change: () => {} };
const Ctx = createContext<LockApi>(NONE);
export const useLock = () => useContext(Ctx);

export function LockGate({ device = WEB_DEVICE, children }: { device?: DeviceBridge; children: ReactNode }) {
  const [lock, setLock] = useState(read);
  const [locked, setLocked] = useState(() => lock !== null);
  /** Out of sight in the app switcher while a PIN is on. */
  const [away, setAway] = useState(false);
  const [opened, setOpened] = useState(!locked);
  const now = useRef({ lock, locked, touched: Date.now() });
  now.current.lock = lock;
  now.current.locked = locked;

  const put = useCallback((l: LockState | null) => {
    write(l);
    now.current.lock = l;
    setLock(l);
  }, []);

  const hasPin = lock !== null;
  useEffect(() => device.onLock?.({ pin: hasPin, locked }), [device, hasPin, locked]);
  useEffect(() => {
    document.documentElement.toggleAttribute('data-locked', locked);
  }, [locked]);

  useEffect(() => {
    if (!hasPin) return;
    const touch = () => (now.current.touched = Date.now());
    const look = () => {
      if (!now.current.locked && shouldLock(now.current.lock, now.current.touched, Date.now())) setLocked(true);
    };
    const seen = () => {
      const hidden = document.visibilityState === 'hidden';
      setAway(hidden);
      if (!hidden) return look();
      // "As soon as I leave" doesn't wait to be asked.
      if (now.current.lock?.after === 0) setLocked(true);
    };
    // Sitting still only locks when he picked a number of minutes.
    const timer = setInterval(() => now.current.lock?.after && look(), 5000);
    const opts = { passive: true, capture: true } as const;
    for (const e of ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const) addEventListener(e, touch, opts);
    document.addEventListener('visibilitychange', seen);
    return () => {
      clearInterval(timer);
      for (const e of ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const) removeEventListener(e, touch, opts);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [hasPin]);

  const open = useCallback(() => {
    now.current.touched = Date.now();
    setOpened(true);
    setLocked(false);
  }, []);

  const api = useMemo<LockApi>(
    () => ({
      lock,
      locked,
      device,
      lockNow: () => now.current.lock && setLocked(true),
      async setPin(pin) {
        const had = now.current.lock;
        put(await newLock(pin, had ? { after: had.after, face: had.face } : {}));
        now.current.touched = Date.now();
      },
      async check(pin) {
        const had = now.current.lock;
        if (!had) return true;
        const r = await tryPin(had, pin, Date.now());
        put(r.lock);
        return r.ok;
      },
      remove: () => (put(null), setLocked(false)),
      change: (patch) => now.current.lock && put({ ...now.current.lock, ...patch }),
    }),
    [lock, locked, device, put],
  );

  const cover = locked || (hasPin && away);
  return (
    <Ctx.Provider value={api}>
      {opened ? (
        <div className="fb-behind" hidden={cover} inert={cover}>
          {children}
        </div>
      ) : null}
      {locked ? <PinScreen api={api} onOpen={open} /> : cover ? <div className="fb-lock" aria-hidden="true"><Logo size={44} /></div> : null}
    </Ctx.Provider>
  );
}

const waitWords = (ms: number) => (ms < 90_000 ? `${Math.ceil(ms / 1000)} seconds` : `${Math.ceil(ms / 60_000)} minutes`);

function PinScreen({ api, onOpen }: { api: LockApi; onOpen: () => void }) {
  const online = useOnline();
  const { lock, device } = api;
  const [pin, setPin] = useState('');
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [time, setTime] = useState(Date.now);
  const [bio, setBio] = useState<Biometrics | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const id = useId();
  const wait = Math.max(0, (lock?.waitUntil ?? 0) - time);
  const face = lock?.face ?? false;

  const askFace = useCallback(
    async (b: Biometrics) => {
      if (await b.check().catch(() => false)) onOpen();
    },
    [onOpen],
  );
  useEffect(() => {
    if (!face) return;
    let live = true;
    void device.biometrics().then((b) => {
      if (!live || !b) return;
      setBio(b);
      if (document.visibilityState === 'visible') void askFace(b);
    });
    return () => void (live = false);
  }, [device, face, askFace]);

  useEffect(() => {
    if (!wait) return;
    const t = setInterval(() => setTime(Date.now()), 1000);
    return () => clearInterval(t);
  }, [wait > 0]);

  const go = async (value: string) => {
    if (busy || wait) return;
    setBusy(true);
    const ok = await api.check(value);
    setBusy(false);
    setPin('');
    setTime(Date.now());
    if (ok) return onOpen();
    setSaid('That isn’t it. Try again.');
    box.current?.focus();
  };
  const type = (v: string) => {
    const digits = v.replace(/\D/g, '').slice(0, 8);
    setPin(digits);
    setSaid(null);
    if (digits.length === lock?.digits) void go(digits);
  };
  return (
    <main className="fb-lock">
      <form
        className="fb-lock__form"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (pin) void go(pin);
        }}
      >
        <Logo size={44} />
        <h1 className="fb-headline">Fieldbook is locked</h1>
        <label className="fb-field-label" htmlFor={id}>
          Your PIN
        </label>
        <input
          ref={box}
          id={id}
          className="fb-field fb-mono fb-lock__pin"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          value={pin}
          disabled={wait > 0}
          onChange={(e) => type(e.target.value)}
        />
        <p className="fb-lock__said" role="alert">
          {wait ? `Too many tries. Wait ${waitWords(wait)}.` : said}
        </p>
        <Button type="submit" variant="primary" block disabled={busy || wait > 0 || pin.length < 4}>
          Unlock
        </Button>
        {bio ? (
          <Button block onClick={() => void askFace(bio)}>
            Use {bio.name}
          </Button>
        ) : null}
        <button type="button" className="fb-lock__forgot" aria-expanded={forgot} onClick={() => setForgot((f) => !f)}>
          Forgot your PIN?
        </button>
        {forgot ? (
          <div className="fb-stack">
            <p className="fb-muted">
              Take Fieldbook’s data off this device, then sign in with your email code and pick a new PIN. What you have synced comes back. Anything that hasn’t synced is gone.
            </p>
            {online?.waiting() ? <p className="fb-teamnote fb-teamnote--stop">{count(online.waiting(), 'change')} waiting on this device, not in your account yet. Get a signal first if you can. Fieldbook sends what is waiting even while it’s locked.</p> : null}
            <SureButton sure="Tap again to clear this device" onSure={() => void device.forget()}>
              Clear this device
            </SureButton>
          </div>
        ) : null}
      </form>
    </main>
  );
}
