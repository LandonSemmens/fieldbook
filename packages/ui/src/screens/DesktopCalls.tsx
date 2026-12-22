import { formatDay, toISODate } from '@fieldbook/core/dates';
import type { ReminderDevice } from '@fieldbook/core/reminders';
import { OUTCOME_KEYS } from '@fieldbook/core/tries';
import { type Dispatch, memo, type SetStateAction, useEffect, useMemo, useState } from 'react';
import { BookingBoard } from '../components/BookingBoard';
import { Button } from '../components/Button';
import { Icon } from '../components/icons';
import { RecorderPill, type RecorderState } from '../components/RecorderPill';
import { Segments } from '../components/Segments';
import { StatsBar } from '../components/StatsBar';
import { BannerLine, BoardControls, BookedPanel, CallbackPicker, Legend, NewPersonCard, NotesBox, OutcomeKeys, PersonCard, ScriptBox } from '../calls/Pieces';
import { AnyTime } from '../calls/AnyTime';
import { BLANK_DRAFT, type Draft, findPeople } from '../calls/person';
import { PrintPage } from '../calls/PrintPage';
import { askForNotifications, useVirtualReminders } from '../calls/reminders';
import { type CallDesk, useCallDesk } from '../calls/useCallDesk';
import { type AppData, type CallRow, callsView, type CallsView } from '../data';

type Kind = 'callbacks' | 'virtual';

/** The Calls section on Windows: the list on the left, the call in the middle, the board under it. */
export function DesktopCalls({
  data,
  now,
  recorder,
  update,
  reminders,
}: {
  data: AppData;
  now: Date;
  recorder: RecorderState;
  update: Dispatch<SetStateAction<AppData>>;
  reminders?: ReminderDevice;
}) {
  const desk = useCallDesk({ data, now, update });
  useVirtualReminders(data, now, reminders);
  const view = useMemo(() => callsView(data, now), [data, now]);
  const [kind, setKind] = useState<Kind>('callbacks');
  const [printing, setPrinting] = useState(false);
  const today = toISODate(now);

  // Keys 1 to 5 log "no time picked" outcomes while he is talking (not while he is typing).
  const { active, cb, chooseOutcome } = desk;
  useEffect(() => {
    if (!active || cb) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable))) return;
      const k = OUTCOME_KEYS.find((o) => o.key === e.key);
      if (k) {
        e.preventDefault();
        chooseOutcome(k);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, cb, chooseOutcome]);

  return (
    <>
      <header className="fb-desktop__header">
        <div>
          <h1 className="fb-title" style={{ margin: 0 }}>
            {printing ? 'Print a sheet' : 'Calls'}
          </h1>
          <div className="fb-muted">{formatDay(today)}</div>
        </div>
        <StatsBar stats={view.stats} layout="desktop" />
        <span className="fb-desktop__tools" style={{ marginLeft: 'auto' }}>
          <Button onClick={() => setPrinting((p) => !p)} aria-pressed={printing}>
            <Icon name="print" size={16} />
            {printing ? 'Back to calls' : 'Print sheet'}
          </Button>
          <RecorderPill state={recorder} layout="desktop" />
        </span>
      </header>
      {printing ? (
        <main className="fb-desktop__content fb-c-deskprint">
          <PrintPage data={data} now={now} layout="desktop" />
        </main>
      ) : (
        <div className="fb-desktop__body">
          <aside aria-label="Call list" className="fb-calllist">
            <Segments
              label="Kind of call"
              value={kind}
              onChange={setKind}
              options={[
                { id: 'callbacks', label: <>Callbacks <span className="fb-mono">{view.due.length}</span></> },
                { id: 'virtual', label: <>Virtual <span className="fb-mono">{view.virtualCount}</span></> },
              ]}
            />
            {kind === 'callbacks' ? <CallbackList view={view} desk={desk} /> : <VirtualList view={view} desk={desk} data={data} />}
          </aside>
          <main className="fb-desktop__content">
            {desk.banner ? <BannerLine banner={desk.banner} onClose={() => desk.setBanner(null)} /> : null}
            <OnTheLine desk={desk} data={data} today={today} />
            <section aria-label="Pick a time" className="fb-card fb-picktime">
              <div className="fb-picktime__head">
                <span className="fb-picktime__title">When they pick a time, tap a seat</span>
                <span className="fb-muted">They go on that day's sheet only then.</span>
                <Legend />
              </div>
              <BoardControls desk={desk} />
              {desk.peek ? (
                <div className="fb-c-peek" role="status">
                  {desk.peek}
                </div>
              ) : null}
              <BookingBoard
                days={desk.boardDays}
                appointments={data.appointments}
                leadsById={desk.leadsById}
                added={desk.booked?.seat ?? null}
                addedName={desk.person.name || 'New person'}
                onPick={desk.pickSeat}
                onPeek={desk.setPeek}
                hints={desk.hints}
                match={desk.match}
                layout="desktop"
              />
              {/* The key closes the form once they are booked. */}
              <AnyTime key={desk.booked ? 'booked' : 'open'} today={today} appointments={data.appointments} onBook={desk.pickSeat} />
            </section>
            {desk.booked ? <BookedPanel booked={desk.booked} name={desk.person.name} onEdit={desk.editBooked} onUndo={desk.undoBooked} onNext={desk.nextCall} /> : null}
            {desk.active ? <OutcomeKeys desk={desk} /> : null}
          </main>
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ the call

function OnTheLine({ desk, data, today }: { desk: CallDesk; data: AppData; today: string }) {
  if (!desk.active)
    return (
      <section aria-label="On the line" className="fb-card fb-online">
        <div className="fb-label">On the line</div>
        <p className="fb-muted" style={{ margin: 0 }}>
          Pick a callback from the list, or start a new call.
        </p>
      </section>
    );
  const fromCallback = desk.session?.callback ?? null;
  return (
    <section aria-label="On the line" className="fb-c-online">
      <div className="fb-c-onlinecols">
        <div className="fb-stack">
          <div className="fb-label">On the line</div>
          {desk.session?.leadId ? <PersonCard p={desk.person} /> : <NewPersonCard draft={desk.draft} onChange={desk.setDraft} data={data} onPick={desk.startLead} />}
          {fromCallback ? (
            <div className="fb-row" role="group" aria-label="This callback">
              <Button onClick={desk.openMove} disabled={!desk.canCall}>
                Move it
              </Button>
              <Button onClick={desk.markDone}>Mark done</Button>
            </div>
          ) : null}
        </div>
        <ScriptBox desk={desk} layout="desktop" />
      </div>
      {desk.cb ? (
        <section className="fb-card fb-stack" aria-label="Callback">
          <div className="fb-title">{desk.cb.mode === 'move' ? 'Move the callback' : `Callback for ${desk.person.name || 'them'}`}</div>
          <CallbackPicker today={today} cb={desk.cb} onEdit={desk.editCb} onSave={desk.saveCallback} onCancel={desk.closeCb} />
        </section>
      ) : null}
      <NotesBox desk={desk} />
    </section>
  );
}

// ------------------------------------------------------------------ the lists

const CallbackList = memo(function CallbackList({ view, desk }: { view: CallsView; desk: CallDesk }) {
  const open = (row: CallRow) => desk.startCallback(row);
  const current = desk.session?.callback?.id;
  return (
    <>
      <div className="fb-label">Callbacks due</div>
      {view.due.length === 0 ? <p className="fb-muted fb-small" style={{ margin: 0 }}>Nothing is due.</p> : null}
      {view.due.map((row) => (
        <DueRow key={row.id} row={row} current={row.id === current} onOpen={open} />
      ))}
      <div className="fb-label" style={{ marginTop: 4 }}>
        Later this week
      </div>
      {view.later.length === 0 ? <p className="fb-muted fb-small" style={{ margin: 0 }}>No more this week.</p> : null}
      {view.later.map((row) => (
        <LaterRow key={row.id} row={row} onOpen={open} />
      ))}
      {view.beyond.length ? (
        <>
          <div className="fb-label" style={{ marginTop: 4 }}>
            After this week
          </div>
          {view.beyond.map((row) => (
            <LaterRow key={row.id} row={row} onOpen={open} />
          ))}
        </>
      ) : null}
      <Button variant="dashed" style={{ marginTop: 10 }} onClick={() => desk.startNew()}>
        + New call
      </Button>
      <p className="fb-muted fb-small" style={{ margin: 0 }}>
        Calling someone from your company's lead app? Start a blank card. They're saved only if they book or ask for a callback.
      </p>
    </>
  );
});

function DueRow({ row, current, onOpen }: { row: CallRow; current: boolean; onOpen: (r: CallRow) => void }) {
  const late = row.state === 'overdue' || row.state === 'late';
  return (
    <button type="button" className="fb-cb" aria-current={current ? 'true' : undefined} onClick={() => onOpen(row)}>
      <span className="fb-cb__top">
        <span className="fb-cb__name">{row.name}</span>
        <span className={late ? 'fb-mono fb-cb__when fb-cb__when--late' : 'fb-mono fb-cb__when'}>{row.when}</span>
      </span>
      <span className="fb-muted fb-small">{row.sub}</span>
    </button>
  );
}

function LaterRow({ row, onOpen }: { row: CallRow; onOpen: (r: CallRow) => void }) {
  return (
    <button type="button" className="fb-later fb-c-laterbtn" onClick={() => onOpen(row)}>
      <span>
        <span style={{ fontWeight: 500 }}>{row.name}</span>
        <br />
        <span className="fb-muted fb-small">{row.sub}</span>
      </span>
      <span className="fb-mono fb-muted fb-small">{row.when}</span>
    </button>
  );
}

function VirtualList({ view, desk, data }: { view: CallsView; desk: CallDesk; data: AppData }) {
  const [now, setNow] = useState(false);
  const [draft, setDraft] = useState<Draft>(BLANK_DRAFT);
  const [problem, setProblem] = useState<string | null>(null);
  const next = view.nextVirtual;
  const known = findPeople(data, draft.name);
  const start = (target: { leadId: string } | { draft: Draft }) => {
    const p = desk.startVirtualNow(target);
    if (p) return setProblem(p);
    setNow(false);
    setDraft(BLANK_DRAFT);
  };
  const present = (leadId: string) => {
    desk.startLead(leadId);
    const p = desk.scripts.find((s) => /present/i.test(s.script.name));
    if (p) desk.chooseScript(p.script.id);
  };
  return (
    <>
      {next ? (
        <div className="fb-cb fb-c-nextvirtual" aria-label="Next virtual">
          <span className="fb-cb__top">
            <span className="fb-cb__name">{next.name}</span>
            <span className="fb-mono fb-cb__when">{next.time}</span>
          </span>
          <span className="fb-muted fb-small">
            {[next.doNotCall ? 'Do not call' : next.phone, next.soon].filter(Boolean).join(', ')}
          </span>
          <span className="fb-row">
            <Button style={{ flex: 1 }} disabled={next.doNotCall} onClick={() => present(next.leadId)}>
              Presentation
            </Button>
            {next.phone && !next.doNotCall ? (
              <a className="fb-btn fb-btn--action" href={`tel:${next.phone}`}>
                Call {next.name.split(' ')[0]}
              </a>
            ) : null}
          </span>
        </div>
      ) : (
        <p className="fb-muted">No virtual calls booked.</p>
      )}
      {view.virtuals.map((v) => (
        <div className="fb-cb fb-c-static" key={v.id}>
          <span className="fb-cb__top">
            <span className="fb-cb__name">{v.name}</span>
            <span className="fb-mono fb-cb__when">{v.when}</span>
          </span>
          <span className="fb-muted fb-small">{v.sub}</span>
        </div>
      ))}
      <Button
        variant="dashed"
        style={{ marginTop: 10 }}
        onClick={() => {
          desk.startNew();
          desk.setAs('virtual');
          askForNotifications();
        }}
      >
        + Schedule a virtual
      </Button>
      {now ? (
        <div className="fb-stack fb-c-nowbox" role="group" aria-label="Start a virtual now">
          <label className="fb-field-label" htmlFor="fb-virt-name">
            Who is it?
          </label>
          <input id="fb-virt-name" className="fb-field" value={draft.name} onChange={(e) => (setProblem(null), setDraft({ ...draft, name: e.target.value }))} autoComplete="off" />
          {known.map((l) => (
            <button type="button" key={l.id} className="fb-btn fb-c-knownbtn" onClick={() => start({ leadId: l.id })}>
              {l.name}
              <span className="fb-mono fb-muted">{l.phone}</span>
            </button>
          ))}
          {problem ? <div className="fb-result fb-result--bad">{problem}</div> : null}
          <div className="fb-row">
            <Button onClick={() => setNow(false)}>Cancel</Button>
            <Button variant="action" style={{ flex: 1 }} onClick={() => (draft.name.trim() ? start({ draft }) : setProblem('Type a name first.'))}>
              Start now
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="dashed" onClick={() => setNow(true)}>
          + Start a virtual now
        </Button>
      )}
      <p className="fb-muted fb-small" style={{ margin: 0 }}>
        Your phone reminds you 10 minutes before each one, and at the time.
      </p>
    </>
  );
}
