/** The day as a list (board: PhoneField2), for the phone and the PC: what to do now, the stops in order, then the totals. */
import { formatDay, formatTime, type ISODate, toMinutes } from '@fieldbook/core/dates';
import { headTo, type PlannedStop, withStop } from '@fieldbook/core/day-plan';
import { editAppointment } from '@fieldbook/core/person-edit';
import { goalsLeft, goalWeek } from '@fieldbook/core/totals';
import { type ReactNode, useContext, useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { Briefing } from './Briefing';
import { DayRow } from '../components/DayRow';
import { Icon } from '../components/icons';
import { SureButton } from '../components/Sure';
import { type AppData, makeCtx } from '../data';
import { type FieldView, nameOf, type NowCard, totalsView } from '../field';
import type { LiveData } from '../live';
import { useSettings } from '../settings';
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
  live: Pick<LiveData, 'apply' | 'update' | 'now' | 'practice'>;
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

export function FieldList({ view, data, now, live, onStop: openStop, onGap, bar = false, here, after }: Props & { here: Here; /** Shown under the stop he is at. */ after?: ReactNode; /** The PC has no bar in thumb reach, so the main button sits under the card. */ bar?: boolean; /** "N doors to try" opens Knock's Try again list. */ onGap?: () => void }) {
  const onStop = (id: string, day?: ISODate) => (onGap && id.startsWith('gap-') ? onGap() : openStop(id, day));
  useFieldNews();
  const services = useContext(FieldContext);
  const { plan, card, rows, unmarked } = view;
  const work = useStopWork(`day ${plan.day}`, data, live);
  const totals = useMemo(() => totalsView(data, plan.day), [data, plan.day]);
  const { goals } = useSettings().settings;
  const left = useMemo(() => (plan.isToday ? goalsLeft(goalWeek(data, plan.day), goals) : null), [data, plan.day, plan.isToday, goals]);
  /** The stop he is at, going to, or just marked: all of it is right here. */
  const hereId = here.marked ?? plan.here?.id ?? null;
  /** Everyone whose time went by without an outcome, oldest first. Today's are here too, so none gets lost down the list. */
  const forgot = [
    ...[...unmarked].reverse().map((a) => ({ id: a.id, day: a.day, words: `1 from ${formatDay(a.day)} needs an outcome` })),
    ...(plan.isToday ? plan.stops.filter((s) => s.state === 'unmarked' && s.id !== hereId).map((s) => ({ id: s.id, day: plan.day, words: `How did it go with ${nameOf(s)}?` })) : []),
  ];
  const pick = (id: string) => {
    here.onMarked(null);
    live.apply(withStop(plan.day, id, existingOf(data), makeCtx(data, now)));
  };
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
          <FieldBar view={view} data={data} now={now} live={live} marked={here.marked !== null} onLeft={() => here.onMarked(null)} />
        </div>
      ) : null}
      {forgot[0] ? (
        <Button onClick={() => onStop(forgot[0]!.id, forgot[0]!.day)}>
          <Icon name="think" />
          {forgot.length === 1 ? forgot[0].words : `${forgot.length} visits need an outcome`}
        </Button>
      ) : null}
      {plan.couldBe.length && !here.marked ? <WithWho stops={plan.couldBe} picked={hereId} onPick={pick} /> : null}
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
      {after}
      {rows.map((r) => (r.id === hereId ? null : <DayRow key={r.id} row={r} onOpen={onStop} />))}
      {rows.length === 0 ? <p className="fb-muted">{plan.isToday ? 'Nothing on today. Book a visit from Calls or Knock.' : `Nothing booked on ${formatDay(plan.day)}.`}</p> : null}
      {plan.driveMin > 0 && plan.rough ? <p className="fb-muted fb-f-rough">{roughWords(services, plan)}</p> : null}
      {left ? <p className="fb-f-goals">{left}</p> : null}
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
    <section className="fb-f-nowline" aria-label="Now">
      {card.overMin > 0 ? <b className="fb-f-now__late">{card.overMin} min over.</b> : <b>Until {card.until}.</b>} {card.then ? <span className="fb-muted">{card.then}</span> : null}
    </section>
  );
}

/** Two people at the same time, or one ran into the next: one tap says who it is, so nothing is saved on the wrong one. */
function WithWho({ stops, picked, onPick }: { stops: readonly PlannedStop[]; picked: string | null; onPick: (id: string) => void }) {
  const firsts = stops.map((s) => nameOf(s).split(' ')[0]!);
  return (
    <section className="fb-f-with" aria-label="Who are you with?">
      <b>Who are you with?</b>
      <div className="fb-f-with__row">
        {stops.map((s, i) => (
          <button key={s.id} type="button" className="fb-dayswitch__mark" aria-pressed={s.id === picked} onClick={() => onPick(s.id)}>
            {firsts.filter((f) => f === firsts[i]).length > 1 ? nameOf(s) : firsts[i]}
          </button>
        ))}
      </div>
    </section>
  );
}

/** How long after the booked time he may still be on his way. */
const STILL_DRIVING = 15;

/** The one thing to do next, in thumb reach. Map is beside it when it isn't already on the screen. */
export function FieldBar({ view, data, now, live, marked = false, onLeft, onMap }: Omit<Props, 'onStop'> & { onMap?: () => void; /** The stop on the screen is one he just marked. */ marked?: boolean; /** He left for the next one. */ onLeft?: () => void }) {
  const { plan } = view;
  const { current, next, here } = plan;
  // Just after the booked time he may still be on the road to them. After that it is the way to the next one.
  const begins = current?.time ?? current?.window?.end;
  const late = current && begins && current.appointment.kind !== 'virtual' && (marked || now.getHours() * 60 + now.getMinutes() < toMinutes(begins) + STILL_DRIVING);
  const to = late ? current : current ? next : here;
  const quiet = current && !late && (plan.leaveBy?.inMin ?? 0) > 10;
  const start = () => {
    if (!to) return;
    live.apply(headTo(plan.day, to.id, existingOf(data), makeCtx(data, now)));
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
      {to && plan.isToday && to.appointment.kind !== 'virtual' ? (
        <GoButton main={!quiet} address={to.appointment.address ?? to.lead?.address ?? null} at={to.at} label={plan.started || view.done || current ? `Drive to ${(to.lead?.name ?? 'the next stop').split(' ')[0]}` : 'Start route'} onGo={start} />
      ) : null}
    </>
  );
}
