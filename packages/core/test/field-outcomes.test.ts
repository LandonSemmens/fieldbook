import { describe, expect, it } from 'vitest';
import { applyChanges, emptyTables, filledRow, revertChanges, type Tables } from '../src/apply';
import { type Ctx, noExisting, recordVisit } from '../src/booking';
import { isClient } from '../src/forms';
import { editSale } from '../src/sales';
import type { Appointment, Lead } from '../src/schema';
import { dayTotals } from '../src/totals';

const NOW = new Date('2027-01-14T16:50:00');
let n = 0;
const ctx: Ctx = { ownerId: 'me', now: NOW, newId: () => `new-${++n}` };
const row = { owner_id: 'me', created_at: '', updated_at: '' };
const lead = filledRow('leads', { id: 'l', ...row, name: 'Dana Test', address: '10 Oak St', last_met_at: '2026-03-01T15:00:00Z' }) as unknown as Lead;
const appointment = filledRow('appointments', { id: 'a', ...row, lead_id: 'l', day: '2027-01-14', slot: '16:00', seat: 1, exact_time: '16:00', length_min: 45, status: 'booked' }) as unknown as Appointment;
const before: Tables = { ...emptyTables(), leads: [lead], appointments: [appointment] };

describe('Closed', () => {
  const closing = recordVisit({ lead, appointment, outcome: 'closed' }, noExisting(), ctx);
  const closed = applyChanges(before, closing);
  it('makes them a client at once, before any count is tapped', () => {
    expect(isClient('l', closed.sales)).toBe(true);
    expect(closed.sales[0]).toMatchObject({ kind: 'new', adp: 0, bb: null, paper: 0, message: null });
    expect(closed.leads[0]!.last_met_at).toBe(NOW.toISOString());
  });
  it('keeps each count, Paper and his wording as he goes, and the totals follow', () => {
    let t = closed;
    for (const edit of [{ adp: 1 }, { refs: 5, paper: true }, { bb: 13.15 }, { message: ' 1 adp\n13.15 bb ' }]) t = applyChanges(t, editSale(t.sales[0]!, edit, ctx));
    expect(t.sales[0]).toMatchObject({ adp: 1, refs: 5, paper: 1, bb: 13.15, message: '1 adp\n13.15 bb' });
    expect(dayTotals(t.sales, t.visits, '2027-01-14')).toMatchObject({ met: 1, closed: 1, adp: 1, refs: 5, bb: 13.15 });
    // Undo of Closed takes the counts he tapped since with it.
    expect(revertChanges(t, closing, before)).toMatchObject({ sales: [], visits: [], appointments: [{ status: 'booked' }], leads: [{ last_met_at: lead.last_met_at }] });
  });
  it('turns down a count that isn’t one, and anything about health', () => {
    expect(() => editSale({ id: 's' }, { adp: 1.5 }, ctx)).toThrow('whole number');
    expect(() => editSale({ id: 's' }, { bb: -1 }, ctx)).toThrow('0 or more');
    expect(() => editSale({ id: 's' }, { message: 'she has diabetes' }, ctx)).toThrow('Health');
  });
});

it('a button he added himself keeps its own name', () => {
  const met = applyChanges(before, recordVisit({ lead, appointment, outcome: 'thinking', label: 'Left a card' }, noExisting(), ctx));
  expect(met.visits[0]).toMatchObject({ outcome: 'thinking', label: 'Left a card', met: 1 });
  const missed = applyChanges(before, recordVisit({ lead, appointment, outcome: 'no_show', label: 'Gate locked' }, noExisting(), ctx));
  expect(missed.visits[0]).toMatchObject({ label: 'Gate locked', met: 0 });
  expect(missed.leads[0]!.last_met_at).toBe(lead.last_met_at);
  expect(missed.appointments[0]!.status).toBe('no_show');
});
