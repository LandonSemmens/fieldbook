/**
 * The texts he sends his people, written and ready: a reminder the day before
 * a visit and the day of it, a thank you the night he closed them, and a
 * heads-up before the first payment comes out and on the day.
 *
 * Fieldbook never sends one by itself. He either opens it in his own Messages
 * app and presses send, or approves it, and a Shortcut on his own iPhone sends
 * what he approved from his own number (backend/supabase/functions/texts).
 *
 * Which texts exist is worked out from the bookings and the sales every time,
 * so a moved visit moves its text. Only what he did with one is kept (the
 * `texts` table).
 */
import { type ChangeSet, type Ctx, emptyChanges, isForm } from './booking';
import { fillText, smsLink } from './confirm';
import { addDays, atTime, formatDay, formatTime, type ISODate, isISODate, parseTimestamp, toISODate } from './dates';
import { type PlannedReminder, reminderId } from './reminders';
import type { Appointment, Lead, Sale, TextKind, TextRow, TextStyle } from './schema';
import type { ConfirmSettings } from './settings';

export const STYLE_NAMES: Record<TextStyle, string> = { reschedule: 'Reschedule', confirm: 'Confirm', remind: 'Just remind' };
/** Evening: the thank yous and tomorrow's visits. Morning: today's visits and the first drafts. */
export type TextTime = 'evening' | 'morning';
export const TIME_OF: Record<TextKind, TextTime> = { day_before: 'evening', thanks: 'evening', day_of: 'morning', draft_soon: 'morning', draft_day: 'morning' };

/**
 * sent: his phone said it went. handed: his phone took it and hasn't said yet. unsure: it never did.
 * opened: he opened it in Messages (Fieldbook can't see if he pressed send).
 */
export type TextState = 'ready' | 'approved' | 'handed' | 'unsure' | 'sent' | 'opened' | 'off';

export interface ReadyText {
  /** The same on every device, for the same text. */
  id: string;
  kind: TextKind;
  /** The day it goes out. */
  on: ISODate;
  leadId: string;
  aboutId: string;
  name: string;
  phone: string;
  /** "Tomorrow, 5 pm", "Closed today", "First draft Fri, Jan 8". */
  when: string;
  /** Reminders only. */
  style: TextStyle | null;
  body: string;
  link: string;
  stamp: string;
  expiresAt: Date;
  row: TextRow | null;
  state: TextState;
}
export interface SkippedText {
  kind: TextKind;
  on: ISODate;
  leadId: string;
  name: string;
  why: string;
}
export interface TextList {
  ready: ReadyText[];
  /** Nobody gets a text who shouldn't, and he can see who that was. */
  skipped: SkippedText[];
}

type ApptRow = Pick<Appointment, 'id' | 'lead_id' | 'kind' | 'status' | 'day' | 'slot' | 'exact_time' | 'address'>;
type SaleRow = Pick<Sale, 'id' | 'lead_id' | 'at' | 'kind' | 'virtual' | 'draft_on'>;
type LeadRow = Pick<Lead, 'id' | 'name' | 'phone' | 'address' | 'do_not_call' | 'do_not_contact' | 'archived_at'>;
export interface TextRows {
  appointments: readonly ApptRow[];
  sales: readonly SaleRow[];
  leads: readonly LeadRow[];
  texts: readonly TextRow[];
}

/** The phone took it this long ago and never said it went. */
const SURE_BY_MS = 10 * 60_000;

/** What a booking said when its text was made. The server compares the same words before it hands one out. */
export const visitStamp = (a: Pick<Appointment, 'day' | 'slot' | 'exact_time'>): string => `${a.day}|${a.slot ?? ''}|${a.exact_time ?? ''}`;

/** A lasting id from what the text is about, shaped like every other id (a UUID). */
export function textId(ownerId: string, kind: TextKind, aboutId: string, stamp: string): string {
  const text = `${ownerId}|${kind}|${aboutId}|${stamp}`;
  let hex = '';
  for (let seed = 0; seed < 4; seed++) {
    let h = 0x811c9dc5 ^ Math.imul(seed + 1, 0x9e3779b1);
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    hex += ((h ^ (h >>> 16)) >>> 0).toString(16).padStart(8, '0');
  }
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function textState(row: TextRow | null | undefined, now: Date): TextState {
  if (!row) return 'ready';
  if (row.sent_at) return 'sent';
  if (row.handed_at) return now.getTime() - parseTimestamp(row.handed_at).getTime() > SURE_BY_MS ? 'unsure' : 'handed';
  if (row.off_at) return 'off';
  if (row.approved_at) return 'approved';
  return row.opened_at ? 'opened' : 'ready';
}

const byTime = (a: ApptRow, b: ApptRow) => (a.exact_time ?? a.slot ?? '99').localeCompare(b.exact_time ?? b.slot ?? '99');

interface Want {
  kind: TextKind;
  on: ISODate;
  lead: LeadRow;
  aboutId: string;
  stamp: string;
  when: string;
  usual: TextStyle | null;
  words: Parameters<typeof fillText>[1];
  /** Which of his wordings. */
  say: (style: TextStyle | null) => string;
  expiresAt: Date;
}

/**
 * Every text for the bookings and sales he has, on whatever day it goes out.
 * `keep` is asked first, so a long history costs nothing.
 */
function wanted(rows: TextRows, s: ConfirmSettings, me: string, keep: { from: ISODate; to: ISODate; leadId?: string }): Want[] {
  const leads = new Map(rows.leads.map((l) => [l.id, l]));
  const out: Want[] = [];
  const mine = (leadId: string) => !keep.leadId || keep.leadId === leadId;
  const inTime = (d: ISODate) => d >= keep.from && d <= keep.to;

  const seen = new Set<string>();
  for (const a of [...rows.appointments].filter((x) => x.status === 'booked' && mine(x.lead_id) && x.day >= keep.from && x.day <= addDays(keep.to, 1)).sort(byTime)) {
    const lead = leads.get(a.lead_id);
    const at = a.exact_time ?? a.slot;
    // One each, for their first visit of the day. A form without a time is not a visit to be reminded of.
    if (!lead || seen.has(`${a.day}:${a.lead_id}`) || (isForm(a.kind) && !at)) continue;
    seen.add(`${a.day}:${a.lead_id}`);
    const virtual = a.kind === 'virtual';
    const one = (kind: 'day_before' | 'day_of', on: ISODate, day: string, usual: TextStyle) => {
      if (!inTime(on)) return;
      out.push({
        kind, on, lead, aboutId: a.id, stamp: visitStamp(a), usual,
        when: `${day === 'today' ? 'Today' : 'Tomorrow'}${at ? `, ${formatTime(at)}` : ''}${virtual ? ', by phone' : ''}`,
        words: { name: lead.name, me, day: a.day, relative: day, time: at ? formatTime(at) : null, address: a.address ?? lead.address, virtual },
        say: (style) => s.words[style ?? usual],
        expiresAt: at ? atTime(a.day, at) : atTime(a.day, '21:00'),
      });
    };
    if (s.on) one('day_before', addDays(a.day, -1), 'tomorrow', s.before);
    if (s.dayOf) one('day_of', a.day, 'today', s.of);
  }

  const thanked = new Set<string>();
  for (const sale of rows.sales) {
    if (sale.kind !== 'new' || !mine(sale.lead_id)) continue;
    const lead = leads.get(sale.lead_id);
    if (!lead) continue;
    const day = toISODate(parseTimestamp(sale.at));
    const words = { name: lead.name, me, day, relative: 'today', time: null, address: null, virtual: Boolean(sale.virtual) };
    if (s.thanks && inTime(day) && !thanked.has(`${day}:${sale.lead_id}`)) {
      thanked.add(`${day}:${sale.lead_id}`);
      out.push({ kind: 'thanks', on: day, lead, aboutId: sale.id, stamp: day, usual: null, when: 'Closed today', words, say: () => (sale.virtual ? s.words.thanks.replace('having me over', 'talking with me') : s.words.thanks), expiresAt: atTime(day, '23:00') });
    }
    if (!s.draft || !sale.draft_on || !isISODate(sale.draft_on)) continue;
    const draft = { ...words, day: sale.draft_on };
    const soon = addDays(sale.draft_on, -s.draftDays);
    // Closed them that close to the date: he only just told them.
    if (s.draftDays > 0 && soon > day && inTime(soon))
      out.push({ kind: 'draft_soon', on: soon, lead, aboutId: sale.id, stamp: sale.draft_on, usual: null, when: `First draft ${formatDay(sale.draft_on)}`, words: { ...draft, relative: formatDay(sale.draft_on) }, say: () => s.words.draftSoon, expiresAt: atTime(soon, '21:00') });
    if (sale.draft_on > day && inTime(sale.draft_on))
      out.push({ kind: 'draft_day', on: sale.draft_on, lead, aboutId: sale.id, stamp: sale.draft_on, usual: null, when: 'First draft today', words: draft, say: () => s.words.draftDay, expiresAt: atTime(sale.draft_on, '21:00') });
  }
  return out;
}

function list(wants: readonly Want[], rows: TextRows, ownerId: string, now: Date): TextList {
  const kept = new Map(rows.texts.map((t) => [t.id, t]));
  const out: TextList = { ready: [], skipped: [] };
  for (const w of wants) {
    const { lead } = w;
    if (lead.archived_at) continue;
    const why = lead.do_not_contact ? 'Do not contact' : lead.do_not_call ? 'Do not call' : !lead.phone ? 'No phone number' : null;
    if (why) {
      out.skipped.push({ kind: w.kind, on: w.on, leadId: lead.id, name: lead.name, why });
      continue;
    }
    const id = textId(ownerId, w.kind, w.aboutId, w.stamp);
    const row = kept.get(id) ?? null;
    const style = w.usual ? (row?.style ?? w.usual) : null;
    const body = fillText(w.say(style), w.words);
    out.ready.push({ id, kind: w.kind, on: w.on, leadId: lead.id, aboutId: w.aboutId, name: lead.name, phone: lead.phone!, when: w.when, style, body, link: smsLink(lead.phone!, body), stamp: w.stamp, expiresAt: w.expiresAt, row, state: textState(row, now) });
  }
  return out;
}

/** The texts for one day, both halves of it. Once a visit has started its reminder is gone. */
export function textsFor(day: ISODate, rows: TextRows, s: ConfirmSettings, me: string, ownerId: string, now: Date): Record<TextTime, TextList> {
  const all = list(wanted(rows, s, me, { from: day, to: day }), rows, ownerId, now);
  const half = (t: TextTime): TextList => ({
    ready: all.ready.filter((x) => TIME_OF[x.kind] === t && (x.expiresAt > now || x.state === 'sent' || x.state === 'unsure')),
    skipped: all.skipped.filter((x) => TIME_OF[x.kind] === t),
  });
  return { evening: half('evening'), morning: half('morning') };
}

/** Still his to deal with. */
export const waiting = (l: TextList): ReadyText[] => l.ready.filter((t) => t.state === 'ready');

/** When tomorrow's reminders and the thank yous start to count on Today. */
const EVENING_FROM = 16;
/** How many are ready to send right now. Null when every kind is off. */
export function textsReady(rows: TextRows, s: ConfirmSettings, me: string, ownerId: string, now: Date): number | null {
  if (!s.on && !s.dayOf && !s.thanks && !s.draft) return null;
  const { evening, morning } = textsFor(toISODate(now), rows, s, me, ownerId, now);
  return waiting(morning).length + (now.getHours() >= EVENING_FROM ? waiting(evening).length : 0);
}

/** For their page: the texts about their next visit and what he signed them up for, soonest first. */
export function textsForPerson(leadId: string, rows: TextRows, s: ConfirmSettings, me: string, ownerId: string, now: Date): TextList {
  const today = toISODate(now);
  const next = rows.appointments.filter((a) => a.lead_id === leadId && a.status === 'booked' && a.day >= today).sort((a, b) => a.day.localeCompare(b.day) || byTime(a, b))[0];
  const last = rows.sales.filter((x) => x.lead_id === leadId && x.kind === 'new').sort((a, b) => b.at.localeCompare(a.at))[0];
  const only: TextRows = { ...rows, appointments: next ? [next] : [], sales: last ? [last] : [] };
  const from = [next && addDays(next.day, -1), last && toISODate(parseTimestamp(last.at))].filter((d): d is ISODate => Boolean(d)).sort()[0];
  if (!from) return { ready: [], skipped: [] };
  const all = list(wanted(only, s, me, { from: from < today ? from : today, to: addDays(today, 400), leadId }), only, ownerId, now);
  all.ready.sort((a, b) => a.on.localeCompare(b.on));
  return all;
}

// ---------------------------------------------------------------- what he does with one

type Patch = Partial<Omit<TextRow, 'id' | 'owner_id' | 'created_at' | 'updated_at'>>;

function mark(texts: readonly ReadyText[], patch: (t: ReadyText) => Patch, ctx: Ctx): ChangeSet {
  const changes = emptyChanges();
  const iso = ctx.now.toISOString();
  for (const t of texts) {
    // His phone already has it: nothing here can call it back.
    if (t.row?.handed_at || t.row?.sent_at) continue;
    if (t.row) changes.update.texts.push({ id: t.id, patch: { ...patch(t), updated_at: iso } });
    else changes.insert.texts.push({ id: t.id, owner_id: ctx.ownerId, created_at: iso, updated_at: iso, kind: t.kind, lead_id: t.leadId, about_id: t.aboutId, stamp: t.stamp, ...patch(t) });
  }
  return changes;
}

const NOT_APPROVED: Patch = { approved_at: null, body: null, phone: null, expires_at: null };
/** The words change with it, so anything he had approved is his to approve again. */
export const pickStyle = (t: ReadyText, style: TextStyle, ctx: Ctx): ChangeSet => mark([t], () => ({ style, ...NOT_APPROVED }), ctx);
export const takeOff = (t: ReadyText, off: boolean, ctx: Ctx): ChangeSet => mark([t], () => ({ off_at: off ? ctx.now.toISOString() : null, ...NOT_APPROVED }), ctx);
export const openedText = (t: ReadyText, ctx: Ctx): ChangeSet => mark([t], () => ({ opened_at: ctx.now.toISOString(), ...NOT_APPROVED }), ctx);
/** Approve all: his phone may send exactly these words, to this number, until the text is out of date. */
export const approveTexts = (texts: readonly ReadyText[], ctx: Ctx): ChangeSet =>
  mark(texts.filter((t) => t.state === 'ready'), (t) => ({ approved_at: ctx.now.toISOString(), body: t.body, phone: t.phone, expires_at: t.expiresAt.toISOString() }), ctx);
/** Takes an approval back, while his phone hasn't picked it up. */
export const unapproveTexts = (texts: readonly ReadyText[], ctx: Ctx): ChangeSet => mark(texts.filter((t) => t.state === 'approved'), () => NOT_APPROVED, ctx);

// ---------------------------------------------------------------- telling him

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const KIND_WORDS: Record<TextKind, (n: number) => string> = {
  day_before: (n) => `${n} for tomorrow’s visits`,
  thanks: (n) => plural(n, 'thank you'),
  day_of: (n) => `${n} for today’s visits`,
  draft_soon: (n) => `${n} about a first draft coming up`,
  draft_day: (n) => `${n} about a first draft today`,
};
/** "3 for tomorrow's visits, 1 thank you". Counts only, so it is safe on a locked screen. */
export function textsLine(texts: readonly ReadyText[]): string {
  return (Object.keys(KIND_WORDS) as TextKind[])
    .map((k) => [k, texts.filter((t) => t.kind === k).length] as const)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => KIND_WORDS[k](n))
    .join(', ');
}

/** The alerts for today and tomorrow. A changed count or time gives a new key, so the old one goes (reminders.ts). */
export function textsPlan(rows: TextRows, s: ConfirmSettings, now: Date): PlannedReminder[] {
  if (!s.alerts) return [];
  const out: PlannedReminder[] = [];
  const today = toISODate(now);
  for (const day of [today, addDays(today, 1)])
    for (const [time, clock] of [['morning', s.morningAt], ['evening', s.eveningAt]] as const) {
      const at = atTime(day, clock);
      if (at <= now) continue;
      const line = textsLine(waiting(textsFor(day, rows, s, '', rows.texts[0]?.owner_id ?? '', at)[time]));
      if (!line) continue;
      const key = `texts:${day}:${time}:${clock}:${line}`;
      out.push({ key, id: reminderId(key), at, title: 'Texts are ready to send', body: line.charAt(0).toUpperCase() + line.slice(1), appointmentId: `${day}:${time}`, when: 'now' });
    }
  return out;
}

/** What the server has for him: whether it is ready for texts at all, and his phone's private link. */
export interface TextsOnline {
  /** The link was made (never the link itself: it is only shown once, when it is made). */
  linkMade: string | null;
  /** The last time his phone used it. */
  linkUsed: string | null;
}
