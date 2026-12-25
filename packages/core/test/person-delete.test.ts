import { describe, expect, it } from 'vitest';
import { bringBackPerson, deletePerson } from '../src/person-delete';
import { diffRows, stepsOf } from '../src/sync/rows';

const row = (id: string, more: object = {}) => ({ id, ...more });
const data = () => ({
  leads: [row('a', { name: 'Test Person', sponsor_lead_id: null, do_not_call: 0, do_not_contact: 0 }), row('b', { name: 'Dana', sponsor_lead_id: 'a', do_not_call: 0, do_not_contact: 0 }), row('c', { name: 'Omar', sponsor_lead_id: null, do_not_call: 1, do_not_contact: 0 })],
  call_attempts: [row('k1', { lead_id: 'a' }), row('k2', { lead_id: 'b' })],
  appointments: [row('p1', { lead_id: 'a', rescheduled_from: null }), row('p2', { lead_id: 'b', rescheduled_from: null })],
  callbacks: [row('q1', { lead_id: 'a', appointment_id: 'p1' })],
  visits: [], facts: [row('f1', { lead_id: 'a' })], sales: [],
  route_days: [row('d1', { heading_id: 'p1' })],
  route_stops: [row('s1', { lead_id: null, appointment_id: 'p1' }), row('s2', { lead_id: null, appointment_id: 'p2' })],
  doors: [row('o1', { lead_id: 'a' })],
  call_reviews: [row('r1', { lead_id: 'a' })],
});
const ids = (d: object) => Object.fromEntries(Object.entries(d).map(([t, rows]) => [t, (rows as { id: string }[]).map((r) => r.id).sort()]));

describe('deleting a person', () => {
  it('takes everything that is only theirs, and lets go of the rest', () => {
    const was = data();
    const { data: is } = deletePerson(was as never, 'a') as unknown as { data: ReturnType<typeof data> };
    expect(ids(is)).toEqual({ leads: ['b', 'c'], call_attempts: ['k2'], appointments: ['p2'], callbacks: [], visits: [], facts: [], sales: [], route_days: ['d1'], route_stops: ['s2'], doors: ['o1'], call_reviews: ['r1'] });
    expect(JSON.stringify(is)).not.toMatch(/"a"|"p1"/);
    expect(was).toEqual(data()); // the rows it was given are untouched
  });
  it('Undo brings all of it back, links too', () => {
    const { data: is, deleted } = deletePerson(data() as never, 'a');
    const back = bringBackPerson(is, deleted) as unknown as ReturnType<typeof data>;
    expect(ids(back)).toEqual(ids(data()));
    for (const t of Object.keys(data()) as (keyof ReturnType<typeof data>)[]) expect([...back[t]].sort((x, y) => x.id.localeCompare(y.id))).toEqual(data()[t]);
  });
  it('is sent to the account with links let go first and the person last', () => {
    const was = data();
    const steps = stepsOf(diffRows(was as never, deletePerson(was as never, 'a').data));
    expect(steps.at(-1)).toMatchObject({ op: 'remove', table: 'leads', id: 'a' });
    const firstRemove = steps.findIndex((s) => s.op === 'remove');
    expect(steps.slice(0, firstRemove).every((s) => s.op === 'patch')).toBe(true);
    expect(steps.slice(firstRemove).every((s) => s.op === 'remove')).toBe(true);
  });
  it('refuses someone marked Do not call, so the mark is never lost', () => {
    expect(() => deletePerson(data() as never, 'c')).toThrow(/Do not call/);
  });
});
