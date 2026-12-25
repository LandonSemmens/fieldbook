import { describe, expect, it } from 'vitest';
import { briefing, briefingPlan, showBriefing } from '../src/briefing';
import { checkCallHours } from '../src/call-hours';
import { DEFAULT_SETTINGS, resolveSettings } from '../src/settings';

const DAY = '2027-01-11'; // Monday
const appt = (kind: string, status: string, day = DAY, lead_id = 'a') => ({ kind, status, day, lead_id }) as never;
const cb = (id: string, lead_id: string, due_date: string, due_time: string | null = null, status = 'open') => ({ id, lead_id, due_date, due_time, status }) as never;
const lead = (id: string, extra = {}) => ({ id, last_met_at: null, checkin_later_until: null, do_not_contact: 0, do_not_call: 0, archived_at: null, ...extra }) as never;

describe('the morning line', () => {
  it('counts stops, callbacks, virtuals, forms and check-ins, and leaves out zeros', () => {
    const b = briefing(
      DAY,
      [appt('visit', 'booked'), appt('visit', 'booked'), appt('virtual', 'booked'), appt('cod', 'booked', '2027-01-08'), appt('visit', 'cancelled'), appt('visit', 'booked', '2027-01-12')],
      [cb('1', 'a', DAY, '16:00'), cb('2', 'a', '2027-01-09'), cb('3', 'a', '2027-01-12'), cb('4', 'a', DAY, null, 'done')],
      [lead('a'), lead('b', { last_met_at: '2026-01-11T15:00:00.000Z' })],
    );
    expect(b).toMatchObject({ stops: 2, callbacks: 2, virtuals: 1, forms: 1, checkins: 1 });
    expect(b.line).toBe('2 stops, 2 callbacks, 1 virtual, 1 form to sign, 1 check-in');
  });
  it('says so when there is nothing', () => {
    const b = briefing(DAY, [], [], []);
    expect(b.empty).toBe(true);
    expect(b.line).toBe('Nothing booked');
  });
  it('does not count callbacks for people he may not call', () => {
    const b = briefing(DAY, [], [cb('1', 'a', DAY), cb('2', 'b', DAY)], [lead('a', { do_not_call: 1 }), lead('b')]);
    expect(b.callbacks).toBe(1);
  });
  it('shows on today before anything is marked, until 5 pm, and not when switched off', () => {
    const at = (h: number) => new Date(2027, 0, 11, h, 0);
    expect(showBriefing({ on: true, isToday: true, marked: 0, now: at(9) })).toBe(true);
    expect(showBriefing({ on: true, isToday: true, marked: 1, now: at(9) })).toBe(false);
    expect(showBriefing({ on: true, isToday: true, marked: 0, now: at(18) })).toBe(false);
    expect(showBriefing({ on: true, isToday: false, marked: 0, now: at(9) })).toBe(false);
    expect(showBriefing({ on: false, isToday: true, marked: 0, now: at(9) })).toBe(false);
  });
});

describe('the morning reminder', () => {
  const appts = [appt('visit', 'booked'), appt('visit', 'booked', '2027-01-12')];
  it('is set for the next two mornings, with counts and no names', () => {
    const plan = briefingPlan(appts, [], [lead('a')], new Date(2027, 0, 11, 6, 0), { on: true, at: '07:30' });
    expect(plan.map((p) => [p.at.getDate(), p.at.getHours(), p.at.getMinutes(), p.body])).toEqual([
      [11, 7, 30, '1 stop'],
      [12, 7, 30, '1 stop'],
    ]);
  });
  it('skips a morning that has passed, and is empty when turned off', () => {
    expect(briefingPlan(appts, [], [], new Date(2027, 0, 11, 9, 0), { on: true, at: '07:30' })).toHaveLength(1);
    expect(briefingPlan(appts, [], [], new Date(2027, 0, 11, 6, 0), { on: false, at: '07:30' })).toEqual([]);
  });
  it('gets a new key when the numbers or the time change, so the old one is replaced', () => {
    const now = new Date(2027, 0, 11, 6, 0);
    const a = briefingPlan(appts, [], [], now, { on: true, at: '07:30' });
    const b = briefingPlan([...appts, appt('visit', 'booked')], [], [], now, { on: true, at: '07:30' });
    const c = briefingPlan(appts, [], [], now, { on: true, at: '08:00' });
    expect(new Set([a[0]!.id, b[0]!.id, c[0]!.id]).size).toBe(3);
  });
});

describe('the calling-hours check', () => {
  const hours = { guard: true, noCallBefore: '08:00', noCallAfter: '21:00' };
  const at = (h: number, m = 0) => new Date(2027, 0, 11, h, m);
  it('lets an ordinary hour through', () => {
    expect(checkCallHours(at(12), hours).ok).toBe(true);
    expect(checkCallHours(at(8), hours).ok).toBe(true);
    expect(checkCallHours(at(20, 59), hours).ok).toBe(true);
  });
  it('holds a call before the early time or from the late time', () => {
    expect(checkCallHours(at(7, 59), hours)).toEqual({ ok: false, words: 'It is 7:59 am. Calls before 8 am are held back.' });
    expect(checkCallHours(at(21), hours).ok).toBe(false);
    expect(checkCallHours(at(21, 40), hours).words).toBe('It is 9:40 pm. Calls after 9 pm are held back.');
  });
  it('never holds anything when switched off', () => {
    expect(checkCallHours(at(3), { ...hours, guard: false }).ok).toBe(true);
  });
});

describe('the settings behind them', () => {
  it('start on, at the usual hours', () => {
    expect(DEFAULT_SETTINGS.reminders).toMatchObject({ briefing: true, briefingAt: '07:30', guard: true, noCallBefore: '08:00', noCallAfter: '21:00' });
  });
  it('turn away a bad time, and an early time that is not before the late one', () => {
    const s = resolveSettings(JSON.stringify({ reminders: { briefingAt: '25:99', noCallBefore: '22:00', noCallAfter: '09:00' } }));
    expect(s.reminders.briefingAt).toBe('07:30');
    expect([s.reminders.noCallBefore, s.reminders.noCallAfter]).toEqual(['08:00', '21:00']);
  });
});

describe('the recording switch', () => {
  it('starts not set, and only counts as set once he picked', async () => {
    const { resolveSettings, DEFAULT_SETTINGS } = await import('../src/settings');
    expect(DEFAULT_SETTINGS.recording.chosen).toBe(false);
    expect(resolveSettings(JSON.stringify({ recording: { on: false } })).recording).toMatchObject({ on: false, chosen: false });
    expect(resolveSettings(JSON.stringify({ recording: { on: false, chosen: true } })).recording).toMatchObject({ on: false, chosen: true });
    // On can only come from him, so it always counts as chosen.
    expect(resolveSettings(JSON.stringify({ recording: { on: true } })).recording.chosen).toBe(true);
  });
});
