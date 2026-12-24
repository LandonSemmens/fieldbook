/** The days on the screen with how many people each has, and a way to any other day. */
import { dayShort, formatDay } from '@fieldbook/core/dates';
import './simple.css';
import type { Desk } from './useLine';

export function DayTabs({ desk, both = false }: { desk: Desk; /** Every day is on the screen at once. The marked one is where a time without a day goes. */ both?: boolean }) {
  const { days, day, counts, today } = desk;
  return (
    <div className="fb-days" role="group" aria-label={both ? 'A time without a day goes on' : 'Which sheet'}>
      {days.map((d) => (
        <button key={d} type="button" className="fb-days__day" aria-pressed={d === day} aria-label={`${formatDay(d)}, ${counts.get(d)} on the sheet`} onClick={() => desk.showDay(d)}>
          {formatDay(d)}
          <span className="fb-mono">{counts.get(d)}</span>
        </button>
      ))}
      <label className="fb-days__day fb-days__other">
        Other day
        <input
          type="date"
          aria-label="Another day"
          min={today}
          value=""
          onClick={(e) => {
            try {
              e.currentTarget.showPicker?.();
            } catch {
              /* It opens by itself on the iPhone. */
            }
          }}
          onChange={(e) => e.target.value && desk.showDay(e.target.value)}
        />
      </label>
    </div>
  );
}

export const shortDays = (days: readonly string[]) => days.map(dayShort).join(' and ');
