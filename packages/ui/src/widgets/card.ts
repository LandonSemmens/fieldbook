/**
 * The live card on the Lock Screen and in the Dynamic Island: which of the
 * three it is right now, and what it says. Worked out from the records, so it
 * starts, changes and ends by itself whenever the app is open. One at a time.
 */
import { atTime, fromMinutes, parseTimestamp, toISODate, toMinutes } from '@fieldbook/core/dates';
import type { DayPlan } from '@fieldbook/core/day-plan';
import { askAbout } from '@fieldbook/core/facts';
import { knockStats } from '@fieldbook/core/knock';
import { startsAt, upcomingVirtuals } from '@fieldbook/core/virtual';
import type { AppData } from '../data';
import { leaveTime, shortPlace, startTime, streetOnly } from './snapshot';

export type CardKind = 'route' | 'knock' | 'virtual';

interface Base {
  /** The same outing keeps the same one. If he swipes the card away, it stays away until this changes. */
  session: string;
  /** When what it says stops being true by itself, so iPhone redraws it then. */
  staleAt: number;
}
export interface RouteCard extends Base {
  kind: 'route';
  stopId: string;
  name: string;
  place: string;
  /** Without the house number: what the Lock Screen shows when names are hidden. */
  street: string;
  startsAt: number;
  leaveAt: number | null;
  driveMin: number | null;
  stopsAfter: number;
}
export interface KnockCard extends Base {
  kind: 'knock';
  street: string;
  doors: number;
  talked: number;
  booked: number;
  /** The next stop, if there is one today. */
  stopId: string | null;
  nextAt: number | null;
  leaveAt: number | null;
}
export interface VirtualCard extends Base {
  kind: 'virtual';
  stopId: string;
  name: string;
  ask: string;
  startsAt: number;
  endsAt: number;
  minutes: number;
  canCall: boolean;
}
export type LiveCard = RouteCard | KnockCard | VirtualCard;

export interface CardChoices {
  /** The live card and the island together: iPhone has one switch for the two. */
  on: boolean;
  route: boolean;
  knocking: boolean;
  virtual: boolean;
}

/** What he tapped, which the records don't show. Moments, or null. */
export interface CardSigns {
  /** Start knocking, before the first door. */
  knockFrom: number | null;
  /** Start route or Directions: he is driving, so the knocking is over. */
  droveAt: number | null;
}
export const NO_SIGNS: CardSigns = { knockFrom: null, droveAt: null };

const MIN = 60_000;
/** This long without a door and he has stopped knocking. */
export const KNOCK_IDLE = 40 * MIN;
/** "Counts down once you open the app that hour." */
export const VIRTUAL_HOUR = 60 * MIN;
/** This close, a virtual goes in front of the knocking. */
const VIRTUAL_SOON = 15 * MIN;

export function cardFor(data: AppData, now: Date, plan: DayPlan, choices: CardChoices, signs: CardSigns = NO_SIGNS): LiveCard | null {
  if (!choices.on || !plan.isToday) return null;
  const t = now.getTime();
  const route = choices.route ? routeCard(plan, t) : null;
  const knock = choices.knocking ? knockCard(data, now, plan, signs) : null;
  const virtual = choices.virtual ? virtualCard(data, now) : null;
  if (virtual && virtual.startsAt - t <= VIRTUAL_SOON) return virtual;
  if (knock) return knock;
  if (route && !(virtual && virtual.startsAt < route.startsAt)) return route;
  return virtual;
}

const drivenAfter = (plan: DayPlan) => {
  const { next } = plan;
  return next ? plan.stops.filter((s) => s.state === 'ahead' && s.id !== next.id && s.place > next.place).length : 0;
};

function nextOf(plan: DayPlan): { id: string; startsAt: number; leaveAt: number | null } | null {
  const s = plan.next;
  const time = s && startTime(s);
  if (!s || !time) return null;
  const leave = leaveTime(s);
  return { id: s.id, startsAt: atTime(plan.day, time).getTime(), leaveAt: leave ? atTime(plan.day, leave).getTime() : null };
}

function routeCard(plan: DayPlan, t: number): RouteCard | null {
  const next = nextOf(plan);
  if (!plan.started || !next || !plan.next) return null;
  const place = shortPlace(plan.next.appointment.address ?? plan.next.lead?.address);
  return {
    kind: 'route',
    session: `route-${plan.day}`,
    staleAt: [next.leaveAt, next.startsAt].find((at) => at !== null && at > t) ?? next.startsAt,
    stopId: next.id,
    name: plan.next.lead?.name ?? 'Next stop',
    place,
    street: streetOnly(place),
    startsAt: next.startsAt,
    leaveAt: next.leaveAt,
    driveMin: plan.next.legMin,
    stopsAfter: drivenAfter(plan),
  };
}

function knockCard(data: AppData, now: Date, plan: DayPlan, signs: CardSigns): KnockCard | null {
  const t = now.getTime();
  const since = signs.droveAt ?? 0;
  const knocks = data.doors
    .flatMap((d) => (d.last_knock_at && toISODate(parseTimestamp(d.last_knock_at)) === plan.day ? [{ d, at: parseTimestamp(d.last_knock_at).getTime() }] : []))
    .filter((k) => k.at > since && k.at <= t + MIN)
    .sort((a, b) => b.at - a.at);
  const tapped = signs.knockFrom !== null && signs.knockFrom > since ? signs.knockFrom : null;
  const last = Math.max(knocks[0]?.at ?? 0, tapped ?? 0);
  if (!last || t - last > KNOCK_IDLE) return null;
  // The first door of this stretch names it, so a swiped-away card comes back only for a new stretch.
  let first = last;
  for (const k of knocks) if (first - k.at <= KNOCK_IDLE) first = Math.min(first, k.at);
  const door = knocks[0]?.d;
  const street = door ? (data.places.find((p) => p.id === door.place_id)?.name ?? streetOnly(shortPlace(door.address))) : '';
  const next = nextOf(plan);
  const stats = knockStats(data.doors, plan.day);
  const day = plan.day;
  return {
    kind: 'knock',
    session: `knock-${day}-${fromMinutes(toMinutes(clock(first)))}`,
    staleAt: next?.leaveAt && next.leaveAt > t ? next.leaveAt : last + KNOCK_IDLE,
    street,
    doors: stats.doors,
    talked: stats.talked,
    booked: stats.booked,
    stopId: next?.id ?? null,
    nextAt: next?.startsAt ?? null,
    leaveAt: next?.leaveAt ?? null,
  };
}
const clock = (at: number) => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function virtualCard(data: AppData, now: Date): VirtualCard | null {
  const t = now.getTime();
  const a = upcomingVirtuals(data.appointments, now)[0];
  const begins = a ? startsAt(a)!.getTime() : 0;
  if (!a || begins - t > VIRTUAL_HOUR) return null;
  const lead = data.leads.find((l) => l.id === a.lead_id);
  const ends = begins + a.length_min * MIN;
  return {
    kind: 'virtual',
    session: `virtual-${a.id}`,
    staleAt: begins > t ? begins : ends,
    stopId: a.id,
    name: lead?.name ?? 'Virtual',
    ask: askAbout(data.facts, a.lead_id)[0]?.text ?? '',
    startsAt: begins,
    endsAt: ends,
    minutes: a.length_min,
    canCall: Boolean(lead?.phone) && !lead?.do_not_call && !lead?.do_not_contact,
  };
}
