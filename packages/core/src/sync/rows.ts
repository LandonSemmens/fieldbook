/**
 * Changes to the app's rows, in the one form every writer ends up as: rows
 * added, fields changed, rows taken out. Works for any table in schema.ts, so
 * a new table needs nothing here.
 */
import { getTableColumns } from 'drizzle-orm';
import type { ChangeSet } from '../booking';
import { syncedTables } from '../schema';

export type SyncTable = keyof typeof syncedTables;
export type Row = Record<string, unknown> & { id: string };
export interface RowChanges {
  insert: Partial<Record<SyncTable, Row[]>>;
  update: Partial<Record<SyncTable, { id: string; patch: Record<string, unknown> }[]>>;
  remove: Partial<Record<SyncTable, string[]>>;
}
export type TableRows = Partial<Record<SyncTable, readonly Row[]>>;

export const SYNC_TABLES = Object.keys(syncedTables) as SyncTable[];
const COLUMNS = new Map(SYNC_TABLES.map((t) => [t, new Set(Object.keys(getTableColumns(syncedTables[t])))]));
export const columnsOf = (t: SyncTable): ReadonlySet<string> => COLUMNS.get(t)!;

export const noRowChanges = (): RowChanges => ({ insert: {}, update: {}, remove: {} });
export const isEmpty = (c: RowChanges): boolean => ![c.insert, c.update, c.remove].some((part) => Object.values(part).some((rows) => rows?.length));

/** Fields a rule left out get their default, or empty, the way the database stores them. */
export function fullRow(table: SyncTable, row: object): Row {
  const given = row as Record<string, unknown>;
  return Object.fromEntries(Object.entries(getTableColumns(syncedTables[table])).map(([name, c]) => [name, given[name] !== undefined ? given[name] : c.defaultFn ? c.defaultFn() : null])) as Row;
}

/** A booking rule's change set. */
export function fromChangeSet(c: ChangeSet): RowChanges {
  const out = noRowChanges();
  for (const [t, rows] of Object.entries(c.insert) as [SyncTable, object[]][]) if (rows.length) out.insert[t] = rows.map((r) => fullRow(t, r));
  for (const [t, rows] of Object.entries(c.update) as [SyncTable, { id: string; patch: object }[]][]) if (rows.length) out.update[t] = rows.map(({ id, patch }) => ({ id, patch: { ...patch } }));
  return out;
}

const changedFields = (table: SyncTable, was: Row, is: Row): Record<string, unknown> | null => {
  const patch: Record<string, unknown> = {};
  for (const k of columnsOf(table)) if ((is[k] ?? null) !== (was[k] ?? null)) patch[k] = is[k] ?? null;
  return Object.keys(patch).some((k) => k !== 'updated_at') ? patch : null;
};

/** What a screen changed when it handed back a whole new set of rows. Tables and rows it left alone cost nothing. */
export function diffRows(was: TableRows, is: TableRows): RowChanges {
  const out = noRowChanges();
  for (const t of SYNC_TABLES) {
    const [a, b] = [was[t], is[t]];
    if (a === b || !b) continue;
    const old = new Map((a ?? []).map((r) => [r.id, r]));
    const added: Row[] = [];
    const patches: { id: string; patch: Record<string, unknown> }[] = [];
    for (const r of b) {
      const before = old.get(r.id);
      old.delete(r.id);
      if (!before) added.push(fullRow(t, r));
      else if (before !== r) {
        const patch = changedFields(t, before, r);
        if (patch) patches.push({ id: r.id, patch });
      }
    }
    if (added.length) out.insert[t] = added;
    if (patches.length) out.update[t] = patches;
    if (old.size) out.remove[t] = [...old.keys()];
  }
  return out;
}

// ---------------------------------------------------------------- order

/** Which table a column points at: lead_id and sponsor_lead_id at leads, visit_id at visits. */
const pointsAt = (column: string): SyncTable | undefined => SYNC_TABLES.find((t) => column.endsWith(`${t.replace(/s$/, '')}_id`) || (t === 'appointments' && column === 'rescheduled_from'));

/** People before their visits: a table comes after every table it points at. */
export const PARENTS_FIRST: readonly SyncTable[] = (() => {
  const out: SyncTable[] = [];
  const visit = (t: SyncTable, trail: readonly SyncTable[]) => {
    if (out.includes(t) || trail.includes(t)) return;
    for (const c of columnsOf(t)) {
      const parent = pointsAt(c);
      if (parent && parent !== t) visit(parent, [...trail, t]);
    }
    out.push(t);
  };
  for (const t of SYNC_TABLES) visit(t, []);
  return out;
})();

/** Rows of one table with whoever sent them first. */
export function selfFirst(table: SyncTable, rows: readonly Row[]): Row[] {
  const refs = [...columnsOf(table)].filter((c) => pointsAt(c) === table);
  if (!refs.length || rows.length < 2) return [...rows];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const out: Row[] = [];
  const done = new Set<string>();
  const visit = (r: Row) => {
    if (done.has(r.id)) return;
    done.add(r.id);
    for (const c of refs) {
      const up = byId.get(String(r[c]));
      if (up) visit(up);
    }
    out.push(r);
  };
  rows.forEach(visit);
  return out;
}

export type Step = { op: 'put'; table: SyncTable; row: Row } | { op: 'patch'; table: SyncTable; id: string; patch: Record<string, unknown> } | { op: 'remove'; table: SyncTable; id: string };

/** Everything in the order it is written: added, changed, then taken out from the bottom up. */
export function stepsOf(c: RowChanges): Step[] {
  return [
    ...PARENTS_FIRST.flatMap((table) => selfFirst(table, c.insert[table] ?? []).map((row): Step => ({ op: 'put', table, row }))),
    ...PARENTS_FIRST.flatMap((table) => (c.update[table] ?? []).map((u): Step => ({ op: 'patch', table, ...u }))),
    ...[...PARENTS_FIRST].reverse().flatMap((table) => (c.remove[table] ?? []).map((id): Step => ({ op: 'remove', table, id }))),
  ];
}
