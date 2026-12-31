/**
 * The day sheet on the screen: the same rows, columns and borders that print
 * (PrintSheet.tsx), and he writes right on it. A click on a blank row opens all
 * its boxes; Enter puts them on the sheet. Everyone already there can be fixed
 * box by box. Arrow keys move around it, Enter opens a box.
 */
import { cellText, LINE_FIELDS, LINE_ID, type LineField } from '@fieldbook/core/call-line';
import type { NearHint } from '@fieldbook/core/calls';
import { type HHMM, type ISODate, toISODate } from '@fieldbook/core/dates';
import { type PrintRow, type SheetLine, sheetMeta } from '@fieldbook/core/printsheet';
import { OUTCOME_KEYS } from '@fieldbook/core/tries';
import { type KeyboardEvent, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Icon } from '../components/icons';
import type { AppData } from '../data';
import { FIELD_NAMES, focusBox } from './Line';
import { COLS } from './PrintSheet';
import { usePrinted } from './printing';
import './calls.css';
import './simple.css';
import type { Desk } from './useLine';

const CELL: Record<LineField, keyof PrintRow> = { time: 'exact', name: 'name', address: 'addr', phone: 'phone', sponsor: 'sponsor', notes: 'notes' };

interface Open {
  id: string;
  /** Null while he is on the buttons at the end of the row. */
  field: LineField | null;
}

export function LiveSheet({ day, desk, data, now, onFixing, onPerson, onHours, hoursOpen }: { /** Opens the hours of this day. */ onHours: (day: ISODate) => void; hoursOpen: boolean; day: ISODate; desk: Desk; data: AppData; now: Date; /** Whose box is open, or null. */ onFixing: (name: string | null) => void; onPerson: (leadId: string) => void }) {
  const { sheetOf, hints, leadsById, pickRow, leaveRow, fix, off, schedule, notice, moving, startMove, stopMove, place } = desk;
  const lines = useMemo(() => sheetOf(day), [sheetOf, day]);
  const near = hints.get(day);
  const [open, setOpen] = useState<Open | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Whose X he pressed. Nobody comes off the sheet until he says so. */
  const [asking, setAsking] = useState<string | null>(null);
  const [pos, setPos] = useState<[number, number]>([0, 1]);
  const table = useRef<HTMLTableElement>(null);
  /** A box he left with something that can't be saved. It stays open with his words until he fixes it or presses Escape. */
  const stuck = useRef(false);
  const stick = useCallback((on: boolean) => void (stuck.current = on), []);
  const meta = sheetMeta(day, lines.map((l) => l.row), false, toISODate(now));

  const apptOf = useMemo(() => new Map(data.appointments.map((a) => [a.id, a])), [data.appointments]);
  const focusCell = (r: number, c: number) => table.current?.querySelector<HTMLElement>(`[data-at="${r},${c}"]`)?.focus();

  // The row they would land on is always in sight.
  const landing = lines.findIndex((l) => l.id === LINE_ID);
  useEffect(() => {
    if (landing >= 0) table.current?.querySelector(`[data-row="${landing}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [landing]);

  // Escape lets go of someone he picked up.
  useEffect(() => {
    if (!moving) return;
    setOpen(null);
    setAsking(null);
    const key = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && stopMove();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [moving, stopMove]);
  /** How many are in each slot, not counting the one being moved. */
  const taken = useMemo(() => {
    const n = new Map<string, number>();
    for (const l of lines) if (l.id && l.id !== moving && l.id !== LINE_ID) n.set(l.slot.key, (n.get(l.slot.key) ?? 0) + 1);
    return n;
  }, [lines, moving]);

  /** Someone picked from the call list, with no time yet: the row he clicks is theirs, and only the time is left to type. */
  const waiting = !desk.nobody && !desk.to;
  /** He writes on this row now, starting in the box he clicked. */
  const write = useCallback(
    (slot: HHMM, field: LineField) => {
      const desk = table.current?.closest('.fb-desk');
      let ok = false;
      // The boxes are there before the next letter comes.
      flushSync(() => void (ok = pickRow(day, slot)));
      if (ok) focusBox(desk, waiting ? 'time' : field);
    },
    [pickRow, day, waiting],
  );

  const act = useCallback(
    (l: SheetLine, field: LineField) => {
      if (stuck.current) return table.current?.querySelector<HTMLElement>('.fb-live__box')?.focus();
      setError(null);
      if (moving) return place(day, l.slot.key);
      // Whoever he was writing down goes on the sheet first.
      if (l.id) return void (leaveRow() && setOpen({ id: l.id, field }));
      write(l.slot.key, field);
    },
    [leaveRow, write, day, moving, place],
  );
  const another = useCallback((slot: HHMM) => void write(slot, 'name'), [write]);

  /** Saves a box. False when it can't be saved as typed. */
  const save = useCallback(
    (id: string, field: LineField, text: string): boolean => {
      const wrong = fix(id, field, text);
      setError(wrong);
      return wrong === null;
    },
    [fix],
  );

  const fixing = open ? lines.find((l) => l.id === open.id)?.row.name.trim() || null : null;
  useEffect(() => {
    onFixing(fixing);
    return () => onFixing(null);
  }, [fixing, onFixing]);

  const keys = (e: KeyboardEvent<HTMLTableElement>) => {
    const cell = e.target as HTMLElement;
    if (!cell.dataset['at']) return;
    const [r, c] = cell.dataset['at'].split(',').map(Number) as [number, number];
    const go = { ArrowUp: [r - 1, c], ArrowDown: [r + 1, c], ArrowLeft: [r, c - 1], ArrowRight: [r, c + 1], Home: [r, 0], End: [r, 5] }[e.key];
    if (go) {
      e.preventDefault();
      const to: [number, number] = [Math.max(0, Math.min(lines.length - 1, go[0]!)), Math.max(0, Math.min(5, go[1]!))];
      setPos(to);
      focusCell(...to);
      return;
    }
    const l = lines[r];
    if (!l || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      e.stopPropagation();
      act(l, LINE_FIELDS[c]!);
    } else if (e.key === 'Delete' && l.id && l.id !== LINE_ID) {
      e.preventDefault();
      setAsking(l.id);
    }
  };

  const [r0, c0] = [Math.min(pos[0], lines.length - 1), pos[1]];
  return (
    <div className="fb-print fb-live">
      <SheetTop dateLine={meta.dateLine} madeLine={meta.madeLine} />
      {error ? (
        <p className="fb-live__error" role="alert">
          {error}
        </p>
      ) : null}
      <table className="fb-c-pagetable fb-live__table" role="grid" aria-label={`Sheet for ${meta.dateLine}`} ref={table} onKeyDown={keys}>
        <colgroup>
          {COLS.map((w, i) => (
            <col key={i} style={{ width: `${Number.parseFloat(w) * (1 - ACTS)}%` }} />
          ))}
          <col style={{ width: `${ACTS * 100}%` }} />
        </colgroup>
        <thead>
          <tr>
            {LINE_FIELDS.map((f) => (
              <th key={f} scope="col">
                {FIELD_NAMES[f]}
              </th>
            ))}
            <td className="fb-live__acts">
              <span>
                <button type="button" className="fb-live__tool" aria-expanded={hoursOpen} aria-label={`Hours for ${meta.dateLine}`} title="Change the hours on this sheet" onClick={() => onHours(day)}>
                  Hours
                </button>
              </span>
            </td>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, r) => {
            const next = lines[r + 1];
            const lastOfSlot = !next || next.slot.key !== l.slot.key;
            const blankBefore = r > 0 && lines[r - 1]!.slot.key === l.slot.key && !lines[r - 1]!.id;
            const field = open && open.id === l.id ? open.field : undefined;
            if (l.id === LINE_ID) return <WriteRow key={LINE_ID} l={l} r={r} desk={desk} />;
            return (
              <Row
                key={l.id ?? `${l.slot.key}-${l.nth}`}
                l={l}
                r={r}
                tab={r === r0 ? c0 : null}
                near={!l.id && !blankBefore ? near?.get(l.slot.key) : undefined}
                fresh={notice?.appointmentId === l.id && l.id !== null}
                more={lastOfSlot && l.id !== null && l.nth + 1 < schedule.seats}
                field={field}
                text={field && l.id ? textOf(l.id, field) : ''}
                act={act}
                another={another}
                save={save}
                setOpen={setOpen}
                off={off}
                asking={asking !== null && asking === l.id}
                setAsking={setAsking}
                startMove={startMove}
                stopMove={stopMove}
                drop={place}
                day={day}
                moving={moving === null ? null : moving === l.id ? 'this' : (r === 0 || lines[r - 1]!.slot.key !== l.slot.key) && (taken.get(l.slot.key) ?? 0) < schedule.seats ? 'here' : 'other'}
                onPerson={onPerson}
                leadId={l.id ? (apptOf.get(l.id)?.lead_id ?? null) : null}
                focusCell={focusCell}
                clearError={setError}
                stick={stick}
              />
            );
          })}
        </tbody>
      </table>
    </div>
  );

  function textOf(id: string, field: LineField): string {
    const a = apptOf.get(id);
    const lead = a && leadsById.get(a.lead_id);
    return a && lead ? cellText(a, lead, field, schedule) : '';
  }
}

/** The part of the width that Move and Remove take. They are beside the paper, not on it. */
const ACTS = 0.1;
/** Dragging a row is for a mouse. */
const canDrag = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;

interface RowProps {
  l: SheetLine;
  r: number;
  /** The one box in the table the Tab key stops at, when it is in this row. */
  tab: number | null;
  near: NearHint | undefined;
  /** What he just did was this row. */
  fresh: boolean;
  /** Everyone's seat is taken in the rows, but one more fits. */
  more: boolean;
  /** The open box; null on the row's buttons; undefined when the row is closed. */
  field: LineField | null | undefined;
  text: string;
  leadId: string | null;
  act: (l: SheetLine, field: LineField) => void;
  another: (slot: HHMM) => void;
  save: (id: string, field: LineField, text: string) => boolean;
  setOpen: (o: Open | null) => void;
  off: (id: string) => void;
  /** The X was pressed on this row. */
  asking: boolean;
  setAsking: (id: string | null) => void;
  startMove: (id: string) => void;
  stopMove: () => void;
  drop: (day: ISODate, slot: HHMM) => void;
  day: ISODate;
  /** Someone is being moved: this row, the first row of a time with room, or neither. */
  moving: 'this' | 'here' | 'other' | null;
  onPerson: (leadId: string) => void;
  focusCell: (r: number, c: number) => void;
  clearError: (e: null) => void;
  /** The open box was left with something that can't be saved. */
  stick: (on: boolean) => void;
}

const same = (a: RowProps, b: RowProps) =>
  a.r === b.r && a.tab === b.tab && a.fresh === b.fresh && a.more === b.more && a.field === b.field && a.text === b.text && a.near === b.near && a.leadId === b.leadId && a.asking === b.asking && a.act === b.act && a.another === b.another && a.save === b.save && a.moving === b.moving && a.drop === b.drop && a.day === b.day && a.l.id === b.l.id && a.l.nth === b.l.nth && a.l.slot.key === b.l.slot.key && (Object.keys(a.l.row) as (keyof PrintRow)[]).every((k) => a.l.row[k] === b.l.row[k]);

const Row = memo(function Row({ l, r, tab, near, fresh, more, field, text, leadId, act, another, save, setOpen, off, asking, setAsking, startMove, stopMove, drop, day, moving, onPerson, focusCell, clearError, stick }: RowProps) {
  const saved = l.id !== null;
  const cls = l.id ? (fresh ? 'fb-live__row fb-live__row--fresh' : 'fb-live__row') : 'fb-live__row fb-live__row--blank';
  const opened = field !== undefined;
  const who = l.row.name.trim() || 'them';
  return (
    <tr
      className={cls}
      data-row={r}
      data-moving={moving ?? undefined}
      draggable={(canDrag && saved && !opened && !asking) || undefined}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', who);
        // After the browser has its picture of the row.
        setTimeout(() => startMove(l.id!));
      }}
      onDragOver={(e) => moving && e.preventDefault()}
      onDrop={(e) => moving && (e.preventDefault(), drop(day, l.slot.key))}
      onDragEnd={(e) => e.dataTransfer.dropEffect === 'none' && stopMove()}
      onBlur={(e) => opened && field === null && !e.currentTarget.contains(e.relatedTarget) && setOpen(null)}
    >
      {LINE_FIELDS.map((f, c) => {
        const value = l.row[CELL[f]];
        const label = f === 'time' ? `${l.row.time}${value ? ` at ${value}` : ''}` : value;
        const editing = field === f && l.id;
        return (
          <td
            key={f}
            role="gridcell"
            className={f === 'time' ? 'fb-c-pagetime' : f === 'name' ? 'fb-c-pagename' : f === 'phone' ? 'fb-c-pagephone' : undefined}
            data-at={`${r},${c}`}
            tabIndex={editing ? undefined : tab === c ? 0 : -1}
            aria-label={editing ? undefined : `${FIELD_NAMES[f]}: ${label || (l.id ? 'empty' : `open, ${l.row.time}`)}`}
            onClick={() => (editing ? undefined : act(l, f))}
          >
            {f === 'time' ? (
              <>
                {l.row.time}
                {value && !editing ? <span className="fb-c-pageexact">at {value}</span> : null}
                {more ? (
                  <button type="button" className="fb-live__more" tabIndex={-1} aria-label={`One more at ${l.row.time}`} onClick={(e) => (e.stopPropagation(), another(l.slot.key))}>
                    +
                  </button>
                ) : null}
              </>
            ) : editing ? null : (
              <span className="fb-live__text">{value.trim()}</span>
            )}
            {f === 'name' && near ? (
              <span className="fb-live__near">
                {near.minutes} min from {near.who}
              </span>
            ) : null}
            {editing ? (
              <CellBox
                label={`${l.row.name}: ${FIELD_NAMES[f]}`}
                field={f}
                text={text}
                onSave={(t) => save(l.id!, f, t)}
                onStuck={stick}
                onMove={(by) => {
                  const to = LINE_FIELDS[c + by];
                  if (to) setOpen({ id: l.id!, field: to });
                  else setOpen({ id: l.id!, field: null });
                }}
                onClose={(back) => {
                  setOpen(null);
                  if (back) setTimeout(() => focusCell(r, c));
                }}
                onCancel={() => (clearError(null), setOpen(null), setTimeout(() => focusCell(r, c)))}
              />
            ) : null}
            {f === 'notes' && opened && l.id ? (
              // Pressing one must not close the row first.
              <span className="fb-live__tools" onMouseDown={(e) => e.preventDefault()}>
                {leadId ? (
                  <button type="button" className="fb-live__tool" onClick={(e) => (e.stopPropagation(), onPerson(leadId))}>
                    Their page
                  </button>
                ) : null}
              </span>
            ) : null}
          </td>
        );
      })}
      <td className="fb-live__acts">
        <span>
          {moving === 'this' ? (
            <button type="button" className="fb-live__tool" onClick={stopMove}>
              Cancel
            </button>
          ) : moving === 'here' ? (
            <button type="button" className="fb-live__tool fb-live__tool--main" aria-label={`Move to ${l.row.time}`} onClick={() => drop(day, l.slot.key)}>
              Here
            </button>
          ) : moving ? null : asking ? (
            <AskOff yes="Take off" label={`Yes, take ${who} off the sheet`} keep={`Keep ${who} on the sheet`} onYes={() => (setAsking(null), setOpen(null), off(l.id!))} onKeep={(back) => (setAsking(null), back && setTimeout(() => focusCell(r, 1)))} />
          ) : saved ? (
            <>
              <button type="button" className="fb-live__tool" tabIndex={tab === null ? -1 : 0} aria-label={`Move ${who}`} onClick={() => startMove(l.id!)}>
                Move
              </button>
              <button type="button" className="fb-live__tool fb-live__tool--x" tabIndex={tab === null ? -1 : 0} aria-label={`Remove ${who} from the sheet`} title="Remove from the sheet" onClick={() => setAsking(l.id)}>
                <Icon name="close" size={16} />
              </button>
            </>
          ) : null}
        </span>
      </td>
    </tr>
  );
}, same);

/** After the X: nothing comes off until he says so. Keep sits where the X was, so pressing twice by accident changes nothing. */
function AskOff({ yes, label, keep, onYes, onKeep }: { yes: string; label: string; keep: string; onYes: () => void; onKeep: (/** The keyboard goes back to the row. */ back: boolean) => void }) {
  return (
    <span
      className="fb-live__ask"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        onKeep(true);
      }}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && onKeep(false)}
    >
      <button type="button" autoFocus className="fb-live__tool fb-live__tool--off" aria-label={label} onClick={onYes}>
        {yes}
      </button>
      <button type="button" className="fb-live__tool" aria-label={keep} onClick={() => onKeep(true)}>
        Keep
      </button>
    </span>
  );
}

/** The row he is writing on: every box is open, like the paper. Nothing is on the sheet until Enter, Add, or a click on another row. */
function WriteRow({ l, r, desk }: { l: SheetLine; r: number; desk: Desk }) {
  const { line, nobody } = desk;
  const who = l.row.name.trim() || 'them';
  const [asking, setAsking] = useState(false);
  const keys = (e: KeyboardEvent<HTMLInputElement>, field: LineField) => {
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter') return e.preventDefault(), void desk.enter();
    if (e.key === 'Escape') return e.preventDefault(), e.currentTarget.blur();
    // Alt with 1 to 5 ends the call without leaving the box.
    const k = e.altKey && !e.ctrlKey ? OUTCOME_KEYS.find((o) => o.key === e.key || e.code === `Digit${o.key}`) : undefined;
    if (k) {
      e.preventDefault();
      if (!desk.person.doNotCall) desk.outcome(k);
    } else if (e.key === 'Tab' && !e.shiftKey && field === 'time') {
      // The row can move to the time he typed, even to another day's sheet. The keyboard goes with it.
      e.preventDefault();
      const root = e.currentTarget.closest('.fb-desk');
      flushSync(desk.keepTime);
      focusBox(root, 'name');
    }
  };
  const box = (f: LineField) => (
    <input
      name={f}
      className="fb-live__in"
      aria-label={FIELD_NAMES[f]}
      value={f === 'time' ? desk.time : line[f]}
      placeholder={f === 'time' ? 'time' : undefined}
      autoComplete="off"
      autoCapitalize={f === 'name' || f === 'address' ? 'words' : 'none'}
      spellCheck={false}
      onChange={(e) => (f === 'time' ? desk.typeTime(e.target.value) : desk.set(f, e.target.value))}
      onBlur={f === 'time' ? desk.keepTime : f === 'phone' ? desk.tidyPhone : undefined}
      onKeyDown={(e) => keys(e, f)}
    />
  );
  return (
    <tr className="fb-live__row fb-live__row--line" data-row={r}>
      {LINE_FIELDS.map((f) => (
        <td key={f} role="gridcell" className={f === 'time' ? 'fb-c-pagetime' : f === 'name' ? 'fb-c-pagename' : f === 'phone' ? 'fb-c-pagephone' : undefined} onClick={(e) => e.target === e.currentTarget && e.currentTarget.querySelector('input')?.focus()}>
          {f === 'time' ? (
            <span className="fb-live__when">
              {l.row.time}
              {box(f)}
            </span>
          ) : (
            box(f)
          )}
        </td>
      ))}
      <td className="fb-live__acts">
        {nobody ? null : asking ? (
          <span>
            <AskOff yes="Clear" label={`Yes, clear ${who}`} keep={`Keep ${who}`} onYes={() => (setAsking(false), desk.clear())} onKeep={() => setAsking(false)} />
          </span>
        ) : (
          <span>
            <button type="button" className="fb-live__tool fb-live__tool--main" aria-label={`Add ${who}`} onClick={desk.enter}>
              Add
            </button>
            <button type="button" className="fb-live__tool fb-live__tool--x" aria-label={`Clear ${who}, not saved yet`} title="Clear" onClick={() => setAsking(true)}>
              <Icon name="close" size={16} />
            </button>
          </span>
        )}
      </td>
    </tr>
  );
}

/** One box, open. Enter or leaving it saves, Escape doesn't, Tab saves and opens the next one. */
function CellBox({ label, field, text, onSave, onStuck, onMove, onClose, onCancel }: { onStuck: (on: boolean) => void; label: string; field: LineField; text: string; onSave: (t: string) => boolean; onMove: (by: 1 | -1) => void; onClose: (focusBack: boolean) => void; onCancel: () => void }) {
  const [value, setValue] = useState(text);
  const box = useRef<HTMLInputElement>(null);
  const settled = useRef(false);
  useEffect(() => () => onStuck(false), [onStuck]);
  useEffect(() => {
    const el = box.current;
    el?.focus();
    // A time or a number gets typed over. Words usually need one letter fixed.
    if (field === 'time' || field === 'phone') el?.select();
    else el?.setSelectionRange(el.value.length, el.value.length);
  }, [field]);
  const keep = (then: () => void) => {
    if (settled.current) return;
    if (!onSave(value)) return;
    settled.current = true;
    then();
  };
  return (
    <input
      ref={box}
      className="fb-live__box"
      aria-label={label}
      value={value}
      placeholder={field === 'time' ? '5:30' : undefined}
      autoComplete="off"
      spellCheck={false}
      onChange={(e) => setValue(e.target.value)}
      onFocus={() => onStuck(false)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') return e.preventDefault(), keep(() => onClose(true));
        if (e.key === 'Escape') return e.preventDefault(), (settled.current = true), onCancel();
        if (e.key === 'Tab') {
          e.preventDefault();
          keep(() => onMove(e.shiftKey ? -1 : 1));
        }
      }}
      onBlur={() => {
        if (settled.current) return;
        // Left with something that can't be saved: his words stay in the box, and the sheet says why.
        if (!onSave(value)) return onStuck(true);
        settled.current = true;
        onClose(false);
      }}
    />
  );
}

/** The top of the paper: the day, "Your why" and his name. Both can be typed right here and are kept in Settings. */
function SheetTop({ dateLine, madeLine }: { dateLine: string; madeLine: string }) {
  const [why, setWhy, keepWhy] = usePrinted('why');
  const [name, setName, keepName] = usePrinted('name');
  const enter = (e: KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && e.currentTarget.blur();
  return (
    <div className="fb-live__top">
      <span className="fb-live__day">
        Appointments for
        <b>{dateLine}</b>
      </span>
      <label className="fb-live__why">
        Your why:
        <input value={why} onChange={(e) => setWhy(e.target.value)} onBlur={keepWhy} onKeyDown={enter} autoComplete="off" />
      </label>
      <span className="fb-live__name">
        <input aria-label="Your name on the sheet" value={name} placeholder="Your name" onChange={(e) => setName(e.target.value)} onBlur={keepName} onKeyDown={enter} autoComplete="name" />
        Made {madeLine}
      </span>
    </div>
  );
}
