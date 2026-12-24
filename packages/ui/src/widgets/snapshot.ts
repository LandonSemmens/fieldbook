/**
 * Everything the iPhone's widgets show, in one small object. The app writes it
 * to a folder it shares with the widgets, and the widgets only read it, so it
 * holds today and the next three days: a widget can roll to the next stop, and
 * to tomorrow, without the app being open.
 *
 * Adding something later: add a new field and leave the old ones alone. An
 * older widget skips what it doesn't know. The Swift side of this is
 * ios/App/Shared/LiveSnapshot.swift.
 *
 * Moments are milliseconds since 1970.
 */
import { callableCallbacks, callbackList } from '@fieldbook/core/callbacks';
import { checkinList } from '@fieldbook/core/checkin';
import { addDays, atTime, fromMinutes, type HHMM, type ISODate, toISODate, toMinutes } from '@fieldbook/core/dates';
import type { DayPlan, PlannedStop } from '@fieldbook/core/day-plan';
import { askAbout } from '@fieldbook/core/facts';
import { formsToSign } from '@fieldbook/core/forms';
import { knockStats } from '@fieldbook/core/knock';
import type { AppointmentKind } from '@fieldbook/core/schema';
import { settingsOf } from '@fieldbook/core/settings';
import { dayStats } from '@fieldbook/core/stats';
import { dayTotals, weekTotals } from '@fieldbook/core/totals';
import { startsAt, upcomingVirtuals } from '@fieldbook/core/virtual';
import type { AppData } from '../data';
import { fieldView } from '../field';
import { dayPlan } from '../field/keep';

export const SNAPSHOT_VERSION = 1;
/** Today and the next three, so a Friday reaches Monday. */
export const DAYS_AHEAD = 3;
const MAX_STOPS = 30;
const MAX_TEXT = 90;

/** 'gap' is open time with doors to try, not a booking. */
export type StopKind = AppointmentKind | 'gap';
export type StopNow = PlannedStop['state'];

export interface WidgetStop {
  /** The booking's id: what the widget opens. */
  id: string;
  kind: StopKind;
  state: StopNow;
  name: string;
  /** "908 Magnolia Ct", without the town. */
  place: string;
  startsAt: number | null;
  endsAt: number | null;
  /** False: he only knows the hour, so the time is about right. */
  timed: boolean;
  leaveAt: number | null;
  driveMin: number | null;
  /** What to ask about, newest first. */
  ask: string[];
  sponsor: string;
  lookFor: string;
}

export interface WidgetCallback {
  name: string;
  at: number | null;
  overdue: boolean;
}

export interface WidgetDay {
  /** Midnight to midnight. */
  start: number;
  end: number;
  stops: WidgetStop[];
  callbacks: { count: number; overdue: number; rows: WidgetCallback[] };
  checkins: { count: number; names: string[] };
}

export interface WidgetVirtual {
  id: string;
  name: string;
  startsAt: number;
  endsAt: number;
  minutes: number;
  /** False for someone marked Do not call. */
  canCall: boolean;
}

export interface WidgetForm {
  id: string;
  kind: 'cod' | 'opai';
  name: string;
  /** Midnight of its day. */
  day: number;
  at: number | null;
}

export interface WidgetSnapshot {
  v: number;
  savedAt: number;
  /** Names, places and details were left out before this was written. */
  private: boolean;
  days: WidgetDay[];
  virtuals: WidgetVirtual[];
  forms: { count: number; rows: WidgetForm[] };
  /** What he has done so far today. Only right on that day. */
  today: { doors: number; doorsTalked: number; doorsBooked: number; dials: number; talked: number; booked: number; adp: number; dc: number; wk: number; refs: number; bb: number };
  week: {
    days: { day: number; met: number; closed: number; bb: number }[];
    met: number;
    closed: number;
    bb: number;
    closedLastWeek: number;
    visitsAhead: number;
    virtualsAhead: number;
  };
}

const ms = (day: ISODate, t: HHMM) => atTime(day, t).getTime();
const midnight = (day: ISODate) => ms(day, '00:00');
const cut = (s: string | null | undefined) => {
  const text = (s ?? '').trim().replace(/\s+/g, ' ');
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1).trimEnd()}…` : text;
};
/** "908 Magnolia Ct, Mobile, AL" -> "908 Magnolia Ct" */
export const shortPlace = (address: string | null | undefined): string => cut((address ?? '').split(',')[0]);
/** "908 Magnolia Ct" -> "Magnolia Ct" */
export const streetOnly = (place: string): string => place.replace(/^\d+[a-z]?(-\d+)?\s+(?=\S)/i, '');

/**
 * When it starts: its exact time, else about when he gets there. That second one
 * slides along with the clock while he sits still, so it moves in 5-minute steps
 * and doesn't redraw every widget twice a minute.
 */
export const startTime = (s: Pick<PlannedStop, 'time' | 'arrival' | 'window'>): HHMM | null =>
  s.time ?? (s.arrival ? fromMinutes(Math.min(1435, Math.max(Math.ceil(toMinutes(s.arrival) / 5) * 5, s.window ? toMinutes(s.window.start) : 0))) : (s.window?.start ?? null));

/**
 * When he has to leave to be there then. Already late, it is when he should
 * have left, not "now". Null when nothing says how far it is.
 */
export function leaveTime(s: Pick<PlannedStop, 'time' | 'arrival' | 'window' | 'legMin' | 'lateMin'>): HHMM | null {
  const start = startTime(s);
  if (!start || !s.arrival || s.legMin === null) return null;
  const there = s.time && s.lateMin === 0 ? Math.min(toMinutes(s.arrival), toMinutes(s.time)) : toMinutes(start);
  return fromMinutes(Math.max(0, there - s.legMin));
}

export function stopOf(data: AppData, s: PlannedStop, day: ISODate): WidgetStop {
  const a = s.appointment;
  const time = startTime(s);
  const begins = time ? ms(day, time) : null;
  const leave = a.kind === 'virtual' || s.state !== 'ahead' ? null : leaveTime(s);
  const over = s.state !== 'ahead' && s.state !== 'now';
  return {
    id: s.id,
    kind: a.kind,
    state: s.state,
    name: cut(s.lead?.name) || 'Unknown',
    place: a.kind === 'virtual' ? '' : shortPlace(a.address ?? s.lead?.address),
    startsAt: begins,
    endsAt: begins === null ? null : begins + a.length_min * 60_000,
    timed: s.time !== null,
    leaveAt: leave ? ms(day, leave) : null,
    driveMin: a.kind === 'virtual' || s.state !== 'ahead' ? null : s.legMin,
    ask: over || !s.lead ? [] : askAbout(data.facts, s.lead.id).slice(0, 2).map((f) => cut(f.text)),
    sponsor: over ? '' : cut(s.lead?.sponsor_text),
    lookFor: over ? '' : cut(s.lead?.spot_it),
  };
}

/** The list for one day, gaps with doors to try included, the way Field shows it. */
function stopsOf(data: AppData, now: Date, day: ISODate, plan: DayPlan): WidgetStop[] {
  const byId = new Map(plan.stops.map((s) => [s.id, s]));
  const out = fieldView(data, now, day, plan).rows.flatMap((row): WidgetStop[] => {
    const s = byId.get(row.id);
    if (s) return [stopOf(data, s, day)];
    const before = byId.get(row.id.replace(/^gap-/, ''));
    if (!before?.arrival) return [];
    const leave = toMinutes(before.arrival) - (before.legMin ?? 0);
    // Open time begins now, so it slides too: 5-minute steps, like startTime.
    const from = Math.min(leave, Math.ceil((leave - before.waitMin) / 5) * 5);
    return [{ id: row.id, kind: 'gap', state: 'ahead', name: row.name, place: row.sub.replace(/^.* near /, ''), startsAt: ms(day, fromMinutes(from)), endsAt: ms(day, fromMinutes(leave)), timed: true, leaveAt: null, driveMin: null, ask: [], sponsor: '', lookFor: '' }];
  });
  // Forms still to sign follow him to the next day. Only today's plan knows that by itself.
  if (!plan.isToday)
    for (const f of formsToSign(data.appointments)) {
      const lead = data.leads.find((l) => l.id === f.lead_id);
      if (f.day < day) out.push({ id: f.id, kind: f.kind, state: 'ahead', name: cut(lead?.name) || 'Unknown', place: shortPlace(f.address ?? lead?.address), startsAt: null, endsAt: null, timed: false, leaveAt: null, driveMin: null, ask: [], sponsor: '', lookFor: '' });
    }
  return out.slice(0, MAX_STOPS);
}

export function snapshotOf(data: AppData, now: Date, opts: { private: boolean; today?: DayPlan }): WidgetSnapshot {
  const today = toISODate(now);
  const leads = new Map(data.leads.map((l) => [l.id, l]));
  const nameOf = (leadId: string) => cut(leads.get(leadId)?.name) || 'Unknown';
  const early = settingsOf(data.settings).reminders.checkinDays;
  const callable = callableCallbacks(data.callbacks, leads);

  const days = Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => addDays(today, i)).map((day): WidgetDay => {
    const plan = day === today && opts.today ? opts.today : dayPlan(data, now, day);
    // Counted as of the start of the day, so "overdue" is what he hasn't called by then.
    const { due } = callbackList(callable, atTime(day, '00:00'));
    // Small widgets have room for two: the next one, and one he already missed.
    const late = due.find((c) => c.state === 'overdue');
    const rest = due.filter((c) => c !== late);
    const inOrder = late ? [...rest.slice(0, 1), late, ...rest.slice(1)] : rest;
    const year = checkinList(data.leads, day, early).due;
    return {
      start: midnight(day),
      end: midnight(addDays(day, 1)),
      stops: stopsOf(data, now, day, plan),
      callbacks: {
        count: due.length,
        overdue: due.filter((c) => c.state === 'overdue').length,
        rows: inOrder.slice(0, 6).map(({ callback: c, state }) => ({ name: nameOf(c.lead_id), at: state !== 'overdue' && c.due_time ? ms(day, c.due_time) : null, overdue: state === 'overdue' })),
      },
      checkins: { count: year.length, names: year.slice(0, 3).map((c) => cut(c.lead.name)) },
    };
  });
  const forms = formsToSign(data.appointments);
  const doors = knockStats(data.doors, today);
  const calls = dayStats(data.call_attempts, today);
  const signed = dayTotals(data.sales, data.visits, today);
  const week = weekTotals(data.sales, data.visits, today);
  const nowTime = now.getTime();
  const ahead = data.appointments.filter((a) => a.status === 'booked' && (a.day > today || (a.day === today && (startsAt(a)?.getTime() ?? Infinity) > nowTime)));

  const snapshot: WidgetSnapshot = {
    v: SNAPSHOT_VERSION,
    savedAt: nowTime,
    private: false,
    days,
    virtuals: upcomingVirtuals(data.appointments, now)
      .slice(0, 6)
      .map((a) => {
        const begins = startsAt(a)!.getTime();
        const lead = leads.get(a.lead_id);
        return { id: a.id, name: nameOf(a.lead_id), startsAt: begins, endsAt: begins + a.length_min * 60_000, minutes: a.length_min, canCall: Boolean(lead?.phone) && !lead?.do_not_call && !lead?.do_not_contact };
      }),
    forms: {
      count: forms.length,
      rows: forms.slice(0, 3).map((f) => ({ id: f.id, kind: f.kind as 'cod' | 'opai', name: nameOf(f.lead_id), day: midnight(f.day), at: f.exact_time ? ms(f.day, f.exact_time) : null })),
    },
    today: { doors: doors.doors, doorsTalked: doors.talked, doorsBooked: doors.booked, dials: calls.dials, talked: calls.talked, booked: calls.booked, adp: signed.adp, dc: signed.dc, wk: signed.wk, refs: signed.refs, bb: signed.bb },
    week: {
      days: week.days.map((d) => ({ day: midnight(d.day), met: d.totals.met, closed: d.totals.closed, bb: d.totals.bb })),
      met: week.total.met,
      closed: week.total.closed,
      bb: week.total.bb,
      closedLastWeek: weekTotals(data.sales, data.visits, addDays(today, -7)).total.closed,
      visitsAhead: ahead.filter((a) => a.kind === 'visit').length,
      virtualsAhead: ahead.filter((a) => a.kind === 'virtual').length,
    },
  };
  return opts.private ? withoutClients(snapshot) : snapshot;
}

/** Times, kinds and counts only. The iPhone does this again by itself when a PIN is on. */
export function withoutClients(s: WidgetSnapshot): WidgetSnapshot {
  return {
    ...s,
    private: true,
    days: s.days.map((d) => ({
      ...d,
      stops: d.stops.map((x) => ({ ...x, name: '', place: '', ask: [], sponsor: '', lookFor: '' })),
      callbacks: { ...d.callbacks, rows: d.callbacks.rows.map((r) => ({ ...r, name: '' })) },
      checkins: { ...d.checkins, names: [] },
    })),
    virtuals: s.virtuals.map((v) => ({ ...v, name: '' })),
    forms: { ...s.forms, rows: s.forms.rows.map((f) => ({ ...f, name: '' })) },
  };
}
