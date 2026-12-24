/** Leads search, sort and who sent whom; the person page's marks; Knock's week and try-again numbers on the seed. */
import { applyChanges } from '@fieldbook/core/apply';
import { setOffList } from '@fieldbook/core/person-edit';
import { buildSeed } from '@fieldbook/core/seed';
import { knockWeek, tryAgainList } from '@fieldbook/core/knock';
import { describe, expect, it } from 'vitest';
import { type AppData, leadsView, makeCtx } from '../src/data';
import { personPage } from '../src/person';
import { cardMatches, filterLeads } from '../src/knocking/LeadsPieces';

const TODAY = '2027-01-11';
const now = new Date(`${TODAY}T14:30:00`);
const base = buildSeed(TODAY);

describe('finding people', () => {
  const view = leadsView(base, now);
  it('finds by name, street, phone and who sent them', () => {
    const first = view.all[0]!;
    expect(filterLeads(view.all, first.name.split(' ')[0]!, false, 'name').map((r) => r.id)).toContain(first.id);
    expect(filterLeads(view.all, 'zzzz nobody', false, 'name')).toHaveLength(0);
    const withSender = view.all.find((r) => r.sentBy);
    if (withSender) expect(filterLeads(view.all, withSender.sentBy!.split(' ')[0]!, false, 'name').map((r) => r.id)).toContain(withSender.id);
  });
  it('clients only, and A to Z', () => {
    const clients = filterLeads(view.all, '', true, 'name');
    expect(clients.every((r) => r.client)).toBe(true);
    const names = filterLeads(view.all, '', false, 'name').map((r) => r.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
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
