/** Takes everything Fieldbook keeps off this device's browser storage. Used for signing out, a lost phone, leaving the team and a forgotten PIN. */

/** Set while it is being done, so an erase cut short by closing the app is finished before anything opens again. */
const ERASING = 'fieldbook.erasing';
/** A sentence for the sign-in page, kept through the reload. */
const SAID = 'fieldbook.said';

/** Run first: empties and closes what is open, so the files can go. */
let closers: (() => Promise<void>)[] = [];
export function beforeErase(work: () => Promise<void>): () => void {
  closers.push(work);
  return () => void (closers = closers.filter((c) => c !== work));
}

const withTime = (work: Promise<unknown>, ms: number) => Promise.race([work.catch(() => {}), new Promise((r) => setTimeout(r, ms))]);

async function dropStorage(): Promise<void> {
  const dbs = (await indexedDB.databases?.().catch(() => null)) ?? [{ name: 'fieldbook-sheets' }];
  await Promise.all(
    dbs.map(
      ({ name }) =>
        new Promise<void>((done) => {
          if (!name) return done();
          const r = indexedDB.deleteDatabase(name);
          // Blocked by an open page: it goes as soon as the page reloads, which is next.
          r.onsuccess = r.onerror = r.onblocked = () => done();
        }),
    ),
  );
  const root = (await navigator.storage?.getDirectory?.().catch(() => null)) as (FileSystemDirectoryHandle & { keys(): AsyncIterable<string> }) | null | undefined;
  if (root) for await (const name of root.keys()) await root.removeEntry(name, { recursive: true }).catch(() => {});
}

export interface EraseOptions {
  /** Shown on the sign-in page after. */
  said?: string;
  /** What the next page may still have: the sign-in of the person taking over this device. */
  keep?: (key: string) => boolean;
  put?: Record<string, string>;
}
export async function eraseBrowser(opts: EraseOptions = {}): Promise<void> {
  for (const k of Object.keys(localStorage)) if (!opts.keep?.(k)) localStorage.removeItem(k);
  localStorage.setItem(ERASING, '1');
  sessionStorage.clear();
  if (opts.said) localStorage.setItem(SAID, opts.said);
  for (const [k, v] of Object.entries(opts.put ?? {})) localStorage.setItem(k, v);
  await withTime(Promise.all(closers.map((c) => c())), 4000);
  await withTime(dropStorage(), 4000);
  location.reload();
}

/** Called before anything is opened. */
export async function finishErase(): Promise<void> {
  if (!localStorage.getItem(ERASING)) return;
  await withTime(dropStorage(), 4000);
  localStorage.removeItem(ERASING);
}

export function takeSaid(): string | null {
  const said = localStorage.getItem(SAID);
  localStorage.removeItem(SAID);
  return said;
}
