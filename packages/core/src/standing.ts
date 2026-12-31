/**
 * People by where they stand with him: booked, thinking about it, closed, going
 * cold, a year since he met them. Everyone is in one group, with the one reason
 * they are in it. Pure, like the other rules.
 */
import { isForm } from './booking';
import { checkinList } from './checkin';
import { addDays, clockOf, formatDay, formatTime, type HHMM, type ISODate, parseTimestamp, toISODate, weekday } from './dates';
import { isClient } from './forms';
import { goingCold } from './going-cold';
import type { Appointment, CallAttempt, Callback, Lead, Sale, Visit } from './schema';

export const STANDINGS = ['booked', 'thinking', 'closed', 'cold', 'year', 'other'] as const;
export type Standing = (typeof STANDINGS)[number];
export const STANDING_WORDS: Record<Standing, string> = { booked: 'Booked', thinking: 'Thinking', closed: 'Closed', cold: 'Going cold', year: '1 year', other: 'Everyone else' };

export interface StandingRow {
  lead: Lead;
  /** Why they are in this group, in a few words. */
  why: string;
}

const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const monthDay = (day: ISODate) => formatDay(day).split(', ')[1]!;
/** "Today", "Tomorrow", "Sunday", or "Jan 9" once it is a week away or more. */
const dayWord = (day: ISODate, today: ISODate): string =>
  day === today ? 'Today' : day === addDays(today, 1) ? 'Tomorrow' : day > today && day < addDays(today, 7) ? LONG_DAYS[weekday(day)]! : monthDay(day);
const inside = (s: string) => (s === 'Today' || s === 'Tomorrow' ? s.toLowerCase() : s);
const at = (word: string, time: HHMM | null) => (time ? `${word}, ${formatTime(time)}` : word);

export interface StandingData {
  leads: readonly Lead[];
  appointments: readonly Appointment[];
  callbacks: readonly Callback[];
  sales: readonly Sale[];
  visits: readonly Visit[];
  call_attempts: readonly CallAttempt[];
}

/** Newest first, when everything is sorted the same way. */
const turned = (day: ISODate) => day.replace(/\d/g, (n) => String(9 - Number(n)));
const THINKING_DAYS = 60;

/** Everyone still on his list, in their group, the ones to act on first at the top. */
export function standings(d: StandingData, now: Date, checkinDays?: number): Record<Standing, StandingRow[]> {
  const today = toISODate(now);
  const clock = clockOf(now);
  const out: Record<Standing, StandingRow[]> = { booked: [], thinking: [], closed: [], cold: [], year: [], other: [] };

  const timeOf = (a: Appointment) => a.exact_time ?? a.slot;
  const apptKey = (a: Appointment) => `${a.day} ${timeOf(a) ?? '99'}`;
  const next = new Map<string, Appointment>();
  for (const a of d.appointments) {
    if (a.status !== 'booked' || a.day < today) continue;
    const had = next.get(a.lead_id);
    if (!had || apptKey(a) < apptKey(had)) next.set(a.lead_id, a);
  }
  const callKey = (c: Callback) => `${c.due_date} ${c.due_time ?? '99'}`;
  const calls = new Map<string, Callback>();
  for (const c of d.callbacks) {
    const had = calls.get(c.lead_id);
    if (c.status === 'open' && (!had || callKey(c) < callKey(had))) calls.set(c.lead_id, c);
  }
  const lastVisit = new Map<string, Visit>();
  for (const v of d.visits) if (!v.hidden_at && v.at >= (lastVisit.get(v.lead_id)?.at ?? '')) lastVisit.set(v.lead_id, v);
  const lastCall = new Map<string, CallAttempt>();
  for (const c of d.call_attempts) if (c.lead_id && !c.hidden_at && c.at >= (lastCall.get(c.lead_id)?.at ?? '')) lastCall.set(c.lead_id, c);
  const signed = new Map<string, Sale[]>();
  for (const s of d.sales) signed.set(s.lead_id, [...(signed.get(s.lead_id) ?? []), s]);
  const year = new Map(checkinList(d.leads, today, checkinDays).due.map((c) => [c.lead.id, c.date]));
  const cold = new Map(goingCold(d, today, Infinity).map((c) => [c.lead.id, c.met]));

  const callWords = (c: Callback): string => {
    const late = c.due_date < today || (c.due_date === today && c.due_time !== null && c.due_time < clock);
    return `Call back ${late ? 'was ' : ''}${at(inside(dayWord(c.due_date, today)), c.due_time)}`;
  };
  /** The group, why, and what it is put in order by. */
  const place = (lead: Lead): [Standing, string, string] => {
    const met = lead.last_met_at ? toISODate(parseTimestamp(lead.last_met_at)) : null;
    const metWords = met ? `Met ${inside(dayWord(met, today))}` : 'Never met';
    if (lead.do_not_contact) return ['other', 'Do not contact', `~${lead.name.toLowerCase()}`];
    const appt = next.get(lead.id);
    if (appt) {
      const kind = isForm(appt.kind) ? 'Form to sign' : appt.kind === 'virtual' ? 'Virtual' : null;
      const day = dayWord(appt.day, today);
      return ['booked', at(kind ? `${kind}, ${inside(day)}` : day, timeOf(appt)), apptKey(appt)];
    }
    const due = year.get(lead.id);
    if (due) return ['year', due === today ? 'A year today' : `A year ${due > today ? 'on' : 'since'} ${monthDay(due)}`, due];
    const call = calls.get(lead.id);
    if (isClient(lead.id, d.sales)) {
      const mine = signed.get(lead.id) ?? [];
      if (call) return ['closed', callWords(call), ` ${callKey(call)}`];
      const draft = mine.map((s) => s.draft_on).filter((x): x is ISODate => Boolean(x && x >= today)).sort()[0];
      const on = mine.map((s) => toISODate(parseTimestamp(s.created_at))).sort().at(-1)!;
      return ['closed', draft ? `First draft ${inside(dayWord(draft, today))}` : `Closed ${inside(dayWord(on, today))}`, turned(on)];
    }
    if (call) return ['thinking', callWords(call), callKey(call)];
    const since = cold.get(lead.id);
    if (since) return ['cold', `Met ${dayWord(since, today)}, nothing set`, turned(since)];
    const said = lastCall.get(lead.id);
    if (said && (said.outcome === 'not_interested' || said.outcome === 'wrong_number') && said.at >= (lead.last_met_at ?? '')) return ['other', said.outcome === 'not_interested' ? 'Not interested' : 'Wrong number', lead.name.toLowerCase()];
    if (lastVisit.get(lead.id)?.outcome === 'thinking' && met && met >= addDays(today, -THINKING_DAYS)) return ['thinking', metWords, '~'];
    return ['other', metWords, lead.name.toLowerCase()];
  };
  const order = new Map<string, string>();
  for (const lead of d.leads) {
    if (lead.archived_at) continue;
    const [group, why, key] = place(lead);
    order.set(lead.id, key);
    out[group].push({ lead, why });
  }
  // Plain comparing, not localeCompare: a space sorts before everything and ~ after it.
  const plain = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  for (const g of STANDINGS) out[g].sort((a, b) => plain(order.get(a.lead.id)!, order.get(b.lead.id)!) || a.lead.name.localeCompare(b.lead.name));
  return out;
}
