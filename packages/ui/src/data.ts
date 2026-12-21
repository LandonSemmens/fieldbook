/**
 * What the screens read. In Phase 2 the shells pass the fictional seed;
 * later phases pass rows from the local PowerSync database (same shapes).
 */
import { callbackList, type DueState } from '@fieldbook/core/callbacks';
import { dayShort, formatTime, type ISODate, toISODate } from '@fieldbook/core/dates';
import type { Appointment, CallAttempt, Callback, Lead } from '@fieldbook/core/schema';
import { type DayStats, dayStats } from '@fieldbook/core/stats';

export interface AppData {
  leads: readonly Lead[];
  callbacks: readonly Callback[];
  appointments: readonly Appointment[];
  call_attempts: readonly CallAttempt[];
  /** The two days on the booking board. */
  boardDays: readonly ISODate[];
}

export interface CallRow {
  id: string;
  name: string;
  when: string;
  sub: string;
  state: DueState | 'later';
}

export interface CallClinicView {
  today: ISODate;
  stats: DayStats;
  due: CallRow[];
  later: CallRow[];
  leadsById: Map<string, Lead>;
}

function subLine(lead: Lead | undefined, cb: Callback): string {
  const parts: string[] = [];
  if (cb.note) parts.push(cb.note);
  else if (lead?.sponsor_text) parts.push(`Ref. ${lead.sponsor_text}`);
  if (lead?.possible && !parts.some((p) => p.includes('Possible'))) parts.push('Possible');
  return parts.join(' · ');
}

/** Everything the Call Clinic screens show, derived once per render of the data. */
export function callClinicView(data: AppData, now: Date): CallClinicView {
  const today = toISODate(now);
  const leadsById = new Map(data.leads.map((l) => [l.id, l]));
  const list = callbackList(data.callbacks, now);
  const due = list.due.map(({ callback: cb, state }): CallRow => {
    const lead = leadsById.get(cb.lead_id);
    let when = cb.due_time ? formatTime(cb.due_time) : 'Today';
    if (state === 'overdue') when = 'Overdue';
    if (state === 'late') when = `Late ${when}`;
    const sub = state === 'overdue' ? `Was due ${dayShort(cb.due_date)}` : subLine(lead, cb);
    return { id: cb.id, name: lead?.name ?? 'Unknown', when, sub, state };
  });
  const later = list.later.map((cb): CallRow => {
    const lead = leadsById.get(cb.lead_id);
    return {
      id: cb.id,
      name: lead?.name ?? 'Unknown',
      when: cb.due_time ? `${dayShort(cb.due_date)} ${formatTime(cb.due_time)}` : dayShort(cb.due_date),
      sub: subLine(lead, cb),
      state: 'later',
    };
  });
  return { today, stats: dayStats(data.call_attempts, today), due, later, leadsById };
}
