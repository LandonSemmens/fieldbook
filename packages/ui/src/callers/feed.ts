/**
 * Hands the caller list to the phone, one job at a time. iPhone takes a moment
 * to load a list and refuses a second one meanwhile, so a burst of changes is
 * one update, an unchanged list is none, and taking the names away always goes
 * through, even in the middle of an update.
 */
export interface CallerStatus {
  /** False when this install came without the caller part. */
  installed: boolean;
  sharedFolder: boolean;
  /** iPhone's own switch, in its Settings. */
  iphone: 'on' | 'off' | 'unknown';
  /** A list is waiting in the shared folder, loaded or not. */
  saved: boolean;
  /** The stamp of the list iPhone last read. */
  loaded?: string;
  /** Why the last update didn't take, in Apple's words. */
  problem?: string;
}

export interface CallerList {
  stamp: string;
  text: string;
  /** False: say only "Fieldbook contact" while a PIN is on. The phone checks this again itself. */
  namesWithPin: boolean;
}

export interface CallerPort {
  status(): Promise<CallerStatus>;
  save(list: CallerList): Promise<CallerStatus>;
  clear(): Promise<CallerStatus>;
}

/** What the caller list needs from the phone. Left out on a PC and the web, which can't do this. */
export interface CallerService {
  choices(): CallerChoices;
  subscribe(l: () => void): () => void;
  /** Null: nobody's name, take down what is there. */
  show(list: CallerList | null): void;
}

export interface CallerChoices {
  on: boolean;
  /** With a PIN on, the name still shows. Off to start. */
  namesWithPin: boolean;
}

export const NO_CALLERS: CallerChoices = { on: false, namesWithPin: false };

export function callerFeed(port: CallerPort, tell: (s: CallerStatus) => void, wait = 3000) {
  /** Undefined until the app has said: a phone that is still opening must not lose its list. */
  let want: CallerList | null | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | null = null;
  let again = false;
  /** This device is being emptied. Rows vanishing under the screens must not write a new list. */
  let over = false;

  async function work() {
    do {
      again = false;
      const now = want;
      const have = await port.status();
      tell(have);
      if (now === undefined) continue;
      const right = now ? have.loaded === now.stamp && have.saved : !have.loaded && !have.saved;
      if (!right) tell(now ? await port.save(now) : await port.clear());
    } while (again);
  }
  /** Now, not in a moment. Also asks the phone afresh, for when he comes back from iPhone Settings. */
  function flush(): Promise<void> {
    clearTimeout(timer);
    timer = undefined;
    if (running) {
      again = true;
      return running;
    }
    running = work()
      .catch(() => {})
      .then(() => {
        running = null;
        // Asked for in the instant it was finishing.
        if (again) return flush();
      });
    return running;
  }
  return {
    show(list: CallerList | null) {
      if (over) return;
      if (want !== undefined && list?.stamp === want?.stamp && list?.namesWithPin === want?.namesWithPin) return;
      const first = want === undefined;
      want = list;
      clearTimeout(timer);
      // Taking names away, or turning it on, doesn't wait for a burst to settle.
      if (!list || first) void flush();
      else timer = setTimeout(() => void flush(), wait);
    },
    flush,
    waiting: () => timer !== undefined,
    /** Signed out, taken off the team, another agent: gone, and done when this returns. `forGood`: the page is about to start over. */
    clear(forGood = false): Promise<void> {
      over ||= forGood;
      want = null;
      return flush();
    },
  };
}
export type CallerFeed = ReturnType<typeof callerFeed>;
