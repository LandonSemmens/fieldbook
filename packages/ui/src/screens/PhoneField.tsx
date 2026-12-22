import { formatDay, toISODate } from '@fieldbook/core/dates';
import { useMemo } from 'react';
import { Button } from '../components/Button';
import { DayRow } from '../components/DayRow';
import type { AppData } from '../data';
import { fieldView } from '../field';
import { PhoneScreen } from './PhoneScreen';

export function PhoneField({ data, now }: { data: AppData; now: Date }) {
  const v = useMemo(() => fieldView(data, now), [data, now]);
  return (
    <PhoneScreen
      title="Field"
      sub={formatDay(toISODate(now))}
      stats={[
        { label: 'Left', value: v.left },
        { label: 'Driving', value: `${v.driveMin} min` },
        { label: 'Done', value: v.done, good: true },
      ]}
      bar={
        <>
          <Button variant="late" style={{ flex: 1 }} disabled>
            Running late
          </Button>
          <Button variant="action" style={{ flex: 1.2 }} disabled>
            Start route
          </Button>
        </>
      }
    >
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
        <DayRow key={r.id} row={r} />
      ))}
      {v.rows.length === 0 ? <p className="fb-muted">Nothing on today. Book a visit from Calls or Knock.</p> : null}
    </PhoneScreen>
  );
}
