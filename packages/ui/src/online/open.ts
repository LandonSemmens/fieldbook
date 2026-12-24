/**
 * Opens this agent's own database on this device. The same package runs on
 * Windows (inside Electron), in a browser, and on the iPhone: PowerSync's
 * iPhone add-on is still made for an older Capacitor than this app uses.
 *
 * Where the file is kept is picked once and remembered, because a database
 * can't be moved from one kind of storage to the other.
 */
import { AppSchema } from '@fieldbook/core/sync/powersync-schema';
import { type CommonPowerSyncDatabase, PowerSyncDatabase, WASQLiteVFS } from '@powersync/web';

export const KIND_KEY = 'fieldbook.storage';
export const dbName = (userId: string) => `fieldbook-${userId}.db`;

/** Every iPhone and iPad browser is Safari inside. Safari drops the usual storage now and then, so it gets its own files instead. */
const isSafari = () => /iPhone|iPad|Macintosh.*Version\/[\d.]+.*Safari|AppleWebKit(?!.*Chrom)/.test(navigator.userAgent);

async function kinds(): Promise<WASQLiteVFS[]> {
  const had = localStorage.getItem(KIND_KEY);
  if (had === WASQLiteVFS.OPFSCoopSyncVFS || had === WASQLiteVFS.IDBBatchAtomicVFS) return [had];
  // A private window says no to files.
  const files = isSafari() && (await navigator.storage?.getDirectory?.().then(() => true, () => false));
  return files ? [WASQLiteVFS.OPFSCoopSyncVFS, WASQLiteVFS.IDBBatchAtomicVFS] : [WASQLiteVFS.IDBBatchAtomicVFS];
}

async function openAs(userId: string, vfs: WASQLiteVFS): Promise<CommonPowerSyncDatabase> {
  const db = new PowerSyncDatabase({ schema: AppSchema, database: { dbFilename: dbName(userId), vfs } });
  // A worker that can't start never answers, so it isn't waited for forever.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, fail) => (timer = setTimeout(() => fail(new Error('The database did not open in time.')), 20_000)));
  await Promise.race([db.init(), late]).finally(() => clearTimeout(timer));
  return db;
}

export async function openDatabase(userId: string): Promise<CommonPowerSyncDatabase> {
  const [first, second] = await kinds();
  let kind = first!;
  const db = await openAs(userId, kind).catch((e: unknown) => {
    if (!second) throw e;
    kind = second;
    return openAs(userId, second);
  });
  localStorage.setItem(KIND_KEY, kind);
  // Asks the browser not to clear it when the disk gets full. It may say no.
  void navigator.storage?.persist?.().catch(() => false);
  return db;
}
