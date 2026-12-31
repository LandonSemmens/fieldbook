/** The time slots of a day, one line each: change when one starts or ends, take it out, or add an hour at either end. */
import { fromMinutes, toMinutes } from '@fieldbook/core/dates';
import type { SlotRange } from '@fieldbook/core/slots';
import { Button } from './Button';
import { Icon } from './icons';

const LAST = 23 * 60 + 59;

export function HoursEditor({ name, empty, ranges, onChange }: { /** Whose hours, for VoiceOver: "Monday to Friday slots". */ name: string; /** What it means to have none. */ empty: string; ranges: readonly SlotRange[]; onChange: (r: SlotRange[]) => void }) {
  const first = ranges[0]?.start ?? '12:00';
  const last = ranges.at(-1)?.end ?? '20:00';
  const set = (i: number, patch: Partial<SlotRange>) => onChange(ranges.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const earlier = () => onChange([{ start: fromMinutes(Math.max(0, toMinutes(first) - 60)), end: first }, ...ranges]);
  const later = () => {
    const start = ranges.length ? last : '12:00';
    onChange([...ranges, { start, end: fromMinutes(Math.min(toMinutes(start) + 60, LAST)) }]);
  };
  const long = ranges.some((r) => toMinutes(r.end) - toMinutes(r.start) > 60);
  /** 12 to 3 becomes 12 to 1, 1 to 2 and 2 to 3. */
  const split = () =>
    onChange(
      ranges.flatMap((r) => {
        const out: SlotRange[] = [];
        for (let m = toMinutes(r.start); m < toMinutes(r.end); m += 60) out.push({ start: fromMinutes(m), end: fromMinutes(Math.min(m + 60, toMinutes(r.end))) });
        return out.length ? out : [r];
      }),
    );
  return (
    <div className="fb-hours">
      {ranges.length ? (
        <Button variant="dashed" onClick={earlier} disabled={toMinutes(first) === 0}>
          <Icon name="plus" size={16} /> An hour earlier
        </Button>
      ) : (
        <p className="fb-muted fb-small">{empty}</p>
      )}
      {ranges.map((r, i) => (
        <div className="fb-hours__row" key={i}>
          <input className="fb-field" type="time" aria-label={`${name}, slot ${i + 1} starts`} value={r.start} onChange={(e) => e.target.value && set(i, { start: e.target.value })} />
          <span className="fb-hours__to">to</span>
          <input className="fb-field" type="time" aria-label={`${name}, slot ${i + 1} ends`} value={r.end} onChange={(e) => e.target.value && set(i, { end: e.target.value })} />
          <Button className="fb-btn--square" aria-label={`Take out slot ${i + 1}`} onClick={() => onChange(ranges.filter((_, j) => j !== i))}>
            <Icon name="minus" strokeWidth={2.2} />
          </Button>
        </div>
      ))}
      <Button variant="dashed" onClick={later} disabled={ranges.length > 0 && toMinutes(last) >= LAST}>
        <Icon name="plus" size={16} /> An hour later
      </Button>
      {long ? <Button onClick={split}>Split into 1-hour slots</Button> : null}
    </div>
  );
}
