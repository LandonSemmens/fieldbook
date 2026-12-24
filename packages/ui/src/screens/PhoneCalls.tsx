import { addDays, formatDay, toISODate } from '@fieldbook/core/dates';
import { nextBookingDays } from '@fieldbook/core/slots';
import type { ReminderDevice } from '@fieldbook/core/reminders';
import type { Dispatch, SetStateAction } from 'react';
import type { Lead } from '@fieldbook/core/schema';
import { memo, useCallback, useEffect, useId, useMemo, useState } from 'react';
import { BookingBoard, type SeatRef } from '../components/BookingBoard';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon } from '../components/icons';
import { RecorderPill, type RecorderState } from '../components/RecorderPill';
import { Segments } from '../components/Segments';
import { StatsBar } from '../components/StatsBar';
import { type AppData, type CallRow, callsView, type CallsView, scheduleOfData, type VirtualCard } from '../data';
import { BannerLine, BoardControls, BookedPanel, CallbackPicker, Legend, NewPersonCard, NotesBox, OutcomeKeys, PersonCard, ScriptBox } from '../calls/Pieces';
import { AnyTime } from '../calls/AnyTime';
import { BLANK_DRAFT, type Draft } from '../calls/person';
import { askForNotifications, useVirtualReminders } from '../calls/reminders';
import { type CallDesk, useCallDesk } from '../calls/useCallDesk';
import { PhoneScreen } from './PhoneScreen';

type Kind = 'callbacks' | 'virtual';
type Screen = 'call' | 'board' | 'script';
type Sheet = 'new' | 'schedule' | 'now' | null;

export function PhoneCalls({
  data,
  now,
  recorder,
  update,
  reminders,
  start = null,
}: {
  data: AppData;
  now: Date;
  /** What a widget or a Control Center button opened: a blank card, the virtual list, or one person's presentation. */
  start?: { show: 'new' | 'virtual' } | { present: string } | null;
  recorder: RecorderState;
  update: Dispatch<SetStateAction<AppData>>;
  /** The phone's own reminder list (iPhone shell). Left out, reminders only fire while the app is open. */
  reminders?: ReminderDevice;
}) {
  const desk = useCallDesk({ data, now, update });
  useVirtualReminders(data, now, reminders);
  const [kind, setKind] = useState<Kind>(() => (start && !('show' in start && start.show === 'new') ? 'virtual' : 'callbacks'));
  const [screen, setScreen] = useState<Screen>('call');
  const [sheet, setSheet] = useState<Sheet>(() => (start && 'show' in start && start.show === 'new' ? 'new' : null));
  const view = useMemo(() => callsView(data, now), [data, now]);
  const pill = <RecorderPill state={recorder} layout="phone" />;
  const sub = formatDay(view.today);

  const go = (to: Screen) => setScreen(to);
  const present = (leadId: string) => {
    desk.startLead(leadId);
    const p = desk.scripts.find((s) => /present/i.test(s.script.name));
    if (p) desk.chooseScript(p.script.id);
    go('script');
  };
  // Once: the tab is made new for every tap on a widget.
  useEffect(() => {
    if (start && 'present' in start) present(start.present);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (desk.active)
    return screen === 'board' ? (
      <BoardScreen now={now} desk={desk} data={data} stats={<StatsBar stats={view.stats} layout="phone" />} pill={pill} onBack={() => setScreen('call')} />
    ) : (
      <CallScreen desk={desk} data={data} now={now} pill={pill} script={screen === 'script'} onBoard={() => setScreen('board')} />
    );

  const bar =
    kind === 'virtual' ? (
      <>
        <Button style={{ flex: 1, minHeight: 48 }} onClick={() => setSheet('schedule')}>
          Schedule one
        </Button>
        <Button variant="action" style={{ flex: 1 }} onClick={() => setSheet('now')}>
          Start one now
        </Button>
      </>
    ) : (
      <Button variant="dashed" style={{ flex: 1, minHeight: 48 }} onClick={() => setSheet('new')}>
        <Icon name="plus" strokeWidth={2.2} />
        New call
      </Button>
    );

  return (
    <PhoneScreen title="Calls" sub={sub} stats={view.stats} pill={pill} bar={bar}>
      {desk.banner ? <BannerLine banner={desk.banner} onClose={() => desk.setBanner(null)} /> : null}
      <Segments
        label="Kind of call"
        value={kind}
        onChange={setKind}
        options={[
          { id: 'callbacks', label: <>Callbacks <span className="fb-mono">{view.due.length}</span></> },
          { id: 'virtual', label: <>Virtual <span className="fb-mono">{view.virtualCount}</span></> },
        ]}
      />
      {kind === 'virtual' ? (
        <Virtuals
          view={view}
          onCall={(leadId) => (desk.startLead(leadId), go('call'))}
          onPresent={present}
        />
      ) : (
        <Callbacks view={view} onOpen={(row) => (desk.startCallback(row), go('call'))} />
      )}
      {sheet ? (
        <StartSheet
          mode={sheet}
          data={data}
          onClose={() => setSheet(null)}
          onStart={(d) => (setSheet(null), desk.startNew(d), go('call'))}
          onKnown={(id) => (setSheet(null), desk.startLead(id), go('call'))}
          onSchedule={(target) => {
            // Schedule a virtual: start the card, switch the board to Virtual, and go to the board.
            setSheet(null);
            if ('leadId' in target) desk.startLead(target.leadId);
            else desk.startNew(target.draft);
            desk.setAs('virtual');
            askForNotifications();
            go('board');
          }}
          onNow={(target) => desk.startVirtualNow(target)}
        />
      ) : null}
    </PhoneScreen>
  );
}

// ------------------------------------------------------------------ the lists

const Callbacks = memo(function Callbacks({ view, onOpen }: { view: CallsView; onOpen: (row: CallRow) => void }) {
  return (
    <>
      <div className="fb-label fb-c-listlabel">
        Due today <span className="fb-muted fb-c-count">{view.due.length}</span>
      </div>
      {view.due.length === 0 ? <p className="fb-muted fb-c-empty">Nothing is due. Start a blank card when you dial from your lead app.</p> : null}
      {view.due.map((row, i) => (
        <Due key={row.id} row={row} next={i === 0} onOpen={onOpen} />
      ))}
      <div className="fb-label fb-c-listlabel">Later this week</div>
      {view.later.length === 0 ? <p className="fb-muted fb-c-empty">No more callbacks this week.</p> : null}
      <div>
        {view.later.map((row) => (
          <Later key={row.id} row={row} onOpen={onOpen} />
        ))}
      </div>
      {view.beyond.length ? (
        <>
          <div className="fb-label fb-c-listlabel">After this week</div>
          <div>
            {view.beyond.map((row) => (
              <Later key={row.id} row={row} onOpen={onOpen} />
            ))}
          </div>
        </>
      ) : null}
      <p className="fb-muted fb-phone__small" style={{ margin: '6px 0 0' }}>
        Calling someone from your company's lead app? Start a blank card. They're saved only if they book or ask for a callback.
      </p>
    </>
  );
});

function Due({ row, next, onOpen }: { row: CallRow; next: boolean; onOpen: (row: CallRow) => void }) {
  const late = row.state === 'overdue' || row.state === 'late';
  return (
    <button type="button" className={next ? 'fb-pcb fb-pcb--next' : 'fb-pcb'} onClick={() => onOpen(row)}>
      <span className="fb-pcb__top">
        <span className="fb-pcb__name">{row.name}</span>
        <span className={late ? 'fb-mono fb-pcb__when fb-cb__when--late' : 'fb-mono fb-pcb__when'}>{row.when}</span>
      </span>
      <span className="fb-muted fb-phone__small">{row.sub}</span>
    </button>
  );
}

function Later({ row, onOpen }: { row: CallRow; onOpen: (row: CallRow) => void }) {
  return (
    <button type="button" className="fb-line" onClick={() => onOpen(row)}>
      <span className="fb-line__main">
        <span className="fb-line__name">{row.name}</span>
        <span className="fb-muted fb-line__sub">{row.sub}</span>
      </span>
      <span className="fb-mono fb-muted">{row.when}</span>
    </button>
  );
}

const Virtuals = memo(function Virtuals({ view, onCall, onPresent }: { view: CallsView; onCall: (leadId: string) => void; onPresent: (leadId: string) => void }) {
  return (
    <>
      {view.nextVirtual ? <NextVirtual v={view.nextVirtual} onCall={onCall} onPresent={onPresent} /> : <p className="fb-muted fb-c-empty">No virtual calls booked. Schedule one on the board, or start one now.</p>}
      {view.virtuals.length ? <div className="fb-label fb-c-listlabel">Coming up</div> : null}
      <div>
        {view.virtuals.map((v) => (
          <div className="fb-line" key={v.id}>
            <span className="fb-line__main">
              <span className="fb-menu__label">{v.name}</span>
              <span className="fb-muted fb-line__sub">{v.sub}</span>
            </span>
            <span className="fb-mono" style={{ fontWeight: 600, fontSize: 'calc(15px * var(--fb-text))' }}>
              {v.when}
            </span>
          </div>
        ))}
      </div>
    </>
  );
});

function NextVirtual({ v, onCall, onPresent }: { v: VirtualCard; onCall: (leadId: string) => void; onPresent: (leadId: string) => void }) {
  return (
    <section className="fb-card fb-card--next fb-stack" aria-label="Next virtual">
      <div className="fb-phone__between" style={{ alignItems: 'flex-start' }}>
        <div>
          <div className="fb-big">{v.name}</div>
          <div className="fb-mono" style={{ fontSize: 'calc(15px * var(--fb-text))' }}>
            {v.phone}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div className="fb-mono fb-big" style={{ fontWeight: 600 }}>
            {v.time}
          </div>
          <div className="fb-muted fb-phone__small">{v.soon}</div>
        </div>
      </div>
      <div className="fb-chips">
        {v.doNotCall ? <Chip tone="late">Do not call</Chip> : null}
        {v.possible ? <Chip tone="interest">Possible</Chip> : null}
        {v.chips.map((c) => (
          <Chip key={c} tone="note">
            {c}
          </Chip>
        ))}
      </div>
      {v.ask ? (
        <div className="fb-ask" style={{ borderTop: '1px solid var(--fb-rule)', paddingTop: 8 }}>
          <b>Ask about</b> {v.ask}
        </div>
      ) : null}
      <div className="fb-row">
        <Button style={{ minHeight: 48 }} disabled={v.doNotCall} onClick={() => onPresent(v.leadId)}>
          Presentation
        </Button>
        {v.doNotCall ? (
          <Button style={{ minHeight: 48 }} disabled>
            Do not call
          </Button>
        ) : v.phone ? (
          <a className="fb-btn fb-btn--action" href={`tel:${v.phone}`} onClick={() => onCall(v.leadId)}>
            Call {v.name.split(' ')[0]}
          </a>
        ) : null}
      </div>
      {v.reminds ? (
        <div className="fb-muted fb-phone__small fb-phone__row" style={{ gap: 6 }}>
          <Icon name="bell" size={16} />
          {v.reminds}
        </div>
      ) : null}
    </section>
  );
}

// ------------------------------------------------------------------ the sheets

function StartSheet({
  mode,
  data,
  onClose,
  onStart,
  onKnown,
  onSchedule,
  onNow,
}: {
  mode: 'new' | 'schedule' | 'now';
  data: AppData;
  onClose: () => void;
  onStart: (d: Draft) => void;
  onKnown: (leadId: string) => void;
  onSchedule: (t: { leadId: string } | { draft: Draft }) => void;
  onNow: (t: { leadId: string } | { draft: Draft }) => string | null;
}) {
  const [draft, setDraft] = useState<Draft>(BLANK_DRAFT);
  const [problem, setProblem] = useState<string | null>(null);
  const title = mode === 'new' ? 'New call' : mode === 'schedule' ? 'Schedule a virtual' : 'Start a virtual now';
  const go = () => {
    if (mode === 'new') return onStart(draft);
    if (!draft.name.trim()) return setProblem('Add a name first.');
    if (mode === 'schedule') return onSchedule({ draft });
    const p = onNow({ draft });
    if (p) setProblem(p);
    else onClose();
  };
  const known = (id: string) => {
    if (mode === 'new') return onKnown(id);
    if (mode === 'schedule') return onSchedule({ leadId: id });
    const p = onNow({ leadId: id });
    if (p) setProblem(p);
    else onClose();
  };
  return (
    <div className="fb-sheet fb-c-sheet" role="dialog" aria-label={title}>
      <div className="fb-phone__between" style={{ alignItems: 'center' }}>
        <span className="fb-phone__title" style={{ fontSize: 'calc(20px * var(--fb-text))' }}>
          {title}
        </span>
        <Button onClick={onClose}>Cancel</Button>
      </div>
      <NewPersonCard draft={draft} onChange={(d) => (setProblem(null), setDraft(d))} data={data} onPick={known} />
      {problem ? <div className="fb-result fb-result--bad">{problem}</div> : null}
      <Button variant="action" onClick={go}>
        {mode === 'new' ? 'Start call' : mode === 'schedule' ? 'Pick a time' : 'Start now'}
      </Button>
    </div>
  );
}

// ------------------------------------------------------------------ on a call

function CallHeader({ onBack, label, pill, children }: { onBack: () => void; label: string; pill: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="fb-phone__header fb-c-callhead">
      <div className="fb-phone__row">
        <button type="button" className="fb-back" onClick={onBack}>
          <Icon name="back" strokeWidth={2} />
          {label}
        </button>
        <span style={{ flex: 1 }} />
        {pill}
      </div>
      {children}
    </header>
  );
}

function CallScreen({
  desk,
  data,
  now,
  pill,
  script,
  onBoard,
}: {
  desk: CallDesk;
  data: AppData;
  now: Date;
  pill: React.ReactNode;
  /** The presentation view: the script and the person, no outcome keys. */
  script: boolean;
  onBoard: () => void;
}) {
  const fromCallback = desk.session?.callback ?? null;
  return (
    <>
      <CallHeader onBack={desk.end} label="Calls" pill={pill} />
      <div className="fb-phone__scroll fb-c-scroll">
        {desk.session?.leadId ? <PersonCard p={desk.person} /> : <NewPersonCard draft={desk.draft} onChange={desk.setDraft} data={data} onPick={desk.startLead} />}
        {fromCallback && !script ? (
          <div className="fb-row fb-c-cbstrip" role="group" aria-label="This callback">
            <Button style={{ flex: 1 }} onClick={desk.openMove} disabled={!desk.canCall}>
              Move it
            </Button>
            <Button style={{ flex: 1 }} onClick={desk.markDone}>
              Mark done
            </Button>
          </div>
        ) : null}
        <ScriptBox desk={desk} layout="phone" />
        {script ? null : <NotesBox desk={desk} />}
        {script ? null : <OutcomeKeys desk={desk} layout="phone" />}
        {desk.peek ? <div className="fb-result fb-result--bad">{desk.peek}</div> : null}
      </div>
      {desk.cb ? (
        <div className="fb-sheet fb-c-sheet" role="dialog" aria-label="Callback">
          <div className="fb-phone__title" style={{ fontSize: 'calc(20px * var(--fb-text))' }}>
            {desk.cb.mode === 'move' ? 'Move the callback' : `Callback for ${desk.person.name || 'them'}`}
          </div>
          <CallbackPicker today={toISODate(now)} cb={desk.cb} onEdit={desk.editCb} onSave={desk.saveCallback} onCancel={desk.closeCb} />
        </div>
      ) : null}
      <div className="fb-phone__bar">
        <Button variant="action" block onClick={onBoard}>
          Pick a time
        </Button>
      </div>
    </>
  );
}

function BoardScreen({ desk, data, now, stats, pill, onBack }: { desk: CallDesk; data: AppData; now: Date; stats: React.ReactNode; pill: React.ReactNode; onBack: () => void }) {
  const hintId = useId();
  const b = desk.booked;
  return (
    <>
      <CallHeader onBack={onBack} label={desk.person.name || 'New person'} pill={pill}>
        <div>
          <h1 className="fb-phone__title">Tap a seat</h1>
          <div className="fb-muted fb-phone__date">They go on that day's sheet only when they pick a time.</div>
        </div>
        {stats}
      </CallHeader>
      <div className="fb-phone__scroll fb-c-scroll">
        <BoardControls desk={desk} />
        <Legend />
        {desk.peek ? (
          <div className="fb-c-peek" id={hintId} role="status">
            {desk.peek}
          </div>
        ) : null}
        <BookingBoard
          days={desk.boardDays}
          appointments={data.appointments}
          leadsById={desk.leadsById}
          added={b?.seat ?? null}
          addedName={desk.person.name || 'New person'}
          onPick={desk.pickSeat}
          onPeek={desk.setPeek}
          hints={desk.hints}
          match={desk.match}
          layout="phone"
        />
        {b ? null : <AnyTime today={toISODate(now)} appointments={data.appointments} onBook={desk.pickSeat} />}
        <div style={{ height: b ? 230 : 90 }} />
      </div>
      {b ? (
        <div className="fb-sheet fb-c-sheet fb-c-sheet--booked">
          <BookedPanel booked={b} name={desk.person.name} onEdit={desk.editBooked} onUndo={desk.undoBooked} onNext={desk.nextCall} />
        </div>
      ) : (
        <div className="fb-phone__bar fb-c-hintbar">
          <div className="fb-c-hint" aria-describedby={hintId}>
            {desk.match ? <b>Notes say {desk.typed.chips.find((c) => c.kind === 'Time')?.text}. Tap the blue seat.</b> : <b>Tap a seat for {desk.person.name || 'them'}.</b>}
            <span className="fb-muted fb-phone__small">No time picked? Go back and use the outcome buttons.</span>
          </div>
        </div>
      )}
    </>
  );
}

/** The two-day board on its own, for other screens (Knock). Without `onBook` a tap only shows where they would go. */
export function PhoneBoard({
  data,
  leadsById,
  name = 'New person',
  onBook,
  layout = 'phone',
}: {
  data: AppData;
  leadsById: ReadonlyMap<string, Lead>;
  name?: string;
  onBook?: (seat: SeatRef) => void;
  layout?: 'phone' | 'desktop';
}) {
  const [added, setAdded] = useState<SeatRef | null>(null);
  // The next two days he books on: the day before the first board day, so a change in his days or hours is followed.
  const schedule = scheduleOfData(data);
  const boardDays = useMemo(() => nextBookingDays(addDays(data.boardDays[0]!, -1), 2, schedule), [data.boardDays, schedule]);
  // Tapping the seat just added takes it back.
  const mark = useCallback(
    (s: SeatRef) => setAdded((cur) => (cur && cur.day === s.day && cur.slot === s.slot && cur.seat === s.seat ? null : s)),
    [],
  );
  return (
    <>
      <div className="fb-muted fb-phone__small">When they pick a time, tap a seat. They go on that day's sheet only then.</div>
      <BookingBoard
        days={boardDays}
        appointments={data.appointments}
        leadsById={leadsById}
        added={added}
        addedName={name}
        onPick={onBook ?? mark}
        layout={layout}
      />
      {onBook ? <AnyTime today={toISODate(new Date())} appointments={data.appointments} onBook={onBook} /> : null}
    </>
  );
}
