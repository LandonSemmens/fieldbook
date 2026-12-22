/**
 * What the screens read. For now the shells pass the made-up seed; later
 * phases pass rows from the local PowerSync database (same shapes).
 */
import type { ChangeSet, Ctx, Patch } from '@fieldbook/core/booking';
import { callableCallbacks, callbackList, type DueState } from '@fieldbook/core/callbacks';
import { checkinList } from '@fieldbook/core/checkin';
import { dayShort, formatDay, formatTime, type ISODate, parseISODate, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import { askAbout } from '@fieldbook/core/facts';
import { isClient } from '@fieldbook/core/forms';
import type { Appointment, CallAttempt, Callback, Door, Fact, Lead, MessageTemplate, Place, Sale, Script, ScriptStep, Visit } from '@fieldbook/core/schema';
import { dayStats } from '@fieldbook/core/stats';
import { startsAt, upcomingVirtuals, virtualReminders } from '@fieldbook/core/virtual';
import type { ChipTone } from './components/Chip';
import type { Stat } from './components/StatsBar';

export interface AppData {
  ownerId: string;
  leads: readonly Lead[];
  callbacks: readonly Callback[];
  appointments: readonly Appointment[];
  call_attempts: readonly CallAttempt[];
  visits: readonly Visit[];
  sales: readonly Sale[];
  facts: readonly Fact[];
  places: readonly Place[];
  doors: readonly Door[];
  message_templates: readonly MessageTemplate[];
  /** Call scripts and their steps. Edited on the Scripts page, followed during a call. */
  scripts: readonly Script[];
  script_steps: readonly ScriptStep[];
  /** The two days on the booking board. */
  boardDays: readonly ISODate[];
}

/** What the rules need to write a change: who, when, and new ids. */
export const makeCtx = (data: AppData, now: Date): Ctx => ({ ownerId: data.ownerId, now, newId: () => crypto.randomUUID() });

const patched = <T extends { id: string }>(rows: readonly T[], patches: readonly Patch<T>[]): readonly T[] => {
  if (!patches.length) return rows;
  const byId = new Map(patches.map((p) => [p.id, p.patch]));
  return rows.map((r) => (byId.has(r.id) ? { ...r, ...byId.get(r.id) } : r));
};
/** Fields a rule left out are empty, the way the database would store them. */
const filled = <T>(blank: Record<string, null | number>, rows: readonly object[]): T[] => rows.map((r) => ({ ...blank, ...r }) as T);

const NO_POINT = { lat: null, lng: null };
const LEAD_BLANK = { ...NO_POINT, phone: null, address: null, geo_source: null, possible: 0, sponsor_lead_id: null, sponsor_text: null, spot_it: null, notes: null, do_not_contact: 0, do_not_call: 0, last_met_at: null, checkin_later_until: null, archived_at: null };
const APPT_BLANK = { rescheduled_from: null, source_doc_id: null, notes: null, address: null };
const CALLBACK_BLANK = { due_time: null, note: null, closed_at: null, appointment_id: null };
const ATTEMPT_BLANK = { notes: null, script_id: null, callreview_call_id: null, duration_s: null };
const PLACE_BLANK = { ...NO_POINT, address: null, buildings: null, archived_at: null };
const DOOR_BLANK = { ...NO_POINT, building: null, name: null, phone: null, come_back_date: null, last_knock_at: null, notes: null, lead_id: null };

/**
 * Applies a rule's change set to the made-up data, in memory. Gone when the
 * app closes. The database layer replaces this when sync is set up.
 */
export function applyChanges(data: AppData, c: ChangeSet): AppData {
  return {
    ...data,
    leads: [...patched(data.leads, c.update.leads), ...filled<Lead>(LEAD_BLANK, c.insert.leads)],
    callbacks: [...patched(data.callbacks, c.update.callbacks), ...filled<Callback>(CALLBACK_BLANK, c.insert.callbacks)],
    appointments: [...patched(data.appointments, c.update.appointments), ...filled<Appointment>(APPT_BLANK, c.insert.appointments)],
    places: c.insert.places.length ? [...data.places, ...filled<Place>(PLACE_BLANK, c.insert.places)] : data.places,
    doors: [...patched(data.doors, c.update.doors), ...filled<Door>(DOOR_BLANK, c.insert.doors)],
    call_attempts: c.insert.call_attempts.length ? [...data.call_attempts, ...filled<CallAttempt>(ATTEMPT_BLANK, c.insert.call_attempts)] : data.call_attempts,
  };
}

/**
 * Takes a change set back out (Undo). `before` is the data as it stood just
 * before the change was applied: rows the change added are removed, rows it
 * patched get their old values back. Anything else that changed since stays.
 */
export function revertChanges(data: AppData, c: ChangeSet, before: AppData): AppData {
  const drop = <T extends { id: string }>(rows: readonly T[], added: readonly { id: string }[]): readonly T[] => {
    if (!added.length) return rows;
    const gone = new Set(added.map((r) => r.id));
    return rows.filter((r) => !gone.has(r.id));
  };
  const restore = <T extends { id: string }>(rows: readonly T[], patches: readonly Patch<T>[], was: readonly T[]): readonly T[] => {
    if (!patches.length) return rows;
    const old = new Map(was.map((r) => [r.id, r]));
    const keys = new Map(patches.map((p) => [p.id, Object.keys(p.patch) as (keyof T)[]]));
    return rows.map((r) => {
      const ks = keys.get(r.id);
      const o = old.get(r.id);
      if (!ks || !o) return r;
      const back = { ...r };
      for (const k of ks) back[k] = o[k];
      return back;
    });
  };
  return {
    ...data,
    leads: restore(drop(data.leads, c.insert.leads), c.update.leads, before.leads),
    callbacks: restore(drop(data.callbacks, c.insert.callbacks), c.update.callbacks, before.callbacks),
    appointments: restore(drop(data.appointments, c.insert.appointments), c.update.appointments, before.appointments),
    call_attempts: drop(data.call_attempts, c.insert.call_attempts),
    doors: restore(drop(data.doors, c.insert.doors), c.update.doors, before.doors),
    places: drop(data.places, c.insert.places),
  };
}

// ---------------------------------------------------------------- Calls

export interface CallRow {
  /** The callback's id. */
  id: string;
  leadId: string;
  dueDate: ISODate;
  dueTime: string | null;
  doNotCall: boolean;
  name: string;
  when: string;
  sub: string;
  state: DueState | 'later';
}

export interface VirtualCard {
  id: string;
  leadId: string;
  name: string;
  phone: string | null;
  doNotCall: boolean;
  time: string;
  /** "in 41 min", "now", or the day. */
  soon: string;
  chips: string[];
  possible: boolean;
  ask: string | null;
  reminds: string | null;
}

export interface CallsView {
  today: ISODate;
  stats: Stat[];
  due: CallRow[];
  later: CallRow[];
  /** After this week. */
  beyond: CallRow[];
  nextVirtual: VirtualCard | null;
  virtuals: { id: string; leadId: string; name: string; sub: string; when: string }[];
  virtualCount: number;
  leadsById: Map<string, Lead>;
}

function subLine(lead: Lead | undefined, cb: Callback): string {
  const parts: string[] = [];
  if (lead?.do_not_call) parts.push('Do not call');
  if (cb.note) parts.push(cb.note);
  else if (lead?.sponsor_text) parts.push(`Ref. ${lead.sponsor_text}`);
  if (lead?.possible && !parts.some((p) => p.includes('Possible'))) parts.push('Possible');
  return parts.join(' · ');
}

function virtualCard(a: Appointment, lead: Lead | undefined, facts: readonly Fact[], now: Date): VirtualCard {
  const at = startsAt(a)!;
  const mins = Math.round((at.getTime() - now.getTime()) / 60_000);
  const today = a.day === toISODate(now);
  const reminders = virtualReminders(a, now).map((d) => formatTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`));
  return {
    id: a.id,
    leadId: a.lead_id,
    name: lead?.name ?? 'Unknown',
    phone: lead?.phone ?? null,
    doNotCall: Boolean(lead?.do_not_call),
    time: formatTime(a.exact_time ?? a.slot!),
    soon: !today ? formatDay(a.day) : mins <= 0 ? 'now' : mins < 60 ? `in ${mins} min` : 'today',
    chips: [...(lead?.sponsor_text ? [`Sponsor: ${lead.sponsor_text}`] : []), `${a.length_min} min`],
    possible: Boolean(lead?.possible),
    ask: lead ? askLine(facts, lead.id) : null,
    reminds: reminders.length ? `Reminds you at ${reminders.join(' and ')}` : null,
  };
}

/** The "Ask about" line: the two newest facts, or nothing. */
export function askLine(facts: readonly Fact[], leadId: string): string | null {
  const top = askAbout(facts, leadId).slice(0, 2);
  return top.length ? top.map((f) => f.text).join('; ') : null;
}

export function callsView(data: AppData, now: Date): CallsView {
  const today = toISODate(now);
  const leadsById = new Map(data.leads.map((l) => [l.id, l]));
  // Someone marked Do not call has no callbacks on the list: the visit stays, the phone does not ring.
  const list = callbackList(callableCallbacks(data.callbacks, leadsById), now);
  const due = list.due.map(({ callback: cb, state }): CallRow => {
    const lead = leadsById.get(cb.lead_id);
    let when = cb.due_time ? formatTime(cb.due_time) : 'Today';
    if (state === 'overdue') when = 'Overdue';
    if (state === 'late') when = `Late ${when}`;
    const sub = state === 'overdue' ? `Was due ${dayShort(cb.due_date)}` : subLine(lead, cb);
    return { id: cb.id, leadId: cb.lead_id, dueDate: cb.due_date, dueTime: cb.due_time, doNotCall: false, name: lead?.name ?? 'Unknown', when, sub, state };
  });
  const laterRow = (cb: Callback): CallRow => {
    const lead = leadsById.get(cb.lead_id);
    return {
      id: cb.id,
      leadId: cb.lead_id,
      dueDate: cb.due_date,
      dueTime: cb.due_time,
      doNotCall: false,
      name: lead?.name ?? 'Unknown',
      when: cb.due_time ? `${dayShort(cb.due_date)} ${formatTime(cb.due_time)}` : dayShort(cb.due_date),
      sub: subLine(lead, cb),
      state: 'later',
    };
  };
  const later = list.later.map(laterRow);
  const beyond = list.beyond.map(laterRow);

  const upcoming = upcomingVirtuals(data.appointments, now);
  const [next, ...rest] = upcoming;
  const stats = dayStats(data.call_attempts, today);
  return {
    today,
    stats: [
      { label: 'Dials', value: stats.dials },
      { label: 'Talked', value: stats.talked },
      { label: 'Booked', value: stats.booked, good: true },
    ],
    due,
    later,
    beyond,
    nextVirtual: next ? virtualCard(next, leadsById.get(next.lead_id), data.facts, now) : null,
    virtuals: rest.map((a) => {
      const lead = leadsById.get(a.lead_id);
      return {
        id: a.id,
        leadId: a.lead_id,
        name: lead?.name ?? 'Unknown',
        sub: [lead?.do_not_call ? 'Do not call' : lead?.phone, `${a.length_min} min`].filter(Boolean).join(', '),
        when: `${a.day === today ? '' : `${dayShort(a.day)} `}${formatTime(a.exact_time ?? a.slot!)}`,
      };
    }),
    virtualCount: upcoming.length,
    leadsById,
  };
}

// ---------------------------------------------------------------- Leads

export interface LeadRow {
  id: string;
  name: string;
  phone: string | null;
  doNotCall: boolean;
  sub: string;
  state: string;
  tone: ChipTone;
  client: boolean;
}
export interface CheckinCard {
  id: string;
  name: string;
  phone: string | null;
  doNotCall: boolean;
  has: string;
  met: string;
  ask: string | null;
  isToday: boolean;
}
export interface LeadsView {
  all: LeadRow[];
  due: CheckinCard[];
  soon: { id: string; name: string; has: string; on: string }[];
}

const monthDay = (d: ISODate) => formatDay(d).split(', ')[1]!;

/** "1 adp, 1 will kit": what they have, from what he signed. */
function hasLine(leadId: string, sales: readonly Sale[]): string {
  const sum = (k: 'adp' | 'dc' | 'wk') => sales.reduce((n, s) => (s.lead_id === leadId ? n + s[k] : n), 0);
  const [adp, dc, wk] = [sum('adp'), sum('dc'), sum('wk')];
  const parts = [adp && `${adp} adp`, dc && `${dc} discount card${dc > 1 ? 's' : ''}`, wk && `${wk} will kit${wk > 1 ? 's' : ''}`];
  return parts.filter(Boolean).join(', ');
}

export function leadsView(data: AppData, now: Date): LeadsView {
  const today = toISODate(now);
  const { due, soon } = checkinList(data.leads, today);
  const booked = new Map<string, Appointment>();
  for (const a of data.appointments) {
    if (a.status !== 'booked') continue;
    const seen = booked.get(a.lead_id);
    if (!seen || a.day < seen.day) booked.set(a.lead_id, a);
  }
  const calling = new Set(data.callbacks.filter((c) => c.status === 'open').map((c) => c.lead_id));

  const all = data.leads
    .filter((l) => !l.archived_at)
    .map((l): LeadRow => {
      const client = isClient(l.id, data.sales);
      const appt = booked.get(l.id);
      let [state, tone]: [string, ChipTone] = ['Met', 'note'];
      if (l.do_not_contact) [state, tone] = ['Do not contact', 'late'];
      else if (client) [state, tone] = ['Client', 'spot'];
      else if (appt) [state, tone] = ['Booked', 'time'];
      else if (calling.has(l.id)) state = 'Callback';
      else if (!l.last_met_at) state = 'No show';
      const when = appt ? `${appt.day === today ? 'Today' : formatDay(appt.day)} ${appt.exact_time ? formatTime(appt.exact_time) : ''}`.trim() : null;
      const sub = appt?.kind === 'cod' ? 'COD form to sign' : appt?.kind === 'virtual' ? `Virtual, ${when}` : (l.address ?? '');
      return { id: l.id, name: l.name, phone: l.phone, doNotCall: Boolean(l.do_not_call), sub, state, tone, client };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    all,
    due: due.map(({ lead, date }) => {
      const met = toISODate(parseTimestamp(lead.last_met_at!));
      return {
        id: lead.id,
        name: lead.name,
        phone: lead.phone,
        doNotCall: Boolean(lead.do_not_call),
        has: hasLine(lead.id, data.sales),
        met: `${monthDay(met)}, ${parseISODate(met).getFullYear()}`,
        ask: askLine(data.facts, lead.id),
        isToday: date === today,
      };
    }),
    soon: soon.map(({ lead, date }) => ({ id: lead.id, name: lead.name, has: hasLine(lead.id, data.sales), on: monthDay(date) })),
  };
}
