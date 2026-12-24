/**
 * Calls on the phone. Who to call next, with Call right there; then one screen
 * for the call itself, where a tap on a time books them. The day sheet is one
 * tap away, the same one as on the PC.
 */
import { CALLBACK_TIMES, callbackDayChoices } from '@fieldbook/core/calls';
import { formatDay, formatTime, type HHMM } from '@fieldbook/core/dates';
import { normalizePhone } from '@fieldbook/core/duplicates';
import type { ReminderDevice } from '@fieldbook/core/reminders';
import { OUTCOME_KEYS, type OutcomeKey } from '@fieldbook/core/tries';
import { type Dispatch, type ReactNode, type SetStateAction, useEffect, useId, useRef, useState } from 'react';
import { type CallGroup, CallLists, type ToCall, useCallGroups } from '../calls/CallLists';
import { DayTabs } from '../calls/DayTabs';
import { FIELD_NAMES, outcomeLabel, Say, Warnings, Who } from '../calls/Line';
import { LiveSheet } from '../calls/LiveSheet';
import { NoticeLine } from '../calls/NoticeLine';
import { daysToPrint, usePrintDays } from '../calls/printing';
import { askForNotifications, useVirtualReminders } from '../calls/reminders';
import { ScriptsPage } from '../calls/ScriptsPage';
import '../calls/simple.css';
import { TimePicks } from '../calls/TimePicks';
import { type Desk, useLine } from '../calls/useLine';
import { Button } from '../components/Button';
import { Icon } from '../components/icons';
import { RecorderPill, type RecorderState } from '../components/RecorderPill';
import { Segments } from '../components/Segments';
import type { AppData } from '../data';
import { PhoneScreen } from './PhoneScreen';

const KEY = (o: OutcomeKey['outcome']) => OUTCOME_KEYS.find((k) => k.outcome === o)!;

export function PhoneCalls({
  data,
  now,
  recorder,
  update,
  reminders,
  start = null,
  onPerson,
}: {
  data: AppData;
  now: Date;
  /** What a widget or a Control Center button opened: a blank card, the virtual list, or one person's presentation. */
  start?: { show: 'new' | 'virtual' } | { present: string } | { lead: string } | null;
  recorder: RecorderState;
  update: Dispatch<SetStateAction<AppData>>;
  /** The phone's own reminder list (iPhone shell). Left out, reminders only fire while the app is open. */
  reminders?: ReminderDevice;
  onPerson: (leadId: string) => void;
}) {
  const desk = useLine({ data, now, update });
  useVirtualReminders(data, now, reminders);
  const { groups, view } = useCallGroups(data, now, desk);
  const [page, setPage] = useState<'call' | 'sheet' | 'scripts'>('call');
  const pill = <RecorderPill state={recorder} layout="phone" />;

  // Once: the tab is made new for every tap on a widget.
  useEffect(() => {
    if (!start) return;
    if ('lead' in start) desk.startLead(start.lead);
    else if ('present' in start) desk.startLead(start.present, { scriptId: desk.scripts.find((s) => /present/i.test(s.script.name))?.script.id ?? null });
    else if (start.show === 'new' && desk.empty) desk.startNew();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (page === 'sheet') return <SheetScreen desk={desk} data={data} now={now} onBack={() => setPage('call')} onPerson={onPerson} />;
  if (page === 'scripts')
    return (
      <PhoneScreen title="Call scripts" sub="What to say on a call" pill={null} onBack={() => setPage('call')} backLabel="Back">
        <ScriptsPage data={data} now={now} update={update} layout="phone" />
      </PhoneScreen>
    );
  if (desk.active) return <CallScreen desk={desk} data={data} pill={pill} onSheet={() => setPage('sheet')} onScripts={() => setPage('scripts')} onPerson={onPerson} />;

  const virtualFirst = start !== null && 'show' in start && start.show === 'virtual';
  const lists = virtualFirst ? [...groups].sort((a, b) => Number(b.id === 'virtual') - Number(a.id === 'virtual')) : groups;
  const next = lists.find((g) => g.rows.length);
  const first = next?.rows[0];
  const rest = lists.map((g): CallGroup => (g === next ? { ...g, rows: g.rows.slice(1) } : g)).filter((g) => g.rows.length);
  return (
    <PhoneScreen
      title="Calls"
      sub={formatDay(view.today)}
      stats={view.stats}
      pill={pill}
      bar={
        <>
          <Button style={{ flex: 1, minHeight: 48 }} onClick={() => desk.startNew()}>
            <Icon name="plus" strokeWidth={2.2} />
            New person
          </Button>
          <Button style={{ flex: 1, minHeight: 48 }} onClick={() => setPage('sheet')}>
            <Icon name="day" />
            The sheet
          </Button>
        </>
      }
    >
      <NoticeLine desk={desk} phone />
      {first ? <NextCall r={first} title={next!.title} /> : <p className="fb-muted">Nobody is waiting for a call.</p>}
      <div>
        <CallLists groups={rest} only />
      </div>
    </PhoneScreen>
  );
}

function NextCall({ r, title }: { r: ToCall; title: string }) {
  return (
    <section className="fb-next" aria-label="Next call">
      <button type="button" className="fb-next__who" onClick={r.open}>
        <span className="fb-muted">
          {title}
          {r.when ? <span className={r.late ? 'fb-mono fb-next__late' : 'fb-mono'}> {r.when}</span> : null}
        </span>
        <b>{r.name}</b>
        {r.sub ? <span className="fb-muted">{r.sub}</span> : null}
      </button>
      {r.phone ? (
        <a className="fb-btn fb-btn--action fb-next__call" href={`tel:${r.phone}`} onClick={r.open}>
          <Icon name="calls" />
          Call {r.name.split(' ')[0]}
        </a>
      ) : (
        <Button variant="action" className="fb-next__call" onClick={r.open}>
          Open
        </Button>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ the call

/** What he fills in for someone new, in the order they say it. Someone he has: the times come first, then these. */
const BOXES = ['phone', 'sponsor', 'address', 'notes'] as const;

function CallScreen({ desk, data, pill, onSheet, onScripts, onPerson }: { desk: Desk; data: AppData; pill: ReactNode; onSheet: () => void; onScripts: () => void; onPerson: (leadId: string) => void }) {
  const { line, person, problem, target } = desk;
  const id = useId();
  const nameBox = useRef<HTMLInputElement>(null);
  const [other, setOther] = useState(false);
  const calling = line.mode === 'callback';
  // Someone brand new: the keyboard is up and the name is first.
  useEffect(() => {
    if (desk.empty) nameBox.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const named = (act: () => void) => () => {
    act();
    if (!line.name.trim()) nameBox.current?.focus();
  };
  const outcome = (o: OutcomeKey['outcome']) => () => desk.outcome(KEY(o));
  const boxes = (list: readonly (typeof BOXES)[number][]) => (
    <div className="fb-callboxes">
      {list.map((f) => (
        <label key={f} className={`fb-callbox fb-callbox--${f}`} htmlFor={`${id}-${f}`}>
          <span>{FIELD_NAMES[f]}</span>
          <input
            id={`${id}-${f}`}
            className="fb-field"
            value={line[f]}
            onChange={(e) => desk.set(f, e.target.value)}
            onBlur={f === 'phone' ? desk.tidyPhone : undefined}
            type={f === 'phone' ? 'tel' : 'text'}
            autoComplete="off"
            autoCapitalize={f === 'notes' ? 'none' : 'words'}
            enterKeyHint="next"
          />
        </label>
      ))}
    </div>
  );
  const kind = (
    <Segments
      label="Visit or virtual"
      value={line.as}
      onChange={(as) => (desk.put({ as }), as === 'virtual' && askForNotifications())}
      options={[
        { id: 'visit', label: 'Visit' },
        { id: 'virtual', label: 'Virtual' },
      ]}
    />
  );
  const phone = normalizePhone(line.phone);
  const canCall = !person.doNotCall;
  return (
    <>
      <header className="fb-phone__header">
        <div className="fb-phone__row">
          <button type="button" className="fb-back" onClick={desk.clear}>
            <Icon name="back" strokeWidth={2} />
            Calls
          </button>
          <span style={{ marginLeft: 'auto' }}>{pill}</span>
        </div>
        <div className="fb-phone__row">
          <input ref={nameBox} className="fb-callname" aria-label="Name" placeholder="Name" value={line.name} onChange={(e) => desk.set('name', e.target.value)} autoComplete="off" autoCapitalize="words" enterKeyHint="next" />
          {phone && canCall && !desk.before?.stop ? (
            <a className="fb-btn fb-btn--action" href={`tel:${phone}`} aria-label={`Call ${line.name || 'them'}`}>
              <Icon name="calls" />
              Call
            </a>
          ) : null}
        </div>
      </header>
      <div className="fb-phone__scroll">
        {desk.notice?.undoLabel || desk.notice?.more ? <NoticeLine desk={desk} phone /> : null}
        <div className="fb-callwho">
          <Who desk={desk} data={data} />
          {line.leadId ? (
            <button type="button" className="fb-l__link" onClick={() => onPerson(line.leadId!)}>
              Their page
            </button>
          ) : null}
        </div>
        <Warnings desk={desk} />
        {line.leadId ? null : boxes(BOXES)}
        <Say desk={desk} onScripts={onScripts} phone />
        {line.as === 'virtual' ? (
          <Button onClick={named(() => (desk.put({ mode: 'book', time: 'now' }), desk.enter()))}>
            <Icon name="video" />
            Start it now
          </Button>
        ) : null}
        <TimePicks days={desk.days.map((day) => ({ day, times: desk.open.get(day)! }))} onPick={(t) => named(() => desk.bookAt(t))()} beside={kind} />
        {line.leadId ? boxes(['notes', 'phone', 'sponsor', 'address']) : null}
        {other ? (
          <form
            className="fb-row"
            onSubmit={(e) => {
              e.preventDefault();
              named(desk.enter)();
            }}
          >
            <input className="fb-field" style={{ flex: 1 }} aria-label="Another time" placeholder="mon 4:15" autoFocus value={calling ? '' : line.time} onChange={(e) => desk.set('time', e.target.value)} autoComplete="off" autoCapitalize="none" enterKeyHint="done" />
            <Button variant="action" type="submit" disabled={target.kind !== 'land'}>
              {target.kind === 'land' ? `${formatDay(target.day).split(',')[0]} ${target.exact ? formatTime(target.exact) : ''}` : 'Book'}
            </Button>
          </form>
        ) : null}
        <div className="fb-row">
          {other ? null : (
            <Button style={{ flex: 1 }} onClick={() => setOther(true)}>
              Another time
            </Button>
          )}
          <Button style={{ flex: 1 }} onClick={onSheet}>
            The sheet
          </Button>
        </div>
        <div className="fb-row">
          <Button style={{ flex: 1 }} disabled={!canCall || desk.empty} onClick={outcome('not_interested')}>
            Not interested
          </Button>
          <Button style={{ flex: 1 }} disabled={!canCall || desk.empty} onClick={outcome('wrong_number')}>
            Wrong number
          </Button>
        </div>
      </div>
      <div className="fb-phone__bar fb-callbar">
        {problem || (other && !calling && line.time.trim() && target.kind === 'say') ? (
          <p className="fb-l__problem" role="alert">
            {problem ?? (target.kind === 'say' ? target.say : '')}
          </p>
        ) : null}
        {(['no_answer', 'voicemail', 'callback'] as const).map((o) => (
          <Button key={o} style={{ minHeight: 48 }} disabled={!canCall || desk.empty} onClick={outcome(o)}>
            {outcomeLabel(KEY(o))}
          </Button>
        ))}
      </div>
      {calling ? <CallBackSheet desk={desk} /> : null}
    </>
  );
}

/** Call back: a day saves it. A time first, if they gave one. */
function CallBackSheet({ desk }: { desk: Desk }) {
  const [time, setTime] = useState<HHMM | null>(null);
  const [move, setMove] = useState(false);
  const { line, target } = desk;
  const title = useId();
  const save = move ? desk.cbMove : desk.callBack;
  const close = () => desk.put({ mode: 'book', time: '' });
  return (
    <div className="fb-sheet fb-cbsheet" role="dialog" aria-labelledby={title} onKeyDown={(e) => e.key === 'Escape' && close()}>
      <h2 id={title} className="fb-title" style={{ margin: 0 }}>
        {move ? 'Move it to which day?' : 'Call back which day?'}
      </h2>
      <span className="fb-l__label">Time, if they gave one</span>
      <div className="fb-times__grid" role="group" aria-label="Time, if they gave one">
        {CALLBACK_TIMES.map((t) => (
          <button key={t} type="button" className="fb-c-pick" aria-pressed={time === t} onClick={() => setTime(time === t ? null : t)}>
            {formatTime(t)}
          </button>
        ))}
      </div>
      <span className="fb-l__label">Day</span>
      <div className="fb-times__grid" role="group" aria-label="Day">
        {callbackDayChoices(desk.today).map((d) => (
          <button key={d.date} type="button" className="fb-times__time" onClick={() => save(d.date, time)}>
            {d.label}
          </button>
        ))}
      </div>
      <form className="fb-row" onSubmit={(e) => (e.preventDefault(), target.kind === 'callback' && save(target.day, target.time ?? time))}>
        <input className="fb-field" style={{ flex: 1 }} aria-label="Another day or time" placeholder="Or type it: mon 4" value={line.time} onChange={(e) => desk.set('time', e.target.value)} autoComplete="off" autoCapitalize="none" enterKeyHint="done" />
        {target.kind === 'callback' ? (
          <Button variant="action" type="submit">
            {formatDay(target.day).split(',')[0]}
            {target.time ? ` ${formatTime(target.time)}` : ''}
          </Button>
        ) : null}
      </form>
      {desk.problem ? (
        <p className="fb-l__problem" role="alert" style={{ margin: 0 }}>
          {desk.problem}
        </p>
      ) : null}
      <div className="fb-row" style={{ justifyContent: 'space-between' }}>
        <button type="button" className="fb-l__link" onClick={close}>
          Cancel
        </button>
        {line.callbackId ? (
          <button type="button" className="fb-l__link" aria-pressed={move} onClick={() => setMove(!move)}>
            {move ? 'I made the call' : 'Just move it'}
          </button>
        ) : null}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the sheet

function SheetScreen({ desk, data, now, onBack, onPerson }: { desk: Desk; data: AppData; now: Date; onBack: () => void; onPerson: (leadId: string) => void }) {
  const print = usePrintDays(data, now);
  return (
    <PhoneScreen
      title="The sheet"
      sub={desk.empty ? 'Tap a box to fix it' : `Tap an open row to put ${desk.line.name.trim() || 'them'} there`}
      pill={null}
      onBack={onBack}
      backLabel={desk.empty ? 'Calls' : desk.line.name.trim() || 'The call'}
      bar={
        <Button variant="action" style={{ flex: 1, minHeight: 48 }} onClick={() => print(daysToPrint(data, desk.days, desk.day, desk.today))}>
          <Icon name="print" />
          Print or share
        </Button>
      }
    >
      <NoticeLine desk={desk} phone />
      <DayTabs desk={desk} />
      <div className="fb-sheetscroll">
        <LiveSheet day={desk.day} desk={desk} data={data} now={now} onNeedsName={onBack} onSaved={onBack} onPerson={onPerson} />
      </div>
    </PhoneScreen>
  );
}
