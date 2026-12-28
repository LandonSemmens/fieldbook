/**
 * The line he types on during a call, and what goes with it: who has the
 * number, the one thing to say, and the five ways a call ends without a time.
 */
import { type LineField, LINE_FIELDS } from '@fieldbook/core/call-line';
import type { Known } from '@fieldbook/core/called-before';
import { callbackDayChoices } from '@fieldbook/core/calls';
import { formatDay, formatTime, parseTimestamp, toISODate } from '@fieldbook/core/dates';
import { normalizePhone } from '@fieldbook/core/duplicates';
import { recordingWarning } from '@fieldbook/core/recording';
import { OUTCOME_KEYS, type OutcomeKey } from '@fieldbook/core/tries';
import { type KeyboardEvent, type RefObject, useEffect, useId, useState } from 'react';
import { Icon } from '../components/icons';
import type { AppData } from '../data';
import { useSettings } from '../settings';
import { TeamDncNote } from '../team/context';
import { findPeople } from './person';
import './simple.css';
import { RebuttalButtons, RebuttalCard } from './Rebuttal';
import type { Desk } from './useLine';
import { useRebuttal } from './useRebuttal';

export const FIELD_NAMES: Record<LineField, string> = { time: 'Time', name: 'Name', address: 'Address', phone: 'Phone', sponsor: 'Sponsor', notes: 'Notes' };
/** The keys under "No time?", in the words he says. */
export const outcomeLabel = (k: OutcomeKey) => (k.outcome === 'callback' ? 'Call back' : k.label);

// ------------------------------------------------------------------ the six boxes (PC)

export function LineBar({ desk, data, boxes, pressing, onScripts, onPerson }: { desk: Desk; data: AppData; boxes: RefObject<HTMLDivElement | null>; /** A key 1 to 5 that is about to count. */ pressing: string | null; onScripts: () => void; onPerson: (leadId: string) => void }) {
  const id = useId();
  const { line, person } = desk;
  const calling = line.mode === 'callback';
  // "Call back" asks for a day, and the Time box is where it goes.
  useEffect(() => {
    if (calling) focusBox(boxes.current, 'time');
  }, [calling, boxes]);
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing || !(e.target instanceof HTMLInputElement)) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      desk.enter();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (calling) desk.put({ mode: 'book', time: '' });
      else e.target.blur();
      return;
    }
    // Alt with 1 to 5 ends the call without leaving the box.
    const k = e.altKey && !e.ctrlKey ? OUTCOME_KEYS.find((o) => o.key === e.key || e.code === `Digit${o.key}`) : undefined;
    if (k) {
      e.preventDefault();
      if (!person.doNotCall) desk.outcome(k);
      return;
    }
    // Past Notes there is only the time left to fill in.
    if (e.key === 'Tab' && !e.shiftKey && e.target.name === 'notes' && !line.time.trim()) {
      e.preventDefault();
      focusBox(boxes.current, 'time');
    }
  };
  return (
    <section className="fb-l" aria-label="On the line">
      <div className="fb-l__boxes" ref={boxes} onKeyDown={keys}>
        {LINE_FIELDS.map((f) => (
          <label key={f} className={`fb-l__box fb-l__box--${f}`} htmlFor={`${id}-${f}`}>
            <span className="fb-l__label">{f === 'time' && calling ? 'Call back' : FIELD_NAMES[f]}</span>
            <input
              id={`${id}-${f}`}
              name={f}
              value={line[f]}
              placeholder={f === 'time' ? (calling ? 'mon 4' : 'fri 5:30') : undefined}
              onChange={(e) => desk.set(f, e.target.value)}
              onBlur={f === 'phone' ? desk.tidyPhone : undefined}
              autoComplete="off"
              autoCapitalize={f === 'name' || f === 'address' ? 'words' : 'none'}
              spellCheck={false}
              aria-describedby={f === 'time' ? `${id}-say` : undefined}
            />
          </label>
        ))}
      </div>
      <div className="fb-l__row">
        <div className="fb-l__who" id={`${id}-say`}>
          {desk.problem ? (
            <span className="fb-l__problem" role="alert">
              {desk.problem}
            </span>
          ) : desk.empty ? (
            <span className="fb-muted">Type while you talk. Enter puts them on the sheet.</span>
          ) : desk.target.kind === 'say' && line.time.trim() ? (
            <span>{desk.target.say}</span>
          ) : (
            <Who desk={desk} data={data} onPerson={onPerson} />
          )}
          {!desk.empty && (desk.problem || (desk.target.kind === 'say' && line.time.trim())) ? (
            <button type="button" className="fb-l__link fb-l__link--quiet" onClick={desk.clear}>
              Clear
            </button>
          ) : null}
        </div>
        {calling ? <CallBackDays desk={desk} /> : <Outcomes desk={desk} pressing={pressing} />}
      </div>
      <Warnings desk={desk} />
      <Say desk={desk} onScripts={onScripts} />
    </section>
  );
}

export function focusBox(root: HTMLElement | null, field: LineField) {
  const box = root?.querySelector<HTMLInputElement>(`input[name="${field}"]`);
  box?.focus();
  box?.setSelectionRange(box.value.length, box.value.length);
}

function Outcomes({ desk, pressing }: { desk: Desk; pressing: string | null }) {
  const off = desk.empty || desk.person.doNotCall;
  return (
    <div className="fb-l__keys" role="group" aria-label="No time?">
      <span className="fb-muted">No time?</span>
      {OUTCOME_KEYS.map((k) => (
        <button key={k.key} type="button" className="fb-l__key" disabled={off} data-pressing={pressing === k.key || undefined} onClick={() => desk.outcome(k)}>
          <kbd>{k.key}</kbd>
          {outcomeLabel(k)}
        </button>
      ))}
    </div>
  );
}

/** Which day to call back: one tap on a day, or type it in the box ("mon 4"). */
function CallBackDays({ desk }: { desk: Desk }) {
  const { target } = desk;
  return (
    <div className="fb-l__keys" role="group" aria-label="Call back which day?">
      {callbackDayChoices(desk.today, 5).map((d) => (
        <button key={d.date} type="button" className="fb-l__key" onClick={() => desk.callBack(d.date, null)}>
          {d.label}
        </button>
      ))}
      {desk.line.callbackId && target.kind === 'callback' ? (
        <button type="button" className="fb-l__key" onClick={() => desk.cbMove(target.day, target.time)}>
          Move it, no call made
        </button>
      ) : null}
      <button type="button" className="fb-l__key fb-l__key--quiet" onClick={() => desk.put({ mode: 'book', time: '' })}>
        Cancel
      </button>
    </div>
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

/** The team's do-not-call list, and Florida when recording is on. Nothing shows until there is something to say. */
export function Warnings({ desk }: { desk: Desk }) {
  const { line, person } = desk;
  const w = recordingWarning(useSettings().settings.recording.on, { phone: line.phone, address: line.address });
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

/** What to say: the script, and the line for when they push back. That one takes the script's place while it is up. */
export function Say(props: { desk: Desk; onScripts: () => void; phone?: boolean }) {
  const r = useRebuttal(props.desk);
  const on = props.phone || !props.desk.empty || r.ear !== null;
  if (!on) return <Script {...props} />;
  return (
    <div className={`fb-sayarea${r.ear === 'listening' ? ' fb-sayarea--live' : ''}`}>
      {r.card ? <RebuttalCard r={r} desk={props.desk} /> : <Script {...props} />}
      <RebuttalButtons r={r} />
    </div>
  );
}

/** One line to say, and Next. The name of the script opens the rest. */
function Script({ desk, onScripts, phone = false }: { desk: Desk; onScripts: () => void; phone?: boolean }) {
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
