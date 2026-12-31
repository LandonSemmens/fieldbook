/**
 * What goes with the sheet during a call: who has the number, the one thing to
 * say, and the five ways a call ends without a time.
 */
import { dayName, type LineField } from '@fieldbook/core/call-line';
import type { Known } from '@fieldbook/core/called-before';
import { callbackDayChoices } from '@fieldbook/core/calls';
import { formatDay, formatTime, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import { normalizePhone } from '@fieldbook/core/duplicates';
import { recordingWarning } from '@fieldbook/core/recording';
import { slotOfBooking } from '@fieldbook/core/slots';
import { OUTCOME_KEYS, type OutcomeKey } from '@fieldbook/core/tries';
import { type ReactNode, useId, useState } from 'react';
import { Icon } from '../components/icons';
import { Segments } from '../components/Segments';
import type { AppData } from '../data';
import { useSettings } from '../settings';
import { TeamDncNote } from '../team/context';
import { findPeople } from './person';
import { askForNotifications } from './reminders';
import './simple.css';
import { RebuttalButtons, RebuttalCard } from './Rebuttal';
import type { Desk } from './useLine';
import { useRebuttal } from './useRebuttal';

export const FIELD_NAMES: Record<LineField, string> = { time: 'Time', name: 'Name', address: 'Address', phone: 'Phone', sponsor: 'Sponsor', notes: 'Notes' };
/** The ways a call ends without a time, in the words he says. */
export const outcomeLabel = (k: OutcomeKey) => (k.outcome === 'callback' ? 'Call back' : k.label);

// ------------------------------------------------------------------ over the sheet (PC)

/**
 * One line that says who he is on with and what to do next, and the ways a call
 * ends without a time. He writes on the sheet itself (LiveSheet.tsx).
 */
export function CallStatus({ desk, data, pressing, fixing, next, onPerson }: { desk: Desk; data: AppData; /** A key 1 to 5 that is about to count. */ pressing: string | null; /** Someone already on the sheet has a box open. */ fixing: string | null; /** Shown while nobody is on the line. */ next?: ReactNode; onPerson: (leadId: string) => void }) {
  const { line, person, target, to, nobody, schedule } = desk;
  const slot = to ? `${dayName(to.day)}, ${slotOfBooking(to.day, to.slot, schedule).printLabel}` : '';
  const calling = line.mode === 'callback';
  return (
    <section className="fb-l" aria-label="On the line">
      <div className="fb-l__row">
        <div className="fb-l__who">
          {desk.problem ? (
            <span className="fb-l__problem" role="alert">
              {desk.problem}
            </span>
          ) : null}
          {nobody ? (
            desk.problem ? null : fixing ? (
              <span className="fb-muted">Fixing {fixing}. It saves when you leave the box.</span>
            ) : to ? (
              <span className="fb-muted">{slot}. Start typing.</span>
            ) : (
              <>
                <span className="fb-muted">Click a row and start typing.</span>
                {next}
              </>
            )
          ) : (
            <>
              <b className="fb-l__name">{line.name.trim() || line.phone.trim() || 'No name yet'}</b>
              {to ? null : line.phone.trim() ? <span className="fb-mono">{line.phone}</span> : null}
              {to || !line.notes.trim() ? null : <span>Notes: {line.notes}</span>}
              <Who desk={desk} data={data} onPerson={onPerson} />
              {calling || desk.problem ? null : (
                <span className="fb-muted">{target.kind === 'callback' ? `Enter saves the callback, ${formatDay(target.day)}${target.time ? ` ${formatTime(target.time)}` : ''}.` : target.kind === 'now' ? 'Enter starts the virtual now.' : target.kind === 'say' ? target.say : to ? `${slot}. Enter when you’re done.` : 'Click the time they want.'}</span>
              )}
            </>
          )}
        </div>
        {nobody ? null : <VisitOrVirtual desk={desk} />}
        {calling ? <CallBackDays desk={desk} /> : <Outcomes desk={desk} off={nobody || person.doNotCall} pressing={pressing} />}
      </div>
      <Warnings desk={desk} />
    </section>
  );
}

/** A visit, unless he says it is a virtual. Typing "Virtual" for the address does the same. */
export function VisitOrVirtual({ desk }: { desk: Desk }) {
  const { as } = desk.line;
  return (
    <span className="fb-l__as">
      <Segments
        label="Visit or virtual"
        value={as}
        onChange={(as) => (desk.put({ as }), as === 'virtual' && askForNotifications())}
        options={[
          { id: 'visit', label: 'Visit' },
          { id: 'virtual', label: 'Virtual' },
        ]}
      />
      {as === 'virtual' ? (
        <button type="button" className="fb-l__link" onClick={() => (desk.typeTime('now'), desk.enter())}>
          Start it now
        </button>
      ) : null}
    </span>
  );
}

/** Puts the keyboard in one of the boxes of the row he is writing on. */
export function focusBox(root: Element | null | undefined, field: LineField) {
  const box = root?.querySelector<HTMLInputElement>(`input[name="${field}"]`);
  box?.focus();
  if (field === 'time') box?.select();
  else box?.setSelectionRange(box.value.length, box.value.length);
}

function Outcomes({ desk, off, pressing }: { desk: Desk; off: boolean; pressing: string | null }) {
  return (
    <div className="fb-l__keys" role="group" aria-label="Call ended">
      <span className="fb-muted">Call ended:</span>
      {OUTCOME_KEYS.map((k) => (
        <button key={k.key} type="button" className="fb-l__key" disabled={off} data-pressing={pressing === k.key || undefined} onClick={() => desk.outcome(k)}>
          <kbd>{k.key}</kbd>
          {outcomeLabel(k)}
        </button>
      ))}
    </div>
  );
}

/** Which day to call back: one press on a day, or type it ("mon 4"). */
function CallBackDays({ desk }: { desk: Desk }) {
  const [text, setText] = useState('');
  const typed = desk.readCallback(text);
  const close = () => desk.put({ mode: 'book' });
  return (
    <form className="fb-l__keys" role="group" aria-label="Call back which day?" onKeyDown={(e) => e.key === 'Escape' && close()} onSubmit={(e) => (e.preventDefault(), typed.kind === 'callback' && desk.callBack(typed.day, typed.time))}>
      <span className="fb-muted">Call back:</span>
      {callbackDayChoices(desk.today, 5).map((d) => (
        <button key={d.date} type="button" className="fb-l__key" onClick={() => desk.callBack(d.date, null)}>
          {d.label}
        </button>
      ))}
      <input className="fb-field fb-l__cb" aria-label="Day and time to call back" placeholder="mon 4" autoFocus autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} />
      {typed.kind === 'callback' ? (
        <button type="submit" className="fb-l__key">
          {formatDay(typed.day).split(',')[0]}
          {typed.time ? ` ${formatTime(typed.time)}` : ''}
        </button>
      ) : null}
      {desk.line.callbackId && typed.kind === 'callback' ? (
        <button type="button" className="fb-l__key" onClick={() => desk.cbMove(typed.day, typed.time)}>
          Move it, no call made
        </button>
      ) : null}
      <button type="button" className="fb-l__key fb-l__key--quiet" onClick={close}>
        Cancel
      </button>
    </form>
  );
}

// ------------------------------------------------------------------ who it is

const ENDED = { booked: 'booked', callback: 'call back', no_answer: 'no answer', voicemail: 'voicemail', not_interested: 'not interested', wrong_number: 'wrong number' } as const;
const whenCalled = (iso: string): string => {
  const d = parseTimestamp(iso);
  return `${formatDay(toISODate(d))} ${formatTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)}`;
};
const times = (n: number) => (n === 1 ? 'Called once' : `Called ${n} times`);

/** One line: how often he called, how it ended, what to ask about. And who else it could be. */
export function Who({ desk, data, onPerson }: { desk: Desk; data: AppData; onPerson?: (leadId: string) => void }) {
  const { line, person, before, ahead } = desk;
  const others = before?.people.filter((p) => !(p.kind === 'lead' && p.id === line.leadId)) ?? [];
  const named = !line.leadId && !before ? findPeople(data, line.name.trim().length > 2 ? line.name : '', 3) : [];
  const last = before?.last;
  return (
    <>
      {before?.stop || person.doNotCall ? <span className="fb-l__stop">{before?.stop === 'contact' ? 'Do not contact.' : 'Do not call. A visit is fine.'}</span> : null}
      {ahead ? (
        <span className="fb-l__booked">
          <b>
            Booked {formatDay(ahead.day)}
            {ahead.exact_time || ahead.slot ? `, ${formatTime((ahead.exact_time ?? ahead.slot)!)}` : ''}.
          </b>{' '}
          <button type="button" className="fb-l__link" onClick={() => desk.off(ahead.id)}>
            Take them off
          </button>
        </span>
      ) : null}
      {line.leadId ? (
        <>
          {person.callNo ? <b>{person.callNo}.</b> : null}
          {person.last ? <span className="fb-muted">Last: {person.last}.</span> : null}
          {person.ask ? <span>Ask about: {person.ask}.</span> : null}
        </>
      ) : before && last ? (
        <>
          <b>{times(before.calls)}.</b>
          <span className="fb-muted">
            Last: {ENDED[last.outcome]}, {whenCalled(last.at)}.{last.notes ? ` ${last.notes}` : ''}
          </span>
        </>
      ) : null}
      {before?.wrongNumber ? <span className="fb-l__stop">Marked wrong number last time.</span> : null}
      {others.length ? (
        <span className="fb-l__picks">
          <span className="fb-muted">{others.length > 1 || line.leadId ? 'Same number:' : 'Is it:'}</span>
          {others.map((p) => (
            <PickKnown key={p.kind === 'caller' ? `c${p.key}` : p.id} p={p} desk={desk} />
          ))}
        </span>
      ) : null}
      {named.length ? (
        <span className="fb-l__picks">
          <span className="fb-muted">You have:</span>
          {named.map((l) => (
            <button key={l.id} type="button" className="fb-l__link" onClick={() => desk.startLead(l.id, { time: line.time, notes: line.notes })}>
              {l.name}
            </button>
          ))}
        </span>
      ) : null}
      {before && !line.callbackId ? (
        <button type="button" className="fb-l__link" onClick={desk.notThem}>
          Not them
        </button>
      ) : null}
      {line.callbackId ? (
        <button type="button" className="fb-l__link" onClick={desk.cbDone}>
          Done, no call needed
        </button>
      ) : null}
      {line.leadId && onPerson ? (
        <button type="button" className="fb-l__link" onClick={() => onPerson(line.leadId!)}>
          Their page
        </button>
      ) : null}
      {onPerson && normalizePhone(line.phone) && !person.doNotCall && !before?.stop ? (
        <a className="fb-l__link" href={`tel:${line.phone.replace(/[^\d+]/g, '')}`}>
          Call
        </a>
      ) : null}
      {onPerson ? (
        <button type="button" className="fb-l__link fb-l__link--quiet" onClick={desk.clear}>
          Clear
        </button>
      ) : null}
    </>
  );
}

function PickKnown({ p, desk }: { p: Known; desk: Desk }) {
  const { line } = desk;
  const pick = () => {
    if (p.kind === 'lead') desk.startLead(p.id, { time: line.time, notes: line.notes });
    else desk.put({ name: p.name ?? line.name, ...(p.kind === 'door' && !line.address.trim() ? { address: p.address } : {}) });
  };
  if (p.kind === 'caller' && !p.name) return null;
  return (
    <button type="button" className="fb-l__link" onClick={pick}>
      {p.name ?? 'Someone'}
      {p.kind === 'door' ? ` at ${p.address}` : ''}
    </button>
  );
}

/** The team's do-not-call list, and Florida when every call is recorded. Nothing shows until there is something to say. */
export function Warnings({ desk }: { desk: Desk }) {
  const { line, person } = desk;
  const w = recordingWarning(useSettings().settings.recording.auto, { phone: line.phone, address: line.address });
  return (
    <div className="fb-l__warn">
      {person.doNotCall ? null : <TeamDncNote phone={line.phone.trim() || null} />}
      {w ? (
        <p className="fb-teamnote">
          {w.title}
          <span>{w.body}</span>
        </p>
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------ what to say

/** They said: one tap, and the line for it is right under the buttons. */
export function Pushback({ desk }: { desk: Desk }) {
  const r = useRebuttal(desk);
  return (
    <div className={`fb-sayarea${r.ear === 'listening' ? ' fb-sayarea--live' : ''}`}>
      <RebuttalButtons r={r} />
      <RebuttalCard r={r} desk={desk} />
    </div>
  );
}

/** One line to say, and Next. The name of the script opens the rest. */
export function Script({ desk, onScripts, phone = false }: { desk: Desk; onScripts: () => void; phone?: boolean }) {
  const [open, setOpen] = useState(false);
  const { script, step, say, scripts, autoScriptId } = desk;
  const listId = useId();
  if (!script)
    return (
      <div className="fb-l__say">
        <button type="button" className="fb-l__link" onClick={onScripts}>
          Write your first script
        </button>
      </div>
    );
  const last = step >= script.steps.length - 1;
  return (
    <div className={phone ? 'fb-l__say fb-l__say--phone' : 'fb-l__say'}>
      <span className="fb-l__label" aria-hidden="true">
        Say
      </span>
      <p className="fb-l__saying" aria-live="polite">
        {say}
      </p>
      <span className="fb-l__sayend">
        <button type="button" className="fb-l__link fb-l__link--quiet" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)}>
          {script.script.name}, {step + 1} of {script.steps.length}
        </button>
        <button type="button" className="fb-l__link" onClick={() => desk.setStep(last ? 0 : step + 1)}>
          {last ? 'Start over' : 'Next'}
        </button>
      </span>
      {open ? (
        <div className="fb-l__scripts" id={listId}>
          <div className="fb-l__keys" role="group" aria-label="Which script">
            {scripts.map((s) => (
              <button key={s.script.id} type="button" className="fb-c-pick" aria-pressed={s.script.id === script.script.id} onClick={() => desk.chooseScript(s.script.id === autoScriptId ? null : s.script.id)}>
                {s.script.name}
              </button>
            ))}
          </div>
          <ol className="fb-l__steps">
            {script.steps.map((s, i) => (
              <li key={s.id}>
                <button type="button" className="fb-c-step" aria-current={i === step ? 'step' : undefined} onClick={() => (desk.setStep(i), setOpen(false))}>
                  <span className="fb-mono">{i + 1}</span>
                  {s.title}
                </button>
              </li>
            ))}
          </ol>
          <button type="button" className="fb-l__link" onClick={onScripts}>
            <Icon name="scripts" size={16} />
            Edit scripts
          </button>
        </div>
      ) : null}
    </div>
  );
}
