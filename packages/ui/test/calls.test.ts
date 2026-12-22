import { resolveCall } from '@fieldbook/core/booking';
import { buildSeed } from '@fieldbook/core/seed';
import { describe, expect, it } from 'vitest';
import { applyChanges, revertChanges } from '@fieldbook/core/apply';
import { type AppData, callsView, makeCtx } from '../src/data';
import { existingOf } from '../src/calls/useCallDesk';

const TODAY = '2027-01-11';
const now = new Date(`${TODAY}T14:30:00`);
const seed = (): AppData => buildSeed(TODAY);

describe('the Calls list from records', () => {
  it('has due, later and after-this-week callbacks, and never lists someone marked Do not call', () => {
    const data = seed();
    const dnc = data.leads.find((l) => l.do_not_call);
    expect(dnc).toBeTruthy();
    const view = callsView(data, now);
    const names = [...view.due, ...view.later, ...view.beyond].map((r) => r.name);
    expect(names).not.toContain(dnc!.name);
  });

  it('a callback made Do not call disappears from the list', () => {
    const data = seed();
    const cb = data.callbacks.find((c) => c.status === 'open')!;
    const lead = data.leads.find((l) => l.id === cb.lead_id)!;
    const before = callsView(data, now);
    expect([...before.due, ...before.later, ...before.beyond].some((r) => r.id === cb.id)).toBe(true);
    const gone = applyChanges(data, { ...emptyOf(), update: { ...emptyOf().update, leads: [{ id: lead.id, patch: { do_not_call: 1 } }] } });
    const after = callsView(gone, now);
    expect([...after.due, ...after.later, ...after.beyond].some((r) => r.id === cb.id)).toBe(false);
  });
});

function emptyOf() {
  return resolveCall({ draft: { name: 'Nobody', phone: '', address: '', sponsor: '' } }, { kind: 'outcome', outcome: 'no_answer' }, { appointments: [], callbacks: [], routeDays: [], routeStops: [] }, makeCtx(seed(), now)).changes;
}

describe('stats come from the call records', () => {
  it('a booked call adds a dial, a talk and a booking', () => {
    const data = seed();
    const s0 = callsView(data, now).stats.map((s) => Number(s.value));
    const day = data.boardDays[0]!;
    const r = resolveCall(
      { draft: { name: 'Test Person', phone: '251-555-0199', address: '12 Pine St', sponsor: 'Sam' } },
      { kind: 'book', day, slot: '12:00', seat: 2, exactTime: null, address: '12 Pine St' },
      existingOf(data),
      makeCtx(data, now),
    );
    const s1 = callsView(applyChanges(data, r.changes), now).stats.map((s) => Number(s.value));
    expect(s1).toEqual([s0[0]! + 1, s0[1]! + 1, s0[2]! + 1]);
  });

  it('no answer counts a dial but not a talk', () => {
    const data = seed();
    const s0 = callsView(data, now).stats.map((s) => Number(s.value));
    const r = resolveCall({ lead: data.leads[0]! }, { kind: 'outcome', outcome: 'no_answer' }, existingOf(data), makeCtx(data, now));
    const s1 = callsView(applyChanges(data, r.changes), now).stats.map((s) => Number(s.value));
    expect(s1[0]).toBe(s0[0]! + 1);
    expect(s1[1]).toBe(s0[1]);
    expect(s1[2]).toBe(s0[2]);
  });
});

describe('Undo', () => {
  it('takes a booking back out: the person, the seat and the dial are gone', () => {
    const data = seed();
    const r = resolveCall(
      { draft: { name: 'Test Person', phone: '251-555-0199', address: '12 Pine St', sponsor: '' } },
      { kind: 'book', day: data.boardDays[0]!, slot: '12:00', seat: 2 },
      existingOf(data),
      makeCtx(data, now),
    );
    const after = applyChanges(data, r.changes);
    expect(after.leads.length).toBe(data.leads.length + 1);
    const undone = revertChanges(after, r.changes, data);
    expect(undone.leads).toEqual(data.leads);
    expect(undone.appointments).toEqual(data.appointments);
    expect(undone.call_attempts).toEqual(data.call_attempts);
    expect(undone.callbacks).toEqual(data.callbacks);
  });

  it('puts a closed callback back the way it was when booking an existing lead', () => {
    const data = seed();
    const cb = data.callbacks.find((c) => c.status === 'open')!;
    const lead = data.leads.find((l) => l.id === cb.lead_id)!;
    const r = resolveCall({ lead }, { kind: 'book', day: data.boardDays[0]!, slot: '12:00', seat: 2 }, existingOf(data), makeCtx(data, now));
    const after = applyChanges(data, r.changes);
    expect(after.callbacks.find((c) => c.id === cb.id)!.status).not.toBe('open');
    const undone = revertChanges(after, r.changes, data);
    expect(undone.callbacks.find((c) => c.id === cb.id)).toEqual(cb);
    expect(undone.appointments).toEqual(data.appointments);
  });
});
