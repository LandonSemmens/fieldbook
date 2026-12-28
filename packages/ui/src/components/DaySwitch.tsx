import { addDays, formatDay, type ISODate } from '@fieldbook/core/dates';
import { useEffect, useRef } from 'react';
import { Button } from './Button';
import { Icon } from './icons';

/**
 * Which day Field shows: back and forward a day, any date, and the days that
 * have something on them (a dot and how many). One tap puts it back on today.
 * The buttons go from a week ago onward; the calendar reaches any other day.
 * On today it is one row, so what he does next sits higher on the phone.
 */
export function DaySwitch({ day, today, days, onPick }: { day: ISODate; today: ISODate; days: readonly { day: ISODate; count: number }[]; onPick: (day: ISODate | null) => void }) {
  const away = day !== today;
  const from = addDays(today, -7);
  const near = days.filter((d) => d.day >= from || d.day === day).slice(0, 40);
  // The picked day is always in sight, without moving the page itself.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const picked = row.current?.querySelector<HTMLElement>("[aria-pressed='true']");
    if (row.current && picked) row.current.scrollLeft = picked.offsetLeft - row.current.offsetLeft - 8;
  }, [day]);
  const marks =
    near.length > 1 || near[0]?.count ? (
      <div className="fb-dayswitch__marks" ref={row}>
        {near.map((d) => (
          <button key={d.day} type="button" className="fb-dayswitch__mark" aria-pressed={d.day === day} onClick={() => onPick(d.day === today ? null : d.day)} aria-label={`${formatDay(d.day)}${d.day === today ? ', today' : ''}, ${d.count === 0 ? 'nothing booked' : `${d.count} booked`}`}>
            <span className={d.count ? 'fb-dayswitch__dot' : 'fb-dayswitch__dot fb-dayswitch__dot--none'} aria-hidden="true" />
            <span>{d.day === today ? 'Today' : formatDay(d.day)}</span>
            {d.count ? <span className="fb-mono fb-dayswitch__count">{d.count}</span> : null}
          </button>
        ))}
      </div>
    ) : null;
  const pick = (v: string) => v && onPick(v === today ? null : v);
  if (!away && marks)
    return (
      <div className="fb-dayswitch fb-dayswitch__bar" role="group" aria-label="Day">
        {marks}
        <label className="fb-btn fb-btn--square fb-dayswitch__any">
          <Icon name="day" />
          <span className="fb-visually-hidden">Pick a day</span>
          <input type="date" value={day} onChange={(e) => pick(e.target.value)} onClick={(e) => e.currentTarget.showPicker?.()} />
        </label>
      </div>
    );
  return (
    <div className="fb-dayswitch" role="group" aria-label="Day">
      <div className="fb-dayswitch__bar">
        <Button className="fb-btn--square" aria-label={`The day before, ${formatDay(addDays(day, -1))}`} onClick={() => onPick(addDays(day, -1))}>
          <Icon name="back" strokeWidth={2} />
        </Button>
        <label className="fb-dayswitch__date">
          <span className="fb-visually-hidden">Pick a day</span>
          <input type="date" className="fb-field" value={day} onChange={(e) => pick(e.target.value)} />
        </label>
        <Button className="fb-btn--square" aria-label={`The day after, ${formatDay(addDays(day, 1))}`} onClick={() => onPick(addDays(day, 1))}>
          <Icon name="chevron" strokeWidth={2} />
        </Button>
        {away ? (
          <Button variant="action" onClick={() => onPick(null)}>
            Today
          </Button>
        ) : null}
      </div>
      {marks}
    </div>
  );
}
