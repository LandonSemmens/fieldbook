/** People he sat down with who have nothing set next. The warmest first, and a short list on purpose. */
import { addDays, type ISODate, parseTimestamp, toISODate } from './dates';
import { isClient } from './forms';
import type { Appointment, CallAttempt, Callback, Lead, Sale } from './schema';

export interface ColdLead {
  lead: Lead;
  met: ISODate;
}
/** He just left them: give it a couple of days. After two months they are not "going" cold. */
const FROM_DAYS = 2;
const TO_DAYS = 60;
const MOST = 8;

export function goingCold(
  d: { leads: readonly Lead[]; appointments: readonly Pick<Appointment, 'lead_id' | 'status' | 'day'>[]; callbacks: readonly Pick<Callback, 'lead_id' | 'status'>[]; sales: readonly Sale[]; call_attempts: readonly Pick<CallAttempt, 'lead_id' | 'at' | 'outcome' | 'hidden_at'>[] },
  today: ISODate,
  most = MOST,
): ColdLead[] {
  const set = new Set<string>();
  for (const a of d.appointments) if (a.status === 'booked' && a.day >= today) set.add(a.lead_id);
  for (const c of d.callbacks) if (c.status === 'open') set.add(c.lead_id);
  const from = addDays(today, -TO_DAYS);
  const to = addDays(today, -FROM_DAYS);
  return d.leads
    .flatMap((lead): ColdLead[] => {
      if (!lead.last_met_at || lead.archived_at || lead.do_not_contact || set.has(lead.id)) return [];
      const met = toISODate(parseTimestamp(lead.last_met_at));
      if (met < from || met > to || isClient(lead.id, d.sales)) return [];
      // They said no on the phone since. That is an answer, not going cold.
      if (d.call_attempts.some((c) => c.lead_id === lead.id && !c.hidden_at && (c.outcome === 'not_interested' || c.outcome === 'wrong_number') && c.at >= lead.last_met_at!)) return [];
      return [{ lead, met }];
    })
    .sort((a, b) => b.met.localeCompare(a.met))
    .slice(0, most);
}
