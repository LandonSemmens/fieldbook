import { describe, expect, it } from 'vitest';
import type { Appointment, CallAttempt, Callback, Lead, Sale, Visit } from '../src/schema';
import { buildSeed } from '../src/seed';
import { type StandingData, STANDINGS, standings } from '../src/standing';

const now = new Date('2027-01-12T14:00:00'); // a Tuesday
const lead = (id: string, met: string | null = null, more: Partial<Lead> = {}) => ({ id, name: id, last_met_at: met && `${met}T18:00:00`, archived_at: null, do_not_contact: 0, checkin_later_until: null, ...more }) as Lead;
const appt = (lead_id: string, day: string, exact_time: string | null, more: Partial<Appointment> = {}) => ({ id: `${lead_id}${day}`, lead_id, day, exact_time, slot: '17:00', status: 'booked', kind: 'visit', ...more }) as Appointment;
const call = (lead_id: string, due_date: string, due_time: string | null = null) => ({ lead_id, due_date, due_time, status: 'open' }) as Callback;
const sale = (lead_id: string, day: string, draft_on: string | null = null) => ({ lead_id, kind: 'new', created_at: `${day}T18:00:00`, draft_on }) as Sale;
const visit = (lead_id: string, day: string, outcome: Visit['outcome']) => ({ lead_id, at: `${day}T18:00:00`, outcome, hidden_at: null }) as Visit;
const run = (d: Partial<StandingData>) => {
  const s = standings({ leads: [], appointments: [], callbacks: [], sales: [], visits: [], call_attempts: [], ...d }, now);
  return Object.fromEntries(STANDINGS.map((g) => [g, s[g].map((r) => `${r.lead.id}: ${r.why}`)])) as Record<string, string[]>;
};

describe('people by where they stand', () => {
  it('booked: the soonest first, with the day the way he says it', () => {
    const s = run({
      leads: ['far', 'tmrw', 'tonight', 'form', 'virtual', 'gone'].map((n) => lead(n)),
      appointments: [appt('far', '2027-01-21', '18:30'), appt('tmrw', '2027-01-13', '17:00'), appt('tmrw', '2027-01-15', '09:00'), appt('tonight', '2027-01-12', null), appt('form', '2027-01-16', null, { kind: 'cod', slot: null }), appt('virtual', '2027-01-13', '19:00', { kind: 'virtual' }), appt('gone', '2027-01-08', '17:00')],
    });
    expect(s.booked).toEqual(['tonight: Today, 5 pm', 'tmrw: Tomorrow, 5 pm', 'virtual: Virtual, tomorrow, 7 pm', 'form: Form to sign, Saturday', 'far: Jan 21, 6:30 pm']);
    expect(s.other).toEqual(['gone: Never met']);
  });
  it('thinking: a call back to make, late ones first, then who said they would think about it', () => {
    const s = run({
      leads: [lead('later'), lead('late'), lead('thinks', '2027-01-11'), lead('long ago', '2026-08-01')],
      callbacks: [call('later', '2027-01-14', '18:30'), call('late', '2027-01-12', '10:00')],
      visits: [visit('thinks', '2027-01-11', 'thinking'), visit('long ago', '2026-08-01', 'thinking')],
    });
    expect(s.thinking).toEqual(['late: Call back was today, 10 am', 'later: Call back Thursday, 6:30 pm', 'thinks: Met Jan 11']);
    expect(s.other).toEqual(['long ago: Met Aug 1']);
  });
  it('closed: whoever he owes a call, then the newest, with the first draft when it is coming', () => {
    const s = run({
      leads: ['a', 'b', 'c', 'd'].map((n) => lead(n, '2027-01-02')),
      sales: [sale('a', '2027-01-02'), sale('b', '2027-01-09', '2027-01-17'), sale('c', '2027-01-05', '2027-01-08'), sale('d', '2027-01-01')],
      callbacks: [call('d', '2027-01-13')],
    });
    expect(s.closed).toEqual(['d: Call back tomorrow', 'b: First draft Sunday', 'c: Closed Jan 5', 'a: Closed Jan 2']);
  });
  it('going cold, a year, and everyone else', () => {
    const s = run({
      leads: [lead('cold', '2026-11-18'), lead('warm', '2027-01-08'), lead('no', '2027-01-08'), lead('year', '2026-01-10'), lead('leave', '2027-01-08', { do_not_contact: 1 }), lead('off', '2027-01-08', { archived_at: 'x' })],
      call_attempts: [{ lead_id: 'no', at: '2027-01-10T18:00:00', outcome: 'not_interested', hidden_at: null } as CallAttempt],
    });
    expect(s.cold).toEqual(['warm: Met Jan 8, nothing set', 'cold: Met Nov 18, nothing set']);
    expect(s.year).toEqual(['year: A year since Jan 10']);
    expect(s.other).toEqual(['no: Not interested', 'leave: Do not contact']);
  });
  it('puts everyone on his list in exactly one group', () => {
    const seed = buildSeed('2027-01-11');
    const s = standings(seed, now);
    const ids = STANDINGS.flatMap((g) => s[g].map((r) => r.lead.id));
    expect([...ids].sort()).toEqual(seed.leads.filter((l) => !l.archived_at).map((l) => l.id).sort());
    for (const g of ['booked', 'thinking', 'closed', 'cold', 'year'] as const) expect(s[g].length, g).toBeGreaterThan(0);
  });
});
