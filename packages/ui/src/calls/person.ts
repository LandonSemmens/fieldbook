/** The person on the line: what the card shows, worked out from the records. */
import { calledBefore, leadTypeFor } from '@fieldbook/core/called-before';
import { dayShort, formatTime, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import type { CallAttempt, Lead, LeadType } from '@fieldbook/core/schema';
import { askLine, type AppData } from '../data';

export interface PersonView {
  /** The saved lead, or null for a blank card that is saved only when they book or ask for a callback. */
  leadId: string | null;
  name: string;
  phone: string | null;
  address: string | null;
  sponsor: string | null;
  possible: boolean;
  doNotCall: boolean;
  leadType: LeadType;
  lat: number | null;
  lng: number | null;
  /** "2nd call", or null the first time. */
  callNo: string | null;
  /** "no answer, Fri 6:10 pm" */
  last: string | null;
  ask: string | null;
}

export interface Draft {
  name: string;
  phone: string;
  address: string;
  sponsor: string;
}

export const BLANK_DRAFT: Draft = { name: '', phone: '', address: '', sponsor: '' };

const OUTCOME_WORDS: Record<CallAttempt['outcome'], string> = {
  booked: 'booked',
  callback: 'callback',
  no_answer: 'no answer',
  voicemail: 'voicemail',
  not_interested: 'not interested',
  wrong_number: 'wrong number',
};

const ORDINAL = ['1st', '2nd', '3rd'];
const ordinal = (n: number) => ORDINAL[n - 1] ?? `${n}th`;

export function personOf(data: AppData, leadId: string | null, draft: Draft): PersonView {
  const lead: Lead | undefined = leadId ? data.leads.find((l) => l.id === leadId) : undefined;
  if (!lead)
    return {
      leadId: null,
      name: draft.name.trim(),
      phone: draft.phone.trim() || null,
      address: draft.address.trim() || null,
      sponsor: draft.sponsor.trim() || null,
      possible: false,
      doNotCall: false,
      // Someone he has called before gets the Callback script instead of Referral. He can still pick another.
      leadType: leadTypeFor(calledBefore(draft.phone, data)) ?? 'referral',
      lat: null,
      lng: null,
      callNo: null,
      last: null,
      ask: null,
    };
  let tries = 0;
  let latest: CallAttempt | null = null;
  for (const a of data.call_attempts) {
    if (a.lead_id !== lead.id) continue;
    tries++;
    if (!latest || a.at > latest.at) latest = a;
  }
  let last: string | null = null;
  if (latest) {
    const at = parseTimestamp(latest.at);
    const clock = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    last = `${OUTCOME_WORDS[latest.outcome]}, ${dayShort(toISODate(at))} ${formatTime(clock)}`;
  }
  return {
    leadId: lead.id,
    name: lead.name,
    phone: lead.phone,
    address: lead.address,
    sponsor: lead.sponsor_text,
    possible: Boolean(lead.possible),
    doNotCall: Boolean(lead.do_not_call),
    leadType: lead.lead_type,
    lat: lead.lat,
    lng: lead.lng,
    callNo: tries > 0 ? `${ordinal(tries + 1)} call` : null,
    last,
    ask: askLine(data.facts, lead.id),
  };
}

/** Matches a typed name against the people he already has (new call, set a callback, start a virtual). */
export function findPeople(data: AppData, text: string, limit = 5): Lead[] {
  const q = text.trim().toLowerCase();
  if (q.length < 2) return [];
  const out: Lead[] = [];
  for (const l of data.leads) {
    if (l.archived_at) continue;
    if (l.name.toLowerCase().includes(q) || (l.phone ?? '').replace(/\D/g, '').includes(q.replace(/\D/g, '') || '\u0000')) {
      out.push(l);
      if (out.length >= limit) break;
    }
  }
  return out;
}
