import { formatDay, formatTime, type ISODate } from '@fieldbook/core/dates';
import type { Appointment } from '@fieldbook/core/schema';
import { firstOpenSeat, slotForAnyTime } from '@fieldbook/core/slots';
import { useSchedule } from '../settings';
import { useId, useState } from 'react';
import type { SeatRef } from '../components/BookingBoard';
import { Button } from '../components/Button';
import './calls.css';

/** Books a day and time that has no seat on the board: early, late, a Sunday, or weeks out. */
export function AnyTime({ today, appointments, onBook }: { today: ISODate; appointments: readonly Appointment[]; onBook: (seat: SeatRef) => void }) {
  const id = useId();
  const schedule = useSchedule();
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(today);
  const [time, setTime] = useState('');
  const [problem, setProblem] = useState('');

  if (!open)
    return (
      <Button variant="dashed" onClick={() => setOpen(true)}>
        Another day or time
      </Button>
    );

  const book = () => {
    if (!day || !time) return setProblem('Pick a day and a time.');
    if (day < today) return setProblem('That day has passed. Pick today or later.');
    const slot = slotForAnyTime(day, time, schedule).key;
    const seat = firstOpenSeat(day, slot, appointments, schedule);
    if (seat === null) return setProblem(`${schedule.seats === 1 ? 'Someone is' : `${schedule.seats} people are`} already booked at ${formatTime(time)}.`);
    setProblem('');
    onBook({ day, slot, seat, exact: time });
  };
  const change = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => (set(e.target.value), setProblem(''));

  return (
    <section className="fb-c-anytime" aria-label="Another day or time">
      <div>
        <label className="fb-field-label" htmlFor={`${id}-d`}>
          Day
        </label>
        <input id={`${id}-d`} type="date" className="fb-field" min={today} value={day} onChange={change(setDay)} />
      </div>
      <div>
        <label className="fb-field-label" htmlFor={`${id}-t`}>
          Time
        </label>
        <input id={`${id}-t`} type="time" className="fb-field" value={time} onChange={change(setTime)} />
      </div>
      <Button variant="primary" onClick={book}>
        {day && time ? `Book ${formatDay(day)}, ${formatTime(time)}` : 'Book this time'}
      </Button>
      <Button onClick={() => setOpen(false)}>Close</Button>
      {problem ? (
        <div className="fb-result fb-result--bad" role="alert">
          {problem}
        </div>
      ) : null}
    </section>
  );
}
