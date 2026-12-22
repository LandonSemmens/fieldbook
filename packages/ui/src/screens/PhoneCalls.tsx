import { formatDay } from '@fieldbook/core/dates';
import type { Lead } from '@fieldbook/core/schema';
import { useCallback, useMemo, useState } from 'react';
import { BookingBoard, type SeatRef } from '../components/BookingBoard';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon } from '../components/icons';
import { RecorderPill, type RecorderState } from '../components/RecorderPill';
import { Segments } from '../components/Segments';
import { type AppData, type CallRow, callsView, type CallsView, type VirtualCard } from '../data';
import { PhoneScreen } from './PhoneScreen';

type Kind = 'callbacks' | 'virtual';

export function PhoneCalls({ data, now, recorder }: { data: AppData; now: Date; recorder: RecorderState }) {
  const [kind, setKind] = useState<Kind>('callbacks');
  const [board, setBoard] = useState(false);
  const view = useMemo(() => callsView(data, now), [data, now]);
  const pill = <RecorderPill state={recorder} layout="phone" />;
  const sub = formatDay(view.today);

  if (board)
    return (
      <PhoneScreen title="Pick a time" sub={sub} pill={pill} onBack={() => setBoard(false)} backLabel="Calls">
        <PhoneBoard data={data} leadsById={view.leadsById} />
      </PhoneScreen>
    );

  const bar =
    kind === 'virtual' ? (
      <>
        <Button style={{ flex: 1, minHeight: 48 }} onClick={() => setBoard(true)}>
          Schedule one
        </Button>
        <Button variant="action" style={{ flex: 1 }} disabled>
          Start one now
        </Button>
      </>
    ) : (
      <>
        <Button variant="dashed" style={{ flex: 1, minHeight: 48 }} disabled>
          <Icon name="plus" strokeWidth={2.2} />
          New call
        </Button>
        <Button style={{ minHeight: 48 }} onClick={() => setBoard(true)}>
          Board
        </Button>
      </>
    );

  return (
    <PhoneScreen title="Calls" sub={sub} stats={view.stats} pill={pill} bar={bar}>
      <Segments
        label="Kind of call"
        value={kind}
        onChange={setKind}
        options={[
          { id: 'callbacks', label: <>Callbacks <span className="fb-mono">{view.due.length}</span></> },
          { id: 'virtual', label: <>Virtual <span className="fb-mono">{view.virtualCount}</span></> },
        ]}
      />
      {kind === 'virtual' ? <Virtuals view={view} /> : <Callbacks view={view} />}
    </PhoneScreen>
  );
}

function Callbacks({ view }: { view: CallsView }) {
  return (
    <>
      <div className="fb-label" style={{ marginTop: 4 }}>
        Due today
      </div>
      {view.due.map((row) => (
        <Due key={row.id} row={row} />
      ))}
      <div className="fb-label" style={{ marginTop: 8 }}>
        Later this week
      </div>
      <div>
        {view.later.map((row) => (
          <div className="fb-line" key={row.id}>
            <span className="fb-line__main">
              <span className="fb-line__name">{row.name}</span>
              <span className="fb-muted fb-line__sub">{row.sub}</span>
            </span>
            <span className="fb-mono fb-muted">{row.when}</span>
          </div>
        ))}
      </div>
      <p className="fb-muted fb-phone__small" style={{ margin: '6px 0 0' }}>
        Calling someone from your company's lead app? Start a blank card. They're saved only if they book or ask for a callback.
      </p>
    </>
  );
}

function Due({ row }: { row: CallRow }) {
  const late = row.state === 'overdue' || row.state === 'late';
  return (
    <div className="fb-pcb">
      <span className="fb-pcb__top">
        <span className="fb-pcb__name">{row.name}</span>
        <span className={late ? 'fb-mono fb-pcb__when fb-cb__when--late' : 'fb-mono fb-pcb__when'}>{row.when}</span>
      </span>
      <span className="fb-muted fb-phone__small">{row.sub}</span>
    </div>
  );
}

function Virtuals({ view }: { view: CallsView }) {
  return (
    <>
      {view.nextVirtual ? <NextVirtual v={view.nextVirtual} /> : <p className="fb-muted">No virtual calls booked.</p>}
      {view.virtuals.length ? (
        <div className="fb-label" style={{ marginTop: 8 }}>
          Coming up
        </div>
      ) : null}
      <div>
        {view.virtuals.map((v) => (
          <div className="fb-line" key={v.id}>
            <span className="fb-line__main">
              <span className="fb-menu__label">{v.name}</span>
              <span className="fb-muted fb-line__sub">{v.sub}</span>
            </span>
            <span className="fb-mono" style={{ fontWeight: 600, fontSize: 15 }}>
              {v.when}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

function NextVirtual({ v }: { v: VirtualCard }) {
  return (
    <section className="fb-card fb-card--next fb-stack" aria-label="Next virtual">
      <div className="fb-phone__between" style={{ alignItems: 'flex-start' }}>
        <div>
          <div className="fb-big">{v.name}</div>
          <div className="fb-mono" style={{ fontSize: 15 }}>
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
        <Button style={{ minHeight: 48 }} disabled>
          Presentation
        </Button>
        {v.doNotCall ? (
          <Button style={{ minHeight: 48 }} disabled>
            Do not call
          </Button>
        ) : v.phone ? (
          <a className="fb-btn fb-btn--action" href={`tel:${v.phone}`}>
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

/** The two-day board. Without `onBook` a tap only shows where they would go. */
export function PhoneBoard({
  data,
  leadsById,
  name = 'New person',
  onBook,
}: {
  data: AppData;
  leadsById: ReadonlyMap<string, Lead>;
  name?: string;
  onBook?: (seat: SeatRef) => void;
}) {
  const [added, setAdded] = useState<SeatRef | null>(null);
  // Tapping the seat just added takes it back.
  const mark = useCallback(
    (s: SeatRef) => setAdded((cur) => (cur && cur.day === s.day && cur.slot === s.slot && cur.seat === s.seat ? null : s)),
    [],
  );
  return (
    <>
      <div className="fb-muted fb-phone__small">When they pick a time, tap a seat. They go on that day's sheet only then.</div>
      <BookingBoard
        days={data.boardDays}
        appointments={data.appointments}
        leadsById={leadsById}
        added={added}
        addedName={name}
        onPick={onBook ?? mark}
        layout="phone"
      />
    </>
  );
}
