/**
 * Where a tool reads and writes. The tools never know which one they have:
 *  - localStore: rows in memory. The Windows app's own live data, and the tests.
 *  - supabaseStore (supabase-store.ts): his rows online, as him, under the row rules.
 */
import { type AiEntry, aiChangeRow, type Cell, toOps, type TouchTable } from '@fieldbook/core/ai-changes';
import type { Tables } from '@fieldbook/core/apply';
import type { ChangeSet } from '@fieldbook/core/booking';
import type { Coaching } from '@fieldbook/core/coaching';
import type { ChangeAssistant, Script, ScriptStep, Setting } from '@fieldbook/core/schema';
import { type Schedule } from '@fieldbook/core/slots';
import { scheduleFor, settingsOf } from '@fieldbook/core/settings';

export interface AllTables extends Omit<Tables, 'ai_changes'> {
  scripts: readonly Script[];
  script_steps: readonly ScriptStep[];
}
export type ReadTable = keyof AllTables;
export type RowOf<T extends ReadTable> = AllTables[T][number];

/** Every part has to match. A list means any of them. */
export interface Query {
  is?: Record<string, Cell | readonly string[]>;
  /** Included. */
  from?: Record<string, string>;
  to?: Record<string, string>;
}

export interface Photo {
  /** base64 */
  data: string;
  mimeType: string;
}

export interface Store {
  readonly ownerId: string;
  readonly assistant: ChangeAssistant;
  now(): Date;
  read<T extends ReadTable>(table: T, q?: Query): Promise<RowOf<T>[]>;
  /**
   * The change and its "AI changes" entry together, or neither. `find` is what
   * the tool saw. 'stale' means something changed in between: nothing was
   * written, and the tool looks again.
   */
  write(entry: AiEntry, changes: ChangeSet, find: (table: TouchTable, id: string) => object | undefined): Promise<'ok' | 'stale'>;
  /** His days, slots and seats. Left out or undefined: the usual ones. Only read, never written: no tool changes a setting. */
  schedule?(): Promise<Schedule | undefined>;
  /** Puts coaching on a recorded call. Only where the recordings are; missing everywhere else. */
  saveCoaching?(callId: string, coaching: Coaching, notes: string): Promise<{ keptHis: boolean }>;
  /** The sheet photo, or null when it isn't somewhere this can reach. */
  photo(sheetId: string, path: string | null): Promise<Photo | null>;
}

const matches = (row: Record<string, unknown>, q: Query): boolean =>
  Object.entries(q.is ?? {}).every(([k, v]) => (Array.isArray(v) ? v.includes(row[k]) : (row[k] ?? null) === v)) &&
  Object.entries(q.from ?? {}).every(([k, v]) => typeof row[k] === 'string' && row[k] >= v) &&
  Object.entries(q.to ?? {}).every(([k, v]) => typeof row[k] === 'string' && row[k] <= v);

export interface LocalSource {
  ownerId: string;
  assistant: ChangeAssistant;
  now(): Date;
  /** The rows as they are right now. */
  data(): AllTables | Promise<AllTables>;
  /** Applies it all at once. */
  commit(changes: ChangeSet): void | Promise<void>;
  photo?(sheetId: string): Promise<Photo | null>;
  saveCoaching?: Store['saveCoaching'];
}

export function localStore(source: LocalSource): Store {
  return {
    ownerId: source.ownerId,
    assistant: source.assistant,
    now: source.now,
    async read(table, q = {}) {
      const rows = (await source.data())[table] as readonly RowOf<typeof table>[];
      return rows.filter((r) => matches(r as unknown as Record<string, unknown>, q));
    },
    async write(entry, changes, find) {
      const live = await source.data();
      const ops = toOps(changes, find);
      // The same check the database makes: is it still what the tool saw?
      for (const o of ops) {
        if (o.op === 'insert') continue;
        const now = (live[o.table] as readonly { id: string }[]).find((r) => r.id === o.id) as Record<string, unknown> | undefined;
        if (!now || Object.entries(o.expect).some(([k, v]) => (now[k] ?? null) !== v)) return 'stale';
      }
      changes.insert.ai_changes.push(aiChangeRow(entry, source.assistant, ops, { ownerId: source.ownerId, now: source.now(), newId: () => crypto.randomUUID() }));
      await source.commit(changes);
      return 'ok';
    },
    schedule: async () => {
      const rows = ((await source.data()) as { settings?: readonly Setting[] }).settings;
      return rows?.length ? scheduleFor(settingsOf(rows)) : undefined;
    },
    photo: async (id) => (await source.photo?.(id)) ?? null,
    ...(source.saveCoaching ? { saveCoaching: source.saveCoaching } : {}),
  };
}
