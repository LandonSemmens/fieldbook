/** Rows as an AI app sees them: plain words, no empty fields, and the ids it needs to act. */
import { clockOf, formatDay, formatTime, type HHMM, type ISODate, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import type { Appointment, Callback, Door, Lead, Sale, Visit } from '@fieldbook/core/schema';
import { type Schedule, slotOfBooking } from '@fieldbook/core/slots';

const yes = (n: number) => (n ? true : undefined);

/** "Sat, Jan 16, 9–10 am at 9:30 am, seat 1" */
export function bookingText(a: Pick<Appointment, 'day' | 'slot' | 'seat' | 'exact_time'>, schedule?: Schedule): string {
  // A booking outside his usual hours is still shown in an hour of its own.
  const slot = a.slot ? slotOfBooking(a.day, a.slot, schedule) : null;
  const time = [slot?.label, a.exact_time && `at ${formatTime(a.exact_time)}`].filter(Boolean).join(' ');
  return [formatDay(a.day), time, a.seat && `seat ${a.seat}`].filter(Boolean).join(', ');
}
export const callbackText = (c: { due_date: ISODate; due_time?: HHMM | null; note?: string | null }) =>
  [`${formatDay(c.due_date)}${c.due_time ? ` ${formatTime(c.due_time)}` : ''}`, c.note?.trim()].filter(Boolean).join(', ');
/** A stored moment as his own day and time. */
export const when = (at: string | null) => (at ? `${toISODate(parseTimestamp(at))} ${clockOf(parseTimestamp(at))}` : null);

export const showLead = (l: Lead) => ({
  person_id: l.id,
  name: l.name,
  phone: l.phone,
  address: l.address,
  doNotCall: yes(l.do_not_call),
  doNotContact: yes(l.do_not_contact),
  hidden: l.archived_at ? true : undefined,
});
export const showFullLead = (l: Lead) => ({
  ...showLead(l),
  possible: yes(l.possible),
  sponsor: l.sponsor_text,
  lookFor: l.spot_it,
  notes: l.notes,
  leadType: l.lead_type,
  source: l.source,
  lastMet: when(l.last_met_at),
  checkInNotBefore: l.checkin_later_until,
});
export const showBooking = (a: Appointment, name?: string, schedule?: Schedule) => ({
  appointment_id: a.id,
  person_id: a.lead_id,
  name,
  day: a.day,
  slot: a.slot ? slotOfBooking(a.day, a.slot, schedule).label : 'no seat',
  seat: a.seat,
  exactTime: a.exact_time,
  kind: a.kind,
  status: a.status,
  minutes: a.length_min,
  address: a.address,
  notes: a.notes,
});
export const showCallback = (c: Callback, name?: string) => ({ person_id: c.lead_id, name, day: c.due_date, time: c.due_time, status: c.status, note: c.note });
export const showVisit = (v: Visit) => ({ at: when(v.at), outcome: v.label ?? v.outcome, met: Boolean(v.met), notes: v.notes, next: v.next_step });
export const showSale = (s: Sale, name?: string) => ({
  at: when(s.at),
  person_id: s.lead_id,
  name,
  kind: s.kind,
  accidentalDeath: s.adp || undefined,
  discountCards: s.dc || undefined,
  willKits: s.wk || undefined,
  referrals: s.refs || undefined,
  bb: s.bb,
  virtual: yes(s.virtual),
});
export const showDoor = (d: Door) => ({
  door_id: d.id,
  place_id: d.place_id,
  address: d.address,
  building: d.building,
  number: d.unit,
  name: d.name,
  phone: d.phone,
  result: d.status,
  tryAgain: yes(d.try_again),
  comeBackDay: d.come_back_date,
  lastKnock: when(d.last_knock_at),
  notes: d.notes,
  person_id: d.lead_id,
});
