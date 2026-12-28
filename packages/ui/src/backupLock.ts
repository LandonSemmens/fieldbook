/**
 * A password on his backup files, if he wants one. Without it a backup is a plain file that anyone who opens it can
 * read. The key is made from the password and kept on this device, so nightly copies need nothing from him. The
 * password itself is not kept: another device asks for it, and nobody can open the file without it.
 */
const KEY = 'fieldbook.backup.key';
const ROUNDS = 600_000;

interface Kept {
  salt: string;
  key: string;
}
interface LockedFile extends Pick<Kept, 'salt'> {
  app: 'fieldbook';
  locked: 1;
  iv: string;
  data: string;
}

export class NeedsPassword extends Error {}

const toText = (b: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
const toBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function kept(): Kept | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Kept | null;
  } catch {
    return null;
  }
}
export const backupLocked = (): boolean => kept() !== null;

async function keyFrom(password: string, salt: string): Promise<Kept> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: toBytes(salt), iterations: ROUNDS }, base, 256);
  return { salt, key: toText(new Uint8Array(bits)) };
}
const aes = (k: Kept) => crypto.subtle.importKey('raw', toBytes(k.key), 'AES-GCM', false, ['encrypt', 'decrypt']);

/** The text as it goes in the file: locked when he has a password, as it is when he doesn't. */
export async function lockText(text: string, k: Kept | null = kept()): Promise<string> {
  if (!k) return text;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(k), new TextEncoder().encode(text));
  return JSON.stringify({ app: 'fieldbook', locked: 1, salt: k.salt, iv: toText(iv), data: toText(new Uint8Array(data)) } satisfies LockedFile);
}

function lockedFile(text: string): LockedFile | null {
  // A plain copy can be big, so it is not read twice: a locked one says so at its start.
  if (!text.startsWith('{"app":"fieldbook","locked":1')) return null;
  try {
    return JSON.parse(text) as LockedFile;
  } catch {
    throw new Error('That backup is damaged. Pick another one.');
  }
}

/** The text inside. Throws NeedsPassword when this device's key doesn't open it and no password came with it. */
export async function openText(text: string, password?: string): Promise<string> {
  const f = lockedFile(text);
  if (!f) return text;
  const mine = kept();
  const k = password ? await keyFrom(password, f.salt) : mine?.salt === f.salt ? mine : null;
  if (!k) throw new NeedsPassword('This copy has a password. Type the one it was locked with.');
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: toBytes(f.iv) }, await aes(k), toBytes(f.data)));
  } catch {
    throw new NeedsPassword(password ? 'That password doesn’t open it. Check it and try again.' : 'This copy has a password. Type the one it was locked with.');
  }
}

interface Files {
  list(): Promise<string[]>;
  read(name: string): Promise<string>;
  save(name: string, text: string): Promise<void>;
}

/**
 * Puts a password on, changes it, or takes it off (null). The copies already there change too, so no plain ones stay
 * behind. One that this device can't open is left as it is.
 */
export async function setBackupPassword(place: Files | null, password: string | null, ours: (name: string) => boolean): Promise<void> {
  const next = password === null ? null : await keyFrom(password, toText(crypto.getRandomValues(new Uint8Array(16))));
  const names = place ? (await place.list()).filter(ours) : [];
  // Every one is opened with the old key before the new one takes its place, so a stop halfway loses none of them.
  if (next && !place) return void localStorage.setItem(KEY, JSON.stringify(next));
  for (const name of names) {
    let plain: string;
    try {
      plain = await openText(await place!.read(name));
    } catch (e) {
      if (e instanceof NeedsPassword) continue;
      throw e;
    }
    await place!.save(name, await lockText(plain, next));
  }
  if (next) localStorage.setItem(KEY, JSON.stringify(next));
  else localStorage.removeItem(KEY);
}
