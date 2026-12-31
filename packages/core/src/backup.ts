/**
 * Nightly copies of an agent's own data, made by their own device and kept
 * where they choose. The file is plain JSON of the rows on that device. It is
 * never uploaded anywhere. Restoring only ever adds and corrects; it never
 * takes anything away, and it shows what it would do first.
 */
import { addDays, type ISODate, toISODate } from './dates';

export const BACKUP_TABLES = [
  'leads', 'call_attempts', 'callbacks', 'appointments', 'visits', 'route_days', 'route_stops', 'places', 'doors', 'sales', 'facts',
  'scripts', 'script_steps', 'message_templates', 'settings', 'ai_changes', 'call_reviews', 'texts',
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];
type Row = { id: string; owner_id: string; updated_at: string } & Record<string, unknown>;
export type BackupRows = Record<BackupTable, readonly Row[]>;

export interface BackupFile {
  app: 'fieldbook';
  version: 1;
  made_at: string;
  owner_id: string;
  tables: BackupRows;
}

/** Anything with these tables in it: the app's rows as they are, hidden ones too. */
export type HasRows = Partial<Record<BackupTable, readonly { id: string }[]>> & { ownerId: string };

export function makeBackup(data: HasRows, now: Date): BackupFile {
  const tables = Object.fromEntries(BACKUP_TABLES.map((t) => [t, (data[t] ?? []) as readonly Row[]])) as BackupRows;
  return { app: 'fieldbook', version: 1, made_at: now.toISOString(), owner_id: data.ownerId, tables };
}
export const backupText = (data: HasRows, now: Date): string => JSON.stringify(makeBackup(data, now));

/** "fieldbook-backup-2026-12-22.json": one a day, a later one the same day takes its place. */
export const backupName = (day: ISODate): string => `fieldbook-backup-${day}.json`;
const NAME = /^fieldbook-backup-(\d{4}-\d{2}-\d{2})\.json$/;
export const backupDay = (file: string): ISODate | null => NAME.exec(file)?.[1] ?? null;

/** The night starts at 2 am: a copy made before that is still yesterday's. */
export function backupDue(names: readonly string[], now: Date): boolean {
  const night = toISODate(new Date(now.getTime() - 2 * 3_600_000));
  return !names.some((n) => (backupDay(n) ?? '') >= night);
}

/** Keeps the last 14 nights and one a week for the 8 weeks before that. Files that aren't ours are never listed. */
export function backupsToDrop(names: readonly string[]): string[] {
  const days = names.flatMap((n) => backupDay(n) ?? []).sort().reverse();
  const keep = new Set(days.slice(0, 14));
  const last = days[13];
  if (last)
    for (let w = 0; w < 8; w++) {
      const to = addDays(last, -7 * w);
      const from = addDays(to, -7);
      const inWeek = days.find((d) => d < to && d >= from);
      if (inWeek) keep.add(inWeek);
    }
  return days.filter((d) => !keep.has(d)).map(backupName);
}

const isRow = (r: unknown): r is Row => typeof r === 'object' && r !== null && typeof (r as Row).id === 'string' && typeof (r as Row).owner_id === 'string';

/** Reads a file someone picked. Throws a plain sentence when it can't be used. */
export function readBackup(text: string, ownerId: string): BackupFile {
  let raw: Partial<BackupFile>;
  try {
    raw = JSON.parse(text) as Partial<BackupFile>;
  } catch {
    throw new Error('That file isn’t a Fieldbook backup, or it is damaged. Pick another one.');
  }
  if (raw?.app !== 'fieldbook' || typeof raw.tables !== 'object' || raw.tables === null || typeof raw.made_at !== 'string') throw new Error('That file isn’t a Fieldbook backup. Pick another one.');
  if (raw.version !== 1) throw new Error('That backup was made by a newer Fieldbook. Update this one first.');
  const tables = Object.fromEntries(
    BACKUP_TABLES.map((t) => {
      const rows = (raw.tables as Partial<BackupRows>)[t] ?? [];
      if (!Array.isArray(rows) || !rows.every(isRow)) throw new Error('That backup is damaged. Pick another one.');
      return [t, rows];
    }),
  ) as unknown as BackupRows;
  if (raw.owner_id !== ownerId || BACKUP_TABLES.some((t) => tables[t].some((r) => r.owner_id !== ownerId))) throw new Error('That backup belongs to a different agent, so it can’t be opened here.');
  return { app: 'fieldbook', version: 1, made_at: raw.made_at, owner_id: ownerId, tables };
}

/** missing: only what is gone. older: also puts changed rows back to how the backup had them. */
export type RestoreHow = 'missing' | 'older';

export interface RestorePlan {
  madeAt: string;
  people: number;
  missing: Record<BackupTable, readonly Row[]>;
  changed: Record<BackupTable, readonly Row[]>;
  /** Names of people it would bring back, for the preview. */
  peopleBack: string[];
  peopleChanged: string[];
  counts: { missing: number; changed: number };
}

const same = (a: Record<string, unknown>, b: Record<string, unknown>) => Object.keys(a).every((k) => k === 'updated_at' || JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null));

export function planRestore(file: BackupFile, data: HasRows): RestorePlan {
  const missing = {} as Record<BackupTable, readonly Row[]>;
  const changed = {} as Record<BackupTable, readonly Row[]>;
  for (const t of BACKUP_TABLES) {
    const now = new Map((data[t] ?? []).map((r) => [r.id, r as Row]));
    missing[t] = file.tables[t].filter((r) => !now.has(r.id));
    // The PC may have written the same call up again under a new row. One write-up a call.
    if (t === 'call_reviews') {
      const calls = new Set((data[t] ?? []).map((r) => (r as Row).callreview_call_id));
      missing[t] = missing[t].filter((r) => !calls.has(r.callreview_call_id));
    }
    changed[t] = file.tables[t].filter((r) => now.has(r.id) && !same(r, now.get(r.id)!));
  }
  const names = (rows: readonly Row[]) => rows.map((r) => String(r.name));
  const n = (rows: Record<BackupTable, readonly Row[]>) => BACKUP_TABLES.reduce((sum, t) => sum + rows[t].length, 0);
  return { madeAt: file.made_at, people: file.tables.leads.length, missing, changed, peopleBack: names(missing.leads), peopleChanged: names(changed.leads), counts: { missing: n(missing), changed: n(changed) } };
}

/** The rows with the backup's put in. Everything newer stays, and nothing is removed. */
export function restore<T extends HasRows>(data: T, plan: RestorePlan, how: RestoreHow, now: Date): T {
  const iso = now.toISOString();
  const out: Record<string, unknown> = { ...data };
  for (const t of BACKUP_TABLES) {
    const back = how === 'older' ? new Map(plan.changed[t].map((r) => [r.id, r])) : new Map<string, Row>();
    if (!plan.missing[t].length && !back.size) continue;
    const rows = (data[t] ?? []) as readonly Row[];
    // One settings row each: the newest wins, so an old one coming back must not be stamped as new.
    if (t === 'settings' && !back.size && rows.length) continue;
    out[t] = [...rows.map((r) => (back.has(r.id) ? { ...r, ...back.get(r.id)!, updated_at: iso } : r)), ...plan.missing[t].map((r) => ({ ...r, updated_at: iso }))];
  }
  return out as T;
}
