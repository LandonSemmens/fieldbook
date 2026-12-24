import { describe, expect, it } from 'vitest';
import { applyChanges, emptyTables, revertChanges } from '../src/apply';
import type { Ctx } from '../src/booking';
import { duplicatePairs, leadMatches, mergeLeads, notSamePairs, notTheSame, sentBy, sentPeople, sortLeads } from '../src/people';
import type { Lead } from '../src/schema';

const ctx: Ctx = { ownerId: 'me', now: new Date('2027-01-14T21:00:00.000Z'), newId: () => 'x' };
const lead = (id: string, over: Partial<Lead> = {}): Lead => ({
  id, owner_id: 'me', created_at: '2027-01-01T00:00:00.000Z', updated_at: '2027-01-01T00:00:00.000Z', name: id, phone: null, address: null, lat: null, lng: null, geo_source: null,
  possible: 0, sponsor_lead_id: null, sponsor_text: null, spot_it: null, notes: null, lead_type: 'referral', source: 'call', do_not_contact: 0, do_not_call: 0, last_met_at: null,
  checkin_later_until: null, archived_at: null, not_same_as: null, ...over,
});

describe('finding people', () => {
  const ruth = lead('r', { name: 'Ruth Palmer', phone: '251-555-0152', address: '19 Fern Hollow Dr', sponsor_text: 'Joy Kern' });
  it('matches the start of any word in the name, street or who sent them', () => {
    expect(leadMatches(ruth, 'pal')).toBe(true);
    expect(leadMatches(ruth, 'fern holl')).toBe(true);
    expect(leadMatches(ruth, 'joy')).toBe(true);
    expect(leadMatches(ruth, 'ruth kern')).toBe(true);
    expect(leadMatches(ruth, 'hollow 20')).toBe(false);
    expect(leadMatches(ruth, '')).toBe(true);
  });
  it('matches a phone by its digits, wherever they are', () => {
    expect(leadMatches(ruth, '555-0152')).toBe(true);
    expect(leadMatches(ruth, '(251) 555 0152')).toBe(true);
    expect(leadMatches(ruth, '0199')).toBe(false);
  });
  it('matches the person who sent them by their card', () => {
    expect(leadMatches(lead('k', { name: 'Kid', sponsor_lead_id: 'j' }), 'joyce', { name: 'Joyce Kern' })).toBe(true);
  });
});

describe('putting people in order', () => {
  const rows = [lead('b', { name: 'Bo', last_met_at: '2027-01-02T00:00:00.000Z', created_at: '2027-01-03T00:00:00.000Z' }), lead('a', { name: 'Al', last_met_at: null, created_at: '2027-01-05T00:00:00.000Z' }), lead('c', { name: 'Cy', last_met_at: '2027-01-09T00:00:00.000Z', created_at: '2027-01-04T00:00:00.000Z' })];
  it('A to Z, most recently met first with the never-met last, and newest cards first', () => {
    expect(sortLeads(rows, 'name').map((r) => r.name)).toEqual(['Al', 'Bo', 'Cy']);
    expect(sortLeads(rows, 'met').map((r) => r.name)).toEqual(['Cy', 'Bo', 'Al']);
    expect(sortLeads(rows, 'added').map((r) => r.name)).toEqual(['Al', 'Cy', 'Bo']);
  });
});

describe('who sent whom', () => {
  const all = [lead('j', { name: 'Joy Kern' }), lead('r', { name: 'Ruth', sponsor_lead_id: 'j' }), lead('s', { name: 'Sam', sponsor_lead_id: 'j' }), lead('z', { name: 'Zed', sponsor_lead_id: 'j', archived_at: 'x' }), lead('t', { name: 'Tia', sponsor_text: 'Dad' })];
  const byId = new Map(all.map((l) => [l.id, l]));
  it('says who sent a person: their card first, then what he wrote', () => {
    expect(sentBy(all[1]!, byId)).toEqual({ name: 'Joy Kern', leadId: 'j' });
    expect(sentBy(all[4]!, byId)).toEqual({ name: 'Dad', leadId: null });
    expect(sentBy(all[0]!, byId)).toBeNull();
  });
  it('lists the people someone sent, A to Z, without the hidden ones', () => {
    expect(sentPeople('j', all).map((l) => l.name)).toEqual(['Ruth', 'Sam']);
  });
});

describe('possible duplicates', () => {
  const a = lead('a', { name: 'Polly Grant', phone: '251-555-0140' });
  const b = lead('b', { name: 'Polly & Ed Grant', phone: '(251) 555-0140' });
  const c = lead('c', { name: 'Marcus Bell', phone: '251-555-0148' });
  it('finds the same phone and leaves strangers alone', () => {
    const pairs = duplicatePairs([a, b, c]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0]).toMatchObject({ level: 'same', why: 'Both have the same phone and the same name' });
  });
  it('never offers a pair he said is not the same person, or someone he hid', () => {
    const no = notTheSame(a, b, ctx);
    const after = applyChanges({ ...emptyTables(), leads: [a, b] }, no).leads;
    expect(notSamePairs(after).has('a|b')).toBe(true);
    expect(duplicatePairs(after)).toHaveLength(0);
    expect(duplicatePairs([a, { ...b, archived_at: 'x' }])).toHaveLength(0);
  });
  it('is quick on thousands of people', () => {
    const many = Array.from({ length: 4000 }, (_, i) => lead(`l${String(i).padStart(5, '0')}`, { name: `Person${i} Last${i % 900}`, phone: `251-555-${String(1000 + i).padStart(4, '0')}`, address: `${i} Road ${i}` }));
    const t = Date.now();
    duplicatePairs([...many, lead('zz', { name: 'Person7 Last7', phone: '251-555-1007' })]);
    expect(Date.now() - t).toBeLessThan(4000);
  });
});

describe('joining two cards', () => {
  const keep = lead('keep', { name: 'Polly Grant', phone: null, last_met_at: '2026-01-01T00:00:00.000Z' });
  const drop = lead('drop', { name: 'Polly & Ed Grant', phone: '251-555-0140', address: '5 Elm St', lat: 1, lng: 2, geo_source: 'pin', do_not_call: 1, notes: 'Likes tea', last_met_at: '2026-06-01T00:00:00.000Z' });
  const kid = lead('kid', { sponsor_lead_id: 'drop' });
  const row = (id: string, lead_id: string) => ({ id, lead_id }) as never;
  const rows = { leads: [keep, drop, kid], callbacks: [row('cb', 'drop')], appointments: [row('ap', 'drop'), row('ap2', 'keep')], call_attempts: [], visits: [row('v', 'drop')], sales: [], facts: [row('f', 'drop')], doors: [row('dr', 'drop')], route_stops: [] };
  const before = { ...emptyTables(), leads: rows.leads, callbacks: rows.callbacks, appointments: rows.appointments, visits: rows.visits, facts: rows.facts, doors: rows.doors };

  it('moves everything over, fills blanks, keeps the stricter marks and hides the other card', () => {
    const c = mergeLeads(keep, drop, rows, ctx);
    const t = applyChanges(before, c);
    const k = t.leads.find((l) => l.id === 'keep')!;
    expect(k).toMatchObject({ phone: '251-555-0140', address: '5 Elm St', lat: 1, do_not_call: 1, notes: 'Likes tea', last_met_at: '2026-06-01T00:00:00.000Z' });
    expect(t.leads.find((l) => l.id === 'drop')!.archived_at).not.toBeNull();
    expect(t.leads.find((l) => l.id === 'kid')!.sponsor_lead_id).toBe('keep');
    for (const table of ['callbacks', 'appointments', 'visits', 'facts', 'doors'] as const) expect(t[table].filter((r) => (r as { lead_id: string }).lead_id === 'drop')).toHaveLength(0);
    expect(t.appointments.map((r) => (r as { lead_id: string }).lead_id)).toEqual(['keep', 'keep']);
  });

  it('Undo puts both cards and everything on them back', () => {
    const c = mergeLeads(keep, drop, rows, ctx);
    const back = revertChanges(applyChanges(before, c), c, before);
    expect(back.leads.find((l) => l.id === 'drop')!.archived_at).toBeNull();
    expect(back.leads.find((l) => l.id === 'keep')!.phone).toBeNull();
    expect(back.callbacks[0]).toMatchObject({ lead_id: 'drop' });
  });

  it('refuses to join a card with itself', () => {
    expect(() => mergeLeads(keep, keep, rows, ctx)).toThrow('same card');
  });
});
