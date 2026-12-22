import { bestTimes, ENOUGH, type TimeRow } from '@fieldbook/core/best-times';
import { toISODate } from '@fieldbook/core/dates';
import { useMemo } from 'react';
import type { PageProps } from './pages';

function Rows({ title, first, rows }: { title: string; first: string; rows: readonly TimeRow[] }) {
  if (!rows.length) return null;
  const of = (n: number, pct: number | null) => (
    <td>
      {n}
      {pct === null ? '' : <span className="fb-muted"> {pct}%</span>}
    </td>
  );
  return (
    <section className="fb-team__part" aria-label={title}>
      <h2>{title}</h2>
      <table className="fb-counts">
        <thead>
          <tr>
            <th scope="col">{first}</th>
            <th scope="col">Visits</th>
            <th scope="col">Sales</th>
            <th scope="col">No-shows</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th scope="row">
                {r.label}
                {r.soldPct === null ? <div className="fb-muted fb-small">Too few to say</div> : null}
              </th>
              <td>{r.visits}</td>
              {of(r.sold, r.soldPct)}
              {of(r.noShow, r.noShowPct)}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function BestTimesPage({ data, now }: PageProps) {
  const b = useMemo(() => bestTimes(data.appointments, data.visits, data.sales, toISODate(now)), [data.appointments, data.visits, data.sales, now]);
  return (
    <div className="fb-team">
      <p style={{ fontWeight: 600 }}>{b.say}</p>
      <Rows title="Days" first="Day" rows={b.days} />
      <Rows title="Times" first="Booked for" rows={b.times} />
      {b.visits ? <p className="fb-muted fb-small">Counts visits and virtuals you booked for a time over the last year. Reschedules don’t count either way. A percent shows once a row has {ENOUGH} visits.</p> : null}
    </div>
  );
}
