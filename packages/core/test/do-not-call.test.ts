import { describe, expect, it } from 'vitest';
import { type Ctx, noExisting, resolveCall } from '../src/booking';
import type { Callback, Lead } from '../src/schema';
import { meaningOf, tidyRow } from '../src/sheet/clean';
import type { CellKey } from '../src/sheet/reading';
import { confirmSheet, type SheetData } from '../src/sheet/review';
import { startVirtualNow } from '../src/virtual';
import { readRow } from './sheet/helpers';

// "DNC" on his day sheet means do not call. The visit on the sheet still stands.
const THU = '2027-01-14';
const ctx = (): Ctx => {
  let n = 0;
  return { ownerId: 'me', now: new Date(2027, 0, 11, 18, 0), newId: () => `id-${++n}` };
};
const row = (cells: Partial<Record<CellKey, string>>) =>
  tidyRow(readRow('5pm-6pm', { name: 'Jamal Price', address: '4415 Oakleigh Dr', phone: '251-555-0119', ...cells }), THU);
const add = (cells: Partial<Record<CellKey, string>>, data: SheetData = { leads: [], appointments: [], callbacks: [] }, choice?: 'merge') =>
  confirmSheet({ docId: 'doc', reader: 'claude', day: THU, rows: [{ ...row(cells), id: 'r1', ...(choice ? { choice } : {}) }] }, data, ctx()).changes;

describe('DNC on the sheet', () => {
  it('is understood in any box, and the box keeps its own words', () => {
    for (const cells of [{ notes: 'DNC' }, { sponsor: 'dnc' }, { name: 'Jamal Price DNC' }, { phone: '251-555-0119 DNC' }, { address: '4415 Oakleigh Dr D.N.C.' }, { notes: 'do not call' }, { notes: "don't call back" }]) {
      const r = row(cells);
      expect(r.fields).toMatchObject({ name: 'Jamal Price', address: '4415 Oakleigh Dr', phone: '251-555-0119', notes: 'Do not call' });
      expect(r.check).toEqual({});
      expect(meaningOf(r.fields, THU)).toMatchObject({ doNotCall: true, notes: null, callback: null });
    }
  });
  it('"don\'t call before 5" is only a note', () => {
    const r = row({ notes: "don't call before 5" });
    expect(meaningOf(r.fields, THU)).toMatchObject({ doNotCall: false, notes: "Don't call before 5" });
  });
  it('keeps the visit and marks the person', () => {
    const c = add({ notes: 'DNC' });
    expect(c.insert.leads[0]).toMatchObject({ do_not_call: 1, do_not_contact: 0, phone: '251-555-0119' });
    expect(c.insert.appointments).toHaveLength(1);
  });
  it('asks about a callback on the same row, and adds none', () => {
    const cells = { name: 'CB Monday Jamal Price', notes: 'DNC' };
    expect(row(cells).check.notes).toContain('Do not call');
    expect(add(cells).insert.callbacks).toHaveLength(0);
  });
  it('marks someone he already has, and drops their callback', () => {
    const lead = { id: 'l1', name: 'Jamal Price', phone: '251-555-0119', address: '4415 Oakleigh Dr', sponsor_lead_id: null, archived_at: null, do_not_contact: 0, do_not_call: 0 } as unknown as Lead;
    const callback = { id: 'c1', lead_id: 'l1', status: 'open' } as Callback;
    const c = add({ notes: 'DNC' }, { leads: [lead], appointments: [], callbacks: [callback] }, 'merge');
    expect(c.update.leads[0]!.patch).toMatchObject({ do_not_call: 1 });
    expect(c.update.callbacks).toHaveLength(1);
  });
});

describe('someone marked Do not call', () => {
  const lead = { id: 'l1', name: 'Jamal Price', address: '4415 Oakleigh Dr', do_not_call: 1, do_not_contact: 0 };
  it('gets no callback and no phone presentation, but can be visited', () => {
    expect(() => resolveCall({ lead }, { kind: 'callback', dueDate: '2027-01-18' }, noExisting(), ctx())).toThrow('Do not call');
    expect(() => resolveCall({ lead }, { kind: 'book', as: 'virtual', day: THU, slot: '17:00', seat: 1 }, noExisting(), ctx())).toThrow('Do not call');
    expect(() => startVirtualNow(lead, ctx())).toThrow('Do not call');
    expect(resolveCall({ lead }, { kind: 'book', day: THU, slot: '17:00', seat: 1 }, noExisting(), ctx()).saved).toBe(true);
  });
});
