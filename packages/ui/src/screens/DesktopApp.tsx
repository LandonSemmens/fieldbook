import { formatDay } from '@fieldbook/core/dates';
import { useCallback, useMemo, useState } from 'react';
import { BookingBoard, type SeatRef } from '../components/BookingBoard';
import { Button } from '../components/Button';
import { RecorderPill, type RecorderState } from '../components/RecorderPill';
import { SideMenu } from '../components/SideMenu';
import { StatsBar } from '../components/StatsBar';
import { type AppData, type CallRow, callClinicView } from '../data';
import { DESKTOP_SECTIONS, type DesktopSection } from '../sections';

const IDLE: RecorderState = { recording: false };

const COMING: Record<Exclude<DesktopSection, 'calls'>, string> = {
  field: 'Field mode, the map and routes come in Phase 6.',
  leads: 'Each lead’s history comes with Call Clinic in Phase 5.',
  review: 'Call Review moves in here in Phase 7.',
  scripts: 'The script editor comes in Phase 5.',
  settings: 'Settings, sign-in and sync status come as each part needs them.',
};

/** Windows layout: 84 px menu, stats bar on top, call list | main. */
export function DesktopApp({ data, now, recorder = IDLE }: { data: AppData; now: Date; recorder?: RecorderState }) {
  const [section, setSection] = useState<DesktopSection>('calls');
  const view = useMemo(() => callClinicView(data, now), [data, now]);
  const title = DESKTOP_SECTIONS.find((s) => s.id === section)?.label ?? '';

  return (
    <div className="fb-desktop">
      <SideMenu active={section} onSelect={setSection} />
      <div className="fb-desktop__main">
        <header className="fb-desktop__header">
          <div>
            <div className="fb-title">{section === 'calls' ? 'Call Clinic' : title}</div>
            <div className="fb-muted">{formatDay(view.today)}</div>
          </div>
          <StatsBar stats={view.stats} layout="desktop" />
          <span style={{ marginLeft: 'auto' }}>
            <RecorderPill state={recorder} layout="desktop" />
          </span>
        </header>
        {section === 'calls' ? (
          <CallClinic data={data} view={view} />
        ) : (
          <main className="fb-desktop__content">
            <section className="fb-card fb-placeholder">
              <div className="fb-title">{title}</div>
              <p className="fb-muted">{COMING[section]}</p>
            </section>
          </main>
        )}
      </div>
    </div>
  );
}

function CallClinic({ data, view }: { data: AppData; view: ReturnType<typeof callClinicView> }) {
  const [added, setAdded] = useState<SeatRef | null>(null);
  // Tapping the seat just added takes it back (the Undo bar arrives with Phase 5).
  const pick = useCallback((s: SeatRef) => setAdded((cur) => (cur && cur.day === s.day && cur.slot === s.slot && cur.seat === s.seat ? null : s)), []);

  return (
    <div className="fb-desktop__body">
      <aside aria-label="Call list" className="fb-calllist">
        <div className="fb-calllist__head">
          <span className="fb-calllist__title">Call list</span>
          <span className="fb-muted">{view.due.length} due today</span>
        </div>
        <div className="fb-label">Callbacks due</div>
        {view.due.map((row) => (
          <DueRow key={row.id} row={row} />
        ))}
        <div className="fb-label" style={{ marginTop: 4 }}>
          Later this week
        </div>
        {view.later.map((row) => (
          <div className="fb-later" key={row.id}>
            <span>
              <span style={{ fontWeight: 500 }}>{row.name}</span>
              <br />
              <span className="fb-muted fb-small">{row.sub}</span>
            </span>
            <span className="fb-mono fb-muted fb-small">{row.when}</span>
          </div>
        ))}
        <Button variant="dashed" style={{ marginTop: 10 }}>
          + New call
        </Button>
        <p className="fb-muted fb-small" style={{ margin: 0 }}>
          Calling someone from your company's lead app? Start a blank card. They're saved only if they book or ask for a callback.
        </p>
      </aside>
      <main className="fb-desktop__content">
        <section aria-label="On the line" className="fb-card fb-online">
          <div className="fb-label">On the line</div>
          <p className="fb-muted" style={{ margin: 0 }}>
            Pick a callback from the list, or start a new call.
          </p>
        </section>
        <section aria-label="Pick a time" className="fb-card fb-picktime">
          <div className="fb-picktime__head">
            <span className="fb-picktime__title">When they pick a time, tap a seat</span>
            <span className="fb-muted">They go on that day's sheet only then.</span>
            <span className="fb-board__legend">
              <span className="fb-board__key">
                <span className="fb-board__swatch" style={{ border: '1px dashed var(--fb-booked-green)', background: 'var(--fb-green-tint)' }} />
                Close to a stop
              </span>
              <span className="fb-board__key">
                <span className="fb-board__swatch" style={{ border: '1px solid var(--fb-blue)', background: 'var(--fb-blue-tint)' }} />
                Matches your notes
              </span>
            </span>
          </div>
          <BookingBoard
            days={data.boardDays}
            appointments={data.appointments}
            leadsById={view.leadsById}
            added={added}
            addedName="New person"
            onPick={pick}
            layout="desktop"
          />
        </section>
      </main>
    </div>
  );
}

function DueRow({ row }: { row: CallRow }) {
  const late = row.state === 'overdue' || row.state === 'late';
  return (
    <button type="button" className="fb-cb">
      <span className="fb-cb__top">
        <span className="fb-cb__name">{row.name}</span>
        <span className={late ? 'fb-mono fb-cb__when fb-cb__when--late' : 'fb-mono fb-cb__when'}>{row.when}</span>
      </span>
      <span className="fb-muted fb-small">{row.sub}</span>
    </button>
  );
}
