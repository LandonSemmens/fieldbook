/**
 * The PIN. Kept on this device only, never synced and never readable by an AI
 * app. What is stored is a slow scramble of it, so the PIN itself is nowhere.
 * It keeps people out of the app. The device's own passcode is what protects
 * its storage, and the screens say so.
 */

export const AUTO_LOCK = [0, 1, 5, 15, 30] as const;
export type AutoLock = (typeof AUTO_LOCK)[number];

export interface LockState {
  salt: string;
  hash: string;
  rounds: number;
  digits: number;
  /** Minutes away, or without a touch, before it locks. 0 is as soon as the app is left. */
  after: AutoLock;
  /** Face ID or a fingerprint may open it too. */
  face: boolean;
  wrong: number;
  /** No tries before this moment (milliseconds). */
  waitUntil: number;
}

export const ROUNDS = 210_000;
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const bytes = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));

async function scramble(pin: string, salt: string, rounds: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations: rounds }, key, 256));
}

/** Why a PIN can't be used, or null. */
export function pinProblem(pin: string): string | null {
  if (!/^\d{4,8}$/.test(pin)) return 'Use 4 to 8 numbers.';
  if (/^(\d)\1+$/.test(pin)) return 'Pick something harder than one number repeated.';
  if ('01234567890'.includes(pin) || '09876543210'.includes(pin)) return 'Pick something harder than numbers in a row.';
  return null;
}

export async function newLock(pin: string, opts: { after?: AutoLock; face?: boolean } = {}, rounds = ROUNDS): Promise<LockState> {
  const problem = pinProblem(pin);
  if (problem) throw new Error(problem);
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await scramble(pin, salt, rounds), rounds, digits: pin.length, after: opts.after ?? 5, face: opts.face ?? false, wrong: 0, waitUntil: 0 };
}

/** Five tries, then a wait that doubles: 30 seconds, 1 minute, 2, up to an hour. Nothing is ever erased. */
export function waitAfter(wrong: number): number {
  return wrong < 5 ? 0 : Math.min(3_600_000, 30_000 * 2 ** (wrong - 5));
}

export async function tryPin(lock: LockState, pin: string, now: number): Promise<{ ok: boolean; lock: LockState }> {
  if (now < lock.waitUntil) return { ok: false, lock };
  if ((await scramble(pin, lock.salt, lock.rounds)) === lock.hash) return { ok: true, lock: { ...lock, wrong: 0, waitUntil: 0 } };
  const wrong = lock.wrong + 1;
  const wait = waitAfter(wrong);
  return { ok: false, lock: { ...lock, wrong, waitUntil: wait ? now + wait : 0 } };
}

/** Whether being away (or still) since `since` has locked it. */
export const shouldLock = (lock: LockState | null, since: number, now: number): boolean => Boolean(lock) && now - since >= lock!.after * 60_000;

export function readLock(text: string | null): LockState | null {
  if (!text) return null;
  try {
    const v = JSON.parse(text) as LockState;
    if (typeof v.salt !== 'string' || typeof v.hash !== 'string' || typeof v.rounds !== 'number') return null;
    return { salt: v.salt, hash: v.hash, rounds: v.rounds, digits: v.digits ?? 4, after: AUTO_LOCK.includes(v.after) ? v.after : 5, face: v.face === true, wrong: v.wrong ?? 0, waitUntil: v.waitUntil ?? 0 };
  } catch {
    return null;
  }
}
