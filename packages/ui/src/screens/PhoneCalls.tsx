/**
 * Calls on the phone: the day, like the sheet. A tap on a time opens it to write
 * in. The call list and what to say when they push back are one tap away, at
 * the bottom.
 */
import { CALLBACK_TIMES, callbackDayChoices } from '@fieldbook/core/calls';
import { formatDay, formatTime, type HHMM } from '@fieldbook/core/dates';
import { normalizePhone } from '@fieldbook/core/duplicates';
import { type Dispatch, type SetStateAction, useEffect, useId, useMemo, useState } from 'react';
import { type CallGroup, CallLists, nextToDial, useCallGroups } from '../calls/CallLists';
import { DayTabs } from '../calls/DayTabs';
import { HoursPanel } from '../calls/HoursPanel';
import { Pushback, Script, Warnings, Who } from '../calls/Line';
import { EndButtons, PhoneSheet } from '../calls/PhoneSheet';
import { AgreedOffer } from '../review/AgreedOffer';
import { RecordButton } from '../review/RecordButton';
import { NoticeLine } from '../calls/NoticeLine';
import { daysToPrint, usePrintDays } from '../calls/printing';
import { ScriptsPage } from '../calls/ScriptsPage';
import '../calls/simple.css';
import { type Desk, useLine } from '../calls/useLine';
import { Button } from '../components/Button';
import { Icon } from '../components/icons';
import { RecorderPill, type RecorderState } from '../components/RecorderPill';
import type { AppData } from '../data';
import { useSettings } from '../settings';
import { PhoneScreen } from './PhoneScreen';

export function PhoneCalls({
  data,
  now,
  recorder,
  update,
  start = null,
  onPerson,
}: {
  data: AppData;
  now: Date;
  /** What a widget or a Control Center button opened: an empty row, the virtual list, or one person's presentation. */
  start?: { show: 'new' | 'virtual' } | { present: string } | { lead: string } | null;
  recorder: RecorderState;
  update: Dispatch<SetStateAction<AppData>>;
  onPerson: (leadId: string) => void;
}) {
  const desk = useLine({ data, now, update });
  const pieces = useSettings().settings.callScreen;
  const { groups, view } = useCallGroups(data, now, desk);
  const print = usePrintDays(data, now);
  const virtualFirst = start !== null && 'show' in start && start.show === 'virtual';
  const [page, setPage] = useState<'day' | 'list' | 'scripts'>(virtualFirst ? 'list' : 'day');
  const [pushback, setPushback] = useState(false);
  const [hours, setHours] = useState(false);
  const pill = <RecorderPill state={recorder} layout="phone" />;

  // Once: the tab is made new for every tap on a widget.
  useEffect(() => {
    if (!start) return;
    if ('lead' in start) desk.startLead(start.lead);
    else if ('present' in start) desk.startLead(start.present, { scriptId: desk.scripts.find((s) => /present/i.test(s.script.name))?.script.id ?? null });
    else if (start.show === 'new' && desk.nobody) desk.startFirst();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const back = () => setPage('day');
  const waiting = groups.reduce((n, g) => n + (g.id === 'later' || g.id === 'beyond' ? 0 : g.rows.length), 0);
  const next = useMemo(() => (pieces.list ? nextToDial(groups, data, now) : null), [pieces.list, groups, data, now]);
  const lists = useMemo(() => {
    const order = virtualFirst ? [...groups].sort((a, b) => Number(b.id === 'virtual') - Number(a.id === 'virtual')) : groups;
    return order.map((g): CallGroup => ({ ...g, rows: g.rows.map((r) => ({ ...r, open: () => (setPage('day'), r.open()) })) }));
  }, [groups, virtualFirst]);

  if (page === 'list')
    return (
      <PhoneScreen title="Call list" sub="Tap who you’re calling" pill={null} onBack={back} backLabel="Calls">
        {lists.some((g) => g.rows.length) ? <CallLists groups={lists} only /> : <p className="fb-muted">Nobody is waiting for a call.</p>}
      </PhoneScreen>
    );
  if (page === 'scripts')
    return (
      <PhoneScreen title="Call scripts" sub="What to say on a call" pill={null} onBack={back} backLabel="Calls">
        <ScriptsPage data={data} now={now} update={update} layout="phone" />
      </PhoneScreen>
    );
  /** Someone picked from the call list, before he taps the time they want. */
  const held = !desk.nobody && !desk.to;
  const onPrint = () => desk.leaveRow() && setTimeout(() => print(daysToPrint(data, desk.days, desk.day, desk.today)));
  return (
    <>
      <PhoneScreen
        title="Calls"
        sub={desk.moving ? 'Tap the new time' : held ? 'Tap the time they want' : 'Tap a time to write'}
        stats={view.stats}
        pill={pill}
        bar={
          pieces.list || pieces.pushback || pieces.record ? (
            <>
              {pieces.list ? (
                <Button className="fb-callfoot" onClick={() => setPage('list')}>
                  Call list <span className="fb-mono">{waiting}</span>
                </Button>
              ) : null}
              {pieces.pushback ? (
                <Button className="fb-callfoot" aria-expanded={pushback} onClick={() => setPushback(!pushback)}>
                  They said
                </Button>
              ) : null}
              {pieces.record ? <RecordButton /> : null}
            </>
          ) : undefined
        }
      >
        <div className="fb-ps__say">
          <NoticeLine desk={desk} phone />
        </div>
        <AgreedOffer data={data} now={now} update={update} />
        {held ? <Held desk={desk} data={data} onPerson={onPerson} /> : null}
        {next && desk.nobody ? (
          <div className="fb-who fb-nextrow">
            <button type="button" className="fb-who__open" onClick={next.r.open}>
              <span className="fb-who__name">Next: {next.r.name}</span>
              <span className="fb-who__sub">{[next.title, next.r.when].filter(Boolean).join(', ')}</span>
            </button>
            <a className="fb-who__call" href={`tel:${next.r.phone}`} aria-label={`Call ${next.r.name}`} onClick={next.r.open}>
              <Icon name="calls" size={20} />
            </a>
          </div>
        ) : null}
        {pieces.script && !desk.nobody ? <Script desk={desk} onScripts={() => setPage('scripts')} phone /> : null}
        <DayTabs desk={desk} />
        <PhoneSheet day={desk.day} desk={desk} data={data} onPerson={onPerson} />
        <Button aria-expanded={hours} onClick={() => setHours(true)}>
          Change the hours
        </Button>
        <Button onClick={onPrint}>
          <Icon name="print" />
          Print or share
        </Button>
      </PhoneScreen>
      {pushback ? (
        <div className="fb-sheet fb-cbsheet" role="dialog" aria-label="What to say back">
          <Pushback desk={desk} />
          <Button onClick={() => setPushback(false)}>Close</Button>
        </div>
      ) : null}
      {hours ? (
        <div className="fb-sheet fb-cbsheet" role="dialog" aria-label={`Hours for ${formatDay(desk.day)}`} onKeyDown={(e) => e.key === 'Escape' && setHours(false)}>
          <div className="fb-ps__head">
            <h2 className="fb-title" style={{ margin: 0 }}>
              Hours for {formatDay(desk.day)}
            </h2>
            <button type="button" className="fb-l__link" onClick={() => setHours(false)}>
              Close
            </button>
          </div>
          <HoursPanel key={desk.day} day={desk.day} desk={desk} onClose={() => setHours(false)} />
        </div>
      ) : null}
      {desk.line.mode === 'callback' ? <CallBackSheet desk={desk} /> : null}
    </>
  );
}

/** Who he is on with, until they give a time: call them, and what happened is one tap. */
function Held({ desk, data, onPerson }: { desk: Desk; data: AppData; onPerson: (leadId: string) => void }) {
  const { line, person, problem } = desk;
  const phone = normalizePhone(line.phone);
  return (
    <section className="fb-next" aria-label="On the line">
      <div className="fb-ps__head">
        <b className="fb-held">{line.name.trim() || line.phone.trim() || 'No name yet'}</b>
        {phone && !person.doNotCall && !desk.before?.stop ? (
          <a className="fb-btn fb-btn--action" href={`tel:${phone}`} aria-label={`Call ${line.name || 'them'}`}>
            <Icon name="calls" />
            Call
          </a>
        ) : null}
      </div>
      <div className="fb-callwho">
        <Who desk={desk} data={data} />
        {line.leadId ? (
          <button type="button" className="fb-l__link" onClick={() => onPerson(line.leadId!)}>
            Their page
          </button>
        ) : null}
        <button type="button" className="fb-l__link" onClick={desk.clear}>
          Clear
        </button>
      </div>
      <Warnings desk={desk} />
      {problem ? (
        <p className="fb-l__problem" role="alert">
          {problem}
        </p>
      ) : null}
      <EndButtons desk={desk} />
    </section>
  );
}

/** Call back: a day saves it. A time first, if they gave one. */
function CallBackSheet({ desk }: { desk: Desk }) {
  const [time, setTime] = useState<HHMM | null>(null);
  const [move, setMove] = useState(false);
  const [text, setText] = useState('');
  const { line } = desk;
  const typed = desk.readCallback(text);
  const title = useId();
  const save = move ? desk.cbMove : desk.callBack;
  const close = () => desk.put({ mode: 'book' });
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
      <form className="fb-row" onSubmit={(e) => (e.preventDefault(), typed.kind === 'callback' && save(typed.day, typed.time ?? time))}>
        <input className="fb-field" style={{ flex: 1 }} aria-label="Another day or time" placeholder="Or type it: mon 4" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" autoCapitalize="none" enterKeyHint="done" />
        {typed.kind === 'callback' ? (
          <Button variant="action" type="submit">
            {formatDay(typed.day).split(',')[0]}
            {typed.time ? ` ${formatTime(typed.time)}` : ''}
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

