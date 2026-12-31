/**
 * Everything a call does, for the phone and the PC: the line he types on, the
 * sheet it lands on, the script, the outcomes, fixing a box, and Undo for all
 * of it. The rules are in @fieldbook/core/call-line; this puts them on a screen.
 */
import { applyChanges, revertChanges } from '@fieldbook/core/apply';
import { moveAppointment } from '@fieldbook/core/appointments';
import { type ChangeSet, emptyChanges, type Existing, noExisting, RuleError } from '@fieldbook/core/booking';
import {
  aim,
  type Aim,
  BLANK_LINE,
  bookingsAhead,
  type CallLine,
  dayName,
  editCell,
  finishLine,
  joinPatches,
  type Landing,
  LINE_FIELDS,
  type LineAction,
  type LineField,
  lineEmpty,
  lineFor,
  liveSheet,
  nobodyYet,
  offerTimes,
  openTimes,
  penPhone,
  peopleOn,
  shownDays,
  takeOff,
  timeText,
  whenOn,
} from '@fieldbook/core/call-line';
import { calledBefore, type CalledBefore, hasHistory } from '@fieldbook/core/called-before';
import { finishCallback, moveCallback, nearHints } from '@fieldbook/core/calls';
import { fillText, smsLink } from '@fieldbook/core/confirm';
import { addDays, dayShort, formatDay, formatTime, type HHMM, type ISODate, toISODate, toMinutes } from '@fieldbook/core/dates';
import { normalizePhone } from '@fieldbook/core/duplicates';
import { penTime, type SheetLine } from '@fieldbook/core/printsheet';
import type { Appointment, RouteStop } from '@fieldbook/core/schema';
import { fillLine, listScripts, pickScript, type ScriptBook } from '@fieldbook/core/scripts';
import { groupProblem, saveGroup, settingsOf, withDayHours, withUsualHours } from '@fieldbook/core/settings';
import { firstOpenSeat, isWeekend, nextBookingDays, type SlotRange, slotOfBooking, slotsForDay } from '@fieldbook/core/slots';
import { type OutcomeKey, outcomeStatus } from '@fieldbook/core/tries';
import { type Dispatch, type SetStateAction, useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import { type AppData, type CallRow, makeCtx, myName, scheduleOfData } from '../data';
import { lineStore, type Notice } from './lineStore';
import { applySchedule } from './hours';
import { personOf } from './person';
import { askForNotifications } from './reminders';

export const existingOf = (d: AppData): Existing & { routeStops: readonly RouteStop[] } => ({
  ...noExisting(),
  appointments: d.appointments,
  callbacks: d.callbacks,
  routeDays: d.route_days,
  routeStops: d.route_stops,
  calls: d.call_attempts,
  released: settingsOf(d.settings).history.released,
});

const plain = (e: unknown): string => (e instanceof RuleError ? e.message : 'That did not save. Try again.');
const firstWord = (s: string) => s.trim().split(/\s+/)[0]!.toLowerCase();
const shortName = (name: string) => name.trim().split(/\s+/)[0] || 'They';
const nothing = (c: ChangeSet) => [...Object.values(c.update), ...Object.values(c.insert)].every((rows) => rows.length === 0);

/** "today", "tomorrow", "Mon", or "Mon, Jan 18" when it is more than a week away. */
const dayWords = (day: ISODate, today: ISODate) => (day === today ? 'today' : day === addDays(today, 1) ? 'tomorrow' : day < addDays(today, 7) ? dayShort(day) : formatDay(day));

/** A text with their time in it, ready to send from his own Messages. Nothing when he has texts off, or they aren't to be phoned. */
function textFor(data: AppData, a: Pick<Appointment, 'lead_id' | 'day'> & Partial<Pick<Appointment, 'slot' | 'exact_time' | 'address' | 'kind'>>, label = 'Text them the time'): { link?: Notice['link'] } {
  const lead = data.leads.find((l) => l.id === a.lead_id);
  const { confirm } = settingsOf(data.settings);
  const phone = normalizePhone(lead?.phone ?? '');
  if (!lead || !phone || !confirm.on || lead.do_not_call || lead.do_not_contact) return {};
  const time = a.exact_time ?? a.slot;
  return { link: { label, href: smsLink(phone, fillText(confirm.words.confirm, { name: lead.name, me: myName(data), day: a.day, relative: formatDay(a.day), time: time ? formatTime(time) : null, address: a.address ?? lead.address ?? null, virtual: a.kind === 'virtual' })) } };
}

/**
 * A whole number was typed and he has called it before: the person comes up on
 * the line. Only empty boxes are filled, so nothing he typed is lost, and only
 * when there is one person it can be. More than one, and he picks.
 */
function whoHas(typed: string, line: CallLine, data: AppData): Partial<CallLine> {
  const c = calledBefore(typed, data);
  if (!c || !hasHistory(c) || c.number === line.fresh || c.people.length !== 1) return {};
  const p = c.people[0]!;
  if (line.name.trim() && (!p.name || firstWord(p.name) !== firstWord(line.name))) return {};
  const fill = (from: Partial<Record<LineField, string | null>>): Partial<CallLine> => Object.fromEntries(Object.entries(from).filter(([k, v]) => v && !line[k as LineField].trim()));
  if (p.kind === 'caller') return fill({ name: p.name });
  if (p.kind === 'door') return fill({ name: p.name, address: p.address });
  const known = lineFor(data.leads.find((l) => l.id === p.id)!);
  // Their whole name, not the half he typed: it is the same person.
  return { ...fill({ address: known.address, sponsor: known.sponsor }), name: known.name, leadId: p.id };
}

export function useLine({ data, now, update }: { data: AppData; now: Date; update: Dispatch<SetStateAction<AppData>> }) {
  const store = lineStore(data.ownerId);
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  const { line, notice, problem } = state;
  const moving = state.moving && data.appointments.some((a) => a.id === state.moving && a.status === 'booked') ? state.moving : null;
  const today = toISODate(now);
  const schedule = useMemo(() => scheduleOfData({ settings: data.settings }), [data.settings]);

  const next = useMemo(() => nextBookingDays(today, 2, schedule), [today, schedule]);
  const days = useMemo(() => shownDays(today, next, state.extra), [today, next, state.extra]);
  const active = state.active && days.includes(state.active) ? state.active : days[0]!;
  const leadsById = useMemo(() => new Map(data.leads.map((l) => [l.id, l])), [data.leads]);

  // What the handlers read, always this moment's: two quick keys never work from old rows.
  const at = useRef({ data, now, today, days, active, schedule, update });
  at.current = { data, now, today, days, active, schedule, update };
  const where = useCallback(() => ({ now: at.current.now, shown: at.current.days, active: at.current.active, schedule: at.current.schedule }), []);

  /** Where Enter would put them. Asking for a callback day doesn't move them. */
  const target: Aim = useMemo(() => aim({ ...line, mode: 'book' }, data.appointments, { now, shown: days, active, schedule }), [line, data.appointments, now, days, active, schedule]);
  const kept = state.row && state.row.day >= today && line.time.trim() ? state.row : null;
  const to: Landing | null = target.kind === 'land' ? target : kept;
  const empty = lineEmpty(line);
  const nobody = nobodyYet(line);

  const { name, phone, address, sponsor, leadId } = line;
  const person = useMemo(() => personOf(data, leadId, { name, phone, address, sponsor }), [data, leadId, name, phone, address, sponsor]);
  const before: CalledBefore | null = useMemo(() => {
    const c = calledBefore(phone, data);
    return c && hasHistory(c) && line.fresh !== c.number ? c : null;
  }, [phone, data, line.fresh]);

  /** When the person on the line is already coming up on a sheet. */
  const ahead = useMemo(() => bookingsAhead(leadId, data.appointments, now)[0] ?? null, [leadId, data.appointments, now]);

  // ---- typing
  const put = useCallback(
    (patch: Partial<CallLine>) => {
      const line = { ...store.get().line, ...patch };
      // The clock on a call starts with the first thing he puts on the line.
      line.startedAt = nobodyYet(line) ? null : (line.startedAt ?? Date.now());
      store.set({ line, problem: null });
    },
    [store],
  );

  /** Brings a day to the front, picking it up as an extra one when it isn't there. */
  const showDay = useCallback(
    (day: ISODate) => {
      const { days, today } = at.current;
      if (day < today) return;
      store.set(days.includes(day) ? { active: day } : { active: day, extra: day });
    },
    [store],
  );

  const set = useCallback(
    (field: LineField, value: string) => {
      const was = store.get().line;
      const patch: Partial<CallLine> = { [field]: value };
      if (field === 'phone' && !was.leadId) Object.assign(patch, whoHas(value, was, at.current.data));
      put(patch);
      if (field !== 'notes') return;
      const a = aim({ ...store.get().line, mode: 'book' }, at.current.data.appointments, where());
      if ((a.kind === 'land' || a.kind === 'say') && a.day) showDay(a.day);
    },
    [store, put, where, showDay],
  );

  /** The Time box, letter by letter. Nothing moves until he leaves it. */
  const typeTime = useCallback((typing: string) => store.set({ typing, problem: null }), [store]);
  /** He left the Time box: they go to the time he typed. Nothing in it is the whole slot. */
  const keepTime = useCallback(() => {
    const { typing, row } = store.get();
    if (typing === null) return;
    const { data, schedule, active } = at.current;
    const slotOf = (l: Landing) => slotOfBooking(l.day, l.slot, schedule);
    const time = typing.trim() || (row ? whenOn(row.day, slotOf(row), null, schedule) : '');
    const a = aim({ ...store.get().line, time, mode: 'book' }, data.appointments, { ...where(), active: row?.day ?? active });
    store.set({ typing: null });
    if (a.kind !== 'land') return put({ time });
    // Kept with its date: another day in front must not move them.
    put({ time: whenOn(a.day, slotOf(a), a.exact, schedule) });
    store.set({ row: a });
    showDay(a.day);
  }, [store, put, where, showDay]);

  // ---- who is on the line
  /** Set below: it needs what saves a line. */
  const settle = useRef<() => boolean>(() => true);
  /** Puts someone on the line. What was on it can be put back. */
  const load = useCallback(
    (line: CallLine) => {
      const was = store.get().line;
      const had = was.leadId ? at.current.data.leads.find((l) => l.id === was.leadId) : undefined;
      const base = had ? lineFor(had) : BLANK_LINE;
      const typed = !nobodyYet(was) && LINE_FIELDS.some((f) => f !== 'time' && was[f].trim() !== base[f].trim());
      const back = () => store.set({ line: was, notice: null, problem: null });
      store.set({
        line: nobodyYet(line) ? line : { ...line, startedAt: Date.now() },
        problem: null,
        typing: null,
        ...(line.time.trim() ? {} : { row: null }),
        ...(typed ? { notice: { text: `${was.name.trim() || was.phone.trim() || 'What you typed'} is set aside.`, undoLabel: 'Put it back', undo: back } } : {}),
      });
    },
    [store],
  );
  const startLead = useCallback(
    (id: string, extra: Partial<CallLine> = {}) => {
      const { line } = store.get();
      // Picked from a list, not who the number belongs to: whoever is written on a row is done, and a row he picked first is for this one.
      if (extra.time === undefined && line.leadId !== id && !settle.current()) return;
      const lead = at.current.data.leads.find((l) => l.id === id);
      if (lead) load(lineFor(lead, { ...(nobodyYet(line) ? { time: line.time } : {}), ...extra }));
    },
    [store, load],
  );
  const startCallback = useCallback((row: Pick<CallRow, 'id' | 'leadId'>) => startLead(row.leadId, { callbackId: row.id }), [startLead]);
  const clear = useCallback(() => load(BLANK_LINE), [load]);
  /** The app filled in someone he already has, and it isn't them. The number stays, and this call starts fresh. */
  const notThem = useCallback(() => {
    const { line } = store.get();
    const number = normalizePhone(line.phone);
    if (!number) return;
    const back = () => store.set({ line, notice: null, problem: null });
    const forGood = () => {
      const { update, now } = at.current;
      const { released } = settingsOf(at.current.data.settings).history;
      const say = (d: AppData, released: Record<string, string>) => ({ ...d, settings: saveGroup(d.settings, 'history', { ...settingsOf(d.settings).history, released }, makeCtx(d, now)).rows });
      update((d) => say(d, { ...settingsOf(d.settings).history.released, [number]: new Date().toISOString() }));
      store.set({ notice: { text: 'Whoever had this number before won’t come up again.', undo: () => (update((d) => say(d, released)), store.set({ notice: null })) } });
    };
    store.set({
      line: { ...BLANK_LINE, phone: line.phone, time: line.time, notes: line.notes, fresh: number, startedAt: line.startedAt },
      problem: null,
      notice: { text: 'Someone new on this number.', undo: back, more: { label: 'Every time from now on', run: forGood } },
    });
  }, [store]);

  // ---- saving, and taking it back
  const save = useCallback(
    (changes: ChangeSet, notice: Omit<Notice, 'undo'>, back?: CallLine) => {
      const was = at.current.data;
      const { update } = at.current;
      // The rows this change was made from: a second quick key sees it already done.
      at.current.data = applyChanges(was, changes);
      update((d) => applyChanges(d, changes));
      const undo = () => {
        at.current.data = revertChanges(at.current.data, changes, was);
        update((d) => revertChanges(d, changes, was));
        // What he typed comes back with it, unless he is already on the next one.
        store.set({ notice: null, problem: null, ...(back && lineEmpty(store.get().line) ? { line: back } : {}) });
      };
      store.set({ problem: null, moving: null, notice: { ...notice, undo }, ...(back ? { line: BLANK_LINE, row: null, typing: null } : {}) });
    },
    [store],
  );
  const fail = useCallback((e: unknown) => (store.set({ problem: plain(e) }), false), [store]);

  const finish = useCallback(
    (action: LineAction, key?: OutcomeKey): boolean => {
      const { line } = store.get();
      const { data, now, today, schedule } = at.current;
      try {
        const scriptId = line.scriptId ?? pickScript({ scripts: data.scripts, steps: data.script_steps }, personOf(data, line.leadId, line).leadType)?.script.id ?? null;
        const durationS = line.startedAt ? Math.max(0, Math.round((Date.now() - line.startedAt) / 1000)) : null;
        const done = finishLine(line, action, data.leads, existingOf(data), makeCtx(data, now), { scriptId, durationS });
        const who = shortName(line.name);
        let text: string;
        if (action.kind === 'book') {
          const { to } = action;
          const time = to.exact ? formatTime(to.exact) : slotOfBooking(to.day, to.slot, schedule).printLabel;
          const virtual = done.changes.insert.appointments[0]!.kind === 'virtual';
          if (virtual) askForNotifications();
          text = virtual ? `${who} has a virtual, ${dayName(to.day)} ${time}.` : `${who} is on ${dayName(to.day)}’s sheet, ${time}.`;
        } else if (action.kind === 'now') text = `Virtual started for ${who}. It is on today’s list.`;
        else if (action.kind === 'callback') text = `Call ${line.name.trim() ? who : 'them'} back ${dayWords(action.day, today)}${action.time ? `, ${formatTime(action.time)}` : ''}.`;
        else if (line.leadId) text = `${who}: ${key!.label.toLowerCase()}. ${outcomeStatus(action.outcome, now, true, data.callbacks.find((c) => c.id === line.callbackId)?.due_time)}.`;
        else text = `${line.name.trim() ? `${who}: ${key!.label.toLowerCase()}` : key!.label}. Counted as a dial.`;
        const about = done.appointmentId ? { appointmentId: done.appointmentId } : {};
        const old = action.kind === 'book' ? bookingsAhead(line.leadId, data.appointments, now) : [];
        if (action.kind !== 'book') save(done.changes, { text, ...about }, line);
        else {
          // Already on a sheet: the new time takes the old one's place, unless he says it is a second visit.
          const freed = old.map((a) => takeOff(a, existingOf(data), makeCtx(data, now))).reduce(joinPatches, emptyChanges());
          const both = () => {
            at.current.data = revertChanges(at.current.data, freed, data);
            at.current.update((d) => revertChanges(d, freed, data));
            store.set({ notice: { text: `${who} has both times.` } });
          };
          save(old.length ? joinPatches(done.changes, freed) : done.changes, { text: old.length ? `${text.slice(0, -1)}, instead of ${dayWords(old[0]!.day, today)}.` : text, ...about, ...(old.length ? { more: { label: 'Keep both times', run: both } } : {}) }, line);
          const made = done.changes.insert.appointments[0];
          const { notice } = store.get();
          if (made && notice) store.set({ notice: { ...notice, ...textFor(at.current.data, made) } });
          showDay(action.to.day);
        }
        return true;
      } catch (e) {
        return fail(e);
      }
    },
    [store, save, fail, showDay],
  );

  /** Enter: they go where the Time box says. */
  const enter = useCallback((): boolean => {
    keepTime();
    const { line } = store.get();
    // The slot he picked is not a day to call back: that has its own box.
    if (nobodyYet(line) || line.mode === 'callback') return false;
    const a = aim(line, at.current.data.appointments, where());
    if (a.kind === 'land') return finish({ kind: 'book', to: a });
    if (a.kind === 'callback') return finish({ kind: 'callback', day: a.day, time: a.time });
    if (a.kind === 'now') return finish({ kind: 'now' });
    store.set({ problem: a.kind === 'say' ? a.say : 'What time? Pick a time on the sheet.' });
    return false;
  }, [store, where, finish, keepTime]);

  /**
   * He is going to another row, or on to somebody else. Like on paper, what he
   * wrote stays: they go on the sheet now. False when it can't be saved, and
   * then he stays where he is and reads why.
   */
  settle.current = () => {
    keepTime();
    const { line, row } = store.get();
    if (nobodyYet(line)) {
      if (row || line.time) store.set({ line: BLANK_LINE, row: null, problem: null });
      return true;
    }
    return line.name.trim() && line.time.trim() ? enter() : true;
  };
  const leaveRow = useCallback(() => settle.current(), []);

  const callBack = useCallback((day: ISODate, time: HHMM | null) => finish({ kind: 'callback', day, time }), [finish]);

  /** What he typed for a callback: "mon 4", or a day alone. */
  const readCallback = useCallback((text: string): Aim => aim({ ...BLANK_LINE, time: text, mode: 'callback' }, at.current.data.appointments, where()), [where]);
  /** Keys 1 to 5. Call back asks which day, unless he already wrote one ("cb mon 4"). The time of the row he is on is not one. */
  const outcome = useCallback(
    (key: OutcomeKey): boolean => {
      const { line } = store.get();
      if (nobodyYet(line)) return false;
      if (key.outcome !== 'callback') return finish({ kind: 'outcome', outcome: key.outcome }, key);
      const wrote = (store.get().typing ?? line.time).trim();
      const typed = aim({ ...line, time: /^(cb|c\/b|call ?back)\b/i.test(wrote) ? wrote : '', mode: 'book' }, at.current.data.appointments, where());
      if (typed.kind === 'callback') put({ time: '' });
      if (typed.kind === 'callback') return finish({ kind: 'callback', day: typed.day, time: typed.time });
      put({ mode: 'callback' });
      return false;
    },
    [store, finish, put, where],
  );

  // ---- a callback handled without a call: no dial is counted
  const cbDone = useCallback(() => {
    const { line } = store.get();
    if (line.callbackId) save(finishCallback({ id: line.callbackId, status: 'open' }, makeCtx(at.current.data, at.current.now)), { text: `${shortName(line.name)}’s callback is done.` }, line);
  }, [store, save]);
  const cbMove = useCallback(
    (day: ISODate, time: HHMM | null) => {
      const { line } = store.get();
      const cb = at.current.data.callbacks.find((c) => c.id === line.callbackId);
      if (!cb) return;
      try {
        save(moveCallback(cb, { dueDate: day, dueTime: time }, makeCtx(at.current.data, at.current.now)), { text: `${shortName(line.name)}’s callback moved to ${dayWords(day, at.current.today)}${time ? `, ${formatTime(time)}` : ''}.` }, line);
      } catch (e) {
        fail(e);
      }
    },
    [store, save, fail],
  );

  // ---- the sheet
  /** New hours for one day (null: back to the usual ones), or for every day like it. Why it can't be saved, or null. */
  const setHours = useCallback(
    (day: ISODate, ranges: SlotRange[] | null, every: boolean): string | null => {
      const { data: was, now, update } = at.current;
      const before = settingsOf(was.settings).schedule;
      const next = every && ranges ? withUsualHours(before, day, ranges) : withDayHours(before, day, ranges);
      const wrong = ranges && !ranges.length ? 'Keep at least one time slot.' : groupProblem('schedule', next);
      if (wrong) return wrong;
      const { data, moved } = applySchedule(was, next, now);
      at.current.data = data;
      update((d) => applySchedule(d, next, now).data);
      const undo = () => {
        const back = (d: AppData) => ({ ...revertChanges(d, moved, was), settings: saveGroup(d.settings, 'schedule', before, makeCtx(d, now)).rows });
        at.current.data = back(at.current.data);
        update(back);
        store.set({ notice: null, problem: null });
      };
      const whose = every ? (isWeekend(day) ? 'every weekend' : 'every weekday') : formatDay(day);
      store.set({ problem: null, moving: null, notice: { text: ranges ? `New hours for ${whose}.` : `${whose} is back to your usual hours.`, undo } });
      return null;
    },
    [store],
  );
  const startRow = useCallback(
    (day: ISODate, slot: HHMM): boolean => {
      const { data, schedule } = at.current;
      const seat = firstOpenSeat(day, slot, data.appointments, schedule);
      if (seat === null) return store.set({ problem: 'That time is full. Pick another.' }), false;
      put({ mode: 'book', time: whenOn(day, slotOfBooking(day, slot, schedule), null, schedule) });
      store.set({ row: { day, slot, seat, exact: null }, moving: null });
      showDay(day);
      return true;
    },
    [store, put, showDay],
  );
  /** The first open row of the day in front, or of the next day with one. */
  const startFirst = useCallback((): boolean => {
    const { data, now, active, days, schedule } = at.current;
    for (const day of [active, ...days]) {
      const [first] = openTimes(day, data.appointments, new Map(), now, schedule);
      if (first) return startRow(day, first.slot);
    }
    return false;
  }, [startRow]);
  /** A blank row was picked: he writes there now. Someone from the call list goes on it. False when the row he was on can't be saved yet. */
  const pickRow = useCallback((day: ISODate, slot: HHMM): boolean => settle.current() && startRow(day, slot), [startRow]);
  /** Fixes one box. Gives back what is wrong, or null. */
  const fix = useCallback(
    (appointmentId: string, field: LineField, text: string): string | null => {
      const { data, now, days, schedule } = at.current;
      const a = data.appointments.find((x) => x.id === appointmentId);
      const lead = data.leads.find((l) => l.id === a?.lead_id);
      if (!a || !lead) return 'They aren’t on this sheet any more.';
      try {
        const changes = editCell(a, lead, field, text, existingOf(data), { now, shown: days, schedule }, makeCtx(data, now));
        if (nothing(changes)) return null;
        const day = changes.update.appointments.find((u) => u.id === a.id && u.patch.day)?.patch.day;
        save(changes, { text: day && day !== a.day ? `${shortName(lead.name)} moved to ${dayName(day)}.` : `${shortName(lead.name)}: ${field} changed.`, appointmentId });
        return null;
      } catch (e) {
        return plain(e);
      }
    },
    [save],
  );
  const off = useCallback(
    (appointmentId: string) => {
      const { data, now } = at.current;
      const a = data.appointments.find((x) => x.id === appointmentId);
      if (!a) return;
      try {
        save(takeOff(a, existingOf(data), makeCtx(data, now)), { text: `${shortName(data.leads.find((l) => l.id === a.lead_id)?.name ?? '')} is off ${dayName(a.day)}’s sheet.` });
      } catch (e) {
        fail(e);
      }
    },
    [save, fail],
  );

  /** Move was tapped: the next row he taps, on any day, is their new time. */
  const stopMove = useCallback(() => store.set({ moving: null, notice: null }), [store]);
  const startMove = useCallback(
    (appointmentId: string) => {
      const { data } = at.current;
      const a = data.appointments.find((x) => x.id === appointmentId);
      const lead = data.leads.find((l) => l.id === a?.lead_id);
      if (a && lead) store.set({ moving: a.id, problem: null, notice: { text: `Moving ${shortName(lead.name)}. Pick the new time, on this day or another.`, undoLabel: 'Cancel', undo: stopMove } });
    },
    [store, stopMove],
  );
  const place = useCallback(
    (day: ISODate, slot: HHMM) => {
      const { data, now, today, schedule } = at.current;
      const a = data.appointments.find((x) => x.id === store.get().moving);
      if (!a || (a.day === day && a.slot === slot)) return stopMove();
      const who = shortName(data.leads.find((l) => l.id === a.lead_id)?.name ?? '');
      const words = slotOfBooking(day, slot, schedule).printLabel;
      try {
        if (day < today) throw new RuleError(`${formatDay(day)} has passed.`);
        const seat = firstOpenSeat(day, slot, data.appointments.filter((x) => x.id !== a.id), schedule);
        if (seat === null) throw new RuleError(`${words} is full.`);
        // The same hour on another day keeps the exact time.
        const into = slotsForDay(day, schedule).find((s) => s.key === slot);
        const exactTime = a.exact_time && into && toMinutes(a.exact_time) >= toMinutes(into.start) && toMinutes(a.exact_time) < toMinutes(into.end) ? a.exact_time : null;
        save(moveAppointment(a, { day, slot, seat, exactTime }, existingOf(data), makeCtx(data, now)), { text: `${who} moved to ${dayName(day)}, ${exactTime ? formatTime(exactTime) : words}.`, appointmentId: a.id, ...textFor(data, { ...a, day, slot, exact_time: exactTime }, 'Text them the new time') });
        showDay(day);
      } catch (e) {
        store.set({ notice: { text: `${plain(e)} Pick another time for ${who}.`, undoLabel: 'Cancel', undo: stopMove } });
      }
    },
    [store, stopMove, save, showDay],
  );

  const hints = useMemo(() => {
    const here = person.lat !== null && person.lng !== null ? { lat: person.lat, lng: person.lng } : null;
    return new Map(days.map((d) => [d, nearHints(d, here, data.appointments, leadsById, schedule)]));
  }, [days, person.lat, person.lng, data.appointments, leadsById, schedule]);
  const sheetOf = useCallback((day: ISODate): SheetLine[] => liveSheet(day, data.appointments, leadsById, empty ? null : line, to, schedule), [data.appointments, leadsById, empty, line, to, schedule]);
  /** The open times of each day, best ones first. */
  const open = useMemo(() => new Map(days.map((d) => [d, openTimes(d, data.appointments, hints.get(d) ?? new Map(), now, schedule)])), [days, data.appointments, hints, now, schedule]);
  const counts = useMemo(() => new Map(days.map((d) => [d, peopleOn(d, data.appointments)])), [days, data.appointments]);

  // ---- the script
  const book: ScriptBook = useMemo(() => ({ scripts: data.scripts, steps: data.script_steps }), [data.scripts, data.script_steps]);
  const scripts = useMemo(() => listScripts(book), [book]);
  const auto = useMemo(() => pickScript(book, person.leadType), [book, person.leadType]);
  const script = scripts.find((s) => s.script.id === line.scriptId) ?? auto;
  const step = script ? Math.min(line.step, Math.max(0, script.steps.length - 1)) : 0;
  const offer = useMemo(() => offerTimes(active, data.appointments, hints.get(active) ?? new Map(), now, schedule), [active, data.appointments, hints, now, schedule]);
  const [time1, time2] = to?.exact ? [penTime(to.exact), penTime(offer?.find((t) => t !== to.exact) ?? '19:00')] : offer ? offer.map(penTime) : ['5:30', '7:00'];
  const offerDay = to?.exact ? to.day : active;
  /** What fills the blanks in anything he reads out. */
  const who = { me: myName(data), name: line.name.trim() || null, sponsor: person.sponsor, time1: time1!, time2: time2!, day: offerDay === today ? 'today' : offerDay === addDays(today, 1) ? 'tomorrow' : dayName(offerDay) };
  const say = script?.steps[step] ? fillLine(script.steps[step]!.line, who) : '';

  const tidyPhone = useCallback(() => {
    const { line } = store.get();
    const nice = penPhone(line.phone);
    if (nice !== line.phone) store.set({ line: { ...line, phone: nice } });
  }, [store]);
  const dismiss = useCallback(() => store.set({ notice: null }), [store]);
  const chooseScript = useCallback((id: string | null) => put({ scriptId: id, step: 0 }), [put]);
  const setStep = useCallback((n: number) => put({ step: n }), [put]);

  /** What the Time box says: the exact time, or his own words while they aren't one. */
  const time = state.typing ?? (to?.exact && target.kind === 'land' ? timeText(to.day, { start: to.exact, end: to.exact }, to.exact, schedule) : target.kind === 'land' ? '' : line.time);

  return {
    line,
    time,
    empty,
    /** Nobody to end a call with: nothing is written, or only a row was picked. */
    nobody,
    notice,
    problem,
    person,
    before,
    ahead,
    target,
    to,
    today,
    days,
    day: active,
    counts,
    open,
    hints,
    leadsById,
    schedule,
    sheetOf,
    showDay,
    set,
    typeTime,
    keepTime,
    put,
    tidyPhone,
    startCallback,
    startLead,
    clear,
    notThem,
    enter,
    callBack,
    outcome,
    cbDone,
    cbMove,
    setHours,
    pickRow,
    startFirst,
    leaveRow,
    readCallback,
    fix,
    off,
    moving,
    startMove,
    stopMove,
    place,
    dismiss,
    scripts,
    script,
    autoScriptId: auto?.script.id ?? null,
    step,
    say,
    who,
    chooseScript,
    setStep,
  };
}
export type Desk = ReturnType<typeof useLine>;
