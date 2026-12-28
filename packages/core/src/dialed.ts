/**
 * Who a number belongs to, at the moment he taps it, so any call can be recorded: a person he has saved, or someone he
 * is calling for the first time, who is only on the call line. Nobody marked "Do not call" or "Do not contact" comes
 * back from here, so their calls are never recorded.
 */
import type { CallLine } from './call-line';
import { type CalledData, calledBefore, leadTypeFor } from './called-before';
import { normalizePhone } from './duplicates';
import type { CallAttempt, Lead, LeadType } from './schema';

export interface Dialed {
  /** Null: not saved yet. The recording is put on them when they are (joinFor). */
  id: string | null;
  name: string;
  phone: string;
  address: string | null;
  sponsor_text: string | null;
  sponsor_lead_id: string | null;
  lead_type: LeadType;
  /** The script he picked for this call himself. */
  scriptId: string | null;
}

type LineIn = Pick<CallLine, 'phone' | 'name' | 'address' | 'sponsor' | 'leadId' | 'scriptId' | 'fresh'>;

export function whoIsDialed(phone: string, line: LineIn, data: Omit<CalledData, 'leads'> & { leads: readonly Lead[] }): Dialed | null {
  const number = normalizePhone(phone);
  if (!number) return null;
  const onLine = normalizePhone(line.phone) === number;
  const scriptId = onLine ? line.scriptId : null;
  // He said this number is someone else's now.
  const someoneNew = onLine && !line.leadId && line.fresh === number;
  const known = someoneNew ? null : calledBefore(number, data);
  if (!someoneNew) {
    const off = (l: Lead) => Boolean(l.do_not_call || l.do_not_contact);
    const own = data.leads.filter((l) => !l.archived_at && normalizePhone(l.phone) === number);
    const lead = (onLine && own.find((l) => l.id === line.leadId)) || own.find((l) => !off(l));
    if (lead) return off(lead) ? null : { id: lead.id, name: lead.name, phone: number, address: lead.address, sponsor_text: lead.sponsor_text, sponsor_lead_id: lead.sponsor_lead_id, lead_type: lead.lead_type, scriptId };
    if (known?.stop) return null;
  }
  // The name he typed, or the one he used the last time he called.
  const before = known?.people.length === 1 ? known.people[0]! : null;
  return {
    id: null,
    name: (onLine && line.name.trim()) || before?.name?.trim() || '',
    phone: number,
    address: (onLine && line.address.trim()) || null,
    sponsor_text: (onLine && line.sponsor.trim()) || null,
    sponsor_lead_id: null,
    lead_type: leadTypeFor(known) ?? 'referral',
    scriptId,
  };
}

// ------------------------------------------------------------------ putting a recording on the call he logged

/** How long before or after a recording the call it belongs to may be logged. */
const JOIN_WITHIN_MS = 30 * 60_000;
/** After this, a recording with no logged call is left alone. */
const JOIN_WINDOW_MS = 6 * 3_600_000;

type AttemptIn = Pick<CallAttempt, 'id' | 'lead_id' | 'phone' | 'name' | 'at' | 'outcome' | 'script_id' | 'callreview_call_id' | 'hidden_at'>;
interface Recorded {
  started: string;
  seconds: number;
  status: string;
  link: { lead_id?: string; phone?: string; attempt_id?: string } | null;
}

export interface Join {
  attempt: AttemptIn;
  /** The person to put on the recording. Null: still not saved. */
  lead: Pick<Lead, 'id' | 'name'> | null;
  /** The logged call doesn't know about the recording yet. */
  fresh: boolean;
}

/**
 * What to put on a recording now: the call he logged for it, and the person once they are saved. Someone new has no
 * page while he talks to them. Booking them (then, or on a later call) makes one, and the recording follows.
 */
export function joinFor(c: Recorded, attempts: readonly AttemptIn[], leads: readonly Pick<Lead, 'id' | 'name'>[], now: number): Join | null {
  const link = c.link;
  if (!link || c.status === 'recording') return null;
  const person = (id: string | null | undefined) => (id ? (leads.find((l) => l.id === id) ?? null) : null);
  const had = link.attempt_id ? attempts.find((a) => a.id === link.attempt_id && !a.hidden_at) : undefined;
  if (had) {
    const lead = person(had.lead_id);
    return !link.lead_id && lead ? { attempt: had, lead, fresh: false } : null;
  }
  const start = new Date(c.started).getTime();
  if (now - start > JOIN_WINDOW_MS) return null;
  const end = start + c.seconds * 1000;
  const number = normalizePhone(link.phone);
  // Someone he booked and then took back (Undo) is not on his list any more: the number is what is left.
  const leadId = person(link.lead_id)?.id;
  if (link.attempt_id && !number) return null;
  const mine = (a: AttemptIn) => (leadId ? a.lead_id === leadId : number !== null && a.phone === number);
  const attempt = attempts
    .filter((a) => mine(a) && !a.callreview_call_id && !a.hidden_at)
    .filter((a) => {
      const at = new Date(a.at).getTime();
      return at >= start - JOIN_WITHIN_MS && at <= end + JOIN_WITHIN_MS;
    })
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  // Logged for someone who isn't in the list this moment (still loading): wait, never guess.
  if (!attempt || (attempt.lead_id && !person(attempt.lead_id))) return null;
  return { attempt, lead: person(attempt.lead_id), fresh: true };
}
