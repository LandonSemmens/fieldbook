import { applyChanges } from '@fieldbook/core/apply';
import { saveAgreed } from '@fieldbook/core/agreed';
import type { CallReview } from '@fieldbook/core/schema';
import { describe, expect, it } from 'vitest';
import { existingOf } from '../src/calls/useLine';
import { type AppData, makeCtx } from '../src/data';
import { newestOffer, offerFor } from '../src/review/AgreedOffer';

const now = new Date('2026-12-24T15:00:00');
const lead = { id: 'a', name: 'Dana Whitfield', phone: '251-555-0110', address: '4210 Magnolia Ct', sponsor_text: null, sponsor_lead_id: null, archived_at: null, do_not_call: 0, do_not_contact: 0, possible: 0, spot_it: null, notes: null, lead_type: 'referral' };
const row = (lines: [string, string][], more: Partial<CallReview> = {}) =>
  ({ id: 'r1', callreview_call_id: 'c1', status: 'ready', lead_id: 'a', started_at: '2026-12-24T14:30:00', seconds: 300, transcript: JSON.stringify(lines.map(([who, text], i) => ({ t: i * 5, who, text }))), ...more }) as CallReview;
const YES = row([['them', 'Call me Tuesday at five.'], ['you', 'Will do.']]);
const data = (more: Partial<AppData> = {}) =>
  ({ ownerId: 'o', leads: [lead], callbacks: [], appointments: [], call_attempts: [], call_reviews: [YES], route_days: [], route_stops: [], settings: [], visits: [], sales: [], facts: [], doors: [], places: [], scripts: [], script_steps: [], profiles: [], ...more }) as unknown as AppData;

describe('the offer after a call', () => {
  it('saves in one go, counts the call once, and is gone after', () => {
    const d = data();
    const o = newestOffer(d, now, [])!;
    expect(o.what).toMatchObject({ kind: 'callback', day: '2026-12-29', time: '17:00' });
    expect(o.logged).toBe(false);
    const save = (logged: boolean) => saveAgreed({ ...o.what, note: 'n' }, o.lead, d.leads, existingOf(d), makeCtx(d, now), { logged }).changes;
    expect(save(false).insert.call_attempts).toHaveLength(1);
    expect(save(true).insert.call_attempts).toHaveLength(0);
    expect(save(true).insert.callbacks[0]).toMatchObject({ due_date: '2026-12-29', due_time: '17:00', note: 'n' });
    expect(newestOffer(applyChanges(d, save(true)), now, [])).toBe(null);
  });
  it('books a visit in an open seat', () => {
    const d = data({ call_reviews: [row([['you', 'Would five thirty or seven on Tuesday work for you?'], ['them', 'Five thirty.']])] });
    const o = newestOffer(d, now, [])!;
    const { changes } = saveAgreed({ ...o.what, note: '' }, o.lead, d.leads, existingOf(d), makeCtx(d, now));
    expect(changes.insert.appointments[0]).toMatchObject({ day: '2026-12-29', slot: '17:00', exact_time: '17:30' });
  });
  it('stays quiet when he already set something, said no, or it would break a rule', () => {
    expect(newestOffer(data({ callbacks: [{ id: 'k', lead_id: 'a', status: 'open', updated_at: '2026-12-24T14:40:00' }] as never }), now, [])).toBe(null);
    expect(newestOffer(data({ appointments: [{ id: 'p', lead_id: 'a', created_at: '2026-12-24T14:40:00' }] as never }), now, [])).toBe(null);
    expect(newestOffer(data({ callbacks: [{ id: 'k', lead_id: 'a', status: 'open', updated_at: '2026-12-20T09:00:00' }] as never }), now, [])).not.toBe(null);
    expect(newestOffer(data(), now, ['r1'])).toBe(null);
    expect(newestOffer(data({ leads: [{ ...lead, do_not_call: 1 }] as never }), now, [])).toBe(null);
    expect(offerFor(YES, data(), new Date('2027-01-03T09:00:00'))).toBe(null);
    expect(offerFor({ ...YES, lead_id: null }, data(), now)).toBe(null);
  });
});
