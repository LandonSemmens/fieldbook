/** The open times of each day as big buttons, the ones close to a stop first. One tap books. */
import type { OpenTime } from '@fieldbook/core/call-line';
import { formatDay, formatTime, type ISODate } from '@fieldbook/core/dates';
import type { ReactNode } from 'react';
import './simple.css';

export function TimePicks({ days, onPick, disabled = false, beside }: { /** Goes on the first day's line. */ beside?: ReactNode; days: readonly { day: ISODate; times: readonly OpenTime[] }[]; onPick: (t: OpenTime) => void; disabled?: boolean }) {
  return (
    <>
      {days.map(({ day, times }, i) => (
        <section key={day} aria-label={`Open times, ${formatDay(day)}`} className="fb-times">
          <div className="fb-times__head">
            <h2 className="fb-times__day">{formatDay(day)}</h2>
            {i === 0 ? beside : null}
          </div>
          {times.length ? (
            <div className="fb-times__grid">
              {times.map((t) => (
                <button key={t.slot} type="button" className="fb-times__time" data-near={t.near ? '' : undefined} disabled={disabled} aria-label={`${formatDay(day)} at ${formatTime(t.exact)}${t.near ? `, ${t.near.minutes} minutes from ${t.near.who}` : ''}`} onClick={() => onPick(t)}>
                  {formatTime(t.exact)}
                  {t.near ? <span>{t.near.minutes} min</span> : null}
                </button>
              ))}
            </div>
          ) : (
            <p className="fb-muted" style={{ margin: 0 }}>
              Full.
            </p>
          )}
        </section>
      ))}
    </>
  );
}
