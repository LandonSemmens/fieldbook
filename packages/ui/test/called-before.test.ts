/** Called before on the screens: the card's data, the suggested script, and what a finished call writes. */
import { applyChanges } from '@fieldbook/core/apply';
import { calledBefore } from '@fieldbook/core/called-before';
import { resolveCall } from '@fieldbook/core/booking';
import { buildSeed } from '@fieldbook/core/seed';
import { dayStats } from '@fieldbook/core/stats';
import { describe, expect, it } from 'vitest';
import { existingOf } from '../src/calls/useCallDesk';
import { BLANK_DRAFT, personOf } from '../src/calls/person';
import { leadsView, makeCtx } from '../src/data';

const TODAY = '2027-01-11';
const now = new Date(`${TODAY}T14:30:00`);
const base = buildSeed(TODAY);

describe('the seed has someone called but never saved', () => {
  it('comes up by number, in any typing, and is not in Leads', () => {
    const c = calledBefore('(251) 555-0188', base)!;
    expect(c.people[0]).toMatchObject({ kind: 'caller', name: 'Hank Mercer' });
    expect(c.calls).toBe(2);
    expect(leadsView(base, now).all.some((r) => r.name === 'Hank Mercer')).toBe(false);
  });
  it('gets the Callback script suggested instead of Referral, and a stranger still gets Referral', () => {
    expect(personOf(base, null, { ...BLANK_DRAFT, phone: '251-555-0188' }).leadType).toBe('callback');
    expect(personOf(base, null, { ...BLANK_DRAFT, phone: '251-555-0999' }).leadType).toBe('referral');
  });
});

describe('ending a call on a new card', () => {
  it('counts as a dial and is remembered, and the card shows it at once', () => {
    const draft = { name: 'Rhea Cole', phone: '251-555-0166' };
    const dialsBefore = dayStats(base.call_attempts, TODAY).dials;
    const r = resolveCall({ draft }, { kind: 'outcome', outcome: 'voicemail' }, existingOf(base), makeCtx(base, now));
    const after = applyChanges(base, r.changes);
    expect(dayStats(after.call_attempts, TODAY).dials).toBe(dialsBefore + 1);
    expect(after.leads).toHaveLength(base.leads.length);
    expect(calledBefore('2515550166', after)?.people[0]).toMatchObject({ kind: 'caller', name: 'Rhea Cole' });
  });
  it('booking later gives the new person their earlier calls', () => {
    const first = resolveCall({ draft: { name: 'Hank Mercer', phone: '251-555-0188' } }, { kind: 'callback', dueDate: '2027-01-14' }, existingOf(base), makeCtx(base, now));
    const after = applyChanges(base, first.changes);
    const c = calledBefore('2515550188', after)!;
    expect(c.people).toHaveLength(1);
    expect(c.people[0]).toMatchObject({ kind: 'lead', name: 'Hank Mercer' });
    expect(c.calls).toBe(3);
  });
});
