/**
 * Where a widget, the live card or a Control Center button opens Fieldbook.
 * A link (fieldbook://…) can only ever open a screen, because any website could
 * use one too. The things that do something (start the route, copy a message)
 * come only from Fieldbook's own buttons, as actions.
 */
import { toISODate } from '@fieldbook/core/dates';
import type { DayPlan } from '@fieldbook/core/day-plan';
import type { AppData } from '../data';
import type { PhoneTab } from '../sections';

export type OpenTo =
  | { to: 'tab'; tab: PhoneTab }
  | { to: 'calls'; show: 'new' | 'virtual' }
  | { to: 'year' }
  /** One stop on the day's list. */
  | { to: 'stop'; id: string }
  /** The call screen for a virtual. */
  | { to: 'call'; id: string }
  /** Directions to a stop, or to the next one. */
  | { to: 'directions'; id: string | null }
  /** The next door to knock. */
  | { to: 'door' }
  /** How the visit he is in went. */
  | { to: 'closed' }
  | { to: 'more'; page: string }
  | { to: 'start-knocking' }
  | { to: 'start-route' }
  | { to: 'copy-last' };

const PAGES = new Set(['widgets', 'groupme']);

/** Null for anything that isn't one of ours. */
export function parseOpen(url: string): OpenTo | null {
  const m = /^fieldbook:\/\/([a-z]+)(?:\/([\w-]{1,64}))?\/?$/i.exec(url.trim());
  if (!m) return null;
  const [, where, id] = m;
  switch (where!.toLowerCase()) {
    case 'field':
      return { to: 'tab', tab: 'field' };
    case 'calls':
      return id === 'new' || id === 'virtual' ? { to: 'calls', show: id } : { to: 'tab', tab: 'calls' };
    case 'knock':
      return id === 'next' ? { to: 'door' } : { to: 'tab', tab: 'knock' };
    case 'leads':
      return id === 'year' ? { to: 'year' } : { to: 'tab', tab: 'leads' };
    case 'stop':
      return id ? { to: 'stop', id } : { to: 'tab', tab: 'field' };
    case 'call':
      return id ? { to: 'call', id } : { to: 'calls', show: 'virtual' };
    case 'directions':
      return { to: 'directions', id: id ?? null };
    case 'closed':
      return { to: 'closed' };
    case 'more':
      return id && PAGES.has(id) ? { to: 'more', page: id } : { to: 'tab', tab: 'more' };
    default:
      return null;
  }
}

/** The buttons that do something: Control Center, the Action button, and Start route on the widget. */
export function parseAction(name: string): OpenTo | null {
  switch (name) {
    case 'knock':
      return { to: 'start-knocking' };
    case 'new-call':
      return { to: 'calls', show: 'new' };
    case 'start-route':
      return { to: 'start-route' };
    case 'copy-last':
      return { to: 'copy-last' };
    default:
      return null;
  }
}

/** Hands over what was tapped, once. */
export interface OpenSource {
  take(): OpenTo | null;
  subscribe(l: () => void): () => void;
}

export interface OpenBox extends OpenSource {
  put(to: OpenTo | null): void;
}
/** Keeps the last tap until the app is ready for it: opening from nothing, or waiting at the PIN. */
export function openBox(): OpenBox {
  let waiting: OpenTo | null = null;
  const listeners = new Set<() => void>();
  return {
    put(to) {
      if (!to) return;
      waiting = to;
      for (const l of listeners) l();
    },
    take() {
      const to = waiting;
      waiting = null;
      return to;
    },
    subscribe(l) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}

/** The visit "Closed" is about: the one he is in, else the last one today he never marked. */
export const visitToClose = (plan: DayPlan): string | null => plan.current?.id ?? plan.stops.filter((s) => s.state === 'unmarked').at(-1)?.id ?? null;

const COPIED = 'fieldbook.lastCopied';
/** The last message he copied for the group, whatever it was about. */
export function rememberCopied(text: string, at = Date.now()): void {
  try {
    localStorage.setItem(COPIED, JSON.stringify({ text, at }));
  } catch {
    /* not kept: the last sale still has its own */
  }
}
function copiedLast(): { text: string; at: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(COPIED) ?? 'null') as { text?: unknown; at?: unknown } | null;
    return v && typeof v.text === 'string' && typeof v.at === 'number' ? { text: v.text, at: v.at } : null;
  } catch {
    return null;
  }
}

/** The newest message for the group: the last one he copied, or a sale written since. Null when there is none. */
export function lastMessage(data: Pick<AppData, 'sales'>, copied = copiedLast()): string | null {
  let best: { text: string; at: number } | null = copied;
  for (const s of data.sales) {
    const text = s.message?.trim();
    const at = new Date(s.updated_at.includes('T') ? s.updated_at : s.updated_at.replace(' ', 'T')).getTime();
    if (text && at > (best?.at ?? 0)) best = { text, at };
  }
  return best?.text ?? null;
}

/** The day a stop's page opens on: a form carried over from before is on today's list. */
export function dayOfStop(data: Pick<AppData, 'appointments'>, id: string, now: Date): string {
  const a = data.appointments.find((x) => x.id === id);
  const today = toISODate(now);
  if (!a) return today;
  return a.day < today && a.status === 'booked' && (a.kind === 'cod' || a.kind === 'opai') ? today : a.day;
}
