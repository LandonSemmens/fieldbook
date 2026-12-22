import { describe, expect, it } from 'vitest';
import { callbackList } from '../src/callbacks';
import { addDays } from '../src/dates';
import { checkinList } from '../src/checkin';
import { refusedAs } from '../src/facts';
import { formsToSign } from '../src/forms';
import { placeProgress, tryAgainList } from '../src/knock';
import { buildSeed } from '../src/seed';
import { holdsSeat, slotsForDay } from '../src/slots';
import { dayStats } from '../src/stats';
import { dayTotals } from '../src/totals';
import { upcomingVirtuals } from '../src/virtual';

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
    for (const a of seed.appointments) expect(a.slot === null).toBe(a.seat === null);
  });

  it('follows the knock rules: a lead behind every booked or closed door, none behind the rest', () => {
    const ids = new Set(seed.leads.map((l) => l.id));
    for (const d of seed.doors) {
      if (d.status === 'booked' || d.status === 'closed') expect(ids.has(d.lead_id!)).toBe(true);
      if (['open', 'not_home', 'not_interested', 'dont_knock'].includes(d.status)) expect(d.lead_id).toBeNull();
    }
    const magnolia = seed.doors.filter((d) => d.place_id === seed.places[0]!.id);
    expect(placeProgress(magnolia)).toEqual({ total: 36, knocked: 14, booked: 3 });
  });

  it('fills today, the 1-year list, the try-again list and the totals', () => {
    const now = new Date(`${today}T14:30:00`);
    expect(checkinList(seed.leads, today).due.map((r) => r.lead.name)).toEqual(['Ruth Palmer', 'Calvin Tran']);
    expect(checkinList(seed.leads, today).soon.map((r) => r.lead.name)).toEqual(['Bev Lawson', 'Hector Diaz']);
    expect(formsToSign(seed.appointments)).toHaveLength(1);
    expect(upcomingVirtuals(seed.appointments, now)).toHaveLength(4);
    expect(tryAgainList(seed).some((t) => t.name === 'Carla Voss')).toBe(true);
    expect(dayTotals(seed.sales, seed.visits, today)).toMatchObject({ met: 2, closed: 2, adp: 3, dc: 2, wk: 1, refs: 11, bb: 21.65 });
  });

  it('has no fact the rules would refuse', () => {
    for (const f of seed.facts) expect({ text: f.text, refused: refusedAs(f.text) }).toEqual({ text: f.text, refused: null });
  });

  it('fills the Call Clinic list and the stats bar', () => {
    const now = new Date(`${today}T13:00:00`);
    expect(callbackList(seed.callbacks, now).due).toHaveLength(3);
    expect(dayStats(seed.call_attempts, today)).toEqual({ dials: 23, talked: 9, booked: 5 });
  });
});
