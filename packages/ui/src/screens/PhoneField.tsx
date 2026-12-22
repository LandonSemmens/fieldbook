import { formatDay, toISODate } from '@fieldbook/core/dates';
import { useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { DayRow } from '../components/DayRow';
import type { AppData } from '../data';
import { DaySwitch } from '../components/DaySwitch';
import { fieldDays, fieldView } from '../field';
import { TextsLine } from '../team/Gate';
import { PhoneScreen } from './PhoneScreen';

export function PhoneField({ data, now, onOpen, onTexts }: { data: AppData; now: Date; onOpen: (leadId: string) => void; onTexts?: () => void }) {
  const today = toISODate(now);
  /** Null is today, so it follows the clock past midnight. */
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? today;
  const v = useMemo(() => fieldView(data, now, day), [data, now, day]);
  const days = useMemo(() => fieldDays(data, today), [data, today]);
  return (
    <PhoneScreen
      title="Field"
      sub={day === today ? formatDay(day) : `${formatDay(day)}, not today`}
      stats={[
        { label: 'Left', value: v.left },
        { label: 'Driving', value: `${v.driveMin} min` },
        { label: 'Done', value: v.done, good: true },
      ]}
      bar={
        <Button variant="action" block disabled>
          Start route
        </Button>
      }
    >
      <DaySwitch day={day} today={today} days={days} onPick={setPicked} />
      {onTexts ? <TextsLine data={data} now={now} onOpen={onTexts} /> : null}
      {v.leaveBy ? (
        <section className="fb-card fb-leaveby" style={{ padding: '10px 14px' }}>
          <div>
            <div className="fb-label">Leave by</div>
            <div className="fb-mono fb-leaveby__time">{v.leaveBy.time}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontWeight: 600 }}>{v.leaveBy.inMin > 0 ? `in ${v.leaveBy.inMin} min` : 'Go now'}</div>
            <div className="fb-muted fb-phone__small">
              {v.leaveBy.name}, {v.leaveBy.driveMin} min drive
            </div>
          </div>
        </section>
      ) : null}
      {v.rows.map((r) => (
        <DayRow key={r.id} row={r} onOpen={onOpen} />
      ))}
      {v.rows.length === 0 ? <p className="fb-muted">{day === today ? 'Nothing on today. Book a visit from Calls or Knock.' : `Nothing booked on ${formatDay(day)}.`}</p> : null}
    </PhoneScreen>
  );
}
