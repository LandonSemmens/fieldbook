/** The day as a list (board: PhoneField2), for the phone and the PC: what to do now, the stops in order, then the totals. */
import { formatDay, formatTime, type ISODate } from '@fieldbook/core/dates';
import { headTo } from '@fieldbook/core/day-plan';
import { editAppointment } from '@fieldbook/core/person-edit';
import { useContext, useMemo } from 'react';
import { Button } from '../components/Button';
import { DayRow } from '../components/DayRow';
import { Icon } from '../components/icons';
import { SureButton } from '../components/Sure';
import { type AppData, makeCtx } from '../data';
import { type FieldView, type NowCard, totalsView } from '../field';
import type { LiveData } from '../live';
import { GoButton } from './GoButton';
import { existingOf, nextCard } from './keep';
import { FieldContext, roughWords, useFieldNews } from './services';
import { useStopWork } from './useStopWork';
import './field.css';

interface Props {
  view: FieldView;
  data: AppData;
  now: Date;
  live: Pick<LiveData, 'apply' | 'update' | 'now'>;
  /** `day` only when it isn't the day shown. */
  onStop: (stopId: string, day?: ISODate) => void;
}
type LateCard = Extract<NowCard, { kind: 'late' }>;

export function FieldList({ view, data, now, live, onStop: openStop, onGap, bar = false }: Props & { /** The PC has no bar in thumb reach, so the main button sits under the card. */ bar?: boolean; /** "N doors to try" opens Knock's Try again list. */ onGap?: () => void }) {
  const onStop = (id: string, day?: ISODate) => (onGap && id.startsWith('gap-') ? onGap() : openStop(id, day));
  useFieldNews();
  const services = useContext(FieldContext);
  const { plan, card, rows, unmarked } = view;
  const work = useStopWork(`day ${plan.day}`, data, live);
  const totals = useMemo(() => totalsView(data, plan.day), [data, plan.day]);
  const currentId = plan.current?.id ?? plan.next?.id;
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
      {card ? <Now card={card} onStop={onStop} onMoveLate={moveLate} /> : null}
      {bar && rows.length ? (
        <div className="fb-f-bar">
          <FieldBar view={view} data={data} now={now} live={live} onStop={onStop} />
        </div>
      ) : null}
      {oldest ? (
        <Button onClick={() => onStop(oldest.id, oldest.day)}>
          <Icon name="think" />
          {unmarked.length === 1 ? `1 from ${formatDay(oldest.day)} needs an outcome` : `${unmarked.length} from earlier days need an outcome`}
        </Button>
      ) : null}
      {rows.map((r) => (
        <DayRow key={r.id} row={r} onOpen={onStop} current={plan.isToday && r.id === currentId} />
      ))}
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

function Now({ card, onStop, onMoveLate }: { card: NowCard; onStop: (id: string) => void; onMoveLate: (c: LateCard) => void }) {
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
          <div className="fb-mono fb-leaveby__time">{card.time}</div>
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
        <button type="button" className="fb-namelink fb-f-now__big" onClick={() => onStop(card.stopId)}>
          Next: {card.name}
        </button>
        {card.at ? <div>{card.at}</div> : null}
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
      <button type="button" className="fb-namelink fb-f-now__big" onClick={() => onStop(card.stopId)}>
        Now: {card.name}
      </button>
      <div>{card.overMin > 0 ? <b className="fb-f-now__late">{card.overMin} min over</b> : `Until ${card.until}`}</div>
      {card.then ? <div className="fb-muted">{card.then}</div> : null}
    </section>
  );
}

/** The one thing to do next, in thumb reach. Map is beside it when it isn't already on the screen. */
export function FieldBar({ view, data, now, live, onStop, onMap }: Props & { onMap?: () => void }) {
  const services = useContext(FieldContext);
  const { plan } = view;
  const { current, next } = plan;
  const start = () => {
    if (!next) return;
    live.apply(headTo(plan.day, next.id, existingOf(data), makeCtx(data, now)));
    const card = nextCard(plan);
    if (card) services.live?.start(card);
  };
  return (
    <>
      {onMap ? (
        <Button className="fb-f-tool" onClick={onMap}>
          <Icon name="map" />
          Map
        </Button>
      ) : null}
      {current ? (
        <Button variant="action" onClick={() => onStop(current.id)}>
          How did it go?
        </Button>
      ) : next && plan.isToday ? (
        <>
          <GoButton main address={next.appointment.address ?? next.lead?.address ?? null} at={next.at} label={plan.started ? 'Directions' : 'Start route'} onGo={start} />
          {plan.started ? <Button onClick={() => onStop(next.id)}>I’m there</Button> : null}
        </>
      ) : null}
    </>
  );
}
