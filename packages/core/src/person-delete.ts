/**
 * Deleting a person for good (a test person, a double, a wrong number). Everything that is only about them goes too:
 * their calls, bookings, callbacks, visits, notes and sales. What merely points at them (someone they sent, a door, a
 * recorded call) stays and lets go. Someone marked Do not call can't be deleted: the mark would go with them.
 */
import { RuleError } from './booking';
import type { TableRows } from './sync/rows';

type Row = { id: string } & Record<string, unknown>;
const THEIRS = ['call_attempts', 'appointments', 'callbacks', 'visits', 'route_stops', 'sales', 'facts', 'texts'] as const;
/** Links that let go, by the table they are in. */
const LINKS = { leads: ['sponsor_lead_id'], doors: ['lead_id'], call_reviews: ['lead_id'], route_days: ['heading_id'], route_stops: ['appointment_id'], callbacks: ['appointment_id'], visits: ['appointment_id'], appointments: ['rescheduled_from'] } as const;

export interface Deleted {
  rows: Partial<Record<keyof TableRows, Row[]>>;
  links: { table: keyof TableRows; id: string; column: string; was: unknown }[];
}

export function canDelete(lead: { do_not_call: unknown; do_not_contact: unknown }): boolean {
  return !lead.do_not_call && !lead.do_not_contact;
}

export function deletePerson<T extends TableRows>(data: T, leadId: string): { data: T; deleted: Deleted } {
  const all = data as unknown as Record<string, Row[] | undefined>;
  const lead = all.leads?.find((l) => l.id === leadId);
  if (!lead) throw new RuleError('They are not in your list any more.');
  if (!canDelete(lead as never)) throw new RuleError('They are marked Do not call. Take them off your list instead, so the mark stays.');
  const next: Record<string, unknown> = { ...data };
  const deleted: Deleted = { rows: { leads: [lead] } as Deleted['rows'], links: [] };
  const gone = new Set([leadId]);
  next.leads = all.leads!.filter((l) => l.id !== leadId);
  const bookings = new Set((all.appointments ?? []).filter((a) => a.lead_id === leadId).map((a) => a.id));
  for (const t of THEIRS) {
    const theirs = (all[t] ?? []).filter((r) => r.lead_id === leadId || (t === 'route_stops' && bookings.has(String(r.appointment_id))));
    if (!theirs.length) continue;
    (deleted.rows as Record<string, Row[]>)[t] = theirs;
    for (const r of theirs) gone.add(r.id);
    next[t] = all[t]!.filter((r) => !gone.has(r.id));
  }
  for (const [t, columns] of Object.entries(LINKS)) {
    const rows = next[t] as Row[] | undefined;
    if (!rows?.some((r) => columns.some((c) => gone.has(String(r[c]))))) continue;
    next[t] = rows.map((r) => {
      const patch: Record<string, null> = {};
      for (const column of columns)
        if (gone.has(String(r[column]))) {
          deleted.links.push({ table: t as keyof TableRows, id: r.id, column, was: r[column] });
          patch[column] = null;
        }
      return Object.keys(patch).length ? { ...r, ...patch } : r;
    });
  }
  return { data: next as T, deleted };
}

/** Undo. Links he has pointed somewhere else since are left alone. */
export function bringBackPerson<T extends TableRows>(data: T, deleted: Deleted): T {
  const next: Record<string, unknown> = { ...data };
  for (const [t, rows] of Object.entries(deleted.rows) as [string, Row[]][]) {
    const now = (next[t] as Row[] | undefined) ?? [];
    const have = new Set(now.map((r) => r.id));
    next[t] = [...now, ...rows.filter((r) => !have.has(r.id))];
  }
  for (const l of deleted.links) next[l.table] = (next[l.table] as Row[]).map((r) => (r.id === l.id && (r[l.column] ?? null) === null ? { ...r, [l.column]: l.was } : r));
  return next as T;
}
