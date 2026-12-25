/**
 * Try again (the one list): doors where nobody was home, doors he was asked to
 * come back to, and no-shows. Worked in the order he should: what is due
 * first, then what is near his next stop, then what has waited longest.
 */
import { dayShort, formatDay, formatTime, type ISODate, toISODate } from '@fieldbook/core/dates';
import { stopTrying, tryAgainList, tryAgainOrder, type TryRow } from '@fieldbook/core/knock';
import type { LatLng } from '@fieldbook/core/route';
import { directionsUrl } from '@fieldbook/core/settings';
import { useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon } from '../components/icons';
import { ShowMoreButton, useShown } from '../components/ShowMore';
import { SureButton } from '../components/Sure';
import { type AppData, makeCtx } from '../data';
import { dayPlan } from '../field/keep';
import { useSettings } from '../settings';
import { useHere } from './here';
import { KnockStatus } from './Status';
import type { KnockWork } from './work';

const MILE = 1.609344;

/** "Not home Tue 4:51 pm", "Come back Sat", "Missed Mon 5:30 pm". */
export function sinceWords(t: TryRow): string {
  const day = t.since.slice(0, 10) as ISODate;
  const time = t.since.slice(11, 16);
  const when = `${dayShort(day)}${time && time !== '00:00' ? ` ${formatTime(time)}` : ''}`;
  if (t.from === 'no_show') return `Missed ${when}`;
  if (t.from === 'come_back') return t.due ? `Come back ${formatDay(t.due)}` : 'Asked to come back';
  return `Not home ${when}`;
}

export function dueChip(t: TryRow): { text: string; tone: 'late' | 'time' | 'note' } | null {
  if (t.dueState === 'overdue') return { text: 'Overdue', tone: 'late' };
  if (t.dueState === 'today') return { text: 'Today', tone: 'time' };
  return null;
}

export function TryAgain({
  data,
  now,
  work,
  layout,
  onKnock,
  onOpenPerson,
}: {
  data: AppData;
  now: Date;
  work: KnockWork;
  layout: 'phone' | 'desktop';
  /** Open a door to knock it again. */
  onKnock: (doorId: string) => void;
  onOpenPerson: (leadId: string) => void;
}) {
  const { settings } = useSettings();
  const today = toISODate(now);
  const [from, setFrom] = useState<'stop' | 'me'>('stop');
  const [me, setMe] = useState<LatLng | null>(null);
  const { here, ask } = useHere();
  const nextStop = useMemo(() => dayPlan(data, now, today).stops.find((s) => (s.state === 'ahead' || s.state === 'now') && s.at)?.at ?? null, [data, now, today]);
  const list = useMemo(() => tryAgainList({ ...data, leads: data.leads }), [data]);
  const near = from === 'me' ? me : nextStop;
  const rows = useMemo(() => tryAgainOrder(list, today, near), [list, today, near]);
  const { shown: tried, more, showMore } = useShown(rows, rows.length);
  const doorsById = useMemo(() => new Map(data.doors.map((d) => [d.id, d])), [data.doors]);

  const nearMe = async () => {
    const at = await ask();
    if (at) {
      setMe(at);
      setFrom('me');
    }
  };

  return (
    <div className="fb-stack">
      <div className="fb-seg fb-seg--small" role="group" aria-label="Closest to">
        <button type="button" className="fb-seg__btn" aria-pressed={from === 'stop'} onClick={() => setFrom('stop')}>
          Next stop
        </button>
        <button type="button" className="fb-seg__btn" aria-pressed={from === 'me'} onClick={() => (me ? setFrom('me') : void nearMe())}>
          Where I am
        </button>
      </div>
      <p className="fb-muted fb-small" role="status">
        {from === 'me'
          ? me
            ? 'Closest to where you were a moment ago.'
            : here.state === 'asking'
              ? 'Finding you…'
              : 'Your location is off, so this is in the order they waited.'
          : nextStop
            ? 'Closest to your next stop, after anything due.'
            : 'No stop with an address ahead, so this is in the order they waited.'}
      </p>
      <KnockStatus work={work} />
      {rows.length === 0 ? <p className="fb-muted">Nobody to try again. Doors where nobody was home, doors you were asked to come back to, and no-shows show up here.</p> : null}
      <div>
        {tried.map((t) => {
          const door = t.from === 'no_show' ? undefined : doorsById.get(t.id);
          const due = dueChip(t);
          const miles = t.km === null ? null : t.km / MILE;
          return (
            <div key={t.id} className="fb-line fb-tryrow">
              <span className="fb-line__main">
                <span className="fb-line__name">{t.name ?? 'No name'}</span>
                <span className="fb-muted fb-line__sub">{t.address ?? 'No address'}</span>
                <span className="fb-line__sub">
                  {sinceWords(t)}
                  {miles !== null ? ` · ${miles < 0.1 ? 'right here' : `${miles.toFixed(1)} mi`}` : ''}
                </span>
              </span>
              <span className="fb-tryrow__acts">
                {due ? <Chip tone={due.tone}>{due.text}</Chip> : null}
                {door ? (
                  <>
                    <Button variant="action" style={{ minHeight: 44 }} onClick={() => onKnock(door.id)}>
                      <Icon name="knock" size={18} />
                      Knock
                    </Button>
                    <SureButton sure="Tap again to stop trying" onSure={() => work.save(`stopped trying ${t.address ?? 'a door'}`, () => stopTrying(door, makeCtx(data, now)))}>
                      Stop
                    </SureButton>
                  </>
                ) : (
                  <>
                    {t.how === 'call' && t.leadId ? (
                      <Button onClick={() => onOpenPerson(t.leadId!)}>Call</Button>
                    ) : t.address ? (
                      <a className="fb-btn fb-btn--action" href={directionsUrl(settings.driving, t.address)} target="_blank" rel="noreferrer">
                        Directions
                      </a>
                    ) : null}
                    {t.leadId ? <Button onClick={() => onOpenPerson(t.leadId!)}>Open</Button> : null}
                  </>
                )}
              </span>
            </div>
          );
        })}
      </div>
      <ShowMoreButton more={more} onMore={showMore} what="more doors" />
      {layout === 'desktop' ? null : <div style={{ height: 8 }} />}
    </div>
  );
}
