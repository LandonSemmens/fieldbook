/** Turns a tap on a widget, the live card or a Control Center button into the right screen. */
import { parseTimestamp, toISODate } from '@fieldbook/core/dates';
import { headTo, withStop } from '@fieldbook/core/day-plan';
import { goTo } from '@fieldbook/core/directions';
import { type Door, type Place } from '@fieldbook/core/schema';
import { nextOpenDoor, type PlaceHit } from '@fieldbook/core/knock';
import { settingsOf } from '@fieldbook/core/settings';
import { useContext, useEffect, useRef } from 'react';
import { type AppData, makeCtx } from '../data';
import { dayPlan, existingOf } from '../field/keep';
import { FieldContext } from '../field/services';
import { GroupMeContext } from '../groupme';
import type { LiveData } from '../live';
import { useLock } from '../lock';
import type { PhoneTab } from '../sections';
import type { SheetBridge } from '../sheet/bridge';
import { dayOfStop, lastMessage, type OpenSource, type OpenTo, rememberCopied, visitToClose } from './open';
import { droveOff, startedKnocking } from './signs';

/** Where the phone app begins after a tap. The tab, and what to open on it. */
export interface Begin {
  tab: PhoneTab;
  stop?: { id: string; day: string };
  calls?: { show: 'new' | 'virtual' } | { present: string } | { lead: string };
  door?: PlaceHit | null;
  year?: boolean;
  page?: string;
  /** A line over the tab bar that says what just happened. */
  said?: string;
}

/** The door after the last one he knocked today: the next house up the street, or the next open apartment. */
export function nextDoor(data: { doors: readonly Door[]; places: readonly Place[] }, now: Date): PlaceHit | null {
  const today = toISODate(now);
  const last = data.doors
    .filter((d) => d.last_knock_at && toISODate(parseTimestamp(d.last_knock_at)) === today)
    .sort((a, b) => b.last_knock_at!.localeCompare(a.last_knock_at!))[0];
  const place = data.places.find((p) => p.id === last?.place_id && !p.archived_at);
  if (!last || !place) return null;
  if (place.kind === 'complex') {
    const next = nextOpenDoor(data.doors.filter((d) => d.place_id === place.id && d.building === last.building), last.id);
    return next && { id: next.id, kind: 'apartment', placeId: place.id, doorId: next.id, unit: next.unit, title: next.address, sub: '', status: next.status };
  }
  const unit = parseInt(last.unit, 10);
  if (!unit) return null;
  return { id: `${place.id}:${unit + 2}`, kind: 'house', placeId: place.id, doorId: null, unit: String(unit + 2), title: `${unit + 2} ${place.name}`, sub: '', status: null };
}

interface Tools {
  data: AppData;
  now: Date;
  live: Pick<LiveData, 'apply'>;
  source: OpenSource | null;
  bridge: SheetBridge;
  onBegin: (b: Begin) => void;
}

/** Takes the tap once the app is open and past the PIN. Nothing happens behind the PIN screen, and no map opens in front of it. */
export function useOpens(tools: Tools): void {
  const { locked } = useLock();
  const field = useContext(FieldContext);
  const groupMe = useContext(GroupMeContext);
  const latest = useRef({ ...tools, field, groupMe });
  latest.current = { ...tools, field, groupMe };
  const { source } = tools;

  useEffect(() => {
    if (!source || locked) return;
    const look = () => {
      const to = source.take();
      if (to) go(to);
    };
    const go = (to: OpenTo) => {
      const { data, now, live, bridge, onBegin, field: services, groupMe: group } = latest.current;
      const plan = () => dayPlan(data, now, toISODate(now));
      switch (to.to) {
        case 'tab':
          return onBegin({ tab: to.tab });
        case 'calls':
          return onBegin({ tab: 'calls', calls: { show: to.show } });
        case 'year':
          return onBegin({ tab: 'leads', year: true });
        case 'more':
          return onBegin({ tab: 'more', page: to.page });
        case 'stop':
          return onBegin({ tab: 'field', stop: { id: to.id, day: dayOfStop(data, to.id, now) } });
        case 'door':
          return onBegin({ tab: 'knock', door: nextDoor(data, now) });
        case 'start-knocking':
          startedKnocking();
          return onBegin({ tab: 'knock', door: nextDoor(data, now) });
        case 'closed': {
          const id = visitToClose(plan());
          return onBegin(id ? { tab: 'field', stop: { id, day: toISODate(now) } } : { tab: 'more', page: 'groupme', said: 'You aren’t in a visit right now, so here is the message by itself.' });
        }
        case 'call': {
          const lead = data.leads.find((l) => l.id === data.appointments.find((a) => a.id === to.id)?.lead_id);
          if (!lead) return onBegin({ tab: 'calls', calls: { show: 'virtual' } });
          if (lead.do_not_call || lead.do_not_contact) return onBegin({ tab: 'calls', calls: { show: 'virtual' }, said: `${lead.name} is marked Do not call.` });
          onBegin({ tab: 'calls', calls: { present: lead.id } });
          // iPhone asks before it dials.
          if (lead.phone) services.live?.openOut(`tel:${lead.phone.replace(/[^\d+]/g, '')}`);
          return;
        }
        case 'start-route':
        case 'directions': {
          const today = plan();
          const stop = (to.to === 'directions' && today.stops.find((s) => s.id === to.id)) || today.next;
          if (!stop) return onBegin({ tab: 'field', said: 'Nothing is left to drive to today.' });
          if (to.to === 'start-route' || stop.state === 'ahead') live.apply((to.to === 'start-route' || today.started ? headTo : withStop)(today.day, stop.id, existingOf(data), makeCtx(data, now)));
          droveOff();
          onBegin({ tab: 'field' });
          if (to.to === 'start-route') return;
          const href = goTo(settingsOf(data.settings).driving.mapApp, { address: stop.appointment.address ?? stop.lead?.address ?? null, at: stop.at });
          if (href) services.live?.openOut(href);
          return;
        }
        case 'copy-last': {
          const text = lastMessage(data);
          if (!text) return onBegin({ tab: 'more', page: 'groupme', said: 'No message to copy yet.' });
          void bridge
            .copyText(text)
            .then(() => (rememberCopied(text), group?.open()))
            .then(
              (opened) => onBegin({ tab: 'more', page: 'groupme', said: opened === 'missing' ? 'Copied your last message. GroupMe didn’t open, so open it yourself and paste.' : 'Copied your last message. Paste it and send it yourself.' }),
              () => onBegin({ tab: 'more', page: 'groupme', said: 'Couldn’t copy. Copy it from here instead.' }),
            );
          return;
        }
      }
    };
    look();
    return source.subscribe(look);
  }, [source, locked]);
}
