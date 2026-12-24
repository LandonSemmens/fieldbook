/**
 * The day sheet on the screen: the same rows, columns and borders that print
 * (PrintSheet.tsx), and every box can be fixed where it is. A blank row takes
 * the person on the line. Arrow keys move around it, Enter opens a box.
 */
import { cellText, LINE_FIELDS, LINE_ID, type LineField } from '@fieldbook/core/call-line';
import type { NearHint } from '@fieldbook/core/calls';
import { type HHMM, type ISODate, toISODate } from '@fieldbook/core/dates';
import { type PrintRow, type SheetLine, sheetMeta } from '@fieldbook/core/printsheet';
import { type KeyboardEvent, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppData } from '../data';
import { FIELD_NAMES } from './Line';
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

export function LiveSheet({ day, desk, data, now, onNeedsName, onSaved, onPerson }: { day: ISODate; desk: Desk; data: AppData; now: Date; /** A blank row was tapped with no name on the line yet. */ onNeedsName: () => void; onSaved: () => void; onPerson: (leadId: string) => void }) {
  const { sheetOf, hints, leadsById, tapRow, enter, fix, off, schedule, notice } = desk;
  const lines = useMemo(() => sheetOf(day), [sheetOf, day]);
  const near = hints.get(day);
  const [open, setOpen] = useState<Open | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pos, setPos] = useState<[number, number]>([0, 1]);
  const table = useRef<HTMLTableElement>(null);
  const meta = sheetMeta(day, lines.map((l) => l.row), false, toISODate(now));

  const apptOf = useMemo(() => new Map(data.appointments.map((a) => [a.id, a])), [data.appointments]);
  const focusCell = (r: number, c: number) => table.current?.querySelector<HTMLElement>(`[data-at="${r},${c}"]`)?.focus();

  // The row they would land on is always in sight.
  const landing = lines.findIndex((l) => l.id === LINE_ID);
  useEffect(() => {
    if (landing >= 0) table.current?.querySelector(`[data-row="${landing}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [landing]);

  const act = useCallback(
    (l: SheetLine, field: LineField) => {
      setError(null);
      if (l.id === LINE_ID) return void (enter() && onSaved());
      if (l.id) return setOpen({ id: l.id, field });
      if (tapRow(day, l.slot.key)) onSaved();
      else onNeedsName();
    },
    [enter, tapRow, day, onSaved, onNeedsName],
  );
  const another = useCallback((slot: HHMM) => (tapRow(day, slot) ? onSaved() : onNeedsName()), [tapRow, day, onSaved, onNeedsName]);

  /** Saves a box. False when it can't be saved as typed. */
  const save = useCallback(
    (id: string, field: LineField, text: string): boolean => {
      const wrong = fix(id, field, text);
      setError(wrong);
      return wrong === null;
    },
    [fix],
  );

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
      off(l.id);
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
            <col key={i} style={{ width: w }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {LINE_FIELDS.map((f) => (
              <th key={f} scope="col">
                {FIELD_NAMES[f]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((l, r) => {
            const next = lines[r + 1];
            const lastOfSlot = !next || next.slot.key !== l.slot.key;
            const blankBefore = r > 0 && lines[r - 1]!.slot.key === l.slot.key && !lines[r - 1]!.id;
            const field = open && open.id === l.id ? open.field : undefined;
            return (
              <Row
                key={l.id && l.id !== LINE_ID ? l.id : `${l.slot.key}-${l.nth}`}
                l={l}
                r={r}
                tab={r === r0 ? c0 : null}
                near={!l.id && !blankBefore ? near?.get(l.slot.key) : undefined}
                fresh={notice?.appointmentId === l.id && l.id !== null}
                more={lastOfSlot && l.id !== null && l.id !== LINE_ID && l.nth + 1 < schedule.seats}
                field={field}
                text={field && l.id ? textOf(l.id, field) : ''}
                act={act}
                another={another}
                save={save}
                setOpen={setOpen}
                off={off}
                onPerson={onPerson}
                leadId={l.id ? (apptOf.get(l.id)?.lead_id ?? null) : null}
                focusCell={focusCell}
                clearError={setError}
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
    return a && lead ? cellText(a, lead, field) : '';
  }
}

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
  onPerson: (leadId: string) => void;
  focusCell: (r: number, c: number) => void;
  clearError: (e: null) => void;
}

const same = (a: RowProps, b: RowProps) =>
  a.r === b.r && a.tab === b.tab && a.fresh === b.fresh && a.more === b.more && a.field === b.field && a.text === b.text && a.near === b.near && a.leadId === b.leadId && a.act === b.act && a.another === b.another && a.save === b.save && a.l.id === b.l.id && a.l.nth === b.l.nth && a.l.slot.key === b.l.slot.key && (Object.keys(a.l.row) as (keyof PrintRow)[]).every((k) => a.l.row[k] === b.l.row[k]);

const Row = memo(function Row({ l, r, tab, near, fresh, more, field, text, leadId, act, another, save, setOpen, off, onPerson, focusCell, clearError }: RowProps) {
  const line = l.id === LINE_ID;
  const cls = line ? 'fb-live__row fb-live__row--line' : l.id ? (fresh ? 'fb-live__row fb-live__row--fresh' : 'fb-live__row') : 'fb-live__row fb-live__row--blank';
  const opened = field !== undefined;
  return (
    <tr className={cls} data-row={r} onBlur={(e) => opened && field === null && !e.currentTarget.contains(e.relatedTarget) && setOpen(null)}>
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
            {f === 'notes' && line ? <span className="fb-live__press">Enter to add</span> : null}
            {f === 'notes' && opened && l.id ? (
              // Pressing one must not close the row first.
              <span className="fb-live__tools" onMouseDown={(e) => e.preventDefault()}>
                <button type="button" className="fb-live__tool" onClick={(e) => (e.stopPropagation(), setOpen(null), off(l.id!))}>
                  Take off
                </button>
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
    </tr>
  );
}, same);

/** One box, open. Enter or leaving it saves, Escape doesn't, Tab saves and opens the next one. */
function CellBox({ label, field, text, onSave, onMove, onClose, onCancel }: { label: string; field: LineField; text: string; onSave: (t: string) => boolean; onMove: (by: 1 | -1) => void; onClose: (focusBack: boolean) => void; onCancel: () => void }) {
  const [value, setValue] = useState(text);
  const box = useRef<HTMLInputElement>(null);
  const settled = useRef(false);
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
        settled.current = true;
        // Left with something that can't be saved: the box goes back to what it was, and the sheet says why.
        onSave(value);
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
