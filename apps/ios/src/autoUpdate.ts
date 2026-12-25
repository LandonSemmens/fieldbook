/**
 * Updates that look after themselves. A new version is downloaded quietly while he works, and is switched to only as
 * the app is being opened, before anything is on the screen. Never with the updater's own next(): that swaps versions
 * the moment the app goes to the background, and tapping Call does exactly that.
 */
export interface Release {
  version: string;
  nativeKey: string;
}
/** What the updater can do. ota.ts has the real one. */
export interface Updater {
  latest(): Promise<Release>;
  /** The id of that version on this phone, downloaded unless it is here already. */
  fetch(version: string): Promise<string>;
  /** Switches to it and starts the page again. Nothing after it runs when it works. */
  use(id: string): Promise<void>;
}
export interface Kept {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export type UpdateState = 'up-to-date' | 'ready' | 'needs-new-ipa' | 'did-not-start';

const KEY = 'fieldbook.update';
const CHECK_EVERY_MS = 60 * 60_000;
/** Away this long, coming back counts as opening the app: longer than any call or visit. */
export const AWAY_MS = 4 * 60 * 60_000;

interface Note {
  /** Downloaded, and used the next time the app is opened. */
  waiting?: { id: string; version: string; nativeKey: string };
  /** The last version it switched to. Still running an older one means that one didn't start and was taken back. */
  tried?: string;
  checkedAt?: number;
  state?: UpdateState;
}

const newer = (a: string, than: string) => Number(a) > Number(than);

export function autoUpdate(updater: Updater, kept: Kept, me: { build: string; nativeKey: string }, now: () => number = Date.now) {
  const read = (): Note => {
    try {
      const v: unknown = JSON.parse(kept.getItem(KEY) ?? '{}');
      return v && typeof v === 'object' ? (v as Note) : {};
    } catch {
      return {};
    }
  };
  const write = (change: Note) => {
    try {
      kept.setItem(KEY, JSON.stringify({ ...read(), ...change }));
    } catch {
      // A full phone: it looks again next time.
    }
  };
  let busy: Promise<UpdateState> | null = null;

  async function look(byHand: boolean): Promise<UpdateState> {
    const release = await updater.latest();
    const done = (state: UpdateState, more: Note = {}) => (write({ checkedAt: now(), state, waiting: undefined, ...more }), state);
    if (!newer(release.version, me.build)) return done('up-to-date');
    if (release.nativeKey !== me.nativeKey) return done('needs-new-ipa');
    // It was tried and it didn't start: not again by itself, or every opening would go through it.
    if (!byHand && read().tried === release.version) return done('did-not-start');
    const id = await updater.fetch(release.version);
    return done('ready', { waiting: { id, ...release } });
  }

  const api = {
    state: () => read().state,
    /** Asks for a new version. `byHand` is the button: it looks now, and tries one that didn't start again. */
    check: (byHand = false): Promise<UpdateState> => (busy ??= look(byHand).finally(() => (busy = null))),
    /** The quiet one: at most once an hour, and no signal is not a problem worth telling him. */
    async checkQuietly(): Promise<void> {
      const { checkedAt = 0 } = read();
      if (checkedAt <= now() && now() - checkedAt < CHECK_EVERY_MS) return;
      await api.check().catch(() => {});
    },
    /** As the app opens: switch to what was downloaded. True when the page is about to start again. */
    async useWaiting(): Promise<boolean> {
      const { waiting } = read();
      if (!waiting) return false;
      // Forgotten first, so a version that can't be used never holds the app up twice.
      write({ waiting: undefined });
      if (!newer(waiting.version, me.build) || waiting.nativeKey !== me.nativeKey) return false;
      write({ tried: waiting.version });
      try {
        await updater.use(waiting.id);
        return true;
      } catch {
        return false;
      }
    },
  };
  return api;
}
