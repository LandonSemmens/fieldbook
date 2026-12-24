import { formatDay, toISODate } from '@fieldbook/core/dates';
import { knockWeek } from '@fieldbook/core/knock';
import { useMemo, useState } from 'react';
import type { AppData } from '../data';

/** "This week: 84 doors, 31 talked, 6 booked", from every knock he saved. Tap for each day. */
export function WeekLine({ data, now }: { data: AppData; now: Date }) {
  const today = toISODate(now);
  const week = useMemo(() => knockWeek(data.doors, today), [data.doors, today]);
  const [open, setOpen] = useState(false);
  const t = week.total;
  return (
    <section className="fb-knock__week" aria-label="This week">
      <button type="button" className="fb-knock__weekbtn" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="fb-label">This week</span>
        <span>
          <b className="fb-mono">{t.doors}</b> doors, <b className="fb-mono">{t.talked}</b> talked, <b className="fb-mono">{t.booked}</b> booked
        </span>
      </button>
      {open ? (
        <table className="fb-knock__weektable">
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Doors</th>
              <th scope="col">Talked</th>
              <th scope="col">Booked</th>
            </tr>
          </thead>
          <tbody>
            {week.days.map(({ day, stats }) => (
              <tr key={day} aria-current={day === today ? 'date' : undefined}>
                <th scope="row">{day === today ? 'Today' : formatDay(day)}</th>
                <td className="fb-mono">{stats.doors}</td>
                <td className="fb-mono">{stats.talked}</td>
                <td className="fb-mono">{stats.booked}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}
