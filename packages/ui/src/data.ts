/**
 * What the screens read: rows from this device's own database when signed in,
 * or the made-up seed when no account is set up (same shapes).
 */
import { canCall } from '@fieldbook/core/calls';
import { type Standing, type StandingRow, STANDINGS, standings } from '@fieldbook/core/standing';
import type { Tables } from '@fieldbook/core/apply';
import type { Ctx } from '@fieldbook/core/booking';
import { callableCallbacks, callbackList, type DueState } from '@fieldbook/core/callbacks';
import { checkinList } from '@fieldbook/core/checkin';
import { knockWeek } from '@fieldbook/core/knock';
import { dayShort, formatDay, formatTime, type ISODate, parseISODate, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import { askAbout } from '@fieldbook/core/facts';
import { isClient } from '@fieldbook/core/forms';
import { sentBy } from '@fieldbook/core/people';
import type { Appointment, Callback, Fact, Lead, MessageTemplate, Profile, Sale, Script, ScriptStep, Setting } from '@fieldbook/core/schema';
import { scheduleFor, settingsOf } from '@fieldbook/core/settings';
import { paceOf } from '@fieldbook/core/pace';
import { dayStats } from '@fieldbook/core/stats';
import { startsAt, upcomingVirtuals, virtualReminders } from '@fieldbook/core/virtual';
import type { ChipTone } from './components/Chip';
import type { Stat } from './components/StatsBar';

export interface AppData extends Tables {
  ownerId: string;
  /** Call scripts and their steps. Edited on the Scripts page, followed during a call. */
  scripts: readonly Script[];
  script_steps: readonly ScriptStep[];
  message_templates: readonly MessageTemplate[];
  /** His settings: one row. Read with settingsOf (settings.ts). */
  settings: readonly Setting[];
  /** This agent's own profile: one row, or none before they first sign in. */
  profiles: readonly Profile[];
  /** The two days on the booking board. */
  boardDays: readonly ISODate[];
}

/** The agent's name: it fills the scripts, the texts and the printed sheet. Empty until they give one. */
export const myName = (data: Pick<AppData, 'profiles'>): string => data.profiles[0]?.name ?? '';

/** What the rules need to write a change: who, when, and new ids. */
/** His days, slots and seats, from the settings in these rows. */
export const scheduleOfData = (data: Pick<AppData, 'settings'>) => scheduleFor(settingsOf(data.settings));

export const makeCtx = (data: AppData, now: Date): Ctx => ({ ownerId: data.ownerId, now, newId: () => crypto.randomUUID(), schedule: scheduleOfData(data) });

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
  const set = settingsOf(data.settings);
  const pace = paceOf(data.call_attempts, data.sales, set.goals, now, set.schedule.days, knockWeek(data.doors, toISODate(now)).total.booked);
  return {
    today,
    // Which of the three he sees is his choice (Settings, Lists and stats).
    stats: [...([
      ['dials', { label: 'Dials', value: stats.dials }],
      ['talked', { label: 'Talked', value: stats.talked }],
      ['booked', { label: 'Booked', value: stats.booked, good: true }],
    ] as const).filter(([id]) => settingsOf(data.settings).lists.stats.includes(id)).map(([, s]) => s),
      // Only with a weekly goal on and enough calls to work it out from (pace.ts).
      ...(pace?.toGoToday ? [{ label: 'To go', value: pace.toGoToday }] : [])],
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
  /** For search, sorting and who sent them. */
  lead: Lead;
  sentBy: string | null;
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
  lead: Lead;
}
export interface PersonRow {
  id: string;
  name: string;
  phone: string | null;
  /** May he call them: a number, and no Do not call or Do not contact. */
  callable: boolean;
  doNotCall: boolean;
  why: string;
  where: string;
  sentBy: string | null;
  lead: Lead;
}
/** Everyone by where they stand (standing.ts), ready to draw. */
export function peopleView(data: AppData, now: Date): Record<Standing, PersonRow[]> {
  const byId = new Map(data.leads.map((l) => [l.id, l]));
  const groups = standings(data, now, settingsOf(data.settings).reminders.checkinDays);
  const row = ({ lead: l, why }: StandingRow): PersonRow => ({
    id: l.id,
    name: l.name,
    phone: l.phone,
    callable: Boolean(l.phone && canCall(l)),
    doNotCall: Boolean(l.do_not_call),
    why,
    where: l.address ?? '',
    sentBy: sentBy(l, byId)?.name ?? null,
    lead: l,
  });
  return Object.fromEntries(STANDINGS.map((g) => [g, groups[g].map(row)])) as Record<Standing, PersonRow[]>;
}

export interface LeadsView {
  all: LeadRow[];
  /** People he took off the list, A to Z. */
  hidden: LeadRow[];
  due: CheckinCard[];
  soon: { id: string; name: string; has: string; on: string; lead: Lead }[];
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
  const { due, soon } = checkinList(data.leads, today, settingsOf(data.settings).reminders.checkinDays);
  const booked = new Map<string, Appointment>();
  for (const a of data.appointments) {
    if (a.status !== 'booked') continue;
    const seen = booked.get(a.lead_id);
    if (!seen || a.day < seen.day) booked.set(a.lead_id, a);
  }
  const calling = new Set(data.callbacks.filter((c) => c.status === 'open').map((c) => c.lead_id));

  const byId = new Map(data.leads.map((l) => [l.id, l]));
  const row = (l: Lead): LeadRow => {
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
    return { id: l.id, name: l.name, phone: l.phone, doNotCall: Boolean(l.do_not_call), sub, state, tone, client, lead: l, sentBy: sentBy(l, byId)?.name ?? null };
  };
  const all = data.leads
    .filter((l) => !l.archived_at)
    .map(row)
    .sort((a, b) => a.name.localeCompare(b.name));
  const hidden = data.leads
    .filter((l) => l.archived_at)
    .map(row)
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    all,
    hidden,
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
        lead,
      };
    }),
    soon: soon.map(({ lead, date }) => ({ id: lead.id, name: lead.name, has: hasLine(lead.id, data.sales), on: monthDay(date), lead })),
  };
}
