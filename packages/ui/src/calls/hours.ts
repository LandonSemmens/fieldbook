/** Changing the hours on the sheet: the setting, and everyone whose exact time now belongs in another slot. */
import { applyChanges } from '@fieldbook/core/apply';
import { fitToHours } from '@fieldbook/core/appointments';
import { type ChangeSet, noExisting } from '@fieldbook/core/booking';
import { type ISODate, toISODate } from '@fieldbook/core/dates';
import { saveGroup, type Settings } from '@fieldbook/core/settings';
import type { Schedule } from '@fieldbook/core/slots';
import { type AppData, makeCtx } from '../data';

/** The schedule as if this day had no hours of its own. */
export function withoutDay(s: Schedule, day: ISODate): Schedule {
  if (!s.dayHours?.[day]) return s;
  const { [day]: _own, ...dayHours } = s.dayHours;
  return { ...s, dayHours };
}

/** Saves the schedule and settles the bookings ahead into it. `moved` is what Undo takes back. */
export function applySchedule(d: AppData, value: Settings['schedule'], now: Date): { data: AppData; moved: ChangeSet } {
  const next = { ...d, settings: saveGroup(d.settings, 'schedule', value, makeCtx(d, now)).rows };
  const moved = fitToHours({ ...noExisting(), appointments: d.appointments, routeStops: d.route_stops }, toISODate(now), makeCtx(next, now));
  return { data: applyChanges(next, moved), moved };
}
