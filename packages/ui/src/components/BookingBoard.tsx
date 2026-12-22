import { formatDay, formatTime, type HHMM, type ISODate, weekday } from '@fieldbook/core/dates';
import type { NearHint } from '@fieldbook/core/calls';
import type { Appointment, Lead } from '@fieldbook/core/schema';
import { hoursText, isBookingDay, seatGrid, slotText } from '@fieldbook/core/slots';
import { useSchedule } from '../settings';
import { memo } from 'react';
import { Seat } from './Seat';

export interface SeatMatch {
  day: ISODate;
  slot: HHMM;
  exact: HHMM;
}

export interface SeatRef {
  day: ISODate;
  slot: string;
  seat: number;
  /** The exact time, when he typed one instead of tapping a seat. */
  exact?: HHMM;
}

/**
 * The two-day booking board: two day columns, 3 seats per slot. An hour outside
 * the usual times gets a row only when someone is in it, or his notes point at it.
 * `added` is the seat just tapped (shown in ink with "Just added").
 */
export const BookingBoard = memo(function BookingBoard({
  days,
  appointments,
  leadsById,
  added,
  addedName,
  onPick,
  onPeek,
  hints,
  match,
  layout,
}: {
  days: readonly ISODate[];
  appointments: readonly Appointment[];
  leadsById: ReadonlyMap<string, Lead>;
  added: SeatRef | null;
  addedName: string;
  onPick: (seat: SeatRef) => void;
  /** Tapping a booked seat says who it is. */
  onPeek?: (text: string) => void;
  /** Close-to-a-stop hints, by day then slot. */
  hints?: ReadonlyMap<ISODate, ReadonlyMap<HHMM, NearHint>>;
  /** The seat his typed time points at. */
  match?: SeatMatch | null;
  layout: 'desktop' | 'phone';
}) {
  const schedule = useSchedule();
  return (
    <div className="fb-board">
      {days.map((day) => {
        const also = [match?.day === day ? match.slot : null, added?.day === day ? added.slot : null].filter((k) => k !== null);
        const grid = seatGrid(day, appointments, also, schedule);
        const usual = isBookingDay(day, schedule);
        // The seat just added counts once: it is already in the grid when the booking was saved on the tap.
        const addedInGrid = added?.day === day && !!grid.find((r) => r.slot.key === added.slot)?.seats[added.seat - 1];
        const taken = grid.reduce((n, row) => n + row.seats.filter(Boolean).length, 0) + (added?.day === day && !addedInGrid ? 1 : 0);
        const open = grid.reduce((n, row) => n + row.seats.filter((s) => !s).length, 0) - (added?.day === day && !addedInGrid ? 1 : 0);
        return (
          <div className="fb-board__day" key={day}>
            <div className="fb-board__head">
              <span>
                <span className="fb-board__title">{formatDay(day)}</span>
                <span className="fb-board__hours">{!usual ? 'No set hours' : hoursText(day, schedule)}</span>
              </span>
              <span className="fb-muted">
                {taken} booked{usual ? ` · ${open} open` : ''}
              </span>
            </div>
            {grid.map(({ slot, seats }) => (
              <div className="fb-board__row" key={slot.key}>
                <span className="fb-board__slot">{slot.label}</span>
                {seats.map((a, i) => {
                  const seat = i + 1;
                  const label = `${formatDay(day)} ${slot.label}, seat ${seat}`;
                  const isAdded = !!added && added.day === day && added.slot === slot.key && added.seat === seat;
                  if (isAdded) {
                    return <Seat key={seat} state="added" layout={layout} name={addedName} label={`${label}: ${addedName}, just added`} onPick={() => onPick(added)} />;
                  }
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
                        onPick={onPeek ? () => onPeek(`${lead?.name ?? 'Booked'}, ${a.kind === 'virtual' ? 'Virtual' : (a.address ?? 'no address')}, ${formatDay(day)} ${slotText(slot)}`) : undefined}
                      />
                    );
                  }
                  // The hint goes on the first open seat of a slot only, like the boards.
                  const first = seats.findIndex((x) => x === null) === i && !(added && added.day === day && added.slot === slot.key);
                  const near = first ? hints?.get(day)?.get(slot.key) : undefined;
                  const nearText = near ? `${near.minutes} min from ${near.who}` : undefined;
                  if (first && match && match.day === day && match.slot === slot.key)
                    return (
                      <Seat
                        key={seat}
                        state="match"
                        layout={layout}
                        hint={nearText}
                        short={formatTime(match.exact).replace(/ (am|pm)$/, '')}
                        label={`${label}: open, matches your notes at ${formatTime(match.exact)}`}
                        onPick={() => onPick({ day, slot: slot.key, seat })}
                      />
                    );
                  if (near)
                    return (
                      <Seat
                        key={seat}
                        state="near"
                        layout={layout}
                        hint={nearText}
                        short={`${near.minutes}m`}
                        label={`${label}: open, ${nearText}`}
                        onPick={() => onPick({ day, slot: slot.key, seat })}
                      />
                    );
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
