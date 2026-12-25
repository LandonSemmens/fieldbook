/** The day as a list (board: PhoneField2), for the phone and the PC: what to do now, the stops in order, then the totals. */
import { formatDay, formatTime, type ISODate } from '@fieldbook/core/dates';
import { headTo } from '@fieldbook/core/day-plan';
import { editAppointment } from '@fieldbook/core/person-edit';
import { useContext, useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { Briefing } from './Briefing';
import { DayRow } from '../components/DayRow';
import { Icon } from '../components/icons';
import { SureButton } from '../components/Sure';
import { type AppData, makeCtx } from '../data';
import { type FieldView, type NowCard, totalsView } from '../field';
import type { LiveData } from '../live';
import { GoButton } from './GoButton';
import { existingOf } from './keep';
import { FieldContext, roughWords, useFieldNews } from './services';
import { droveOff } from '../widgets/signs';
import { StopPage } from './StopPage';
import { useStopWork } from './useStopWork';
import './field.css';

interface Props {
  view: FieldView;
  data: AppData;
  now: Date;
  live: Pick<LiveData, 'apply' | 'update' | 'now'>;
  /** `day` only when it isn't the day shown. */
  onStop: (stopId: string, day?: ISODate, move?: boolean) => void;
}
interface Here {
  layout: 'phone' | 'desktop';
  /** The stop he just marked. It stays up, with Undo and its message, until he drives on. */
  marked: string | null;
  onMarked: (id: string | null) => void;
  onPerson: (leadId: string) => void;
  onPin: (stopId: string) => void;
}
/** `marked` for the list and the bar. A new day starts clean. */
export function useMarked(day: ISODate): [string | null, (id: string | null) => void] {
  const [m, setM] = useState<{ day: ISODate; id: string } | null>(null);
  return [m?.day === day ? m.id : null, (id) => setM(id ? { day, id } : null)];
}
type LateCard = Extract<NowCard, { kind: 'late' }>;

export function FieldList({ view, data, now, live, onStop: openStop, onGap, bar = false, here }: Props & { here: Here; /** The PC has no bar in thumb reach, so the main button sits under the card. */ bar?: boolean; /** "N doors to try" opens Knock's Try again list. */ onGap?: () => void }) {
  const onStop = (id: string, day?: ISODate) => (onGap && id.startsWith('gap-') ? onGap() : openStop(id, day));
  useFieldNews();
  const services = useContext(FieldContext);
  const { plan, card, rows, unmarked } = view;
  const work = useStopWork(`day ${plan.day}`, data, live);
  const totals = useMemo(() => totalsView(data, plan.day), [data, plan.day]);
  /** The stop he is at, going to, or just marked: all of it is right here. */
  const hereId = here.marked ?? (plan.isToday ? (plan.current?.id ?? plan.next?.id ?? null) : null);
  const oldest = unmarked.at(-1);
  const moveLate = (c: LateCard) => {
    const a = data.appointments.find((x) => x.id === c.stopId);
    if (a) work.save(`${c.name} is now at ${formatTime(c.moveTo)}`, () => editAppointment(a, { time: c.moveTo }, existingOf(data), makeCtx(data, now)));
  };
  return (
    <>
      {work.problem || work.label ? (
        <div role="status">
          {work.problem ? (
            <div className="fb-result fb-result--bad">{work.problem}</div>
          ) : (
            <div className="fb-result fb-result--ok fb-f-saved">
              <span>Saved: {work.label}.</span>
              <Button onClick={work.undo} aria-label={`Undo: ${work.label}`}>
                Undo
              </Button>
            </div>
          )}
        </div>
      ) : null}
      <Briefing data={data} now={now} day={plan.day} isToday={plan.isToday} done={view.done} />
      {card && !here.marked ? <Now card={card} onMoveLate={moveLate} /> : null}
      {bar && rows.length ? (
        <div className="fb-f-bar">
          <FieldBar view={view} data={data} now={now} live={live} onLeft={() => here.onMarked(null)} />
        </div>
      ) : null}
      {hereId ? (
        <StopPage
          key={hereId}
          data={data}
          now={now}
          live={live}
          day={plan.day}
          stopId={hereId}
          layout={here.layout}
          backLabel=""
          onBack={() => here.onMarked(null)}
          onStop={onStop}
          onPerson={here.onPerson}
          onPin={here.onPin}
          inline={{ open: (move) => openStop(hereId, undefined, move), marked: () => here.onMarked(hereId) }}
        />
      ) : null}
      {oldest ? (
        <Button onClick={() => onStop(oldest.id, oldest.day)}>
          <Icon name="think" />
          {unmarked.length === 1 ? `1 from ${formatDay(oldest.day)} needs an outcome` : `${unmarked.length} from earlier days need an outcome`}
        </Button>
      ) : null}
      {rows.map((r) => (r.id === hereId ? null : <DayRow key={r.id} row={r} onOpen={onStop} />))}
      {rows.length === 0 ? <p className="fb-muted">{plan.isToday ? 'Nothing on today. Book a visit from Calls or Knock.' : `Nothing booked on ${formatDay(plan.day)}.`}</p> : null}
      {plan.driveMin > 0 && plan.rough ? <p className="fb-muted fb-f-rough">{roughWords(services, plan)}</p> : null}
      <details className="fb-card fb-f-totals">
        <summary>
          <span>
            {plan.isToday ? 'Today' : formatDay(plan.day)}: {totals.line}
          </span>
          <Icon name="chevron" />
        </summary>
        <table>
          <thead>
            <tr>
              <th scope="col">
                <span className="fb-visually-hidden">What</span>
              </th>
              <th scope="col">{plan.isToday ? 'Today' : 'This day'}</th>
              <th scope="col">Its week</th>
            </tr>
          </thead>
          <tbody>
            {totals.rows.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                <td className="fb-mono">{r.day}</td>
                <td className="fb-mono">{r.week}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

const lasts = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} hr${min % 60 ? ` ${min % 60} min` : ''}`);

function Now({ card, onMoveLate }: { card: NowCard; onMoveLate: (c: LateCard) => void }) {
  if (card.kind === 'done')
    return (
      <section className="fb-card" aria-label="Now">
        <div className="fb-f-now__big">That’s the day done</div>
      </section>
    );
  if (card.kind === 'leave')
    return (
      <section className="fb-card fb-leaveby" style={{ padding: '10px 14px' }} aria-label="Leave by">
        <div>
          <div className="fb-label">Leave by</div>
          <div className="fb-mono fb-leaveby__time fb-nowrap">{card.time}</div>
        </div>
        <div style={{ textAlign: 'right', minWidth: 0 }}>
          <div style={{ fontWeight: 600 }}>{card.inMin > 0 ? `in ${lasts(card.inMin)}` : 'Go now'}</div>
          <div className="fb-muted fb-phone__small">
            {card.name}, {card.driveMin} min drive
          </div>
        </div>
      </section>
    );
  if (card.kind === 'next')
    return (
      <section className="fb-card fb-f-now" aria-label="Next">
        <div className="fb-muted">{card.placed ? 'To see when to leave, add your starting address in Settings, Driving.' : 'When to leave shows once this address is on the map.'}</div>
      </section>
    );
  if (card.kind === 'late')
    return (
      <section className="fb-card fb-f-now" aria-label="Late">
        <div className="fb-f-now__big fb-f-now__late">Leave now</div>
        <div>
          You’d be {card.lateMin} min late to {card.name} at {card.at}. Their time stays as booked unless you change it.
        </div>
        <SureButton sure={`Tap again: ${formatTime(card.moveTo)}`} onSure={() => onMoveLate(card)}>
          Change it to {formatTime(card.moveTo)}
        </SureButton>
      </section>
    );
  return (
    <section className="fb-card fb-f-now" aria-label="Now">
      <div>{card.overMin > 0 ? <b className="fb-f-now__late">{card.overMin} min over</b> : `Until ${card.until}`}</div>
      {card.then ? <div className="fb-muted">{card.then}</div> : null}
    </section>
  );
}

/** The one thing to do next, in thumb reach. Map is beside it when it isn't already on the screen. */
export function FieldBar({ view, data, now, live, onLeft, onMap }: Omit<Props, 'onStop'> & { onMap?: () => void; /** He left for the next one. */ onLeft?: () => void }) {
  const { plan } = view;
  const { current, next } = plan;
  const start = () => {
    if (!next) return;
    live.apply(headTo(plan.day, next.id, existingOf(data), makeCtx(data, now)));
    droveOff();
    onLeft?.();
  };
  return (
    <>
      {onMap ? (
        <Button className="fb-f-tool" onClick={onMap}>
          <Icon name="map" />
          Map
        </Button>
      ) : null}
      {!current && next && plan.isToday && next.appointment.kind !== 'virtual' ? (
        <GoButton main address={next.appointment.address ?? next.lead?.address ?? null} at={next.at} label={plan.started || view.done ? `Drive to ${(next.lead?.name ?? 'the next stop').split(' ')[0]}` : 'Start route'} onGo={start} />
      ) : null}
    </>
  );
}
