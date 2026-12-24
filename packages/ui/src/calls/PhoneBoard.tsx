import { addDays, toISODate } from '@fieldbook/core/dates';
import type { Lead } from '@fieldbook/core/schema';
import { nextBookingDays } from '@fieldbook/core/slots';
import { useMemo } from 'react';
import { BookingBoard, type SeatRef } from '../components/BookingBoard';
import { type AppData, scheduleOfData } from '../data';
import { AnyTime } from './AnyTime';

/** The next two days he books on, for booking from a door or a check-in. One tap on a seat books it. */
export function PhoneBoard({ data, leadsById, name = 'New person', onBook, layout = 'phone' }: { data: AppData; leadsById: ReadonlyMap<string, Lead>; name?: string; onBook: (seat: SeatRef) => void; layout?: 'phone' | 'desktop' }) {
  // From the day before the first board day, so a change in his days or hours is followed.
  const schedule = scheduleOfData(data);
  const boardDays = useMemo(() => nextBookingDays(addDays(data.boardDays[0]!, -1), 2, schedule), [data.boardDays, schedule]);
  return (
    <>
      <BookingBoard days={boardDays} appointments={data.appointments} leadsById={leadsById} added={null} addedName={name} onPick={onBook} layout={layout} />
      <AnyTime today={toISODate(new Date())} appointments={data.appointments} onBook={onBook} />
    </>
  );
}
