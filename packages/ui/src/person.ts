/** What one person's page shows, worked out from the records. */
import { dayShort, formatDay, formatTime, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import { askAbout } from '@fieldbook/core/facts';
import { isClient } from '@fieldbook/core/forms';
import { sentBy, sentPeople } from '@fieldbook/core/people';
import type { Appointment, Callback, Fact, Lead } from '@fieldbook/core/schema';
import { settingsOf } from '@fieldbook/core/settings';
import type { ChipTone } from './components/Chip';
import type { AppData } from './data';

export interface PersonChip {
  text: string;
  tone: ChipTone;
}

export interface HistoryLine {
  id: string;
  when: string;
  kind: string;
  text: string;
  at: string;
}

export interface PersonPageView {
  lead: Lead;
  chips: PersonChip[];
  /** Bookings that have not happened yet, soonest first. */
  bookings: Appointment[];
  callbacks: Callback[];
  facts: Fact[];
  history: HistoryLine[];
  client: boolean;
  hasCodForm: boolean;
  hasOpaiForm: boolean;
  /** Who sent them: shown, never scored. */
  sentBy: { name: string; leadId: string | null } | null;
  /** The people they sent, A to Z. */
  sent: { id: string; name: string }[];
}

const OUTCOME_WORDS = { booked: 'Booked', callback: 'Callback', no_answer: 'No answer', voicemail: 'Voicemail', not_interested: 'Not interested', wrong_number: 'Wrong number' } as const;
const VISIT_WORDS = { closed: 'Closed', no_show: 'No show', thinking: 'Thinking about it', reschedule: 'Rescheduled', cod_signed: 'COD signed', opai_signed: 'OPAI signed' } as const;

/** "Mon, Jan 11" for this year, "Jan 12, 2026" for another. */
function whenOf(iso: string, now: Date): string {
  const d = parseTimestamp(iso);
  const day = toISODate(d);
  return day.slice(0, 4) === toISODate(now).slice(0, 4) ? formatDay(day) : `${formatDay(day).split(', ')[1]}, ${day.slice(0, 4)}`;
}

export function sold(s: { adp: number; dc: number; wk: number; refs: number; bb: number | null }): string {
  return [s.adp && `${s.adp} adp`, s.dc && `${s.dc} dc`, s.wk && `${s.wk} wk`, s.refs && `${s.refs} refs`, s.bb && `${s.bb} bb`].filter(Boolean).join(', ');
}

export function personPage(data: AppData, leadId: string, now: Date): PersonPageView | null {
  const lead = data.leads.find((l) => l.id === leadId);
  if (!lead) return null;
  const settings = settingsOf(data.settings);
  const client = isClient(lead.id, data.sales);
  const chips: PersonChip[] = [];
  if (lead.do_not_contact) chips.push({ text: 'Do not contact', tone: 'late' });
  if (lead.do_not_call) chips.push({ text: 'Do not call', tone: 'late' });
  if (client) chips.push({ text: 'Client', tone: 'spot' });
  if (lead.possible) chips.push({ text: 'Possible', tone: 'time' });
  if (lead.sponsor_text) chips.push({ text: `Sponsor: ${lead.sponsor_text}`, tone: 'note' });
  if (lead.archived_at) chips.push({ text: 'Off your list', tone: 'note' });

  const bookings = data.appointments.filter((a) => a.lead_id === lead.id && a.status === 'booked').sort((a, b) => a.day.localeCompare(b.day) || (a.exact_time ?? a.slot ?? '').localeCompare(b.exact_time ?? b.slot ?? ''));
  const callbacks = data.callbacks.filter((c) => c.lead_id === lead.id && c.status === 'open').sort((a, b) => a.due_date.localeCompare(b.due_date));

  const lines = [
    ...data.call_attempts.filter((c) => c.lead_id === lead.id).map((c) => ({ id: c.id, at: c.at, kind: 'Call', text: `${OUTCOME_WORDS[c.outcome]}${c.notes ? `. ${c.notes}` : ''}` })),
    ...data.visits.filter((v) => v.lead_id === lead.id).map((v) => ({ id: v.id, at: v.at, kind: 'Visit', text: `${v.label ?? settings.outcomes.names[v.outcome] ?? VISIT_WORDS[v.outcome]}${v.notes ? `. ${v.notes}` : ''}` })),
    ...data.sales.filter((s) => s.lead_id === lead.id && sold(s)).map((s) => ({ id: s.id, at: s.at, kind: s.kind === 'cod' ? 'COD' : s.kind === 'opai' ? 'OPAI' : 'Sold', text: sold(s) })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return {
    lead,
    chips,
    bookings,
    callbacks,
    facts: askAbout(data.facts, lead.id),
    history: lines.slice(0, 12).map((h) => ({ ...h, when: whenOf(h.at, now) })),
    client,
    hasCodForm: bookings.some((a) => a.kind === 'cod'),
    hasOpaiForm: bookings.some((a) => a.kind === 'opai'),
    // A sender who is only words is already in the Sponsor line, so only a linked person is shown here.
    sentBy: ((from) => (from?.leadId ? from : null))(sentBy(lead, new Map(data.leads.map((l) => [l.id, l])))),
    sent: sentPeople(lead.id, data.leads).map((l) => ({ id: l.id, name: l.name })),
  };
}

const KIND_WORDS = { visit: 'Visit', virtual: 'Virtual', cod: 'COD form to sign', opai: 'OPAI' } as const;

/** "Visit · Thu 5:30 pm" for a booking row. */
export function bookingLine(a: Appointment, today: string): { title: string; sub: string } {
  const when = a.exact_time ? formatTime(a.exact_time) : a.slot ? formatTime(a.slot) : 'No time yet';
  const day = a.day === today ? 'Today' : dayShort(a.day);
  return { title: `${KIND_WORDS[a.kind]}, ${day} ${when}`, sub: a.kind === 'virtual' ? 'Phone presentation' : (a.address ?? 'No address yet') };
}

export const callbackLine = (c: Callback, today: string): { title: string; sub: string } => ({
  title: `Call back ${c.due_date === today ? 'today' : dayShort(c.due_date)}${c.due_time ? ` ${formatTime(c.due_time)}` : ''}`,
  sub: c.note ?? '',
});

export const FACT_KIND_WORDS = { family: 'Family', pet: 'Pets', work: 'Work', hobby: 'Likes', date: 'Dates', other: 'Other' } as const;
