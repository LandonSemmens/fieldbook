/**
 * Applies a rule's change set to rows held in memory: the made-up data in the
 * apps, and the tests. The synced database does the same thing in one
 * transaction (sync/), so nothing is ever half written.
 */
import { getTableColumns } from 'drizzle-orm';
import type { ChangeSet, Patch } from './booking';
import {
  type AiChange,
  type Appointment,
  type CallAttempt,
  type CallReview,
  type Callback,
  type Door,
  type Fact,
  type Lead,
  type Place,
  type RouteDay,
  type RouteStop,
  type Sale,
  type SourceDoc,
  syncedTables,
  type TextRow,
  type Visit,
} from './schema';

/** Every table a change set can write to. */
export interface Tables {
  leads: readonly Lead[];
  call_attempts: readonly CallAttempt[];
  callbacks: readonly Callback[];
  appointments: readonly Appointment[];
  visits: readonly Visit[];
  route_days: readonly RouteDay[];
  route_stops: readonly RouteStop[];
  places: readonly Place[];
  doors: readonly Door[];
  sales: readonly Sale[];
  facts: readonly Fact[];
  source_docs: readonly SourceDoc[];
  ai_changes: readonly AiChange[];
  /** Calls Call Review recorded on the PC (details and words only). Written by the PC, not by rules. */
  call_reviews: readonly CallReview[];
  /** What he did with the texts he sends (texts.ts). */
  texts: readonly TextRow[];
}
export type TableName = keyof Tables;

export const emptyTables = (): Tables => ({
  leads: [],
  call_attempts: [],
  callbacks: [],
  appointments: [],
  visits: [],
  route_days: [],
  route_stops: [],
  places: [],
  doors: [],
  sales: [],
  facts: [],
  source_docs: [],
  ai_changes: [],
  call_reviews: [],
  texts: [],
});

/** Fields a rule left out get their default, or empty, the way the database stores them. */
export function filledRow(table: TableName, row: object): Record<string, unknown> {
  const blank = Object.entries(getTableColumns(syncedTables[table])).map(([name, c]) => [name, c.defaultFn ? c.defaultFn() : null]);
  return { ...Object.fromEntries(blank), ...Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined)) };
}

const patched = <T extends { id: string }>(rows: readonly T[], patches: readonly Patch<T>[]): readonly T[] => {
  const byId = new Map<string, Partial<T>>();
  for (const p of patches) byId.set(p.id, { ...byId.get(p.id), ...p.patch });
  return rows.map((r) => (byId.has(r.id) ? { ...r, ...byId.get(r.id) } : r));
};

/** A table nothing was written to keeps the same array, so screens that read it don't redraw. */
export function applyChanges<T extends Tables>(data: T, c: ChangeSet): T {
  const out = { ...data } as unknown as Record<string, unknown>;
  const updates = c.update as Partial<Record<TableName, Patch<{ id: string }>[]>>;
  for (const [name, added] of Object.entries(c.insert) as [TableName, object[]][]) {
    const changed = updates[name] ?? [];
    if (!added.length && !changed.length) continue;
    out[name] = [...patched(data[name] as readonly { id: string }[], changed), ...added.map((r) => filledRow(name, r))];
  }
  return out as T;
}

/**
 * Takes a change set back out (Undo on what he just did himself). `before` is
 * the data as it stood just before: rows the change added go, rows it patched
 * get their old values back. Anything else that changed since stays.
 */
export function revertChanges<T extends Tables>(data: T, c: ChangeSet, before: Tables): T {
  const out = { ...data } as unknown as Record<string, unknown>;
  const updates = c.update as Partial<Record<TableName, Patch<{ id: string }>[]>>;
  for (const [name, added] of Object.entries(c.insert) as [TableName, { id: string }[]][]) {
    const changed = updates[name] ?? [];
    if (!added.length && !changed.length) continue;
    const gone = new Set(added.map((r) => r.id));
    const was = new Map((before[name] as readonly { id: string }[]).map((r) => [r.id, r as Record<string, unknown> & { id: string }]));
    const fields = new Map<string, string[]>();
    for (const p of changed) fields.set(p.id, [...(fields.get(p.id) ?? []), ...Object.keys(p.patch)]);
    out[name] = (data[name] as readonly { id: string }[])
      .filter((r) => !gone.has(r.id))
      .map((r) => {
        const old = was.get(r.id);
        const keys = fields.get(r.id);
        return old && keys ? { ...r, ...Object.fromEntries(keys.map((k) => [k, old[k]])) } : r;
      });
  }
  return out as T;
}

/** Leaves out what an undone AI change added. Every screen and every connector tool reads through this. */
export function visible<T extends Partial<Tables>>(data: T): T {
  const out = { ...data };
  for (const name of ['call_attempts', 'visits', 'sales', 'doors', 'source_docs'] as const) {
    const rows = data[name] as readonly { hidden_at: string | null }[] | undefined;
    if (rows?.some((r) => r.hidden_at)) (out as unknown as Record<string, unknown>)[name] = rows.filter((r) => !r.hidden_at);
  }
  return out;
}
