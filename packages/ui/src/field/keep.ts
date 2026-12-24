/**
 * Keeps a day ready by itself: finds the stops that aren't on the map yet, and
 * gets real driving times once they are. Both are quiet. When there is no
 * signal nothing is lost: the list and the rough plan are already there.
 */
import { applyChanges } from '@fieldbook/core/apply';
import { fromMinutes, type ISODate, toISODate, toMinutes } from '@fieldbook/core/dates';
import { type DayPlan, keepRoads, placeOf, planDay, pointsOf, wayAhead } from '@fieldbook/core/day-plan';
import { areaFrom, placeStop } from '@fieldbook/core/geocode';
import { askLine, askTimes, needsRoads, orderKey, readLine, readTimes, roadsOf, uniquePoints } from '@fieldbook/core/roads';
import type { LatLng } from '@fieldbook/core/route';
import { saveGroup, settingsOf } from '@fieldbook/core/settings';
import { useContext, useEffect, useMemo } from 'react';
import { type AppData, makeCtx, scheduleOfData } from '../data';
import type { LiveData } from '../live';
import { askRoads, FieldContext, isLooking, lookUp, type NextStopCard, useFieldNews } from './services';

export const existingOf = (d: AppData) => ({ appointments: d.appointments, callbacks: d.callbacks, routeDays: d.route_days, routeStops: d.route_stops });

export function dayPlan(data: AppData, now: Date, day: ISODate): DayPlan {
  const { driving } = settingsOf(data.settings);
  return planDay(data, now, day, {
    start: driving.startLat !== null && driving.startLng !== null ? { lat: driving.startLat, lng: driving.startLng } : null,
    extraMinutes: driving.extraMinutes,
    schedule: scheduleOfData(data),
  });
}

export function useDayPlan(data: AppData, now: Date, day: ISODate): DayPlan {
  return useMemo(() => dayPlan(data, now, day), [data, now, day]);
}

const middle = (ns: number[]) => [...ns].sort((a, b) => a - b)[Math.floor(ns.length / 2)]!;
/** About where his people are, to tell his Oak Street from everyone else's. */
export function middleOf(data: Pick<AppData, 'leads' | 'places'>): LatLng | null {
  const known = [...data.leads, ...data.places].filter((r) => r.lat !== null && r.lng !== null);
  return known.length ? { lat: middle(known.map((r) => r.lat!)), lng: middle(known.map((r) => r.lng!)) } : null;
}
export const areaOf = (data: AppData) => areaFrom(settingsOf(data.settings).driving, middleOf(data));

/** Waits for the last pin before asking for the whole day's times at once. */
const SETTLE_MS = 1200;

export function useKeepDay(plan: DayPlan, data: AppData, live: Pick<LiveData, 'update' | 'now'>): void {
  const { find, roads } = useContext(FieldContext);
  const news = useFieldNews();

  useEffect(() => {
    if (!find) return;
    const area = areaOf(data);
    for (const s of plan.unplaced) {
      const address = s.appointment.address ?? s.lead?.address;
      if (!address || !s.lead) continue;
      void lookUp(address, area, find).then((look) => {
        if (look?.state !== 'sure') return;
        // On the rows as they are by now: he may have put the pin himself.
        live.update((d) => {
          const a = d.appointments.find((x) => x.id === s.id);
          const lead = d.leads.find((l) => l.id === a?.lead_id);
          return !a || !lead || placeOf(a, lead) ? d : applyChanges(d, placeStop(a, lead, look.at, 'census', makeCtx(d, live.now())));
        });
      });
    }
    const { startAddress, startLat } = settingsOf(data.settings).driving;
    if (startAddress && startLat === null)
      void lookUp(startAddress, area, find).then((look) => {
        if (look?.state !== 'sure') return;
        live.update((d) => {
          const { driving } = settingsOf(d.settings);
          if (driving.startLat !== null || driving.startAddress !== startAddress) return d;
          return { ...d, settings: saveGroup(d.settings, 'driving', { ...driving, startLat: look.at.lat, startLng: look.at.lng }, makeCtx(d, live.now())).rows };
        });
      });
  }, [plan, data, live, find, news]);

  const points = pointsOf(plan);
  const wanted = roads && needsRoads(plan.roads, points) ? orderKey(uniquePoints(points)) : null;
  useEffect(() => {
    if (!wanted || !roads || isLooking()) return;
    const t = setTimeout(async () => {
      const unique = uniquePoints(points);
      const got = await askRoads(wanted, async () => readTimes(unique, await roads(askTimes(points))));
      if (!got) return;
      live.update((d) => applyChanges(d, keepRoads(plan.day, got, existingOf(d), makeCtx(d, live.now()))));
    }, SETTLE_MS);
    return () => clearTimeout(t);
    // `news` and the clock bring it back after a miss.
  }, [wanted, news, roads, live, plan]);
}

/** The road drawn on the map. Only asked for while the map is open. */
export function useDrawnRoad(plan: DayPlan, live: Pick<LiveData, 'update' | 'now'>): void {
  const { roads } = useContext(FieldContext);
  const way = wayAhead(plan);
  const wanted = roads && plan.roads && !plan.rough && way.length > 1 && plan.roads.lineOf !== orderKey(way) ? orderKey(way) : null;
  useEffect(() => {
    if (!wanted || !roads) return;
    const t = setTimeout(async () => {
      const line = await askRoads(`line ${wanted}`, async () => readLine(await roads(askLine(way))));
      if (!line) return;
      live.update((d) => {
        const kept = roadsOf(d.route_days.find((r) => r.day === plan.day));
        return kept ? applyChanges(d, keepRoads(plan.day, { ...kept, line, lineOf: wanted }, existingOf(d), makeCtx(d, live.now()))) : d;
      });
    }, 300);
    return () => clearTimeout(t);
  }, [wanted, roads, live, plan.day]);
}

/** What the widget and the live card show. */
export function nextCard(plan: DayPlan): NextStopCard | null {
  const s = plan.next;
  if (!s || !plan.isToday || !s.arrival) return null;
  const at = (hhmm: string) => new Date(`${plan.day}T${hhmm}:00`).getTime();
  const drive = s.legMin ?? 0;
  return {
    name: s.lead?.name ?? 'Next stop',
    street: s.appointment.address ?? s.lead?.address ?? '',
    startsAt: at(s.time ?? s.arrival),
    leaveAt: at(plan.leaveBy?.time ?? fromMinutes(Math.max(0, toMinutes(s.arrival) - drive))),
    driveMin: drive,
    stopsAfter: plan.stops.filter((x) => (x.state === 'ahead' || x.state === 'now') && x.id !== s.id && x.place > s.place).length,
  };
}

/** Runs wherever he is in the app, so the widget is right without opening Field. */
export function FieldKeeper({ data, now, live }: { data: AppData; now: Date; live: Pick<LiveData, 'update' | 'now'> }) {
  const plan = useDayPlan(data, now, toISODate(now));
  useKeepDay(plan, data, live);
  const { live: card } = useContext(FieldContext);
  const text = JSON.stringify(nextCard(plan));
  useEffect(() => card?.next(JSON.parse(text) as NextStopCard | null), [card, text]);
  return null;
}
