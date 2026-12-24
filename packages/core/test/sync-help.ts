import { noExisting, resolveCall } from '../src/booking';

/** A new person booked on a call: person, call, visit, route day and stop in one change set. */
export const bookCall = (ownerId: string) =>
  resolveCall(
    { draft: { name: 'Dana Whitfield', phone: '(251) 555-0142', address: '2207 Hollow Bend Rd' } },
    { kind: 'book', day: '2027-01-13', slot: '17:00', seat: 1, exactTime: '17:30' },
    noExisting(),
    { ownerId, now: new Date('2027-01-11T17:00:00Z'), newId: () => crypto.randomUUID() },
  ).changes;
