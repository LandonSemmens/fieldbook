import { addDays, dayShort, formatDay, type ISODate } from '@fieldbook/core/dates';
import { Button } from './Button';
import { Icon } from './icons';

/**
 * Which day Field shows: back and forward a day, any date, and the days that
 * have something on them (a dot and how many). One tap puts it back on today.
 */
export function DaySwitch({ day, today, days, onPick }: { day: ISODate; today: ISODate; days: readonly { day: ISODate; count: number }[]; onPick: (day: ISODate | null) => void }) {
  const away = day !== today;
  return (
    <div className="fb-dayswitch" role="group" aria-label="Day">
      <div className="fb-dayswitch__bar">
        <Button className="fb-btn--square" aria-label={`The day before, ${formatDay(addDays(day, -1))}`} onClick={() => onPick(addDays(day, -1))}>
          <Icon name="back" strokeWidth={2} />
        </Button>
        <label className="fb-dayswitch__date">
          <span className="fb-visually-hidden">Pick a day</span>
          <input type="date" className="fb-field" value={day} onChange={(e) => e.target.value && onPick(e.target.value === today ? null : e.target.value)} />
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
      {days.length > 1 || days[0]?.count ? (
        <div className="fb-dayswitch__marks">
          {days.map((d) => (
            <button key={d.day} type="button" className="fb-dayswitch__mark" aria-pressed={d.day === day} onClick={() => onPick(d.day === today ? null : d.day)} aria-label={`${formatDay(d.day)}${d.day === today ? ', today' : ''}, ${d.count === 0 ? 'nothing booked' : `${d.count} booked`}`}>
              <span className={d.count ? 'fb-dayswitch__dot' : 'fb-dayswitch__dot fb-dayswitch__dot--none'} aria-hidden="true" />
              <span>{d.day === today ? 'Today' : dayShort(d.day)}</span>
              {d.count ? <span className="fb-mono">{d.count}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
