/** Which texts he gets to send, what they say, and what happens to each one. */
import { describe, expect, it } from 'vitest';
import { applyChanges, emptyTables, type Tables } from '../src/apply';
import type { ChangeSet, Ctx } from '../src/booking';
import { fillText } from '../src/confirm';
import type { Appointment, Lead, Sale } from '../src/schema';
import { buildSeed } from '../src/seed';
import { DEFAULT_SETTINGS, resolveSettings } from '../src/settings';
import { approveTexts, openedText, pickStyle, takeOff, textId, textsFor, textsForPerson, textsPlan, textsReady, textState, unapproveTexts, waiting } from '../src/texts';

const TODAY = '2026-12-22';
const seed = buildSeed(TODAY);
const S = DEFAULT_SETTINGS.confirm;
const now = new Date(`${TODAY}T09:00:00`);
const ctx = (at = now): Ctx => ({ ownerId: 'me', now: at, newId: () => crypto.randomUUID() });
const lead = (id: string, more: Partial<Lead> = {}): Lead => ({ ...seed.leads[0]!, id, name: `Pat ${id}`, phone: '251-555-0110', address: '9 Elm St', do_not_call: 0, do_not_contact: 0, archived_at: null, ...more });
const appt = (id: string, lead_id: string, more: Partial<Appointment> = {}): Appointment => ({ ...seed.appointments[0]!, id, lead_id, day: '2026-12-23', slot: '17:00', seat: 1, exact_time: '17:30', kind: 'visit', status: 'booked', address: null, ...more });
const sale = (id: string, lead_id: string, more: Partial<Sale> = {}): Sale => ({ ...seed.sales[0]!, id, lead_id, at: new Date(`${TODAY}T14:00:00`).toISOString(), kind: 'new', virtual: 0, draft_on: null, ...more });
const data = (more: Partial<Tables>): Tables => ({ ...emptyTables(), ...more });
const on = (d: Tables, day = TODAY, at = now, s = S) => textsFor(day, d, s, 'Nia Brooks', 'me', at);

describe('which texts', () => {
  it('the evening before: one per person, in time order, and none for do not call, do not contact or no number', () => {
    const d = data({
      leads: [lead('a'), lead('b', { do_not_call: 1 }), lead('c', { do_not_contact: 1 }), lead('d', { phone: null }), lead('e'), lead('f', { archived_at: 'x' })],
      appointments: [appt('1', 'a'), appt('2', 'b'), appt('3', 'c'), appt('4', 'd'), appt('5', 'e', { exact_time: '15:00' }), appt('6', 'a', { exact_time: '20:00' }), appt('7', 'a', { day: '2026-12-24' }), appt('8', 'e', { status: 'cancelled', exact_time: '12:00' }), appt('9', 'f')],
    });
    const { evening, morning } = on(d);
    expect(evening.ready.map((t) => t.aboutId)).toEqual(['5', '1']);
    expect(evening.ready[1]!.body).toBe('Hi Pat, it’s Nia. A reminder about our visit tomorrow at 5:30 pm at 9 Elm St. Text me back YES if that still works for you.');
    expect(evening.ready[1]!.link).toBe(`sms:2515550110?&body=${encodeURIComponent(evening.ready[1]!.body)}`);
    expect(evening.skipped.map((s) => s.why)).toEqual(['Do not call', 'Do not contact', 'No phone number']);
    expect(morning.ready).toEqual([]);
  });

  it('the morning of, until the visit starts', () => {
    const d = data({ leads: [lead('a'), lead('b')], appointments: [appt('1', 'a', { day: TODAY, exact_time: '17:30' }), appt('2', 'b', { day: TODAY, exact_time: '08:30', slot: '08:00' })] });
    expect(on(d).morning.ready.map((t) => [t.aboutId, t.style, t.when])).toEqual([['1', 'remind', 'Today, 5:30 pm']]);
    expect(on(d).morning.ready[0]!.body).toMatch(/visit today at 5:30 pm at 9 Elm St\. See you then!$/);
  });

  it('by phone it says call, with no address', () => {
    const d = data({ leads: [lead('a')], appointments: [appt('1', 'a', { kind: 'virtual' })] });
    expect(on(d).evening.ready[0]!.body).toBe('Hi Pat, it’s Nia. A reminder about our call tomorrow at 5:30 pm. Text me back YES if that still works for you.');
  });

  it('a thank you for everyone closed that day, once each', () => {
    const d = data({ leads: [lead('a'), lead('b'), lead('c')], sales: [sale('s1', 'a'), sale('s2', 'a'), sale('s3', 'b', { virtual: 1 }), sale('s4', 'c', { kind: 'cod' }), sale('s5', 'c', { at: new Date('2026-12-21T14:00:00').toISOString() })] });
    const thanks = on(d).evening.ready;
    expect(thanks.map((t) => [t.kind, t.aboutId])).toEqual([['thanks', 's1'], ['thanks', 's3']]);
    expect(thanks[0]!.body).toMatch(/Thank you for having me over today/);
    expect(thanks[1]!.body).toMatch(/Thank you for talking with me today/);
  });

  it('first draft: a few days before, and on the day. None without a date', () => {
    const d = data({ leads: [lead('a'), lead('b')], sales: [sale('s1', 'a', { draft_on: '2026-12-30' }), sale('s2', 'b')] });
    expect(on(d, '2026-12-27').morning.ready.map((t) => [t.kind, t.body])).toEqual([['draft_soon', 'Hi Pat, it’s Nia. A quick heads up that your first payment comes out Wed, Dec 30.']]);
    expect(on(d, '2026-12-30').morning.ready.map((t) => t.kind)).toEqual(['draft_day']);
    expect(on(d, '2026-12-28').morning.ready).toEqual([]);
    // Closed them today with a draft in two days: he just told them, so only the day itself.
    const close = data({ leads: [lead('a')], sales: [sale('s1', 'a', { draft_on: '2026-12-24' })] });
    expect(on(close, '2026-12-21').morning.ready).toEqual([]);
    expect(on(close, '2026-12-24').morning.ready).toHaveLength(1);
  });

  it('each kind can be turned off, and all off is not a count of zero', () => {
    const d = data({ leads: [lead('a'), lead('b')], appointments: [appt('1', 'a')], sales: [sale('s1', 'b')] });
    const evening = new Date(`${TODAY}T18:00:00`);
    expect(textsReady(d, S, 'Nia', 'me', evening)).toBe(2);
    expect(textsReady(d, { ...S, thanks: false }, 'Nia', 'me', evening)).toBe(1);
    expect(textsReady(d, S, 'Nia', 'me', now)).toBe(0); // tomorrow's wait until the evening
    expect(textsReady(d, { ...S, on: false, dayOf: false, thanks: false, draft: false }, 'Nia', 'me', evening)).toBeNull();
  });
});

describe('what he does with one', () => {
  const base = data({ leads: [lead('a'), lead('b')], appointments: [appt('1', 'a'), appt('2', 'b', { exact_time: '18:00' })] });
  const after = (d: Tables, c: ChangeSet) => applyChanges(d, c);
  const first = (d: Tables) => on(d).evening.ready[0]!;

  it('changing the kind changes the words, for that person only', () => {
    const d = after(base, pickStyle(first(base), 'reschedule', ctx()));
    expect(first(d).body).toMatch(/text me back and we’ll find a better one\.$/);
    expect(on(d).evening.ready[1]!.style).toBe('confirm');
    expect(d.texts).toHaveLength(1);
  });

  it('approve all keeps the exact words, the number and when it is too late. Taken off stays off', () => {
    let d = after(base, takeOff(first(base), true, ctx()));
    d = after(d, approveTexts(on(d).evening.ready, ctx()));
    expect(on(d).evening.ready.map((t) => t.state)).toEqual(['off', 'approved']);
    const row = d.texts.find((t) => t.approved_at)!;
    expect(row).toMatchObject({ body: on(d).evening.ready[1]!.body, phone: '251-555-0110', expires_at: new Date('2026-12-23T18:00:00').toISOString(), stamp: '2026-12-23|17:00|18:00' });
    expect(waiting(on(d).evening)).toEqual([]);
    d = after(d, unapproveTexts(on(d).evening.ready, ctx()));
    expect(d.texts.some((t) => t.approved_at || t.body)).toBe(false);
  });

  it('changing the kind of an approved one takes the approval back', () => {
    let d = after(base, approveTexts(on(base).evening.ready, ctx()));
    d = after(d, pickStyle(first(d), 'remind', ctx()));
    expect(first(d)).toMatchObject({ state: 'ready', style: 'remind' });
  });

  it('a moved visit makes a new text, and the old one’s approval doesn’t follow it', () => {
    const d = after(base, approveTexts(on(base).evening.ready, ctx()));
    const moved = { ...d, appointments: [appt('1', 'a', { exact_time: '19:00' })] };
    expect(first(moved)).toMatchObject({ state: 'ready', when: 'Tomorrow, 7 pm' });
  });

  it('once his phone has it, nothing here changes it', () => {
    const d = after(base, approveTexts(on(base).evening.ready, ctx()));
    const handed = { ...d, texts: d.texts.map((t) => ({ ...t, handed_at: now.toISOString() })) };
    expect(first(handed).state).toBe('handed');
    expect(takeOff(first(handed), true, ctx()).update.texts).toEqual([]);
    expect(textState(handed.texts[0], new Date(now.getTime() + 11 * 60_000))).toBe('unsure');
    expect(textState({ ...handed.texts[0]!, sent_at: now.toISOString() }, now)).toBe('sent');
  });

  it('opened is remembered, and says nothing about sent', () => {
    expect(first(after(base, openedText(first(base), ctx()))).state).toBe('opened');
  });

  it('the same text has the same id on every device, and it is a real id', () => {
    const id = textId('me', 'day_of', 'x', 'y');
    expect(id).toBe(textId('me', 'day_of', 'x', 'y'));
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
    const many = new Set(Array.from({ length: 5000 }, (_, i) => textId('me', i % 2 ? 'day_of' : 'day_before', `a${i >> 1}`, 'y')));
    expect(many.size).toBe(5000);
  });
});

describe('their page and the alerts', () => {
  it('shows what is coming for one person', () => {
    const d = data({ leads: [lead('a'), lead('b')], appointments: [appt('1', 'a'), appt('2', 'b')], sales: [sale('s1', 'a', { draft_on: '2027-01-08' })] });
    expect(textsForPerson('a', d, S, 'Nia', 'me', now).ready.map((t) => [t.kind, t.on])).toEqual([['day_before', TODAY], ['thanks', TODAY], ['day_of', '2026-12-23'], ['draft_soon', '2027-01-05'], ['draft_day', '2027-01-08']]);
    expect(textsForPerson('zz', d, S, 'Nia', 'me', now).ready).toEqual([]);
  });

  it('tells him in the evening and the morning, with counts and no names, and not when there is nothing', () => {
    const d = data({ leads: [lead('a'), lead('b')], appointments: [appt('1', 'a')], sales: [sale('s1', 'b')] });
    const plan = textsPlan(d, S, now);
    expect(plan.map((p) => [p.at.toString(), p.body])).toEqual([
      [new Date(`${TODAY}T20:30:00`).toString(), '1 for tomorrow’s visits, 1 thank you'],
      [new Date('2026-12-23T08:00:00').toString(), '1 for today’s visits'],
    ]);
    expect(textsPlan(d, { ...S, alerts: false }, now)).toEqual([]);
    expect(textsPlan(emptyTables(), S, now)).toEqual([]);
  });

  it('the made-up people show one of everything', () => {
    const { evening, morning } = textsFor(TODAY, seed, S, 'Morgan', seed.ownerId, now);
    expect([...new Set([...evening.ready, ...morning.ready].map((t) => t.kind))].sort()).toEqual(['day_before', 'day_of', 'draft_day', 'draft_soon', 'thanks']);
    expect(morning.ready.some((t) => t.state === 'sent')).toBe(true);
  });
});

describe('the words', () => {
  it('fills every blank, and drops “at” with a missing address', () => {
    const v = { name: 'Dana Whitfield', me: 'Nia Brooks', day: '2026-12-23', relative: 'tomorrow', time: null, address: null, virtual: false };
    expect(fillText('{first} {me} {visit} {when} {day} {time}, {address}.', v)).toBe('Dana Nia visit tomorrow Wed, Dec 23 the time we set.');
  });
  it('his own wording from before the three kinds is kept as the one that asks them to confirm', () => {
    const s = resolveSettings(JSON.stringify({ confirm: { on: true, body: 'Still good for {day}?' } })).confirm;
    expect(s.words.confirm).toBe('Still good for {day}?');
    expect(s.words.remind).toBe(S.words.remind);
    expect(resolveSettings(JSON.stringify({ confirm: { on: false, body: 'Hi {first}, this is {me}. Just confirming our visit {day} at {time}, {address}. See you then!' } })).confirm).toEqual({ ...S, on: false });
  });
});
