import { describe, expect, it } from 'vitest';
import {
  assertLeadRule,
  type Ctx,
  emptyChanges,
  type Existing,
  noExisting,
  recordVisit,
  resolveCall,
  RuleError,
} from '../src/booking';

const TUE = '2027-01-12';

function ctx(): Ctx {
  let n = 0;
  return { ownerId: 'owner-1', now: new Date(2027, 0, 11, 16, 5), newId: () => `id-${++n}` };
}

const draft = { name: 'Dana Whitfield', phone: '251-555-0163', address: '2207 Hollow Bend Rd', sponsor: 'Marcus Lee, brother', possible: true };
const dana = { id: 'lead-dana', name: 'Dana Whitfield', address: '2207 Hollow Bend Rd' };

describe('a Lead exists only after a booking or a callback request', () => {
  for (const outcome of ['no_answer', 'voicemail', 'not_interested', 'wrong_number'] as const) {
    it(`a new card that ends in ${outcome} makes no lead, but remembers the call by its number`, () => {
      const r = resolveCall({ draft }, { kind: 'outcome', outcome, notes: 'Try evenings' }, noExisting(), ctx());
      expect(r.saved).toBe(false);
      expect(r.leadId).toBeNull();
      expect(r.changes.insert.leads).toEqual([]);
      expect(r.changes.insert.call_attempts).toHaveLength(1);
      expect(r.changes.insert.call_attempts[0]).toMatchObject({ lead_id: null, phone: '2515550163', name: 'Dana Whitfield', outcome, notes: 'Try evenings' });
      expect({ ...r.changes, insert: { ...r.changes.insert, call_attempts: [] } }).toEqual(emptyChanges());
    });
  }

  it('a new card that books saves the lead with the appointment', () => {
    const r = resolveCall({ draft }, { kind: 'book', day: TUE, slot: '17:00', seat: 1, exactTime: '17:30' }, noExisting(), ctx());
    expect(r.saved).toBe(true);
    expect(r.changes.insert.leads).toHaveLength(1);
    const lead = r.changes.insert.leads[0]!;
    expect(lead).toMatchObject({ name: 'Dana Whitfield', owner_id: 'owner-1', possible: 1, sponsor_text: 'Marcus Lee, brother' });
    expect(r.changes.insert.appointments[0]).toMatchObject({ lead_id: lead.id, day: TUE, slot: '17:00', seat: 1, exact_time: '17:30', address: '2207 Hollow Bend Rd', status: 'booked' });
    expect(r.changes.insert.call_attempts[0]).toMatchObject({ lead_id: lead.id, outcome: 'booked' });
  });

  it('a new card that asks for a callback saves the lead with the callback', () => {
    const r = resolveCall({ draft }, { kind: 'callback', dueDate: '2027-01-14', dueTime: '18:00' }, noExisting(), ctx());
    const lead = r.changes.insert.leads[0]!;
    expect(r.changes.insert.callbacks[0]).toMatchObject({ lead_id: lead.id, due_date: '2027-01-14', due_time: '18:00', status: 'open' });
    expect(r.changes.insert.appointments).toHaveLength(0);
  });

  it('assertLeadRule rejects a lead with neither', () => {
    const changes = emptyChanges();
    changes.insert.leads.push({ id: 'x', owner_id: 'o', created_at: '', updated_at: '', name: 'Nobody' });
    expect(() => assertLeadRule(changes)).toThrow(RuleError);
  });

  it('a blank name cannot be booked', () => {
    expect(() => resolveCall({ draft: { name: '  ' } }, { kind: 'callback', dueDate: TUE }, noExisting(), ctx())).toThrow('Add a name');
  });
});

describe('booking closes the callback', () => {
  const existing: Existing = {
    ...noExisting(),
    callbacks: [
      { id: 'cb-open', lead_id: 'lead-dana', status: 'open' },
      { id: 'cb-old', lead_id: 'lead-dana', status: 'done' },
      { id: 'cb-other', lead_id: 'lead-other', status: 'open' },
    ],
  };

  it('closes only that lead’s open callbacks and links the appointment', () => {
    const r = resolveCall({ lead: dana }, { kind: 'book', day: TUE, slot: '17:00', seat: 2 }, existing, ctx());
    const apptId = r.changes.insert.appointments[0]!.id;
    expect(r.changes.update.callbacks).toEqual([
      { id: 'cb-open', patch: expect.objectContaining({ status: 'booked', appointment_id: apptId }) },
    ]);
    expect(r.changes.insert.leads).toHaveLength(0);
  });

  it('adds a route stop, making that day’s route if needed', () => {
    const r = resolveCall({ lead: dana }, { kind: 'book', day: TUE, slot: '17:00', seat: 2 }, existing, ctx());
    expect(r.changes.insert.route_days).toEqual([expect.objectContaining({ day: TUE, planner: 'rough' })]);
    expect(r.changes.insert.route_stops[0]).toMatchObject({
      route_day_id: r.changes.insert.route_days[0]!.id,
      ord: 1,
      window_start: '17:00',
      window_end: '18:00',
      appointment_id: r.changes.insert.appointments[0]!.id,
    });

    const withDay: Existing = {
      ...existing,
      routeDays: [{ id: 'rd-tue', day: TUE }],
      routeStops: [{ id: 's1', route_day_id: 'rd-tue', ord: 4 }],
    };
    const r2 = resolveCall({ lead: dana }, { kind: 'book', day: TUE, slot: '12:00', seat: 1 }, withDay, ctx());
    expect(r2.changes.insert.route_days).toHaveLength(0);
    expect(r2.changes.insert.route_stops[0]).toMatchObject({ route_day_id: 'rd-tue', ord: 5 });
  });

  it('refuses a taken seat, a seat that does not exist, and a time outside the slot', () => {
    const taken: Existing = { ...existing, appointments: [{ id: 'a', day: TUE, slot: '17:00', seat: 1, status: 'booked' }] };
    expect(() => resolveCall({ lead: dana }, { kind: 'book', day: TUE, slot: '17:00', seat: 1 }, taken, ctx())).toThrow('already booked');
    expect(() => resolveCall({ lead: dana }, { kind: 'book', day: TUE, slot: '17:00', seat: 4 }, taken, ctx())).toThrow(RuleError);
    expect(() => resolveCall({ lead: dana }, { kind: 'book', day: TUE, slot: '13:00', seat: 1 }, taken, ctx())).toThrow(RuleError);
    expect(() =>
      resolveCall({ lead: dana }, { kind: 'book', day: TUE, slot: '17:00', seat: 2, exactTime: '18:15' }, taken, ctx()),
    ).toThrow('outside the 5–6 slot');
  });

  it('a new callback replaces the open one', () => {
    const r = resolveCall({ lead: dana }, { kind: 'callback', dueDate: '2027-01-13' }, existing, ctx());
    expect(r.changes.update.callbacks).toEqual([{ id: 'cb-open', patch: expect.objectContaining({ status: 'done' }) }]);
    expect(r.changes.insert.callbacks).toHaveLength(1);
  });

  it('not interested closes the open callback; no answer moves it to the next try', () => {
    const ni = resolveCall({ lead: dana }, { kind: 'outcome', outcome: 'not_interested' }, existing, ctx());
    expect(ni.changes.update.callbacks).toEqual([{ id: 'cb-open', patch: expect.objectContaining({ status: 'cancelled' }) }]);
    const na = resolveCall({ lead: dana }, { kind: 'outcome', outcome: 'no_answer' }, existing, ctx());
    expect(na.changes.update.callbacks).toEqual([{ id: 'cb-open', patch: expect.objectContaining({ due_date: '2027-01-12' }) }]);
    expect(na.changes.insert.call_attempts[0]).toMatchObject({ outcome: 'no_answer', lead_id: 'lead-dana' });
  });
});

describe('a visit marked Reschedule creates a new appointment or callback', () => {
  const existing: Existing = {
    ...noExisting(),
    appointments: [{ id: 'appt-1', day: TUE, slot: '17:00', seat: 1, status: 'booked' }],
  };

  it('needs a next step', () => {
    expect(() => recordVisit({ lead: dana, appointment: { id: 'appt-1' }, outcome: 'reschedule' }, existing, ctx())).toThrow(
      'needs a new time',
    );
  });

  it('moves to a new appointment that remembers the old one, and may reuse the same seat', () => {
    const c = recordVisit(
      { lead: dana, appointment: { id: 'appt-1' }, outcome: 'reschedule', next: { kind: 'book', day: TUE, slot: '17:00', seat: 1 } },
      existing,
      ctx(),
    );
    expect(c.update.appointments).toEqual([{ id: 'appt-1', patch: expect.objectContaining({ status: 'rescheduled' }) }]);
    expect(c.insert.appointments[0]).toMatchObject({ rescheduled_from: 'appt-1', seat: 1 });
    expect(c.insert.visits[0]).toMatchObject({ outcome: 'reschedule', next_step: 'new appointment' });
  });

  it('or sets a callback', () => {
    const c = recordVisit(
      { lead: dana, appointment: { id: 'appt-1' }, outcome: 'reschedule', next: { kind: 'callback', dueDate: '2027-01-14' } },
      existing,
      ctx(),
    );
    expect(c.insert.callbacks).toHaveLength(1);
    expect(c.insert.appointments).toHaveLength(0);
  });

  it('a closed visit marks the appointment done', () => {
    const c = recordVisit({ lead: dana, appointment: { id: 'appt-1' }, outcome: 'closed' }, existing, ctx());
    expect(c.update.appointments[0]!.patch.status).toBe('done');
  });
});
