import { formatDay } from '@fieldbook/core/dates';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { BookingBoard, type SeatRef } from '../components/BookingBoard';
import { Button } from '../components/Button';
import { Icon } from '../components/icons';
import { Logo } from '../components/Logo';
import { RecorderPill, type RecorderState } from '../components/RecorderPill';
import { StatsBar } from '../components/StatsBar';
import { TabBar } from '../components/TabBar';
import { type AppData, type CallRow, callClinicView } from '../data';
import { PHONE_TABS, type PhoneTab } from '../sections';

const IDLE: RecorderState = { recording: false };

export interface MoreItem {
  id: string;
  label: string;
  hint?: string;
  /** The page shown when the row is tapped. */
  render: () => ReactNode;
}

const COMING: Record<'field' | 'leads' | 'review', string> = {
  field: 'Field mode, the map and routes come in Phase 6.',
  leads: 'Each lead’s history comes with Call Clinic in Phase 5.',
  review: 'Call Review shows the PC’s recordings in Phase 7.',
};

const STANDARD_MORE = ['Scripts', 'Settings', 'AI changes', 'Sync'];

/** iPhone layout: title row + stats, scrolling content, action bar, bottom tab bar. */
export function PhoneApp({
  data,
  now,
  recorder = IDLE,
  moreItems = [],
}: {
  data: AppData;
  now: Date;
  /** The phone's pill mirrors the PC recorder's state. */
  recorder?: RecorderState;
  /** Extra rows on the More tab (the iPhone shell adds Device tests and Sign in). */
  moreItems?: readonly MoreItem[];
}) {
  const [tab, setTab] = useState<PhoneTab>('calls');
  const [board, setBoard] = useState(false);
  const [page, setPage] = useState<string | null>(null);
  const view = useMemo(() => callClinicView(data, now), [data, now]);
  const selectTab = useCallback((t: PhoneTab) => {
    setTab(t);
    setPage(null);
    setBoard(false);
  }, []);

  const openPage = moreItems.find((m) => m.id === page);
  const title = tab === 'calls' ? 'Call Clinic' : (PHONE_TABS.find((t) => t.id === tab)?.label ?? '');
  const showStats = tab === 'calls' || tab === 'field';

  let body: ReactNode;
  let bar: ReactNode = null;
  if (tab === 'calls' && board) {
    body = <PhoneBoard data={data} view={view} />;
    bar = (
      <Button block onClick={() => setBoard(false)}>
        Back to the call list
      </Button>
    );
  } else if (tab === 'calls') {
    body = <CallList view={view} />;
    bar = (
      <>
        <Button variant="dashed" style={{ flex: 1, minHeight: 48 }}>
          <Icon name="plus" strokeWidth={2.2} />
          New call
        </Button>
        <Button style={{ minHeight: 48 }} onClick={() => setBoard(true)}>
          Board
        </Button>
      </>
    );
  } else if (tab === 'more' && openPage) {
    body = (
      <>
        <button type="button" className="fb-back" onClick={() => setPage(null)}>
          ‹ More
        </button>
        {openPage.render()}
      </>
    );
  } else if (tab === 'more') {
    body = (
      <div className="fb-menu">
        {moreItems.map((m) => (
          <button type="button" key={m.id} className="fb-menu__row" onClick={() => setPage(m.id)}>
            <span>
              <span className="fb-menu__label">{m.label}</span>
              {m.hint ? <span className="fb-muted fb-menu__hint">{m.hint}</span> : null}
            </span>
            <Icon name="chevron" />
          </button>
        ))}
        {STANDARD_MORE.map((label) => (
          <div key={label} className="fb-menu__row fb-menu__row--soon">
            <span className="fb-menu__label">{label}</span>
            <span className="fb-muted fb-menu__hint">Coming</span>
          </div>
        ))}
      </div>
    );
  } else {
    body = (
      <section className="fb-card">
        <p className="fb-muted" style={{ margin: 0 }}>
          {COMING[tab as keyof typeof COMING]}
        </p>
      </section>
    );
  }

  return (
    <div className="fb-phone">
      <header className="fb-phone__header">
        <div className="fb-phone__row">
          <Logo size={28} />
          <div style={{ flex: 1 }}>
            <div className="fb-phone__title">{openPage?.label ?? title}</div>
            <div className="fb-muted fb-phone__date">{formatDay(view.today)}</div>
          </div>
          <RecorderPill state={recorder} layout="phone" />
        </div>
        {showStats ? <StatsBar stats={view.stats} layout="phone" /> : null}
      </header>
      <div className="fb-phone__scroll">{body}</div>
      {bar ? <div className="fb-phone__bar">{bar}</div> : null}
      <TabBar active={tab} onSelect={selectTab} />
    </div>
  );
}

function CallList({ view }: { view: ReturnType<typeof callClinicView> }) {
  return (
    <>
      <div className="fb-phone__between">
        <span className="fb-label">Callbacks due</span>
        <span className="fb-muted fb-phone__small">{view.due.length} due today</span>
      </div>
      {view.due.map((row) => (
        <PhoneDue key={row.id} row={row} />
      ))}
      <div className="fb-label" style={{ marginTop: 8 }}>
        Later this week
      </div>
      {view.later.map((row) => (
        <div className="fb-prow" key={row.id}>
          <span>
            <span style={{ fontWeight: 500 }}>{row.name}</span>
            <br />
            <span className="fb-muted fb-phone__small">{row.sub}</span>
          </span>
          <span className="fb-mono fb-muted fb-phone__small">{row.when}</span>
        </div>
      ))}
      <p className="fb-muted fb-phone__small" style={{ margin: '6px 0 0' }}>
        Calling someone from your company's lead app? Start a blank card. They're saved only if they book or ask for a callback.
      </p>
    </>
  );
}

function PhoneDue({ row }: { row: CallRow }) {
  const late = row.state === 'overdue' || row.state === 'late';
  return (
    <button type="button" className="fb-pcb">
      <span className="fb-pcb__top">
        <span className="fb-pcb__name">{row.name}</span>
        <span className={late ? 'fb-mono fb-pcb__when fb-cb__when--late' : 'fb-mono fb-pcb__when'}>{row.when}</span>
      </span>
      <span className="fb-muted fb-phone__small">{row.sub}</span>
    </button>
  );
}

function PhoneBoard({ data, view }: { data: AppData; view: ReturnType<typeof callClinicView> }) {
  const [added, setAdded] = useState<SeatRef | null>(null);
  const pick = useCallback((s: SeatRef) => setAdded((cur) => (cur && cur.day === s.day && cur.slot === s.slot && cur.seat === s.seat ? null : s)), []);
  return (
    <>
      <div className="fb-muted fb-phone__small">When they pick a time, tap a seat. They go on that day's sheet only then.</div>
      <BookingBoard
        days={data.boardDays}
        appointments={data.appointments}
        leadsById={view.leadsById}
        added={added}
        addedName="New person"
        onPick={pick}
        layout="phone"
      />
    </>
  );
}
