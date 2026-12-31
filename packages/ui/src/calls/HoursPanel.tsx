/**
 * The hours on a day's sheet, changed right from the sheet: for that one day, or
 * for every day like it. The same usual hours are in Settings, Schedule.
 */
import { formatDay, type ISODate } from '@fieldbook/core/dates';
import { hoursOn, isWeekend, type SlotRange, slotsForDay } from '@fieldbook/core/slots';
import { useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { HoursEditor } from '../components/HoursEditor';
import { Segments } from '../components/Segments';
import { withoutDay } from './hours';
import type { Desk } from './useLine';

export function HoursPanel({ day, desk, onClose }: { day: ISODate; desk: Desk; onClose: () => void }) {
  const { schedule } = desk;
  const own = Boolean(schedule.dayHours?.[day]);
  const usual = useMemo(() => withoutDay(schedule, day), [schedule, day]);
  /** A Sunday he never books on has no usual hours to change from here. */
  const hasUsual = slotsForDay(day, usual).length > 0;
  const [ranges, setRanges] = useState<SlotRange[]>(() => hoursOn(day, schedule));
  const [every, setEvery] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const save = (list: SlotRange[] | null) => {
    const wrong = desk.setHours(day, list, every && list !== null);
    setProblem(wrong);
    if (!wrong) onClose();
  };
  return (
    <div className="fb-hourspanel">
      {hasUsual ? (
        <Segments
          label="Which days"
          options={[
            { id: 'day', label: `Just ${formatDay(day).split(',')[0]}` },
            { id: 'every', label: isWeekend(day) ? 'Every weekend' : 'Every weekday' },
          ]}
          value={every ? 'every' : 'day'}
          onChange={(v) => setEvery(v === 'every')}
        />
      ) : null}
      <HoursEditor name={`Hours for ${formatDay(day)}`} empty="No time slots yet." ranges={ranges} onChange={(r) => (setRanges(r), setProblem(null))} />
      <div className="fb-hourspanel__end">
        {problem ? (
          <p className="fb-l__problem" role="alert">
            {problem}
          </p>
        ) : null}
        <div className="fb-row">
          <Button variant="action" onClick={() => save(ranges)}>
            Save hours
          </Button>
          {own ? <Button onClick={() => save(null)}>Back to usual</Button> : null}
        </div>
      </div>
    </div>
  );
}
