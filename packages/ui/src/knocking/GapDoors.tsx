/** Time open before the next stop, and the closest doors worth knocking again. Quiet when there is no gap. */
import { formatTime, toISODate } from '@fieldbook/core/dates';
import { tryAgainList, tryAgainNear, tryAgainOrder } from '@fieldbook/core/knock';
import { useMemo } from 'react';
import type { AppData } from '../data';
import { GAP_MINUTES } from '../field';
import { dayPlan } from '../field/keep';
import { sinceWords } from './TryAgain';

const MILE = 1.609344;

export function GapDoors({ data, now, onKnock, onOpenPerson }: { data: AppData; now: Date; onKnock: (doorId: string) => void; onOpenPerson: (leadId: string) => void }) {
  const gap = useMemo(() => {
    const today = toISODate(now);
    const next = dayPlan(data, now, today).stops.find((s) => s.state === 'ahead' && s.appointment.kind !== 'virtual');
    if (!next?.at || next.waitMin < GAP_MINUTES) return null;
    const near = tryAgainNear(tryAgainList(data), next.at);
    // A day they asked for that is still ahead is not worth a knock yet.
    const doors = tryAgainOrder(near, today, next.at).filter((t) => t.dueState !== 'soon').slice(0, 3);
    return doors.length ? { next, doors } : null;
  }, [data, now]);
  if (!gap) return null;
  const { next, doors } = gap;
  const time = next.time ?? next.arrival;
  return (
    <section className="fb-card fb-stack" aria-label="Doors for the time you have">
      <div>
        <b>{next.waitMin} min open before {next.lead?.name.split(' ')[0] ?? 'your next stop'}{time ? ` at ${formatTime(time)}` : ''}.</b>
        <div className="fb-muted fb-small">Closest doors to try again:</div>
      </div>
      <div>
        {doors.map((t) => (
          <button key={t.id} type="button" className="fb-line" style={{ minHeight: 56 }} onClick={() => (t.from === 'no_show' ? onOpenPerson(data.appointments.find((a) => a.id === t.id)?.lead_id ?? '') : onKnock(t.id))}>
            <span className="fb-line__main">
              <span className="fb-line__name">{t.address ?? t.name ?? 'No address'}</span>
              <span className="fb-muted fb-line__sub">{[t.address ? t.name : null, sinceWords(t)].filter(Boolean).join(' · ')}</span>
            </span>
            {t.km !== null ? <span className="fb-mono">{t.km < 0.16 ? 'Next door' : `${(t.km / MILE).toFixed(1)} mi`}</span> : null}
          </button>
        ))}
      </div>
    </section>
  );
}
