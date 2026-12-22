/** What the Field tab shows: the one list for the day, worked out from the day's appointments. */
import { formatTime, fromMinutes, type HHMM, type ISODate, toISODate, toMinutes } from '@fieldbook/core/dates';
import { type TryAgain, tryAgainList, tryAgainNear } from '@fieldbook/core/knock';
import { roughRoute, type RouteInput } from '@fieldbook/core/route';
import { settingsOf } from '@fieldbook/core/settings';
import type { Appointment, AppointmentKind, Lead } from '@fieldbook/core/schema';
import type { ChipTone } from './components/Chip';
import type { IconName } from './components/icons';
import type { AppData } from './data';

export interface DayListRow {
  id: string;
  /** Whose page opens when the name is tapped. Empty for a gap to knock. */
  leadId: string | null;
  time: string;
  name: string;
  sub: string;
  kind: string;
  icon: IconName;
  /** What to look for, like "blue Mazda". */
  hint: string | null;
  state: string;
  tone: ChipTone;
}

export interface FieldView {
  left: number;
  done: number;
  driveMin: number;
  leaveBy: { time: string; inMin: number; name: string; driveMin: number } | null;
  rows: DayListRow[];
}

/** A gap worth knocking in. */
const GAP_MINUTES = 20;
/** Less slack than this before a stop reads "Tight". */
const TIGHT_MINUTES = 10;

const KIND: Record<AppointmentKind, { label: string; icon: IconName }> = {
  visit: { label: 'Visit', icon: 'car' },
  virtual: { label: 'Virtual', icon: 'video' },
  cod: { label: 'COD form to sign', icon: 'sign' },
  opai: { label: 'OPAI', icon: 'sign' },
};

/** '16:00' -> '4:00'. The list runs in order, so am and pm would only be noise. */
export const clockShort = (t: HHMM) => `${((Number(t.slice(0, 2)) + 11) % 12) + 1}${t.slice(2)}`;

const timeOf = (a: Appointment): HHMM => a.exact_time ?? a.slot ?? '12:00';
const streetOf = (t: TryAgain) => (t.address ?? '').replace(/^\d+\w*\s+/, '');

/** Days that have something on them, with how many, soonest first. Today is always in the list. */
export function fieldDays(data: AppData, today: ISODate): { day: ISODate; count: number }[] {
  const counts = new Map<ISODate, number>([[today, 0]]);
  for (const a of data.appointments) {
    if (a.status === 'cancelled' || a.status === 'rescheduled') continue;
    counts.set(a.day, (counts.get(a.day) ?? 0) + 1);
  }
  return [...counts].map(([day, count]) => ({ day, count })).sort((a, b) => a.day.localeCompare(b.day));
}

/** The one list for a day. Today by default; any other day shows what is on it, without the things that only mean something right now ("Leave by"). */
export function fieldView(data: AppData, now: Date, onDay?: ISODate): FieldView {
  const realToday = toISODate(now);
  const today = onDay ?? realToday;
  const isToday = today === realToday;
  const leads = new Map<string, Lead>(data.leads.map((l) => [l.id, l]));
  const todays = data.appointments
    .filter((a) => a.day === today && a.status !== 'cancelled' && a.status !== 'rescheduled')
    .sort((a, b) => timeOf(a).localeCompare(timeOf(b)));

  const { driving } = settingsOf(data.settings);
  const route = roughRoute({
    start: driving.startLat !== null && driving.startLng !== null ? { lat: driving.startLat, lng: driving.startLng } : null,
    extraMinutes: driving.extraMinutes,
    stops: todays.map((a): RouteInput => {
      const lead = leads.get(a.lead_id);
      const at = lead && lead.lat !== null && lead.lng !== null ? { lat: lead.lat, lng: lead.lng } : null;
      return { id: a.id, at, fixedTime: timeOf(a), lengthMin: a.length_min, noDriving: a.kind === 'virtual' };
    }),
  });
  const legs = new Map(route.stops.map((s) => [s.id, s]));
  const tryAgain = tryAgainList(data);

  const rows: DayListRow[] = [];
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let leaveBy: FieldView['leaveBy'] = null;
  let driveMin = 0;
  let done = 0;

  todays.forEach((a, i) => {
    const lead = leads.get(a.lead_id);
    const leg = legs.get(a.id);
    const isDone = a.status === 'done' || a.status === 'no_show';
    const drive = leg?.legMin ?? 0;
    const start = toMinutes(timeOf(a));
    if (isDone) done++;
    else driveMin += drive;

    // Time open before this stop, with doors near it to try.
    if (!isDone && a.kind !== 'virtual' && leg && i > 0 && leg.waitMin >= GAP_MINUTES && lead?.lat != null && lead.lng != null) {
      const near = tryAgainNear(tryAgain, { lat: lead.lat, lng: lead.lng });
      if (near.length)
        rows.push({
          id: `gap-${a.id}`,
          leadId: null,
          time: clockShort(fromMinutes(start - drive - leg.waitMin)),
          name: near.length === 1 ? '1 door to try' : `${near.length} doors to try`,
          sub: `${leg.waitMin} min open near ${streetOf(near[0]!)}`,
          kind: 'Knock',
          icon: 'knock',
          hint: null,
          state: 'Gap',
          tone: 'time',
        });
    }

    if (isToday && !leaveBy && !isDone && a.kind !== 'virtual' && drive && start > nowMin) {
      const leave = start - drive;
      leaveBy = { time: formatTime(fromMinutes(leave)), inMin: leave - nowMin, name: lead?.name ?? '', driveMin: drive };
    }

    let state = 'On time';
    let tone: ChipTone = 'spot';
    if (a.status === 'no_show') [state, tone] = ['No show', 'note'];
    else if (isDone) state = 'Done';
    else if (a.kind === 'virtual') [state, tone] = ['Call', 'time'];
    else if (leg?.late) [state, tone] = ['Late', 'late'];
    else if (leg && leg.legMin !== null && leg.waitMin < TIGHT_MINUTES) [state, tone] = ['Tight', 'check'];

    rows.push({
      id: a.id,
      leadId: lead?.id ?? null,
      time: clockShort(timeOf(a)),
      name: lead?.name ?? 'Unknown',
      sub: a.kind === 'virtual' ? `Phone presentation, ${a.length_min} min` : (a.address ?? 'No address yet'),
      kind: KIND[a.kind].label,
      icon: KIND[a.kind].icon,
      hint: isDone ? null : (lead?.spot_it ?? null),
      state,
      tone,
    });
  });

  return { left: todays.length - done, done, driveMin, leaveBy, rows };
}
