import { describe, expect, it } from 'vitest';
import { callbackList } from '../src/callbacks';
import { addDays } from '../src/dates';
import { buildSeed } from '../src/seed';
import { holdsSeat, slotsForDay } from '../src/slots';
import { dayStats } from '../src/stats';

// Monday 2027-01-11 plus every other day of that week, Saturday and Sunday included.
const DAYS = Array.from({ length: 7 }, (_, i) => addDays('2027-01-11', i));

describe.each(DAYS)('demo seed for %s', (today) => {
  const seed = buildSeed(today);

  it('uses only fictional 251-555-01xx numbers', () => {
    for (const l of seed.leads) expect(l.phone).toMatch(/^251-555-01\d\d$/);
  });

  it('every lead has a booking or a callback', () => {
    for (const l of seed.leads) {
      const has = seed.appointments.some((a) => a.lead_id === l.id) || seed.callbacks.some((c) => c.lead_id === l.id);
      expect({ lead: l.name, has }).toEqual({ lead: l.name, has: true });
    }
  });

  it('never puts two people in one seat, and only in real slots', () => {
    const seen = new Set<string>();
    for (const a of seed.appointments.filter(holdsSeat)) {
      const key = `${a.day} ${a.slot} ${a.seat}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      expect(slotsForDay(a.day).map((s) => s.key)).toContain(a.slot);
    }
  });

  it('fills the Call Clinic list and the stats bar', () => {
    const now = new Date(`${today}T13:00:00`);
    expect(callbackList(seed.callbacks, now).due).toHaveLength(3);
    expect(dayStats(seed.call_attempts, today)).toEqual({ dials: 23, talked: 9, booked: 5 });
  });
});
