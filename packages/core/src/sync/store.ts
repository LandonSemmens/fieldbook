/**
 * The app's rows, kept in this device's own database. Everything the screens
 * show is read from here and everything they change is written here first, so
 * it works the same with no signal, and nothing is lost when the app closes.
 * PowerSync moves the changes up and other devices' changes down.
 */
import type { AbstractPowerSyncDatabase, Transaction } from '@powersync/common';
import type { UploadOp, WaitReason } from './connector';
import { columnsOf, isEmpty, type Row, type RowChanges, SYNC_TABLES, type Step, stepsOf, type SyncTable, type TableRows } from './rows';

export type LocalDb = Pick<AbstractPowerSyncDatabase, 'getAll' | 'getOptional' | 'writeTransaction' | 'onChangeWithCallback' | 'registerListener' | 'currentStatus'>;

export interface SyncNote {
  id: string;
  at: string;
  kind: 'refused' | 'seat';
  words: string;
  ops: string | null;
  lead_id: string | null;
}
export interface SyncState {
  /** problem: something needs him. offline and syncing sort themselves out. */
  is: 'saved' | 'syncing' | 'offline' | 'problem';
  /** Change sets made here that the account doesn't have yet. */
  waiting: number;
  why: WaitReason | 'refused' | 'device' | null;
  notes: readonly SyncNote[];
  lastSynced: Date | null;
  /** False only when the device itself says it has no internet. Offline with a signal means the account can't be reached. */
  signal: boolean;
  /** What went wrong the last time it was out of reach, for the page that says more. */
  said: string | null;
}

/** A restore of thousands of rows goes in parts this big, people first. Everything else is far smaller and goes whole. */
const PART = 1000;
const q = (name: string) => `"${name}"`;

/** The server's times come down as "2026-12-24 17:05:09.123456Z". The app's are "2026-12-24T17:05:09.123Z". */
const TIME = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/;
function appTime(v: string): string {
  let t = v.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/([+-]\d\d)$/, '$1:00');
  if (!/(Z|[+-]\d\d:?\d\d)$/.test(t)) t += 'Z';
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? v : d.toISOString();
}
export function readRow(raw: Record<string, unknown>): Row {
  const out: Record<string, unknown> = { ...raw };
  for (const k in out) {
    const v = out[k];
    if ((k === 'at' || k.endsWith('_at')) && typeof v === 'string' && TIME.test(v)) out[k] = appTime(v);
  }
  return out as Row;
}

const sameRow = (a: Row, b: Row) => {
  for (const k in b) if ((a[k] ?? null) !== (b[k] ?? null)) return false;
  return true;
};
/** The rows just read, reusing the ones that didn't change, so screens only redraw what did. */
function keepSame(was: readonly Row[], is: readonly Row[]): readonly Row[] {
  const old = new Map(was.map((r) => [r.id, r]));
  let same = was.length === is.length;
  const out = is.map((r, i) => {
    const o = old.get(r.id);
    const row = o && sameRow(o, r) ? o : r;
    if (row !== was[i]) same = false;
    return row;
  });
  return same ? was : out;
}

async function writeStep(tx: Pick<Transaction, 'execute'>, s: Step, iso: string): Promise<void> {
  if (s.op === 'remove') {
    await tx.execute(`DELETE FROM ${q(s.table)} WHERE id = ?`, [s.id]);
    return;
  }
  const has = columnsOf(s.table);
  if (s.op === 'put') {
    const cols = Object.keys(s.row).filter((c) => has.has(c));
    await tx.execute(`INSERT INTO ${q(s.table)} (${cols.map(q).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map((c) => s.row[c] ?? null));
    return;
  }
  // When it was changed decides who wins if another device changed it too, so it is always the real time.
  const patch: Record<string, unknown> = { ...s.patch, updated_at: iso };
  const cols = Object.keys(patch).filter((c) => has.has(c) && c !== 'id' && c !== 'owner_id' && c !== 'created_at');
  await tx.execute(`UPDATE ${q(s.table)} SET ${cols.map((c) => `${q(c)} = ?`).join(', ')} WHERE id = ?`, [...cols.map((c) => patch[c] ?? null), s.id]);
}

export class RowStore {
  private rows: Record<SyncTable, readonly Row[]> = Object.fromEntries(SYNC_TABLES.map((t) => [t, []])) as unknown as Record<SyncTable, readonly Row[]>;
  private listeners = new Set<(changed: TableRows) => void>();
  private watchers = new Set<() => void>();
  private dirty = new Set<SyncTable>();
  private writing = 0;
  private reading = false;
  private last: Promise<unknown> = Promise.resolve();
  private stops: (() => void)[] = [];
  private wait: WaitReason | null = null;
  private broken = false;
  private looking: Promise<void> | null = null;
  private lookAgain = false;
  private state: SyncState = { is: 'offline', waiting: 0, why: null, notes: [], lastSynced: null, signal: true, said: null };

  /** Out of reach for longer than `patience`. Until then it is only reconnecting, which is nothing to tell him. */
  private lost = false;
  private losing: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly db: LocalDb,
    readonly ownerId: string,
    /** How long the connection may be gone before it counts as offline, in ms. */
    private readonly patience = 0,
  ) {}

  /** Reads everything once, then keeps up with whatever changes. */
  async open(): Promise<this> {
    for (const t of SYNC_TABLES) this.rows[t] = await this.read(t);
    this.stops.push(
      this.db.onChangeWithCallback(
        {
          onChange: ({ changedTables }) => {
            for (const raw of changedTables) {
              const t = raw.replace(/^ps_data(_local)?__/, '') as SyncTable;
              if (SYNC_TABLES.includes(t)) this.dirty.add(t);
            }
            void this.catchUp();
            void this.look();
          },
        },
        { tables: [...SYNC_TABLES, 'sync_notes', 'ps_crud'], throttleMs: 30 },
      ),
      this.db.registerListener({ statusChanged: () => void this.look() }),
    );
    await this.look();
    return this;
  }
  close(): void {
    this.reached();
    this.stops.forEach((s) => s());
    this.stops = [];
  }

  all(): Record<SyncTable, readonly Row[]> {
    return this.rows;
  }
  /** Told the tables that changed, after a sync or another window's change. */
  onRows(listener: (changed: TableRows) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /** What this device just did. In its own database, all of it or none, before the promise is done. */
  write(changes: RowChanges): Promise<void> {
    if (isEmpty(changes)) return this.last.then(() => {});
    this.writing++;
    const steps = stepsOf(changes);
    const iso = new Date().toISOString();
    const work = this.last.then(async () => {
      for (let i = 0; i < steps.length; i += PART)
        await this.db.writeTransaction(async (tx) => {
          for (const s of steps.slice(i, i + PART)) await writeStep(tx, s, iso);
        });
      this.broken = false;
    });
    this.last = work.catch(() => {
      this.broken = true;
      // The screens go back to what is really kept.
      for (const t of SYNC_TABLES) this.dirty.add(t);
    });
    return work.finally(async () => {
      this.writing--;
      void this.catchUp();
      await this.look();
    });
  }

  private async read(t: SyncTable): Promise<Row[]> {
    return (await this.db.getAll<Record<string, unknown>>(`SELECT * FROM ${q(t)} ORDER BY created_at, id`)).map(readRow);
  }

  /** Reads changed tables again, but never while something typed here is still being written: that would show old rows for a moment. */
  private async catchUp(): Promise<void> {
    if (this.reading) return;
    this.reading = true;
    try {
      while (this.dirty.size && !this.writing) {
        const tables = [...this.dirty];
        this.dirty.clear();
        const got: [SyncTable, Row[]][] = [];
        for (const t of tables) got.push([t, await this.read(t)]);
        if (this.writing) {
          for (const t of tables) this.dirty.add(t);
          break;
        }
        const changed: Partial<Record<SyncTable, readonly Row[]>> = {};
        for (const [t, rows] of got) {
          const next = keepSame(this.rows[t], rows);
          if (next !== this.rows[t]) changed[t] = this.rows[t] = next;
        }
        // Told even when nothing differs from the last read: the screens may hold a write that didn't take.
        this.listeners.forEach((l) => l(Object.fromEntries(tables.map((t) => [t, this.rows[t]]))));
      }
    } catch {
      // Closed underneath us, on the way out.
    } finally {
      this.reading = false;
    }
  }

  // -------------------------------------------------------------- how sync is going

  waits(reason: WaitReason | null): void {
    this.wait = reason;
    void this.look();
  }
  /** The app is back on screen. Time spent asleep doesn't count as time without a connection. */
  woke(): void {
    this.reached();
    void this.look();
  }
  private reached(): void {
    if (this.losing) clearTimeout(this.losing);
    this.losing = null;
    this.lost = false;
  }
  private outOfReach(): boolean {
    if (!this.patience) return true;
    if (!this.lost)
      this.losing ??= setTimeout(() => {
        this.lost = true;
        void this.look();
      }, this.patience);
    return this.lost;
  }
  subscribe = (watcher: () => void): (() => void) => {
    this.watchers.add(watcher);
    return () => void this.watchers.delete(watcher);
  };
  status = (): SyncState => this.state;
  /** The same, counted again now. Ask this before anything is erased. */
  async count(): Promise<SyncState> {
    await this.last;
    await this.look();
    return this.state;
  }

  /** One look at a time. Asked again halfway, it looks once more, so an older answer never lands last. */
  look(): Promise<void> {
    if (this.looking) {
      this.lookAgain = true;
      return this.looking;
    }
    this.looking = (async () => {
      do {
        this.lookAgain = false;
        await this.lookOnce();
      } while (this.lookAgain);
      this.looking = null;
    })();
    return this.looking;
  }
  private async lookOnce(): Promise<void> {
    try {
      const waiting = (await this.db.getOptional<{ n: number }>('SELECT count(DISTINCT tx_id) AS n FROM ps_crud'))?.n ?? 0;
      const notes = await this.db.getAll<SyncNote>('SELECT * FROM sync_notes ORDER BY at DESC');
      const s = this.db.currentStatus;
      const needsHim = this.wait !== null && this.wait !== 'offline';
      const why = this.broken ? 'device' : needsHim ? this.wait : notes.some((n) => n.kind === 'refused') ? 'refused' : null;
      const apart = !s.connected || (this.wait === 'offline' && waiting > 0);
      if (!apart) this.reached();
      const offline = apart && this.outOfReach();
      const next: SyncState = {
        is: why ? 'problem' : offline ? 'offline' : apart || waiting || s.uploading || s.downloading ? 'syncing' : 'saved',
        waiting,
        why,
        notes,
        lastSynced: s.lastSyncedAt ?? null,
        signal: (globalThis as { navigator?: { onLine?: boolean } }).navigator?.onLine !== false,
        said: offline ? (s.downloadError?.message ?? null) : null,
      };
      if (JSON.stringify(next) === JSON.stringify(this.state)) return;
      this.state = next;
      this.watchers.forEach((w) => w());
    } catch {
      // Closed underneath us.
    }
  }

  // -------------------------------------------------------------- changes the account turned down

  /** Puts a turned-down change back in, on top of how things are now. */
  async tryAgain(id: string): Promise<void> {
    const note = this.state.notes.find((n) => n.id === id);
    if (!note?.ops) return;
    const iso = new Date().toISOString();
    await this.last;
    await this.db.writeTransaction(async (tx) => {
      for (const o of JSON.parse(note.ops!) as UploadOp[]) {
        const table = o.table as SyncTable;
        if (!SYNC_TABLES.includes(table)) continue;
        const there = await tx.getOptional(`SELECT id FROM ${q(table)} WHERE id = ?`, [o.id]);
        if (o.op === 'DELETE') await writeStep(tx, { op: 'remove', table, id: o.id }, iso);
        else if (there) await writeStep(tx, { op: 'patch', table, id: o.id, patch: o.data ?? {} }, iso);
        else if (o.op === 'PUT') await writeStep(tx, { op: 'put', table, row: { owner_id: this.ownerId, ...o.data, id: o.id, updated_at: iso } }, iso);
      }
      await tx.execute('DELETE FROM sync_notes WHERE id = ?', [id]);
    });
    await this.look();
  }
  /** He has read it. A turned-down change goes for good. */
  async letGo(id: string): Promise<void> {
    await this.db.writeTransaction((tx) => tx.execute('DELETE FROM sync_notes WHERE id = ?', [id]));
    await this.look();
  }
}
