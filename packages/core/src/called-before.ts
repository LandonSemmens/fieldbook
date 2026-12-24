/**
 * Called before (Phase 6d). Every number he calls through Fieldbook is
 * remembered, also when the person never booked. Those calls are rows in
 * call_attempts with no lead, so Dials, the week, the team's numbers and Best
 * times count each of them once, and they never show in Leads.
 *
 * Private to the agent: an AI app can read it but never write it (the
 * database refuses), a hand-off never moves it, and teammates only ever get
 * counts. This file is the rules: who comes up for a number, linking old calls
 * to a person who books later, forgetting, and the list that names callers.
 */
import type { Patch } from './booking';
import { normalizePhone } from './duplicates';
import { askAbout } from './facts';
import { type ISODate, parseTimestamp } from './dates';
import type { CallAttempt, CallOutcome, Door, DoorStatus, Fact, Lead, Setting } from './schema';
import { type Ctx, stamp } from './booking';
import { saveGroup, settingsOf } from './settings';

export type CallRow = Pick<CallAttempt, 'id' | 'lead_id' | 'at' | 'outcome' | 'notes' | 'phone' | 'name' | 'door_id' | 'hidden_at'>;
type LeadRowIn = Pick<Lead, 'id' | 'name' | 'phone' | 'address' | 'created_at' | 'archived_at' | 'do_not_call' | 'do_not_contact' | 'last_met_at'>;
type DoorRowIn = Pick<Door, 'id' | 'name' | 'phone' | 'building' | 'unit' | 'address' | 'status' | 'created_at' | 'lead_id'> & Partial<Pick<Door, 'removed_at'>>;
type FactRowIn = Pick<Fact, 'lead_id' | 'created_at' | 'undone_at' | 'text'>;

export interface CalledData {
  call_attempts: readonly CallRow[];
  leads: readonly LeadRowIn[];
  doors: readonly DoorRowIn[];
  facts?: readonly FactRowIn[];
  settings?: readonly Setting[];
}

/** A call, as the card lists it. */
export interface CallLine {
  id: string;
  at: string;
  outcome: CallOutcome;
  notes: string | null;
}

export type Known =
  | {
      kind: 'lead';
      id: string;
      name: string;
      /** Met them before: they are a client. */
      client: boolean;
      /** He took them off his list. */
      off: boolean;
      doNotCall: boolean;
      doNotContact: boolean;
      address: string | null;
      calls: CallLine[];
      /** What to ask about, newest first. */
      ask: string[];
    }
  | { kind: 'caller'; key: string; name: string | null; calls: CallLine[] }
  | { kind: 'door'; id: string; name: string | null; address: string; status: DoorStatus; leadId: string | null };

export interface CalledBefore {
  /** The number as the app writes it: 10 digits. */
  number: string;
  people: Known[];
  /** Calls to this number, newest first (every kind of person). */
  calls: number;
  last: CallLine | null;
  /** The last call said it is the wrong number. */
  wrongNumber: boolean;
  /** Worst mark on anyone with this number. Red on the card, before he calls. */
  stop: 'contact' | 'call' | null;
  stopWho: string | null;
  /** More than one person has this number: he picks. */
  shared: boolean;
  /** Calls, people and doors left out because he said someone else has this number now. */
  earlier: number;
}

const SHOW_CALLS = 5;
const line = (r: CallRow): CallLine => ({ id: r.id, at: r.at, outcome: r.outcome, notes: r.notes });
const newestFirst = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);

// ---------------------------------------------------------------- finding by number (indexed, so tens of thousands of calls stay fast)

const byCall = new WeakMap<readonly CallRow[], Map<string, CallRow[]>>();
/** Calls by number, newest first. Built once per list of calls. */
function callsByNumber(rows: readonly CallRow[]): Map<string, CallRow[]> {
  let m = byCall.get(rows);
  if (!m) {
    m = new Map();
    for (const r of rows) {
      if (!r.phone || r.hidden_at) continue;
      const list = m.get(r.phone);
      if (list) list.push(r);
      else m.set(r.phone, [r]);
    }
    for (const list of m.values()) list.sort(newestFirst);
    byCall.set(rows, m);
  }
  return m;
}

const byLead = new WeakMap<readonly LeadRowIn[], Map<string, LeadRowIn[]>>();
function leadsByNumber(rows: readonly LeadRowIn[]): Map<string, LeadRowIn[]> {
  let m = byLead.get(rows);
  if (!m) {
    m = new Map();
    for (const l of rows) {
      const n = normalizePhone(l.phone);
      if (!n) continue;
      const list = m.get(n);
      if (list) list.push(l);
      else m.set(n, [l]);
    }
    byLead.set(rows, m);
  }
  return m;
}

const byDoor = new WeakMap<readonly DoorRowIn[], Map<string, DoorRowIn[]>>();
function doorsByNumber(rows: readonly DoorRowIn[]): Map<string, DoorRowIn[]> {
  let m = byDoor.get(rows);
  if (!m) {
    m = new Map();
    for (const d of rows) {
      const n = normalizePhone(d.phone);
      if (!n || d.removed_at) continue;
      const list = m.get(n);
      if (list) list.push(d);
      else m.set(n, [d]);
    }
    byDoor.set(rows, m);
  }
  return m;
}

const byLeadCalls = new WeakMap<readonly CallRow[], Map<string, CallRow[]>>();
function callsOfLeads(rows: readonly CallRow[]): Map<string, CallRow[]> {
  let m = byLeadCalls.get(rows);
  if (!m) {
    m = new Map();
    for (const r of rows) {
      if (!r.lead_id || r.hidden_at) continue;
      const list = m.get(r.lead_id);
      if (list) list.push(r);
      else m.set(r.lead_id, [r]);
    }
    for (const list of m.values()) list.sort(newestFirst);
    byLeadCalls.set(rows, m);
  }
  return m;
}

/** When he said someone else has this number now, or null. */
export const releasedAt = (settings: readonly Setting[] | undefined, number: string): string | null => settingsOf(settings).history.released[number] ?? null;

/**
 * Who has this number, from what he typed, pasted or tapped (any way of writing
 * it). Null when it isn't a whole number yet, or nothing is known. Works on what
 * is on the device, so it needs no signal.
 */
export function calledBefore(typed: string | null | undefined, data: CalledData): CalledBefore | null {
  const number = normalizePhone(typed);
  if (!number) return null;
  const since = releasedAt(data.settings, number);
  let earlier = 0;
  const fresh = <T extends { created_at: string }>(r: T): boolean => (since && r.created_at < since ? (earlier++, false) : true);

  const rows = (callsByNumber(data.call_attempts).get(number) ?? []).filter((r) => (since && r.at < since ? (earlier++, false) : true));
  const people: Known[] = [];
  const leadIds = new Set<string>();

  for (const l of leadsByNumber(data.leads).get(number) ?? []) {
    if (!fresh(l)) continue;
    leadIds.add(l.id);
    const mine = callsOfLeads(data.call_attempts).get(l.id) ?? [];
    people.push({
      kind: 'lead',
      id: l.id,
      name: l.name,
      client: Boolean(l.last_met_at),
      off: Boolean(l.archived_at),
      doNotCall: Boolean(l.do_not_call),
      doNotContact: Boolean(l.do_not_contact),
      address: l.address,
      calls: mine.slice(0, SHOW_CALLS).map(line),
      ask: data.facts ? askAbout(data.facts, l.id).slice(0, 2).map((f) => f.text) : [],
    });
  }

  // Calls to someone with no lead: one person per name typed (a number can be shared).
  const callers = new Map<string, { name: string | null; rows: CallRow[] }>();
  for (const r of rows) {
    if (r.lead_id) {
      // A call to a lead whose own number has since changed still brings them up.
      if (!leadIds.has(r.lead_id)) {
        const l = data.leads.find((x) => x.id === r.lead_id);
        if (l && fresh(l)) {
          leadIds.add(l.id);
          const mine = callsOfLeads(data.call_attempts).get(l.id) ?? [];
          people.push({ kind: 'lead', id: l.id, name: l.name, client: Boolean(l.last_met_at), off: Boolean(l.archived_at), doNotCall: Boolean(l.do_not_call), doNotContact: Boolean(l.do_not_contact), address: l.address, calls: mine.slice(0, SHOW_CALLS).map(line), ask: data.facts ? askAbout(data.facts, l.id).slice(0, 2).map((f) => f.text) : [] });
        }
      }
      continue;
    }
    const key = (r.name ?? '').trim().toLowerCase();
    const c = callers.get(key);
    if (c) {
      c.rows.push(r);
      c.name ??= r.name?.trim() || null;
    } else callers.set(key, { name: r.name?.trim() || null, rows: [r] });
  }
  for (const [key, c] of callers) people.push({ kind: 'caller', key, name: c.name, calls: c.rows.slice(0, SHOW_CALLS).map(line) });

  for (const d of doorsByNumber(data.doors).get(number) ?? []) {
    if (!fresh(d) || (d.lead_id && leadIds.has(d.lead_id))) continue;
    people.push({ kind: 'door', id: d.id, name: d.name, address: d.address ?? `${d.building ?? ''}${d.unit}`.trim(), status: d.status, leadId: d.lead_id });
  }

  if (people.length === 0 && rows.length === 0) return earlier ? { number, people, calls: 0, last: null, wrongNumber: false, stop: null, stopWho: null, shared: false, earlier } : null;

  let stop: CalledBefore['stop'] = null;
  let stopWho: string | null = null;
  for (const p of people) {
    if (p.kind !== 'lead') continue;
    if (p.doNotContact) (stop = 'contact'), (stopWho = p.name);
    else if (p.doNotCall && stop !== 'contact') (stop = 'call'), (stopWho = p.name);
  }
  const lastRow = rows[0] ?? null;
  return {
    number,
    people,
    calls: rows.length,
    last: lastRow ? line(lastRow) : null,
    wrongNumber: lastRow?.outcome === 'wrong_number',
    stop,
    stopWho,
    shared: people.length > 1,
    earlier,
  };
}

/** Something to show: a call, a person, or a mark. */
export const hasHistory = (c: CalledBefore | null): c is CalledBefore => c !== null && (c.people.length > 0 || c.calls > 0);

/** The lead type the script is picked by: someone called before gets the Callback script instead of Referral. He can still pick another. */
export const leadTypeFor = (c: CalledBefore | null): 'callback' | null => (hasHistory(c) ? 'callback' : null);

// ---------------------------------------------------------------- what a new call writes

/** The row for a call: with a lead, or with a name and a number for someone who never booked. */
export function callRow(input: { leadId: string | null; phone: string | null | undefined; name?: string | null; doorId?: string | null; outcome: CallOutcome; notes?: string | null; scriptId?: string | null; durationS?: number | null }, ctx: Ctx) {
  return {
    id: ctx.newId(),
    ...stamp(ctx),
    lead_id: input.leadId,
    phone: normalizePhone(input.phone),
    name: input.leadId ? null : input.name?.trim() || null,
    door_id: input.doorId ?? null,
    at: ctx.now.toISOString(),
    outcome: input.outcome,
    notes: input.notes?.trim() || null,
    script_id: input.scriptId ?? null,
    duration_s: input.durationS ?? null,
  };
}

const firstWord = (s: string | null | undefined) => (s ?? '').trim().split(/\s+/)[0]!.toLowerCase();

/**
 * A person books after earlier calls: the calls to their number that were
 * saved without a lead now belong to them. On a shared number only the calls
 * under their name (or under no name) move. Calls from before he said someone
 * else has the number stay behind.
 */
export function linkCalls(rows: readonly CallRow[], phone: string | null | undefined, lead: { id: string; name: string }, since: string | null, ctx: Ctx): Patch<CallAttempt>[] {
  const n = normalizePhone(phone);
  if (!n) return [];
  const iso = ctx.now.toISOString();
  const mine = firstWord(lead.name);
  return (callsByNumber(rows).get(n) ?? [])
    .filter((r) => !r.lead_id && (!since || r.at >= since) && (!r.name || firstWord(r.name) === mine))
    .map((r) => ({ id: r.id, patch: { lead_id: lead.id, name: null, updated_at: iso } }));
}

// ---------------------------------------------------------------- forgetting

const monthsBack = (now: Date, months: number): string => {
  const d = new Date(now);
  d.setMonth(d.getMonth() - months);
  return d.toISOString();
};

/**
 * Calls to people who never booked, older than his setting, lose their number,
 * name and note. The call itself stays, so Dials and the week stay right. A
 * Do not call mark is on the person (lead or door), never here, so it is never
 * forgotten.
 */
export function forgetOldCalls(rows: readonly CallRow[], months: number, ctx: Ctx): Patch<CallAttempt>[] {
  if (months <= 0) return [];
  const before = monthsBack(ctx.now, months);
  const iso = ctx.now.toISOString();
  const out: Patch<CallAttempt>[] = [];
  for (const r of rows) if (!r.lead_id && r.at < before && (r.phone || r.name || r.notes)) out.push({ id: r.id, patch: { phone: null, name: null, notes: null, updated_at: iso } });
  return out;
}

/** Clears one number from the history of people who never booked. People he saved are not touched. */
export function clearNumber(rows: readonly CallRow[], number: string, ctx: Ctx): Patch<CallAttempt>[] {
  const n = normalizePhone(number);
  if (!n) return [];
  const iso = ctx.now.toISOString();
  return (callsByNumber(rows).get(n) ?? []).filter((r) => !r.lead_id).map((r) => ({ id: r.id, patch: { phone: null, name: null, notes: null, updated_at: iso } }));
}

/** The numbers he has history for without a lead, with how many calls each, for Settings. */
export function rememberedNumbers(rows: readonly CallRow[]): { number: string; name: string | null; calls: number; last: string }[] {
  const out = new Map<string, { number: string; name: string | null; calls: number; last: string }>();
  for (const r of rows) {
    if (r.lead_id || !r.phone || r.hidden_at) continue;
    const o = out.get(r.phone);
    if (o) {
      o.calls++;
      if (r.at > o.last) o.last = r.at;
      o.name ??= r.name;
    } else out.set(r.phone, { number: r.phone, name: r.name, calls: 1, last: r.at });
  }
  return [...out.values()].sort((a, b) => b.last.localeCompare(a.last));
}

/** "Someone else has this number now": the old history stays with the old person, and this number starts fresh. Returns the new settings rows. */
export function releaseNumber(rows: readonly Setting[], number: string, ctx: Ctx): Setting[] {
  const n = normalizePhone(number);
  if (!n) return [...rows];
  const h = settingsOf(rows).history;
  return saveGroup(rows, 'history', { ...h, released: { ...h.released, [n]: ctx.now.toISOString() } }, ctx).rows;
}

// ---------------------------------------------------------------- who is calling (the iPhone)

export interface CallerLabel {
  /** The number the way the phone's call directory wants it: country code and 10 digits, as text. */
  number: string;
  /** A name and one short word. Never an address, a note, or anything about health. */
  label: string;
}

const MAX_LABEL = 40;

/**
 * One list for the iPhone to name callers: number to label, from his leads,
 * clients and this history. Sorted by number, one label per number (a saved
 * person comes before someone only called, who comes before a door). A Do not
 * call or Do not contact mark wins the short word. `names: false` gives only
 * "Fieldbook contact" (when a PIN is on and he has not chosen names).
 */
export function callerLabels(data: CalledData, opts: { names?: boolean } = {}): CallerLabel[] {
  const names = opts.names ?? true;
  const best = new Map<string, { rank: number; name: string; word: string }>();
  const put = (n: string | null, rank: number, name: string | null, word: string) => {
    if (!n) return;
    const cur = best.get(n);
    if (cur && cur.rank <= rank) return;
    best.set(n, { rank, name: (name ?? '').trim(), word });
  };
  for (const l of data.leads) {
    const word = l.do_not_contact ? 'Do not contact' : l.do_not_call ? 'Do not call' : l.last_met_at ? 'Client' : 'Lead';
    put(normalizePhone(l.phone), word.startsWith('Do not') ? 0 : 1, l.name, word);
  }
  for (const [n, rows] of callsByNumber(data.call_attempts)) {
    const r = rows.find((x) => !x.lead_id && x.name);
    if (rows.every((x) => x.lead_id)) continue;
    put(n, 2, r?.name ?? null, 'Called before');
  }
  for (const d of data.doors) if (!d.removed_at) put(normalizePhone(d.phone), 3, d.name, d.status === 'dont_knock' ? 'Door, don’t knock' : 'Door');
  const out: CallerLabel[] = [];
  for (const [n, b] of best) {
    // Numbers someone else now has are not named after the old person.
    const since = releasedAt(data.settings, n);
    if (since && b.rank >= 2) continue;
    const text = names ? (b.name ? `${b.name} · ${b.word}` : b.word) : 'Fieldbook contact';
    out.push({ number: `1${n}`, label: text.length > MAX_LABEL ? `${text.slice(0, MAX_LABEL - 1)}…` : text });
  }
  return out.sort((a, b) => Number(BigInt(a.number) - BigInt(b.number)));
}

/** For the settings page: when the oldest remembered call without a lead happened. */
export const oldestKept = (rows: readonly CallRow[]): ISODate | null => {
  let o: string | null = null;
  for (const r of rows) if (!r.lead_id && r.phone && (!o || r.at < o)) o = r.at;
  return o ? (parseTimestamp(o).toISOString().slice(0, 10) as ISODate) : null;
};
