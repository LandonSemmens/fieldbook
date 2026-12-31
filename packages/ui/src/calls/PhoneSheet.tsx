/**
 * The day sheet on the phone: the same day, times and people as the paper, one
 * line each. A tap opens the row big enough to write in, with the paper's six
 * boxes. What prints is still the paper (PrintSheet.tsx).
 */
import { cellText, LINE_FIELDS, LINE_ID, type LineField } from '@fieldbook/core/call-line';
import type { HHMM, ISODate } from '@fieldbook/core/dates';
import type { SheetLine } from '@fieldbook/core/printsheet';
import { normalizePhone } from '@fieldbook/core/duplicates';
import { OUTCOME_KEYS } from '@fieldbook/core/tries';
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Icon } from '../components/icons';
import type { AppData } from '../data';
import { CallLink } from './CallLink';
import { FIELD_NAMES, focusBox, outcomeLabel, VisitOrVirtual, Warnings, Who } from './Line';
import './simple.css';
import type { Desk } from './useLine';

export function PhoneSheet({ day, desk, data, onPerson }: { day: ISODate; desk: Desk; data: AppData; onPerson: (leadId: string) => void }) {
  const { sheetOf, hints, leadsById, pickRow, leaveRow, fix, off, schedule, notice, moving, startMove, stopMove, place } = desk;
  const near = hints.get(day);
  const [open, setOpen] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => sheetOf(day), [sheetOf, day]);
  const apptOf = useMemo(() => new Map(data.appointments.map((a) => [a.id, a])), [data.appointments]);
  /** How many are in each time, not counting the one being moved. */
  const taken = useMemo(() => {
    const n = new Map<HHMM, number>();
    for (const l of lines) if (l.id && l.id !== moving && l.id !== LINE_ID) n.set(l.slot.key, (n.get(l.slot.key) ?? 0) + 1);
    return n;
  }, [lines, moving]);

  useEffect(() => setOpen(null), [day, moving]);
  // Whoever he just added or moved is in sight, and so is the row he is writing on.
  const show = lines.some((l) => l.id === LINE_ID) ? LINE_ID : notice?.appointmentId;
  useEffect(() => {
    if (show) list.current?.querySelector(`[data-id="${show}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [show, day]);

  /** Someone from the call list only needs the time. Someone new starts with the name, keyboard up. */
  const waiting = !desk.nobody && !desk.to;
  const write = (slot: HHMM) => {
    setOpen(null);
    let ok = false;
    // The box is there while his tap still counts, or the iPhone keeps its keyboard down.
    flushSync(() => void (ok = pickRow(day, slot)));
    if (ok && !waiting) focusBox(list.current, 'name');
  };

  return (
    <div className="fb-ps" ref={list}>
      {lines.map((l, r) => {
        const { slot, row } = l;
        if (l.id === LINE_ID) return <WriteCard key={LINE_ID} l={l} desk={desk} data={data} onPerson={onPerson} />;
        const first = r === 0 || lines[r - 1]!.slot.key !== slot.key;
        const lastOfSlot = lines[r + 1]?.slot.key !== slot.key;
        const room = (taken.get(slot.key) ?? 0) < schedule.seats;
        if (!l.id) {
          const firstBlank = first || lines[r - 1]!.id !== null;
          const hint = firstBlank ? near?.get(slot.key) : undefined;
          if (moving && !(firstBlank && room)) return null;
          return (
            <button key={`${slot.key}-${l.nth}`} type="button" className="fb-ps__row" aria-label={moving ? `Move to ${row.time}` : `Open, ${row.time}`} onClick={() => (moving ? place(day, slot.key) : write(slot.key))}>
              <span className="fb-mono fb-ps__at">{row.time}</span>
              <span className={moving ? 'fb-ps__here' : 'fb-muted'}>
                {moving ? 'Move here' : 'Open'}
                {hint ? <span className="fb-ps__near">{hint.minutes} min from {hint.who}</span> : null}
              </span>
            </button>
          );
        }
        const id = l.id;
        const a = apptOf.get(id);
        const lead = a && leadsById.get(a.lead_id);
        const name = row.name.trim() || 'No name yet';
        const opened = open === id && !!a && !!lead;
        return (
          <div key={id} data-id={id} className="fb-ps__one" data-fresh={notice?.appointmentId === id || undefined} data-moving={moving === id || undefined}>
            <button type="button" className="fb-ps__row" disabled={moving !== null} aria-expanded={opened} aria-label={`${row.exact || row.time}, ${name}: fix or open`} onClick={() => (opened ? setOpen(null) : leaveRow() && setOpen(id))}>
              <span className="fb-mono fb-ps__at">{row.exact || row.time}</span>
              <span className="fb-ps__who">
                <b>{name}</b>
                {opened ? null : <span className="fb-muted">{[row.addr, row.notes].filter((x) => x?.trim()).join(' · ')}</span>}
              </span>
            </button>
            {moving === id ? (
              <button type="button" className="fb-btn" onClick={stopMove}>
                Cancel
              </button>
            ) : null}
            {opened ? (
              <div className="fb-ps__fix">
                {LINE_FIELDS.map((f) => (
                  <FixBox key={f} field={f} at={row.time} text={cellText(a, lead, f, schedule)} onSave={(t) => fix(id, f, t)} />
                ))}
                <div className="fb-row">
                  <button type="button" className="fb-btn fb-btn--action" onClick={() => setOpen(null)}>
                    Done
                  </button>
                  {lead.phone && !lead.do_not_call && !lead.do_not_contact ? (
                    <CallLink leadId={lead.id} name={lead.name} phone={lead.phone} className="fb-btn">
                      Call
                    </CallLink>
                  ) : null}
                  <button type="button" className="fb-btn" aria-label={`Move ${name}`} onClick={() => startMove(id)}>
                    Move
                  </button>
                </div>
                <div className="fb-ps__links">
                  <button type="button" className="fb-l__link" onClick={() => onPerson(lead.id)}>
                    Their page
                  </button>
                  <button type="button" className="fb-l__link" aria-label={`Remove ${name} from the sheet`} onClick={() => off(id)}>
                    Take off the sheet
                  </button>
                </div>
              </div>
            ) : null}
            {!moving && lastOfSlot && room && l.nth + 1 >= 2 ? (
              <button type="button" className="fb-l__link" onClick={() => write(slot.key)}>
                One more at {row.time}
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** The row he is writing on. Done puts them on the sheet; Call ended is for when there is no time. */
function WriteCard({ l, desk, data, onPerson }: { l: SheetLine; desk: Desk; data: AppData; onPerson: (leadId: string) => void }) {
  const { line, problem, nobody, target } = desk;
  return (
    <form
      data-id={LINE_ID}
      className="fb-ps__one fb-ps__write"
      aria-label={`Writing on ${l.row.time}`}
      onSubmit={(e) => {
        e.preventDefault();
        desk.enter();
      }}
    >
      <div className="fb-ps__head">
        <b className="fb-mono">{l.row.time}</b>
        <button type="button" className="fb-l__link" onClick={desk.clear}>
          {nobody ? 'Close' : 'Clear'}
        </button>
      </div>
      {LINE_FIELDS.map((f) => (
        <label key={f} className="fb-ps__box">
          <span className="fb-muted">{FIELD_NAMES[f]}</span>
          <input
            name={f}
            className="fb-field"
            value={f === 'time' ? desk.time : line[f]}
            type={f === 'phone' ? 'tel' : 'text'}
            placeholder={f === 'time' ? halfPast(l.row.time) : undefined}
            autoComplete="off"
            autoCapitalize={f === 'name' || f === 'address' ? 'words' : 'none'}
            enterKeyHint="done"
            onChange={(e) => (f === 'time' ? desk.typeTime(e.target.value) : desk.set(f, e.target.value))}
            onBlur={f === 'time' ? desk.keepTime : f === 'phone' ? desk.tidyPhone : undefined}
          />
        </label>
      ))}
      {nobody ? null : (
        <div className="fb-callwho">
          <Who desk={desk} data={data} />
          {line.leadId ? (
            <button type="button" className="fb-l__link" onClick={() => onPerson(line.leadId!)}>
              Their page
            </button>
          ) : null}
        </div>
      )}
      <Warnings desk={desk} />
      {nobody ? null : <VisitOrVirtual desk={desk} />}
      {problem || target.kind === 'say' ? (
        <p className="fb-l__problem" role="alert">
          {problem ?? (target.kind === 'say' ? target.say : '')}
        </p>
      ) : null}
      <EndButtons desk={desk} done />
    </form>
  );
}

/** Done, and the five ways a call ends without a time behind one button. For someone with no row yet they are right there. */
export function EndButtons({ desk, done = false }: { desk: Desk; done?: boolean }) {
  const [ended, setEnded] = useState(false);
  const off = desk.nobody || desk.person.doNotCall;
  const phone = normalizePhone(desk.line.phone);
  const canCall = phone && !desk.person.doNotCall && !desk.before?.stop;
  return (
    <>
      {done ? (
        <div className="fb-row">
          <button type="submit" className="fb-btn fb-btn--action" disabled={desk.nobody}>
            Done
          </button>
          {canCall ? (
            <a className="fb-btn" href={`tel:${phone}`} aria-label={`Call ${desk.line.name.trim() || 'them'}`}>
              Call
            </a>
          ) : null}
          <button type="button" className="fb-btn" disabled={off} aria-expanded={ended && !off} onClick={() => setEnded(!ended)}>
            Call ended
          </button>
        </div>
      ) : null}
      {(ended || !done) && !off ? (
        <div className="fb-ps__ends" role="group" aria-label="Call ended">
          {OUTCOME_KEYS.map((k) => (
            <button key={k.key} type="button" className="fb-btn" onClick={() => desk.outcome(k)}>
              {outcomeLabel(k)}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}

/** An exact time in this row, to show how to write one: 4pm-5pm gives 4:30. */
const halfPast = (slot: string) => `${/\d+/.exec(slot)?.[0] ?? 5}:30`;

/** One thing about them. Leaving the box saves it; what can't be saved says why and stays as typed. */
function FixBox({ field, text, at, onSave }: { field: LineField; text: string; /** The row's slot, 4pm-5pm. */ at: string; onSave: (t: string) => string | null }) {
  const [typed, setTyped] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const keep = () => {
    if (typed === null) return;
    const problem = onSave(typed);
    setWrong(problem);
    if (!problem) setTyped(null);
  };
  return (
    <label className="fb-ps__box">
      <span className="fb-muted">{FIELD_NAMES[field]}</span>
      <input
        className="fb-field"
        value={typed ?? text}
        type={field === 'phone' ? 'tel' : 'text'}
        placeholder={field === 'time' ? halfPast(at) : undefined}
        autoComplete="off"
        autoCapitalize={field === 'name' || field === 'address' ? 'words' : 'none'}
        enterKeyHint="done"
        aria-invalid={wrong ? true : undefined}
        onChange={(e) => (setTyped(e.target.value), setWrong(null))}
        onBlur={keep}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      {wrong ? (
        <span className="fb-l__problem" role="alert">
          {wrong}
        </span>
      ) : null}
    </label>
  );
}
