/** Leads search, sort and who sent whom; the person page's marks; Knock's week and try-again numbers on the seed. */
import { applyChanges } from '@fieldbook/core/apply';
import { setOffList } from '@fieldbook/core/person-edit';
import { buildSeed } from '@fieldbook/core/seed';
import { knockWeek, tryAgainList } from '@fieldbook/core/knock';
import { describe, expect, it } from 'vitest';
import { type AppData, leadsView, makeCtx, peopleView } from '../src/data';
import { personPage } from '../src/person';
import { cardMatches } from '../src/knocking/LeadsPieces';

const TODAY = '2027-01-11';
const now = new Date(`${TODAY}T14:30:00`);
const base = buildSeed(TODAY);

describe('finding people', () => {
  const view = leadsView(base, now);
  it('offers a call only to people he may call', () => {
    const rows = Object.values(peopleView(base, now)).flat();
    expect(rows).toHaveLength(view.all.length);
    for (const r of rows) if (r.doNotCall || r.lead.do_not_contact || !r.phone) expect(r.callable, r.name).toBe(false);
    expect(rows.some((r) => r.callable)).toBe(true);
  });
  it('searches the 1-year cards too', () => {
    const card = view.due[0] ?? view.soon[0];
    if (!card) return;
    expect(cardMatches(card, card.name.split(' ')[0]!)).toBe(true);
    expect(cardMatches(card, 'zzzz nobody')).toBe(false);
  });
});

describe('taking someone off the list', () => {
  it('moves them to Off your list, and Bring back moves them home', () => {
    const lead = base.leads.find((l) => !l.archived_at)!;
    const existing = { appointments: base.appointments, callbacks: base.callbacks, routeDays: base.route_days, routeStops: base.route_stops };
    const off = applyChanges(base as never, setOffList(lead, true, existing, makeCtx(base, now)) as never) as unknown as AppData;
    const v = leadsView(off, now);
    expect(v.all.some((r) => r.id === lead.id)).toBe(false);
    expect(v.hidden.some((r) => r.id === lead.id)).toBe(true);
    expect(personPage(off, lead.id, now)?.chips.some((c) => c.text === 'Off your list')).toBe(true);
  });
});

describe('knocking numbers', () => {
  it('week totals come from the knock log and never exceed doors on the seed', () => {
    const w = knockWeek(base.doors, TODAY);
    expect(w.total.doors).toBeGreaterThanOrEqual(0);
    expect(w.total.booked).toBeLessThanOrEqual(w.total.doors);
  });
  it('try again lists only doors that still want a knock', () => {
    for (const t of tryAgainList(base)) if (t.how === 'knock') expect(base.doors.find((d) => d.id === t.id)?.removed_at ?? null).toBeNull();
  });
});
