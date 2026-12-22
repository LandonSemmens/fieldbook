import { formatDay, type ISODate } from '@fieldbook/core/dates';
import type { Appointment, Lead } from '@fieldbook/core/schema';
import { seatGrid, slotsForDay } from '@fieldbook/core/slots';
import { memo } from 'react';
import { Seat } from './Seat';

export interface SeatRef {
  day: ISODate;
  slot: string;
  seat: number;
}

/**
 * The two-day booking board: two day columns, 3 seats per slot.
 * `added` is the seat just tapped (shown in ink with "Just added").
 */
export const BookingBoard = memo(function BookingBoard({
  days,
  appointments,
  leadsById,
  added,
  addedName,
  onPick,
  layout,
}: {
  days: readonly ISODate[];
  appointments: readonly Appointment[];
  leadsById: ReadonlyMap<string, Lead>;
  added: SeatRef | null;
  addedName: string;
  onPick: (seat: SeatRef) => void;
  layout: 'desktop' | 'phone';
}) {
  return (
    <div className="fb-board">
      {days.map((day) => {
        const grid = seatGrid(day, appointments);
        const taken = grid.reduce((n, row) => n + row.seats.filter(Boolean).length, 0) + (added?.day === day ? 1 : 0);
        const open = slotsForDay(day).length * 3 - taken;
        const sat = grid.length === 8;
        return (
          <div className="fb-board__day" key={day}>
            <div className="fb-board__head">
              <span>
                <span className="fb-board__title">{formatDay(day)}</span>
                <span className="fb-board__hours">{sat ? '8 am–4 pm' : '12–9 pm'}</span>
              </span>
              <span className="fb-muted">
                {taken} booked · {open} open
              </span>
            </div>
            {grid.map(({ slot, seats }) => (
              <div className="fb-board__row" key={slot.key}>
                <span className="fb-board__slot">{slot.label}</span>
                {seats.map((a, i) => {
                  const seat = i + 1;
                  const label = `${formatDay(day)} ${slot.label}, seat ${seat}`;
                  if (a) {
                    const lead = leadsById.get(a.lead_id);
                    return (
                      <Seat
                        key={seat}
                        state="booked"
                        layout={layout}
                        name={lead?.name ?? 'Booked'}
                        place={a.kind === 'virtual' ? 'Virtual' : (a.address ?? '')}
                        label={`${label}: ${lead?.name ?? 'booked'}`}
                      />
                    );
                  }
                  if (added && added.day === day && added.slot === slot.key && added.seat === seat) {
                    return <Seat key={seat} state="added" layout={layout} name={addedName} label={`${label}: ${addedName}, just added`} onPick={() => onPick(added)} />;
                  }
                  return (
                    <Seat
                      key={seat}
                      state="open"
                      layout={layout}
                      label={`${label}: open`}
                      onPick={() => onPick({ day, slot: slot.key, seat })}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
});
