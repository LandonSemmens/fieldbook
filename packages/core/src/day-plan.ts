/**
 * One day in the field, worked out from the records: what is done, where he
 * is, what is next, when to leave, and the order of the rest. Nothing here is
 * stored except what he decides (a stop held in place, Start route), so the
 * day plans itself again whenever a visit runs long or a stop is added.
 *
 * A booked time is never moved. When he can't make one, it says how late he
 * would be; moving it is his to do (Reschedule, or the person's page).
 */
import { addRouteStop, type ChangeSet, type Ctx, emptyChanges, isForm, RuleError, stamp } from './booking';
import { addDays, clockOf, fromMinutes, type HHMM, type ISODate, parseTimestamp, toISODate, toMinutes } from './dates';
import { type LatLng, type LegFn, planRoute, type RouteInput } from './route';
import { legsFrom, type Roads, roadsOf } from './roads';
import type { Appointment, Lead, RouteDay, RouteStop, Visit } from './schema';
import { type Schedule, slotOfBooking } from './slots';

/** Less slack than this before a stop is tight. */
export const TIGHT_MINUTES = 10;
/** A visit still without an outcome this long after it should have ended is over: he forgot to tap. */
const FORGOTTEN_MINUTES = 60;

export type StopState =
  | 'done'
  | 'no_show'
  /** A form he tried today and couldn't get signed. It comes back tomorrow. */
  | 'tried'
  /** Its time is over and he never said how it went. */
  | 'unmarked'
  /** Its time has come: he is there, or late getting there. */
  | 'now'
  | 'ahead';

export interface PlannedStop {
  id: string;
  appointment: Appointment;
  lead: Lead | null;
  at: LatLng | null;
  state: StopState;
  /** 1 is the first stop he drives to. Null for a virtual. The number on the map's pin. */
  number: number | null;
  /** Its place in the whole list, 1 first. What "hold in place" holds. */
  place: number;
  held: boolean;
  /** The exact time, or null when only the slot is known, or no time at all. */
  time: HHMM | null;
  window: { start: HHMM; end: HHMM } | null;
  /** When he gets there by this plan. Null for anything not ahead of him. */
  arrival: HHMM | null;
  legMin: number | null;
  legKm: number | null;
  waitMin: number;
  lateMin: number;
  /** A form left over from this day. */
  from: ISODate | null;
}

export interface DayPlan {
  day: ISODate;
  isToday: boolean;
  /** Where the day starts, from his settings. */
  start: LatLng | null;
  stops: PlannedStop[];
  left: number;
  done: number;
  driveMin: number;
  driveKm: number;
  /** True unless every drive is a real road time. */
  rough: boolean;
  /** The stop he is at. It stays this one until he marks it, says he is with someone else, or drives on. */
  current: PlannedStop | null;
  /** Who today is about now: who he is with or driving to, else the next one. */
  here: PlannedStop | null;
  /** More than one person it could be right now (two at the same time, or one ran into the next). Empty when there is no question. */
  couldBe: PlannedStop[];
  /** Minutes the current visit has run past its length. */
  overMin: number;
  /** The next stop he drives to, and when to leave for it. */
  next: PlannedStop | null;
  leaveBy: { time: HHMM; inMin: number } | null;
  started: boolean;
  /** Stops with an address that isn't on the map yet. */
  unplaced: PlannedStop[];
  roads: Roads | null;
}

export interface DayRows {
  appointments: readonly Appointment[];
  leads: readonly Lead[];
  visits: readonly Visit[];
  route_days: readonly RouteDay[];
  route_stops: readonly RouteStop[];
}

/** Where a booking is: its own spot if it has one, else the person's, as long as it is at the person's address. */
export function placeOf(a: Pick<Appointment, 'kind' | 'address' | 'lat' | 'lng'>, lead: Pick<Lead, 'address' | 'lat' | 'lng'> | null | undefined): LatLng | null {
  if (a.kind === 'virtual') return null;
  if (a.lat !== null && a.lng !== null) return { lat: a.lat, lng: a.lng };
  if (!lead || lead.lat === null || lead.lng === null) return null;
  return atHome(a, lead) ? { lat: lead.lat, lng: lead.lng } : null;
}
const plain = (s: string | null) => (s ?? '').trim().toLowerCase().replace(/[.,]/g, '').replace(/\s+/g, ' ');
export const atHome = (a: Pick<Appointment, 'address'>, lead: Pick<Lead, 'address'>): boolean => !a.address?.trim() || plain(a.address) === plain(lead.address);

const isOn = (a: Pick<Appointment, 'status'>) => a.status !== 'cancelled' && a.status !== 'rescheduled';
export const targetOf = (a: Pick<Appointment, 'exact_time' | 'slot'>): HHMM | null => a.exact_time ?? a.slot ?? null;

/** Everything on a day. A form left unsigned on an earlier day is on today's list too, until it is signed. */
export function onDay(appointments: readonly Appointment[], day: ISODate, today: ISODate): Appointment[] {
  return appointments.filter((a) => isOn(a) && (a.day === day || (day === today && a.day < today && isForm(a.kind) && a.status === 'booked')));
}

export interface DayOptions {
  start?: LatLng | null;
  extraMinutes?: number;
  schedule?: Schedule;
  /** Where the phone says he is. Left out: the last stop he finished, or where the day starts. */
  here?: LatLng | null;
}

export function planDay(rows: DayRows, now: Date, day: ISODate, opts: DayOptions = {}): DayPlan {
  const today = toISODate(now);
  const isToday = day === today;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const leads = new Map(rows.leads.map((l) => [l.id, l]));
  const routeDay = rows.route_days.find((r) => r.day === day) ?? null;
  const roads = roadsOf(routeDay);
  const start = opts.start ?? null;
  const holds = new Map<string, number>();
  for (const s of rows.route_stops) if (s.locked && s.appointment_id && s.route_day_id === routeDay?.id && s.status === 'planned') holds.set(s.appointment_id, s.ord);
  const seenAt = new Map<string, Visit>();
  for (const v of rows.visits) if (v.appointment_id && toISODate(parseTimestamp(v.at)) === day) seenAt.set(v.appointment_id, v);

  const base = onDay(rows.appointments, day, today).map((a): PlannedStop => {
    const lead = leads.get(a.lead_id) ?? null;
    const carried = a.day !== day;
    const slot = !carried && a.slot && !a.exact_time ? slotOfBooking(a.day, a.slot, opts.schedule) : null;
    const settled = a.status === 'no_show' ? 'no_show' : a.status === 'done' ? 'done' : isForm(a.kind) && seenAt.has(a.id) ? 'tried' : null;
    return {
      id: a.id,
      appointment: a,
      lead,
      at: placeOf(a, lead),
      state: settled ?? (day < today && !isForm(a.kind) ? 'unmarked' : 'ahead'),
      number: null,
      place: 0,
      held: holds.has(a.id),
      time: carried ? null : a.exact_time,
      window: slot ? { start: slot.start, end: slot.end } : null,
      arrival: null,
      legMin: null,
      legKm: null,
      waitMin: 0,
      lateMin: 0,
      from: carried ? a.day : null,
    };
  });

  const clock = (s: PlannedStop) => {
    const v = seenAt.get(s.id);
    return s.time ?? s.window?.start ?? (v ? clockOf(parseTimestamp(v.at)) : '23:59');
  };
  const byTime = (a: PlannedStop, b: PlannedStop) => clock(a).localeCompare(clock(b));
  const past = base.filter((s) => s.state !== 'ahead').sort(byTime);
  let ahead = base.filter((s) => s.state === 'ahead');

  // Who he is with. What he said counts first (he drove there, tapped their name, or typed their numbers). Otherwise the
  // first one whose time has come. The clock alone never moves him on to the next person while this one could still be going.
  let current: PlannedStop | null = null;
  const beginsAt = (s: PlannedStop): number | null => (s.time ? toMinutes(s.time) : s.window ? toMinutes(s.window.end) : null);
  const opensAt = (s: PlannedStop): number | null => (s.time ? toMinutes(s.time) : s.window ? toMinutes(s.window.start) : null);
  const over = (s: PlannedStop) => nowMin > beginsAt(s)! + s.appointment.length_min + FORGOTTEN_MINUTES;
  const said = isToday && routeDay?.heading_id ? (ahead.find((s) => s.id === routeDay.heading_id) ?? null) : null;
  if (isToday) {
    const begun = ahead.filter((s) => (beginsAt(s) ?? Infinity) <= nowMin).sort((a, b) => beginsAt(a)! - beginsAt(b)!);
    current = said ? (begun.includes(said) ? said : null) : (begun.find((s) => !over(s)) ?? null);
    const from = said ?? current;
    const fromAt = from ? beginsAt(from) : null;
    // Before the one he is with: it is over, and he never said how it went. After it: they are still waiting on him.
    for (const s of begun) if (s !== current && (over(s) || (from !== null && (fromAt === null || beginsAt(s)! < fromAt)))) s.state = 'unmarked';
    if (current) current.state = 'now';
    past.push(...begun.filter((s) => s.state === 'unmarked'));
    past.sort(byTime);
    ahead = ahead.filter((s) => s.state === 'ahead');
  }

  const overMin = current ? Math.max(0, nowMin - beginsAt(current)! - current.appointment.length_min) : 0;
  const lastDone = [...past].filter((s) => s.at && s.state !== 'unmarked').sort((a, b) => (seenAt.get(a.id)?.at ?? '').localeCompare(seenAt.get(b.id)?.at ?? '')).at(-1);
  const from = opts.here ?? (isToday ? (current?.at ?? lastDone?.at ?? start) : start);
  const ready = !isToday ? null : fromMinutes(Math.min(Math.max(nowMin, current ? beginsAt(current)! + current.appointment.length_min : 0), 24 * 60 - 1));

  const before = past.length + (current ? 1 : 0);
  const heading = said?.id ?? null;
  const headed = ahead.some((s) => s.id === heading);
  const legs: LegFn | undefined = legsFrom(roads);
  const route = planRoute({
    start: from,
    startTime: ready,
    extraMinutes: opts.extraMinutes,
    legs,
    stops: ahead.map((s): RouteInput => ({
      id: s.id,
      at: s.at,
      fixedTime: s.time,
      windowStart: s.window?.start,
      windowEnd: s.window?.end,
      lengthMin: s.appointment.length_min,
      noDriving: s.appointment.kind === 'virtual',
      // He is on his way there, so nothing goes in front of it.
      place: s.id === heading ? 1 : s.held ? Math.max(headed ? 2 : 1, holds.get(s.id)! - before) : null,
    })),
  });
  const byId = new Map(ahead.map((s) => [s.id, s]));
  const planned = route.stops.map((r) => Object.assign(byId.get(r.id)!, { arrival: r.arrival, legMin: r.legMin, legKm: r.legKm, waitMin: r.waitMin, lateMin: r.lateMin }));

  const stops = [...past, ...(current ? [current] : []), ...planned];
  let n = 0;
  stops.forEach((s, i) => {
    s.place = i + 1;
    if (s.appointment.kind !== 'virtual') s.number = ++n;
  });

  const next = planned.find((s) => s.appointment.kind !== 'virtual') ?? null;
  const here = isToday ? (current ?? (said?.state === 'ahead' ? said : next)) : null;
  // Someone else whose time is here too, or who is booked for the very same time.
  const open = here ? stops.filter((s) => (s.state === 'ahead' || s.state === 'now') && opensAt(s) !== null && (opensAt(s)! <= nowMin || opensAt(s) === opensAt(here))) : [];
  const couldBe = open.length > 1 && open.includes(here!) ? [...open].sort((a, b) => opensAt(a)! - opensAt(b)!) : [];
  const leave = isToday && next?.arrival && next.legMin !== null ? toMinutes(next.arrival) - next.legMin : null;
  const settledCount = past.filter((s) => s.state !== 'unmarked').length;
  return {
    day,
    isToday,
    start,
    stops,
    left: stops.length - settledCount,
    done: settledCount,
    driveMin: route.driveMin,
    driveKm: route.totalKm,
    rough: route.rough,
    current,
    here,
    couldBe,
    overMin,
    next,
    leaveBy: leave === null ? null : { time: fromMinutes(leave), inMin: leave - nowMin },
    started: Boolean(isToday && routeDay?.started_at),
    unplaced: stops.filter((s) => !s.at && s.appointment.kind !== 'virtual'),
    roads,
  };
}

/** Bookings from the last two weeks that he never said how they went. */
export function unmarkedBefore(appointments: readonly Appointment[], today: ISODate): Appointment[] {
  const since = addDays(today, -14);
  return appointments.filter((a) => a.status === 'booked' && a.day < today && a.day >= since && !isForm(a.kind)).sort((a, b) => b.day.localeCompare(a.day));
}

/** The points the road times are needed for: where he starts, then every stop on the map. */
export const pointsOf = (plan: Pick<DayPlan, 'start' | 'stops'>): LatLng[] => [plan.start, ...plan.stops.map((s) => s.at)].filter((p): p is LatLng => p !== null);

/** The drive as it goes from here: what the line on the map follows. */
export function wayAhead(plan: DayPlan): LatLng[] {
  const from = plan.current?.at ?? plan.stops.filter((s) => s.at && (s.state === 'done' || s.state === 'no_show' || s.state === 'tried')).at(-1)?.at ?? plan.start;
  const rest = plan.stops.filter((s) => s.state === 'ahead' && s.at).map((s) => s.at!);
  return from ? [from, ...rest] : rest;
}

// ---------------------------------------------------------------- what he decides

interface DayRowsNow {
  routeDays: readonly (Pick<RouteDay, 'id' | 'day'> & Partial<Pick<RouteDay, 'started_at'>>)[];
  routeStops: readonly (Pick<RouteStop, 'id' | 'route_day_id' | 'ord'> & Partial<Pick<RouteStop, 'appointment_id' | 'status'>>)[];
}

/** The day's row, made now if there isn't one. */
function routeDayFor(day: ISODate, existing: DayRowsNow, ctx: Ctx, changes: ChangeSet, patch: Partial<RouteDay>): string {
  const found = existing.routeDays.find((r) => r.day === day);
  if (found) {
    if (Object.keys(patch).length) changes.update.route_days.push({ id: found.id, patch: { ...patch, updated_at: ctx.now.toISOString() } });
    return found.id;
  }
  const id = ctx.newId();
  changes.insert.route_days.push({ id, ...stamp(ctx), day, planner: 'rough', ...patch });
  return id;
}

/** Holds a stop at a place in the list (1 is first), or lets it go again (null). */
export function holdStop(a: Appointment, day: ISODate, place: number | null, existing: DayRowsNow, ctx: Ctx): ChangeSet {
  if (a.status !== 'booked') throw new RuleError('Only a stop that is still ahead can be held in place.');
  if (place !== null && (!Number.isInteger(place) || place < 1)) throw new RuleError('Pick a place in the list.');
  const changes = emptyChanges();
  const iso = ctx.now.toISOString();
  const dayId = routeDayFor(day, existing, ctx, changes, {});
  const stop = existing.routeStops.find((s) => s.appointment_id === a.id && s.route_day_id === dayId && s.status !== 'skipped' && s.status !== 'done');
  const patch = place === null ? { locked: 0 } : { locked: 1, ord: place };
  if (stop) changes.update.route_stops.push({ id: stop.id, patch: { ...patch, updated_at: iso } });
  else if (place !== null) {
    addRouteStop({ leadId: a.lead_id, appointmentId: a.id, day, arrival: a.exact_time }, { ...existing, appointments: [], callbacks: [] }, ctx, changes);
    Object.assign(changes.insert.route_stops[0]!, patch);
  }
  return changes;
}

/** Start route, and later "on my way" to the next one. */
export function headTo(day: ISODate, appointmentId: string | null, existing: DayRowsNow, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  const started = existing.routeDays.find((r) => r.day === day)?.started_at;
  routeDayFor(day, existing, ctx, changes, { heading_id: appointmentId, ...(started ? {} : { started_at: ctx.now.toISOString() }) });
  return changes;
}

/** "I'm with them": today stays on this person until they are marked, he picks someone else, or he drives on. */
export function withStop(day: ISODate, appointmentId: string, existing: DayRowsNow, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  routeDayFor(day, existing, ctx, changes, { heading_id: appointmentId });
  return changes;
}

/** Keeps the real driving times with the day. */
export function keepRoads(day: ISODate, roads: Roads, existing: DayRowsNow, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  routeDayFor(day, existing, ctx, changes, { plan: JSON.stringify(roads), planner: 'ors', planned_at: ctx.now.toISOString() });
  return changes;
}
