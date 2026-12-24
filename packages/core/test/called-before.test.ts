import { describe, expect, it } from 'vitest';
import { applyChanges, emptyTables, filledRow, revertChanges, type Tables } from '../src/apply';
import { type Ctx, emptyChanges, noExisting, resolveCall } from '../src/booking';
import { callerLabels, calledBefore, clearNumber, forgetOldCalls, hasHistory, leadTypeFor, linkCalls, releaseNumber, rememberedNumbers } from '../src/called-before';
import { callsCsv } from '../src/export';
import { dayStats } from '../src/stats';
import { myWeek } from '../src/totals';
import { settingsOf } from '../src/settings';
import type { CallAttempt, Door, Lead } from '../src/schema';

let n = 0;
const now = new Date('2027-01-12T18:00:00.000Z');
const ctx = (at = now): Ctx => ({ ownerId: 'me', now: at, newId: () => `id-${++n}` });
const base = { owner_id: 'me', created_at: '2026-06-01T12:00:00.000Z', updated_at: '2026-06-01T12:00:00.000Z' };
const lead = (over: Partial<Lead> = {}) => filledRow('leads', { ...base, id: 'dana', name: 'Dana Whitfield', phone: '(251) 555-0163', ...over }) as unknown as Lead;
const call = (over: Partial<CallAttempt> = {}) => filledRow('call_attempts', { ...base, id: `c${++n}`, lead_id: null, at: '2027-01-05T17:00:00.000Z', outcome: 'no_answer', phone: '2515550188', name: 'Hank Mercer', ...over }) as unknown as CallAttempt;
const door = (over: Partial<Door> = {}) => filledRow('doors', { ...base, id: 'dr1', place_id: 'p1', unit: '412', address: '412 Laurel Ln', phone: '251.555.0177', name: 'Theo Marsh', status: 'not_home', ...over }) as unknown as Door;
const data = (over: Partial<Tables> = {}): Tables => ({ ...emptyTables(), ...over });

describe('a call to someone who never booked', () => {
  it('is remembered by its number, counts as a dial once, and makes no lead', () => {
    const draft = { name: 'Hank Mercer', phone: '251 555 0188' };
    const r = resolveCall({ draft }, { kind: 'outcome', outcome: 'no_answer' }, noExisting(), ctx());
    const t = applyChanges(data(), r.changes);
    expect(t.leads).toHaveLength(0);
    expect(t.call_attempts).toHaveLength(1);
    expect(dayStats(t.call_attempts, '2027-01-12').dials).toBe(1);
    expect(myWeek(t.call_attempts, [], '2027-01-12').dials).toBe(1);
    // Undo removes the entry.
    expect(revertChanges(t, r.changes, data()).call_attempts).toHaveLength(0);
  });
  it('still counts as a dial with no number typed, but cannot come up later', () => {
    const r = resolveCall({ draft: { name: 'Someone' } }, { kind: 'outcome', outcome: 'voicemail' }, noExisting(), ctx());
    expect(r.changes.insert.call_attempts[0]).toMatchObject({ phone: null, name: 'Someone' });
  });
  it('an AI app that is only booking and did not dial counts nothing', () => {
    const r = resolveCall({ draft: { name: 'Hank', phone: '2515550188' } }, { kind: 'outcome', outcome: 'no_answer' }, noExisting(), ctx(), { noCall: true });
    expect(r.changes.insert.call_attempts).toHaveLength(0);
  });
  it('a call to a saved person carries their number', () => {
    const r = resolveCall({ lead: lead() }, { kind: 'outcome', outcome: 'no_answer' }, noExisting(), ctx());
    expect(r.changes.insert.call_attempts[0]).toMatchObject({ lead_id: 'dana', phone: '2515550163', name: null });
  });
});

describe('who has this number', () => {
  it('matches any way it is typed', () => {
    const d = data({ call_attempts: [call()] });
    for (const typed of ['251-555-0188', '(251) 555 0188', '+1 251 555 0188', '12515550188', '2515550188', '555-0188'])
      expect(calledBefore(typed, d)?.people[0]).toMatchObject({ kind: 'caller', name: 'Hank Mercer' });
    expect(calledBefore('251-555-01', d)).toBeNull();
    expect(calledBefore('', d)).toBeNull();
    expect(calledBefore('251-555-0999', d)).toBeNull();
  });
  it('says each call and how it ended for someone never saved', () => {
    const d = data({ call_attempts: [call({ at: '2027-01-02T17:00:00.000Z' }), call({ at: '2027-01-08T17:00:00.000Z', outcome: 'not_interested', notes: 'After the holidays' })] });
    const c = calledBefore('2515550188', d)!;
    expect(c.calls).toBe(2);
    expect(c.last).toMatchObject({ outcome: 'not_interested', notes: 'After the holidays' });
    expect(c.people).toHaveLength(1);
    expect(hasHistory(c)).toBe(true);
    expect(leadTypeFor(c)).toBe('callback');
    expect(leadTypeFor(calledBefore('2515550999', d))).toBeNull();
  });
  it('brings up a lead or client with their calls and what to ask about, and marks in red before he calls', () => {
    const l = lead({ last_met_at: '2026-12-01T20:00:00.000Z', do_not_call: 1 });
    const d = data({ leads: [l], call_attempts: [call({ lead_id: 'dana', name: null, phone: '2515550163' })], facts: [{ ...base, id: 'f1', lead_id: 'dana', kind: 'pet', text: 'Lab named Pepper', source: 'typed', callreview_call_id: null, call_at_s: null, undone_at: null }] });
    const c = calledBefore('251-555-0163', d)!;
    expect(c.people[0]).toMatchObject({ kind: 'lead', client: true, doNotCall: true, ask: ['Lab named Pepper'] });
    expect(c.stop).toBe('call');
    expect(c.stopWho).toBe('Dana Whitfield');
    expect(calledBefore('251-555-0163', data({ leads: [lead({ do_not_contact: 1, do_not_call: 1 })] }))?.stop).toBe('contact');
  });
  it('brings up someone at a door he knocked, and everyone who shares the number', () => {
    const d = data({ doors: [door()], leads: [lead({ phone: '251-555-0177' })], call_attempts: [call({ phone: '2515550177', name: 'Hank Mercer' })] });
    const c = calledBefore('(251) 555-0177', d)!;
    expect(c.people.map((p) => p.kind).sort()).toEqual(['caller', 'door', 'lead']);
    expect(c.shared).toBe(true);
    // A door that belongs to a lead already shown is not shown twice.
    expect(calledBefore('2515550177', data({ doors: [door({ lead_id: 'dana' })], leads: [lead({ phone: '251-555-0177' })] }))!.people).toHaveLength(1);
    // A door taken off the list does not come up.
    expect(calledBefore('2515550177', data({ doors: [door({ removed_at: '2027-01-01T00:00:00.000Z' })] }))).toBeNull();
  });
  it('says a number was marked wrong, until a later call goes through', () => {
    const wrong = call({ outcome: 'wrong_number', at: '2027-01-06T17:00:00.000Z' });
    expect(calledBefore('2515550188', data({ call_attempts: [wrong] }))!.wrongNumber).toBe(true);
    expect(calledBefore('2515550188', data({ call_attempts: [wrong, call({ at: '2027-01-09T17:00:00.000Z', outcome: 'booked' })] }))!.wrongNumber).toBe(false);
  });
  it('"someone else has this number now" keeps the old history and starts fresh', () => {
    const old = [call({ at: '2027-01-02T17:00:00.000Z' })];
    const rows = releaseNumber([], '251-555-0188', ctx());
    const d = { ...data({ call_attempts: old }), settings: rows };
    expect(settingsOf(rows).history.released['2515550188']).toBe(now.toISOString());
    const c = calledBefore('2515550188', d);
    expect(hasHistory(c)).toBe(false);
    expect(c?.earlier).toBe(1);
    // A call after that is the new person's.
    const after = calledBefore('2515550188', { ...d, call_attempts: [...old, call({ at: '2027-01-12T19:00:00.000Z', name: 'New Owner' })] })!;
    expect(after.people).toHaveLength(1);
    expect(after.people[0]).toMatchObject({ name: 'New Owner' });
    // The old calls are still in the table, with the old person.
    expect(old).toHaveLength(1);
  });
  it('stays fast with tens of thousands of calls', () => {
    const rows: CallAttempt[] = Array.from({ length: 40_000 }, (_, i) => call({ id: `x${i}`, phone: `251555${String(1000 + (i % 9000)).padStart(4, '0')}`, at: `2026-0${1 + (i % 9)}-10T17:00:00.000Z` }));
    const d = data({ call_attempts: rows });
    calledBefore('2515551234', d);
    const t = performance.now();
    for (let i = 0; i < 200; i++) calledBefore(`251555${1000 + i}`, d);
    expect(performance.now() - t).toBeLessThan(200);
  });
});

describe('booking someone after calls', () => {
  it('moves the earlier calls to the new lead, only the ones under their name or no name', () => {
    const rows = [call({ name: 'Hank Mercer' }), call({ name: null }), call({ name: 'Somebody Else' })];
    const patches = linkCalls(rows, '251-555-0188', { id: 'hank', name: 'Hank Mercer' }, null, ctx());
    expect(patches).toHaveLength(2);
    expect(patches.every((p) => p.patch.lead_id === 'hank')).toBe(true);
  });
  it('resolveCall does it when a new person books, and Undo puts them back', () => {
    const rows = [call({ at: '2027-01-05T17:00:00.000Z' })];
    const r = resolveCall({ draft: { name: 'Hank Mercer', phone: '2515550188' } }, { kind: 'callback', dueDate: '2027-01-14' }, { ...noExisting(), calls: rows }, ctx());
    const before = data({ call_attempts: rows });
    const after = applyChanges(before, r.changes);
    expect(after.call_attempts.find((c) => c.id === rows[0]!.id)!.lead_id).toBe(r.leadId);
    expect(after.leads).toHaveLength(1);
    expect(revertChanges(after, r.changes, before).call_attempts.find((c) => c.id === rows[0]!.id)!.lead_id).toBeNull();
  });
  it('leaves calls from before "someone else has this number now" behind', () => {
    const rows = [call({ at: '2027-01-02T17:00:00.000Z' })];
    expect(linkCalls(rows, '2515550188', { id: 'x', name: 'New' }, '2027-01-10T00:00:00.000Z', ctx())).toHaveLength(0);
  });
});

describe('forgetting', () => {
  it('after the time he chose, a call to someone never saved loses its number, name and note but still counts', () => {
    const old = call({ at: '2025-12-01T17:00:00.000Z', notes: 'x' });
    const recent = call({ at: '2026-12-01T17:00:00.000Z' });
    const saved = call({ at: '2024-01-01T17:00:00.000Z', lead_id: 'dana' });
    const patches = forgetOldCalls([old, recent, saved], 12, ctx());
    expect(patches.map((p) => p.id)).toEqual([old.id]);
    const changes = emptyChanges();
    changes.update.call_attempts.push(...patches);
    const after = applyChanges(data({ call_attempts: [old, recent, saved] }), changes);
    expect(after.call_attempts.find((c) => c.id === old.id)).toMatchObject({ phone: null, name: null, notes: null });
    expect(after.call_attempts).toHaveLength(3);
    expect(forgetOldCalls([old], 0, ctx())).toEqual([]);
  });
  it('clearing one number leaves saved people and other numbers alone', () => {
    const a = call();
    const b = call({ phone: '2515550199' });
    const c = call({ lead_id: 'dana' });
    expect(clearNumber([a, b, c], '(251) 555-0188', ctx()).map((p) => p.id)).toEqual([a.id]);
    expect(rememberedNumbers([a, b, c]).map((r) => r.number).sort()).toEqual(['2515550188', '2515550199']);
  });
});

describe('who is calling: the one list for the iPhone', () => {
  it('names callers from leads, clients and the history, by number, with a short word and nothing private', () => {
    const d = data({
      leads: [lead({ last_met_at: '2026-12-01T20:00:00.000Z', notes: 'has a heart condition', address: '1 Secret St' }), lead({ id: 'sean', name: 'Sean Bryant', phone: '251-555-0150', do_not_call: 1 })],
      call_attempts: [call(), call({ phone: '2515550163', lead_id: 'dana', name: null })],
      doors: [door()],
    });
    const list = callerLabels(d);
    expect(list).toEqual([
      { number: '12515550150', label: 'Sean Bryant · Do not call' },
      { number: '12515550163', label: 'Dana Whitfield · Client' },
      { number: '12515550177', label: 'Theo Marsh · Door' },
      { number: '12515550188', label: 'Hank Mercer · Called before' },
    ]);
    expect(JSON.stringify(list)).not.toMatch(/heart|Secret/);
    expect(callerLabels(d, { names: false }).every((x) => x.label === 'Fieldbook contact')).toBe(true);
  });
  it('does not name a number after someone else once he said it changed hands', () => {
    const rows = releaseNumber([], '2515550188', ctx());
    expect(callerLabels({ ...data({ call_attempts: [call({ at: '2027-01-02T17:00:00.000Z' })] }), settings: rows })).toEqual([]);
  });
});

describe('the export', () => {
  it('lists every call, with people who never booked', () => {
    const csv = callsCsv([call({ notes: '=bad' }), call({ lead_id: 'dana', phone: null, name: null })], [lead()]);
    expect(csv).toContain('Hank Mercer');
    expect(csv).toContain("'=bad");
    expect(csv).toContain('Dana Whitfield');
  });
});
