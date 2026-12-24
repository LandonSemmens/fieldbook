/**
 * Everything on the line during a Call Clinic call, in one place, for both the
 * phone and the PC layouts: who is on the line, the script, his notes, picking
 * a seat, the exact time and address, the outcome keys, callbacks, and Undo.
 *
 * Writes go through the rules in @fieldbook/core (resolveCall and friends) and
 * land in memory through `update`; the database layer replaces that later.
 * Undo takes the same change set back out (revertChanges).
 */
import { settingsOf } from '@fieldbook/core/settings';
import { callbackDateFrom, matchOnBoard, parseExact, readNotes, type ReadNotes } from '@fieldbook/core/notes';
import { type CallAction, type ChangeSet, type Draft as RuleDraft, emptyChanges, type Existing, noExisting, resolveCall, RuleError } from '@fieldbook/core/booking';
import {
  addCallbackFor,
  assertCanCall,
  boardPairs,
  finishCallback,
  moveCallback,
  nearHints,
  type NearHint,
  startVirtualNowFor,
} from '@fieldbook/core/calls';
import { addDays, dayShort, formatDay, formatTime, type HHMM, type ISODate, toISODate, weekday } from '@fieldbook/core/dates';
import type { AppointmentKind, Lead } from '@fieldbook/core/schema';
import { type OutcomeKey, outcomeStatus } from '@fieldbook/core/tries';
import { fillLine, listScripts, pickScript, type ScriptBook, type ScriptView } from '@fieldbook/core/scripts';
import { firstOpenSeat, slotAt, slotForAnyTime, slotText } from '@fieldbook/core/slots';
import { type Dispatch, type SetStateAction, useCallback, useMemo, useRef, useState } from 'react';
import type { SeatMatch, SeatRef } from '../components/BookingBoard';
import { applyChanges, revertChanges } from '@fieldbook/core/apply';
import { type AppData, type CallRow, makeCtx, scheduleOfData, myName } from '../data';
import { BLANK_DRAFT, type Draft, personOf, type PersonView } from './person';

/** 17:30 as he writes it on the sheet: 5:30. */
const clockText = (hhmm: string) => formatTime(hhmm as HHMM).replace(/ (am|pm)$/i, '');

/** The time as he would type it, with am or pm only when leaving it out would mean another time. */
const exactText = (t: HHMM, day: ISODate) => (parseExact(clockText(t), day) === t ? clockText(t) : formatTime(t));

export const existingOf = (d: AppData): Existing => ({ ...noExisting(), appointments: d.appointments, callbacks: d.callbacks, routeDays: d.route_days, routeStops: d.route_stops, calls: d.call_attempts, released: settingsOf(d.settings).history.released });

export interface Banner {
  text: string;
  undo?: () => void;
}

export interface Booked {
  seat: SeatRef;
  as: AppointmentKind;
  exact: string;
  address: string;
  changes: ChangeSet;
  /** The data as it stood just before this booking, so Undo and a changed time start from the same place. */
  before: AppData;
  error: string | null;
  /** "Thu, Jan 14, 5–6 pm" */
  where: string;
}

export interface CallbackEditor {
  /** move: change the callback he already has, no call made. new: they asked for a callback on this call. */
  mode: 'move' | 'new';
  date: ISODate;
  time: HHMM | null;
  note: string;
  error: string | null;
}

interface Session {
  leadId: string | null;
  callback: CallRow | null;
  startedAt: number;
}

export interface DeskInput {
  data: AppData;
  now: Date;
  update: Dispatch<SetStateAction<AppData>>;
}

export function useCallDesk({ data, now, update }: DeskInput) {
  const dataRef = useRef(data);
  dataRef.current = data;
  const today = toISODate(now);
  const schedule = scheduleOfData(data);

  const [session, setSession] = useState<Session | null>(null);
  const [draft, setDraft] = useState<Draft>(BLANK_DRAFT);
  const [notes, setNotes] = useState('');
  const [scriptChoice, setScriptChoice] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [pairPick, setPairPick] = useState<number | null>(null);
  const [as, setAs] = useState<AppointmentKind>('visit');
  const [booked, setBooked] = useState<Booked | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [cb, setCb] = useState<CallbackEditor | null>(null);
  const [peek, setPeek] = useState('');
  const [picked, setPicked] = useState<string | null>(null);

  const person: PersonView = useMemo(() => personOf(data, session?.leadId ?? null, draft), [data, session?.leadId, draft]);
  const typed: ReadNotes = useMemo(() => readNotes(notes), [notes]);

  // ---- the board
  const pairs = useMemo(() => boardPairs(today, 3, schedule), [today, schedule]);
  const autoPair = useMemo(() => {
    if (!typed.time) return 0;
    const i = pairs.findIndex((p) => p.some((d) => weekday(d) === typed.time!.weekday));
    return i < 0 ? 0 : i;
  }, [pairs, typed.time]);
  const pairIdx = pairPick ?? autoPair;
  const pair = pairs[pairIdx] ?? pairs[0]!;
  // Booked on a day the board isn't showing: show that day, so he can see it.
  const offBoard = booked && !pair.includes(booked.seat.day) ? booked.seat.day : null;
  const boardDays = useMemo(() => (offBoard ? [offBoard, pair[0]].sort() : pair), [offBoard, pair]);
  const match: SeatMatch | null = useMemo(() => matchOnBoard(typed.time, boardDays, schedule), [typed.time, boardDays, schedule]);
  const leadsById = useMemo(() => new Map(data.leads.map((l) => [l.id, l])), [data.leads]);
  const hints = useMemo(() => {
    const out = new Map<ISODate, ReadonlyMap<HHMM, NearHint>>();
    for (const d of boardDays) out.set(d, nearHints(d, person.lat !== null && person.lng !== null ? { lat: person.lat, lng: person.lng } : null, data.appointments, leadsById, schedule));
    return out;
  }, [boardDays, person.lat, person.lng, data.appointments, leadsById, schedule]);

  // ---- the script
  const book: ScriptBook = useMemo(() => ({ scripts: data.scripts, steps: data.script_steps }), [data.scripts, data.script_steps]);
  const scripts: ScriptView[] = useMemo(() => listScripts(book), [book]);
  const auto = useMemo(() => pickScript(book, person.leadType), [book, person.leadType]);
  const script = scripts.find((s) => s.script.id === scriptChoice) ?? auto;
  const stepNo = script ? Math.min(step, script.steps.length - 1) : 0;
  const [first, second] = match ? [formatTime(match.exact).replace(/ (am|pm)$/, ''), '7:00'] : ['5:30', '7:00'];
  const line = script?.steps[stepNo]
    ? fillLine(script.steps[stepNo]!.line, { me: myName(data), name: person.name || null, sponsor: person.sponsor, time1: first, time2: second })
    : '';

  const canCall = !person.doNotCall;

  // ---- starting and ending a call
  const begin = useCallback((s: Session, d: Draft = BLANK_DRAFT) => {
    setSession(s);
    setDraft(d);
    setNotes('');
    setScriptChoice(null);
    setStep(0);
    setPairPick(null);
    setAs('visit');
    setBooked(null);
    setBanner(null);
    setCb(null);
    setPeek('');
    setPicked(null);
  }, []);
  const startCallback = useCallback((row: CallRow) => begin({ leadId: row.leadId, callback: row, startedAt: Date.now() }), [begin]);
  const startLead = useCallback((leadId: string) => begin({ leadId, callback: null, startedAt: Date.now() }), [begin]);
  const startNew = useCallback((d?: Draft) => begin({ leadId: null, callback: null, startedAt: Date.now() }, d), [begin]);
  const end = useCallback(() => {
    setSession(null);
    setBooked(null);
    setCb(null);
    setPeek('');
    setPicked(null);
  }, []);

  const durationS = () => (session ? Math.max(0, Math.round((Date.now() - session.startedAt) / 1000)) : null);
  const extras = () => ({ scriptId: script?.script.id ?? null, durationS: durationS() });

  /** Applies a change set and gives back an Undo for it. */
  const applyUndoable = useCallback(
    (changes: ChangeSet): (() => void) => {
      const before = dataRef.current;
      update((d) => applyChanges(d, changes));
      return () => update((d) => revertChanges(d, changes, before));
    },
    [update],
  );

  const fail = (e: unknown): string => (e instanceof RuleError ? e.message : 'That did not save. Try again.');

  // ---- picking a seat
  const personForRules = (base: AppData): { lead: Lead } | { draft: RuleDraft } => {
    const lead = session?.leadId ? base.leads.find((l) => l.id === session.leadId) : undefined;
    if (lead) return { lead };
    return {
      draft: {
        name: draft.name,
        phone: draft.phone,
        address: draft.address,
        sponsor: draft.sponsor,
        possible: typed.possible,
        spotIt: typed.spotIt,
        notes: typed.notes,
      },
    };
  };

  const commitBooking = useCallback(
    (seat: SeatRef, exactText: string, address: string, kind: AppointmentKind, prev: Booked | null) => {
      const before = prev ? prev.before : dataRef.current;
      const slot = slotAt(seat.day, seat.slot as HHMM, schedule);
      const where = `${formatDay(seat.day)}, ${slot ? slotText(slot) : seat.slot}`;
      const keep = (error: string) => setBooked(prev ? { ...prev, exact: exactText, address, error } : { seat, as: kind, exact: exactText, address, changes: emptyChanges(), before, error, where });
      const exact = parseExact(exactText, seat.day);
      if (exact === 'bad') return keep('Type the time like 5:30.');
      try {
        if (kind === 'virtual' && (typed.doNotCall || person.doNotCall)) throw new RuleError(`${person.name || 'They'} are marked Do not call.`);
        const p = personForRules(before);
        const r = resolveCall(p, { kind: 'book', as: kind, day: seat.day, slot: seat.slot, seat: seat.seat, exactTime: exact, address }, existingOf(before), makeCtx(before, now), extras());
        // "DNC" typed in the notes: the visit stays, the phone stops.
        if (typed.doNotCall) {
          for (const l of r.changes.insert.leads) l.do_not_call = 1;
          if ('lead' in p && !p.lead.do_not_call) r.changes.update.leads.push({ id: p.lead.id, patch: { do_not_call: 1 } });
        }
        update((d) => applyChanges(prev ? revertChanges(d, prev.changes, prev.before) : d, r.changes));
        setBooked({ seat, as: kind, exact: exactText, address, changes: r.changes, before, error: null, where });
        setPeek('');
      } catch (e) {
        keep(fail(e));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [update, now, draft, typed, person.doNotCall, person.name, session, script],
  );

  const pickSeat = useCallback(
    (seat: SeatRef) => {
      const at = seat.exact ?? (match && match.day === seat.day && match.slot === seat.slot ? match.exact : null);
      const exact = at ? exactText(at, seat.day) : '';
      if (booked) {
        // Tapping the seat just added takes it back.
        if (booked.seat.day === seat.day && booked.seat.slot === seat.slot && booked.seat.seat === seat.seat) return undoBooked();
        // Another seat moves the booking there.
        return commitBooking(seat, exact, booked.address, booked.as, booked);
      }
      if (!session) {
        setPeek('Start a call first. Pick a callback or a new call, then tap a seat.');
        return;
      }
      if (!person.leadId && !person.name) {
        setPeek('Add a name first. They go on the sheet when they pick a time.');
        return;
      }
      commitBooking(seat, exact, person.address ?? '', as, null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [booked, session, person.leadId, person.name, person.address, match, as, commitBooking],
  );

  const editBooked = useCallback(
    (patch: Partial<Pick<Booked, 'exact' | 'address'>>) => {
      if (!booked) return;
      // A time in another slot takes them to that slot, any hour of the day.
      const time = patch.exact === undefined ? null : parseExact(patch.exact, booked.seat.day);
      let seat = booked.seat;
      if (time && time !== 'bad') {
        const slot = slotForAnyTime(seat.day, time, schedule).key;
        if (slot !== seat.slot) {
          const open = firstOpenSeat(seat.day, slot, booked.before.appointments, schedule);
          if (open === null) return setBooked({ ...booked, exact: patch.exact!, error: `${schedule.seats === 1 ? 'Someone is' : `${schedule.seats} people are`} already booked at ${formatTime(time)}.` });
          seat = { day: seat.day, slot, seat: open };
        }
      }
      commitBooking(seat, patch.exact ?? booked.exact, patch.address ?? booked.address, booked.as, booked);
    },
    [booked, commitBooking],
  );

  const undoBooked = useCallback(() => {
    if (!booked) return;
    const b = booked;
    update((d) => revertChanges(d, b.changes, b.before));
    setBooked(null);
  }, [booked, update]);

  /** "Next call": the booking stays, and the banner keeps an Undo for it. */
  const nextCall = useCallback(() => {
    if (!booked) return;
    const b = booked;
    setBanner({
      text: `${person.name || 'They'} ${b.as === 'virtual' ? 'booked a virtual' : 'booked'}, ${b.where}${b.exact ? ` at ${formatTime(parseExact(b.exact, b.seat.day) as HHMM)}` : ''}.`,
      undo: () => {
        update((d) => revertChanges(d, b.changes, b.before));
        setBanner(null);
      },
    });
    end();
  }, [booked, person.name, update, end]);

  // ---- the keys under "No time picked?"
  const chooseOutcome = useCallback(
    (key: OutcomeKey) => {
      if (!canCall) return;
      if (key.outcome === 'callback') {
        const existingCb = session?.callback;
        const typedDate = callbackDateFrom(typed.callback, today);
        setCb({
          mode: 'new',
          date: typedDate ?? (existingCb ? existingCb.dueDate : addDays(today, weekday(addDays(today, 1)) === 0 ? 2 : 1)),
          time: typed.callback?.time ?? (existingCb?.dueTime as HHMM | null) ?? null,
          note: '',
          error: null,
        });
        return;
      }
      const action: CallAction = { kind: 'outcome', outcome: key.outcome as 'no_answer' | 'voicemail' | 'not_interested' | 'wrong_number', notes: notes.trim() || null };
      const wrongNumber = key.outcome === 'wrong_number';
      try {
        const r = resolveCall(personForRules(dataRef.current), action, existingOf(dataRef.current), makeCtx(dataRef.current, now), extras());
        const text = outcomeStatus(key.outcome, now, r.saved, session?.callback?.dueTime as HHMM | null | undefined);
        if (r.saved) {
          const undo = applyUndoable(r.changes);
          setBanner({ text: `${person.name || 'They'}: ${key.label.toLowerCase()}. ${text}`, undo: () => (undo(), setBanner(null)) });
        } else {
          // No lead is made, but the call is remembered by its number and counts as a dial. Undo takes it back.
          const undo = applyUndoable(r.changes);
          setBanner({ text: `${key.label}. ${text}`, undo: () => (undo(), setBanner(null)) });
        }
        void wrongNumber;
        end();
      } catch (e) {
        setPeek(fail(e));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canCall, session, typed, today, notes, now, applyUndoable, end, person.name, script, draft],
  );

  // ---- callbacks
  const openMove = useCallback(() => {
    const row = session?.callback;
    if (!row || !canCall) return;
    setCb({ mode: 'move', date: row.dueDate, time: (row.dueTime as HHMM | null) ?? null, note: '', error: null });
  }, [session, canCall]);
  const editCb = useCallback((patch: Partial<CallbackEditor>) => setCb((c) => (c ? { ...c, ...patch, error: null } : c)), []);
  const closeCb = useCallback(() => setCb(null), []);

  const saveCallback = useCallback(() => {
    if (!cb) return;
    try {
      const ctx = makeCtx(dataRef.current, now);
      let changes: ChangeSet;
      if (cb.mode === 'move' && session?.callback) {
        changes = moveCallback({ id: session.callback.id, status: 'open', due_time: session.callback.dueTime }, { dueDate: cb.date, dueTime: cb.time, note: cb.note || undefined }, ctx);
      } else if (session?.leadId) {
        const lead = dataRef.current.leads.find((l) => l.id === session.leadId)!;
        changes = resolveCall({ lead }, { kind: 'callback', dueDate: cb.date, dueTime: cb.time, note: cb.note }, existingOf(dataRef.current), ctx, extras()).changes;
      } else {
        const r = resolveCall(personForRules(dataRef.current), { kind: 'callback', dueDate: cb.date, dueTime: cb.time, note: cb.note }, existingOf(dataRef.current), ctx, extras());
        changes = r.changes;
      }
      const undo = applyUndoable(changes);
      const when = `${cb.date === today ? 'today' : cb.date === addDays(today, 1) ? 'tomorrow' : dayShort(cb.date)}${cb.time ? ` ${formatTime(cb.time)}` : ''}`;
      setBanner({ text: `${person.name || 'They'}: callback ${cb.mode === 'move' ? 'moved to' : 'set for'} ${when}.`, undo: () => (undo(), setBanner(null)) });
      end();
    } catch (e) {
      setCb({ ...cb, error: fail(e) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cb, session, now, today, applyUndoable, end, person.name, draft, typed, script]);

  const markDone = useCallback(() => {
    const row = session?.callback;
    if (!row) return;
    const undo = applyUndoable(finishCallback({ id: row.id, status: 'open' }, makeCtx(dataRef.current, now)));
    setBanner({ text: `${person.name}: callback finished.`, undo: () => (undo(), setBanner(null)) });
    end();
  }, [session, now, applyUndoable, end, person.name]);

  /** A callback for someone he already has, with no call (a dial is not counted). */
  const addCallbackOnly = useCallback(
    (leadId: string, date: ISODate, time: HHMM | null, note: string): string | null => {
      try {
        const lead = dataRef.current.leads.find((l) => l.id === leadId);
        if (!lead) return 'Pick someone first.';
        assertCanCall(lead);
        const undo = applyUndoable(addCallbackFor(lead, { kind: 'callback', dueDate: date, dueTime: time, note }, existingOf(dataRef.current), makeCtx(dataRef.current, now)));
        setBanner({ text: `${lead.name}: callback set for ${date === today ? 'today' : dayShort(date)}${time ? ` ${formatTime(time)}` : ''}.`, undo: () => (undo(), setBanner(null)) });
        return null;
      } catch (e) {
        return fail(e);
      }
    },
    [applyUndoable, now, today],
  );

  /** "Start one now": a virtual on today's list, no seat. */
  const startVirtualNow = useCallback(
    (target: { leadId: string } | { draft: Draft }): string | null => {
      try {
        const ctx = makeCtx(dataRef.current, now);
        const who: { lead: Lead } | { draft: RuleDraft } =
          'leadId' in target
            ? { lead: dataRef.current.leads.find((l) => l.id === target.leadId)! }
            : { draft: { name: target.draft.name, phone: target.draft.phone, address: target.draft.address, sponsor: target.draft.sponsor } };
        if ('draft' in who && !who.draft.name.trim()) return 'Add a name first.';
        const r = startVirtualNowFor(who, ctx);
        const undo = applyUndoable(r.changes);
        const name = 'lead' in who ? who.lead.name : who.draft.name;
        setBanner({ text: `Virtual started for ${name}. It is on today's list.`, undo: () => (undo(), setBanner(null)) });
        return null;
      } catch (e) {
        return fail(e);
      }
    },
    [applyUndoable, now],
  );

  return {
    // who and what
    active: session !== null,
    session,
    person,
    draft,
    setDraft,
    typed,
    notes,
    setNotes,
    canCall,
    // script
    scripts,
    script,
    autoScriptId: auto?.script.id ?? null,
    stepNo,
    line,
    setStep,
    chooseScript: (id: string) => (setScriptChoice(id), setStep(0)),
    // board
    pairs,
    pairIdx,
    setPairIdx: (i: number) => (setPairPick(i), setBooked(null)),
    boardDays,
    as,
    setAs,
    match,
    hints,
    leadsById,
    peek,
    setPeek,
    picked,
    setPicked,
    booked,
    pickSeat,
    editBooked,
    undoBooked,
    nextCall,
    // outcomes and callbacks
    chooseOutcome,
    cb,
    openMove,
    editCb,
    closeCb,
    saveCallback,
    markDone,
    addCallbackOnly,
    startVirtualNow,
    // starting and ending
    startCallback,
    startLead,
    startNew,
    end,
    banner,
    setBanner,
  };
}

export type CallDesk = ReturnType<typeof useCallDesk>;

