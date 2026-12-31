/**
 * "AI changes": what an AI app did through the connector, and putting it back.
 *
 * Every write is kept with the values before and after, field by field, in the
 * same transaction as the write. Undo looks at what is there NOW:
 *  - still what the AI wrote  -> the old value goes back;
 *  - already the old value    -> nothing to do;
 *  - anything else            -> he changed it since, so it stays and he is told.
 * Nothing is ever deleted. Something the AI added is taken off again in the
 * app's own way: a booking or callback is cancelled, a person is archived, a
 * fact is undone (and so never added again), everything else is hidden.
 * Redo is the same thing the other way round, using what Undo wrote down.
 *
 * "Undo anyway" is for when he has changed it since: the old values go back over
 * his edit. previewUndo() lists exactly what he would lose first. Even then a
 * booking never lands on a taken seat, and nobody marked Do not call or Do not
 * contact gets a call or visit back.
 */
import { parseTimestamp } from './dates';
import type { TableName, Tables } from './apply';
import { type ChangeSet, type Ctx, emptyChanges, type Patch, stamp } from './booking';
import type { AiChange, Appointment, ChangeAssistant, NewAiChange } from './schema';
import { checkSeat, holdsSeat } from './slots';

export type Cell = string | number | null;
export type Cells = Record<string, Cell>;
/** Tables a connector tool can write to. */
export type TouchTable = Exclude<TableName, 'ai_changes' | 'call_reviews' | 'texts'>;

/** One row to write, with what the tool saw there when it decided (`expect`). */
export interface Op {
  table: TouchTable;
  op: 'insert' | 'update';
  id: string;
  values: Cells;
  expect: Cells;
}

/** One row an AI change wrote. */
export interface Touch {
  table: TouchTable;
  op: 'insert' | 'update';
  id: string;
  before: Cells | null;
  after: Cells;
}

/** What the card says. The rows themselves are in `touched`. */
export interface AiEntry {
  tool: string;
  summary: string;
  before?: string | null;
  after?: string | null;
}

export const ASSISTANT_NAMES: Record<ChangeAssistant, string> = { claude: 'Claude', gemini: 'Gemini', chatgpt: 'ChatGPT', claude_code: 'Claude Code', other: 'Another AI app' };

/** Fields that only make sense together: put back all of them or none. */
const GROUPS: Partial<Record<TouchTable, readonly (readonly string[])[]>> = {
  appointments: [['day', 'slot', 'seat', 'exact_time', 'status'], ['address', 'lat', 'lng']],
  callbacks: [['status', 'closed_at', 'appointment_id'], ['due_date', 'due_time']],
  doors: [['status', 'try_again', 'come_back_date', 'last_knock_at', 'lead_id']],
  leads: [['last_met_at', 'checkin_later_until'], ['address', 'lat', 'lng', 'geo_source']],
  source_docs: [['status', 'reader', 'reading', 'confirmed_at', 'sheet_date']],
  route_stops: [['route_day_id', 'ord', 'arrival', 'window_start', 'window_end', 'status']],
};
const groupOf = (table: TouchTable, field: string): readonly string[] => GROUPS[table]?.find((g) => g.includes(field)) ?? [field];

const LABELS: Record<string, string> = {
  name: 'the name',
  phone: 'the phone number',
  address: 'the address',
  notes: 'the notes',
  note: 'the note',
  spot_it: 'what to look for',
  sponsor_text: 'the sponsor',
  possible: 'Possible',
  do_not_call: 'Do not call',
  do_not_contact: 'Do not contact',
  archived_at: 'whether they are hidden',
  last_met_at: 'the last time you met',
  length_min: 'the length',
  due_date: 'the callback day',
  text: 'the fact',
};
const GROUP_LABELS: Partial<Record<TouchTable, string>> = { appointments: 'the booking', callbacks: 'the callback', doors: 'the result at the door', source_docs: 'the sheet', route_stops: 'the stop' };
const labelFor = (table: TouchTable, group: readonly string[]) => LABELS[group[0]!] ?? GROUP_LABELS[table] ?? 'it';

const TIMESTAMP = /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/;
/** The same moment is written differently by the app, Postgres and PowerSync. */
export function sameValue(a: unknown, b: unknown): boolean {
  const [x, y] = [a ?? null, b ?? null];
  if (x === y) return true;
  if (typeof x !== 'string' || typeof y !== 'string' || !TIMESTAMP.test(x) || !TIMESTAMP.test(y)) return false;
  // "2026-12-21 18:00:00+00" needs a T and a full offset before every engine can read it.
  const ms = (s: string) => Date.parse(s.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));
  return ms(x) === ms(y);
}

const HOUSEKEEPING = new Set(['id', 'owner_id', 'created_at', 'updated_at']);
const contents = (row: object): Cells => Object.fromEntries(Object.entries(row).filter(([k, v]) => !HOUSEKEEPING.has(k) && v !== undefined)) as Cells;
const pick = (row: Cells, keys: Iterable<string>): Cells => Object.fromEntries([...keys].map((k) => [k, row[k] ?? null]));
const withGroups = (table: TouchTable, fields: readonly string[]) => new Set(fields.flatMap((f) => groupOf(table, f)));

/** Rows point at each other, so they go in this order. */
const ORDER: readonly TouchTable[] = ['source_docs', 'leads', 'places', 'doors', 'appointments', 'callbacks', 'call_attempts', 'visits', 'sales', 'facts', 'route_days', 'route_stops'];

/** A rule's change set as plain steps: new rows first, then changed ones. `find` gives the row as the tool saw it. */
export function toOps(changes: ChangeSet, find: (table: TouchTable, id: string) => object | undefined): Op[] {
  const out: Op[] = [];
  for (const table of ORDER)
    for (const row of changes.insert[table]) {
      // A new row is never hidden or undone. Those two are only ever set by him.
      const { hidden_at: _hidden, undone_at: _undone, ...values } = contents(row);
      out.push({ table, op: 'insert', id: row.id!, values, expect: {} });
    }
  const updates = changes.update as Partial<Record<TouchTable, Patch<object>[]>>;
  for (const table of ORDER) {
    // Two patches for one row become one step.
    const byId = new Map<string, Cells>();
    for (const p of updates[table] ?? []) byId.set(p.id, { ...byId.get(p.id), ...contents(p.patch) });
    for (const [id, values] of byId) {
      const added = out.find((o) => o.op === 'insert' && o.id === id);
      if (added) {
        Object.assign(added.values, values);
        continue;
      }
      const now = find(table, id);
      if (!now) throw new Error(`changed a ${table} row nobody looked at`);
      out.push({ table, op: 'update', id, values, expect: pick(now as Cells, withGroups(table, Object.keys(values))) });
    }
  }
  return out;
}

export const touchOf = (o: Op): Touch => ({ table: o.table, op: o.op, id: o.id, before: o.op === 'insert' ? null : o.expect, after: { ...o.expect, ...o.values } });

/** The log row for a set of steps. `kind` is 'nothing' when there are none: it was turned down, or he was only told something. */
export function aiChangeRow(entry: AiEntry, assistant: ChangeAssistant, ops: readonly Op[], ctx: Ctx): NewAiChange {
  return {
    id: ctx.newId(),
    ...stamp(ctx),
    assistant,
    tool: entry.tool,
    kind: ops.length ? 'change' : 'nothing',
    summary: entry.summary,
    before_text: entry.before ?? null,
    after_text: entry.after ?? null,
    touched: JSON.stringify(ops.map(touchOf)),
  };
}

// ---------------------------------------------------------------- Undo and Redo

interface UndoRecord {
  touched: Touch[];
  kept: string[];
  /** What was left because he had changed it since: the only things Undo anyway may still write over. */
  held?: string[];
}

/** Something he did after the AI that "Undo anyway" would write over. */
export interface Override {
  who: string;
  /** What it is: "the notes", "the booking". */
  label: string;
  /** What is there now (his version). */
  now: string;
  /** What would be there after. */
  back: string;
}

export interface UndoResult {
  /** Apply in one go. Empty when there was nothing to do. */
  changes: ChangeSet;
  /** Plain sentences: what stayed as he has it, and why. */
  kept: string[];
  /** Only with Undo anyway: what of his was written over. */
  overrides: Override[];
  /** False when nothing could be put back. The change stays where it is on the list. */
  done: boolean;
}

/** The rows, with this reversal's own writes laid over them. */
class Working {
  readonly changes = emptyChanges();
  readonly touched: Touch[] = [];
  readonly kept: string[] = [];
  readonly overrides: Override[] = [];
  /** Left alone because he had changed it. */
  readonly held: string[] = [];
  /** Finishing an Undo that was done before: only what it held may be written over. Left out on a first Undo. */
  only?: ReadonlySet<string>;
  /** Undo anyway: his later edits are written over instead of kept. */
  readonly force: boolean;
  private readonly over = new Map<string, Cells>();
  private readonly index = new Map<TouchTable, Map<string, Cells>>();
  private readonly tables: Tables;
  readonly ctx: Ctx;
  constructor(tables: Tables, ctx: Ctx, force = false) {
    this.tables = tables;
    this.ctx = ctx;
    this.force = force;
  }
  row(table: TouchTable, id: string): Cells | undefined {
    let rows = this.index.get(table);
    if (!rows) this.index.set(table, (rows = new Map((this.tables[table] as readonly { id: string }[]).map((r) => [r.id, r as unknown as Cells]))));
    const base = rows.get(id);
    return base && { ...base, ...this.over.get(`${table} ${id}`) };
  }
  all(table: TouchTable): Cells[] {
    return (this.tables[table] as readonly { id: string }[]).map((r) => this.row(table, r.id)!);
  }
  /** `redoFrom`: what Redo should put back when it differs from what is there now (Undo anyway writes over his edit; Redo brings the AI's value back, not his). */
  write(table: TouchTable, id: string, values: Cells, redoFrom: Cells = {}) {
    const now = this.row(table, id)!;
    const keys = withGroups(table, Object.keys(values));
    this.touched.push({ table, op: 'update', id, before: { ...pick(now, keys), ...redoFrom }, after: { ...pick(now, keys), ...values } });
    const key = `${table} ${id}`;
    this.over.set(key, { ...this.over.get(key), ...values });
    (this.changes.update as Record<string, Patch<object>[]>)[table]!.push({ id, patch: { ...values, updated_at: this.ctx.now.toISOString() } });
  }
  who(table: TouchTable, row: Cells): string {
    if (table === 'source_docs') return 'Your day sheet';
    const lead = table === 'leads' ? row : typeof row['lead_id'] === 'string' ? this.row('leads', row['lead_id']) : undefined;
    return String(lead?.['name'] ?? row['address'] ?? row['name'] ?? 'This one');
  }
  keep(text: string) {
    if (!this.kept.includes(text)) this.kept.push(text);
  }
  /** Undo anyway may write over this. False for what he changed after an earlier Undo. */
  mayOverride(key: string): 'yes' | 'no' | 'skip' {
    if (!this.force) return 'no';
    return !this.only || this.only.has(key) ? 'yes' : 'skip';
  }
  hold(key: string) {
    if (!this.held.includes(key)) this.held.push(key);
  }
  overwrite(o: Override) {
    if (!this.overrides.some((x) => x.who === o.who && x.label === o.label && x.now === o.now && x.back === o.back)) this.overrides.push(o);
  }
}

const YES_NO = new Set(['possible', 'do_not_call', 'do_not_contact']);
/** A value the way he would say it. */
function say(group: readonly string[], cells: Cells): string {
  const parts = group
    .map((f) => (YES_NO.has(f) ? (cells[f] ? 'yes' : 'no') : cells[f]))
    .filter((v) => v !== null && v !== undefined && v !== '')
    .map(String);
  const text = parts.join(' · ');
  return !text ? 'empty' : text.length > 80 ? `${text.slice(0, 79)}…` : text;
}

/** Why a booking or callback can't come back as it was, or null. */
function blocked(w: Working, table: TouchTable, row: Cells, next: Cells): string | null {
  const open = table === 'appointments' ? 'booked' : table === 'callbacks' ? 'open' : null;
  const opens = open !== null && next['status'] === open && row['status'] !== open;
  const who = w.who(table, row);
  const lead = typeof row['lead_id'] === 'string' ? w.row('leads', row['lead_id']) : undefined;
  if (opens && lead) {
    if (lead['do_not_contact']) return `${who} is marked Do not contact now, so that stays off.`;
    if (lead['do_not_call'] && (table === 'callbacks' || row['kind'] === 'virtual')) return `${who} is marked Do not call now, so that stays off.`;
  }
  if (table === 'appointments' && holdsSeat(next as unknown as Appointment)) {
    const n = next as unknown as Appointment;
    if (!checkSeat(n.day, n.slot!, n.seat!, w.all('appointments') as unknown as Appointment[], n.id, w.ctx.schedule).ok) return `${who}: that seat is taken now, so the booking stays as it is.`;
  }
  return null;
}

/** Puts one changed row back, a group of fields at a time. */
function restore(w: Working, t: Touch): boolean {
  const row = w.row(t.table, t.id);
  if (!row) return true;
  let whole = true;
  const back: Cells = {};
  const redoFrom: Cells = {};
  const seen = new Set<string>();
  for (const field of Object.keys(t.after)) {
    if (seen.has(field)) continue;
    const group = groupOf(t.table, field).filter((f) => f in t.after);
    group.forEach((f) => seen.add(f));
    if (group.every((f) => sameValue(t.before![f], t.after[f]))) continue;
    if (group.every((f) => sameValue(row[f], t.before![f]))) continue; // Already back.
    const edited = !group.every((f) => sameValue(row[f], t.after[f]));
    const key = `${t.table} ${t.id} ${group[0]}`;
    const may = edited ? w.mayOverride(key) : 'yes';
    if (may === 'skip') continue; // He changed it after the earlier Undo: that is his, and it was never held.
    if (may === 'no') {
      whole = false;
      w.hold(key);
      w.keep(`${w.who(t.table, row)}: ${labelFor(t.table, group)} changed again since, so that stays as it is now.`);
      continue;
    }
    const values = pick(t.before!, group.filter((f) => !sameValue(t.before![f], t.after[f])));
    const why = blocked(w, t.table, row, { ...row, ...values });
    if (why) {
      whole = false;
      w.keep(why);
    } else {
      Object.assign(back, values);
      if (edited) Object.assign(redoFrom, pick(t.after, Object.keys(values)));
      if (edited) w.overwrite({ who: w.who(t.table, row), label: labelFor(t.table, group), now: say(group, row), back: say(group, t.before!) });
    }
  }
  if (Object.keys(back).length) w.write(t.table, t.id, back, redoFrom);
  return whole;
}

/** How each kind of row is taken off again. Route days are only a frame for the stops, so they stay. */
const TAKE_OFF: Record<Exclude<TouchTable, 'route_days'>, (iso: string) => Cells> = {
  leads: (iso) => ({ archived_at: iso }),
  places: (iso) => ({ archived_at: iso }),
  appointments: () => ({ status: 'cancelled' }),
  callbacks: (iso) => ({ status: 'cancelled', closed_at: iso }),
  route_stops: () => ({ status: 'skipped' }),
  facts: (iso) => ({ undone_at: iso }),
  call_attempts: (iso) => ({ hidden_at: iso }),
  visits: (iso) => ({ hidden_at: iso }),
  sales: (iso) => ({ hidden_at: iso }),
  doors: (iso) => ({ hidden_at: iso }),
  source_docs: (iso) => ({ hidden_at: iso }),
};
const isOff = (table: TouchTable, r: Cells) =>
  Boolean(r['archived_at'] || r['hidden_at'] || r['undone_at'] || ((table === 'appointments' || table === 'callbacks') && r['status'] === 'cancelled') || (table === 'route_stops' && r['status'] === 'skipped'));

const editedSince = (row: Cells, t: Touch) => Object.keys(t.after).some((f) => !sameValue(row[f], t.after[f]));

/** Something about this person that is still there, apart from what is being taken off. */
const stillUsed = (w: Working, leadId: string) =>
  (['appointments', 'callbacks', 'visits', 'sales', 'call_attempts', 'facts', 'doors'] as const).some((table) => w.all(table).some((r) => r['lead_id'] === leadId && !isOff(table, r)));

/** Takes one added row off again. */
function takeOff(w: Working, t: Touch): boolean {
  if (t.table === 'route_days') return true;
  const row = w.row(t.table, t.id);
  if (!row || isOff(t.table, row)) return true;
  const who = w.who(t.table, row);
  const key = `${t.table} ${t.id} row`;
  const may = (conflict: boolean) => (conflict ? w.mayOverride(key) : 'yes');
  if (t.table === 'source_docs' && row['status'] === 'confirmed') {
    if (may(true) === 'skip') return true;
    if (may(true) === 'no') {
      w.hold(key);
      w.keep('You already checked this day sheet and saved it, so it stays.');
      return false;
    }
    w.overwrite({ who, label: 'the sheet', now: 'checked and saved', back: 'taken off the list (the people it added stay)' });
  } else if (t.table !== 'route_stops' && editedSince(row, t)) {
    const label = t.table === 'leads' ? 'their details' : (GROUP_LABELS[t.table] ?? 'this');
    if (may(true) === 'skip') return true;
    if (may(true) === 'no') {
      w.hold(key);
      w.keep(`${who}: ${label} changed again since, so that stays as it is now.`);
      return false;
    }
    w.overwrite({ who, label, now: 'as you changed it', back: 'taken off again' });
  }
  if (t.table === 'leads' && stillUsed(w, t.id)) {
    if (may(true) === 'skip') return true;
    if (may(true) === 'no') {
      w.hold(key);
      w.keep(`${who} stays in People, because something else has been added for them since.`);
      return false;
    }
    w.overwrite({ who, label: 'the person', now: 'in People, with what you added since', back: 'hidden from People (what you added stays, out of sight)' });
  }
  w.write(t.table, t.id, TAKE_OFF[t.table](w.ctx.now.toISOString()));
  return true;
}

const text = (v: unknown) => (typeof v === 'string' ? v : null);

function reverse(touches: readonly Touch[], tables: Tables, ctx: Ctx, force = false, only?: ReadonlySet<string>): Working {
  const w = new Working(tables, ctx, force);
  w.only = only;
  const of = (table: TouchTable, op: Touch['op']) => touches.filter((t) => t.table === table && t.op === op);

  // A visit, its sale, the booking it finished and the 1-year date are one thing. If he has fixed the visit or the sale since, all of it stays.
  for (const t of [...of('visits', 'insert'), ...of('sales', 'insert')]) {
    const row = w.row(t.table, t.id);
    if (w.mayOverride(`${t.table} ${t.id} row`) === 'no' && row && !isOff(t.table, row) && editedSince(row, t)) {
      w.hold(`${t.table} ${t.id} row`);
      w.keep(`${w.who(t.table, row)}: you changed this visit since, so all of it stays.`);
      return w;
    }
  }

  // People first (Do not call decides what may come back), new people last (only once nothing points at them).
  for (const t of of('leads', 'update')) restore(w, t);

  /** Bookings left alone. What goes with one stays with it. */
  const stays = new Set<string>();
  for (const t of of('appointments', 'insert'))
    if (!takeOff(w, t)) {
      stays.add(t.id);
      const from = text(t.after['rescheduled_from']);
      if (from) stays.add(from);
    }
  for (const t of of('appointments', 'update')) if (!stays.has(t.id) && !restore(w, t)) stays.add(t.id);

  const goesWith = (t: Touch) => text(w.row(t.table, t.id)?.['appointment_id']) ?? text(t.after['appointment_id']);
  for (const table of ['callbacks', 'route_stops'] as const)
    for (const t of touches) if (t.table === table && !stays.has(goesWith(t) ?? '')) t.op === 'insert' ? takeOff(w, t) : restore(w, t);
  for (const table of ['doors', 'visits', 'sales', 'call_attempts', 'facts', 'source_docs', 'places'] as const)
    for (const t of touches) if (t.table === table) t.op === 'insert' ? takeOff(w, t) : restore(w, t);
  for (const t of of('leads', 'insert')) takeOff(w, t);
  return w;
}

const parse = <T>(json: string | null, blank: T): T => {
  try {
    return json ? (JSON.parse(json) as T) : blank;
  } catch {
    return blank;
  }
};
export const touchesOf = (c: Pick<AiChange, 'touched'>): Touch[] => parse<Touch[]>(c.touched, []);
/** What Undo left alone, for the card on the Undone list. */
export const keptOf = (c: Pick<AiChange, 'undo'>): string[] => parse<UndoRecord>(c.undo, { touched: [], kept: [] }).kept;

const nothing = (done: boolean, kept: string[] = []): UndoResult => ({ changes: emptyChanges(), kept, done, overrides: [] });

/**
 * What "Undo anyway" would write over, in plain words, or nothing when he has not
 * changed anything since. Look at this before offering the button.
 */
export function previewUndo(change: AiChange, tables: Tables, ctx: Ctx): Override[] {
  if (change.kind === 'nothing') return [];
  const earlier = change.undone_at ? parse<UndoRecord>(change.undo, { touched: [], kept: [] }) : null;
  return reverse(touchesOf(change), tables, ctx, true, earlier ? new Set(earlier.held ?? []) : undefined).overrides;
}

/**
 * Puts an AI change back. A second time does nothing. With `force` (Undo anyway)
 * his later edits are written over, and it also finishes an Undo that left things
 * alone before.
 */
export function undoAiChange(change: AiChange, tables: Tables, ctx: Ctx, opts: { force?: boolean } = {}): UndoResult {
  const force = Boolean(opts.force);
  if (change.kind === 'nothing') return nothing(false);
  const earlier = change.undone_at ? parse<UndoRecord>(change.undo, { touched: [], kept: [] }) : null;
  if (earlier && !force) return nothing(true);
  const { changes, touched, kept, overrides, held } = reverse(touchesOf(change), tables, ctx, force, earlier ? new Set(earlier.held ?? []) : undefined);
  if (earlier) {
    // Undone before, with some things left alone. Anything put back now joins what the first Undo wrote.
    if (!touched.length) return nothing(true, kept);
    changes.update.ai_changes.push({ id: change.id, patch: { undo: JSON.stringify({ touched: [...earlier.touched, ...touched], kept, held } satisfies UndoRecord), updated_at: ctx.now.toISOString() } });
    return { changes, kept, done: true, overrides };
  }
  if (!touched.length && kept.length) return { ...nothing(false, kept), overrides };
  const iso = ctx.now.toISOString();
  const record: UndoRecord = { touched, kept, held };
  changes.update.ai_changes.push({ id: change.id, patch: { undone_at: iso, undo: JSON.stringify(record), updated_at: iso } });
  return { changes, kept, done: true, overrides };
}

/** Brings back what Undo put away. A second time does nothing. */
export function redoAiChange(change: AiChange, tables: Tables, ctx: Ctx): UndoResult {
  if (change.kind === 'nothing') return nothing(false);
  if (!change.undone_at) return nothing(true);
  const { changes, touched, kept } = reverse(parse<UndoRecord>(change.undo, { touched: [], kept: [] }).touched, tables, ctx);
  if (!touched.length && kept.length) return nothing(false, kept);
  changes.update.ai_changes.push({ id: change.id, patch: { undone_at: null, undo: null, updated_at: ctx.now.toISOString() } });
  return { changes, kept, done: true, overrides: [] };
}

/** Newest first, split the way the screen shows them. */
export function aiChangeLists<T extends Pick<AiChange, 'created_at' | 'undone_at'>>(rows: readonly T[]): { recent: T[]; undone: T[] } {
  // Several can land in the same second. The last one saved goes on top, so undoing from the top down never trips over itself.
  const at = (r: T) => r.undone_at ?? r.created_at;
  const sorted = [...rows].reverse().sort((a, b) => parseTimestamp(at(b)).getTime() - parseTimestamp(at(a)).getTime());
  return { recent: sorted.filter((r) => !r.undone_at), undone: sorted.filter((r) => r.undone_at) };
}
