import { describe, expect, it } from 'vitest';
import {
  completeOrder,
  directionsUrl,
  DEFAULT_SETTINGS,
  GROUPS,
  groupProblem,
  resetGroup,
  resolveSettings,
  saveGroup,
  scheduleFor,
  scheduleOf,
  settingsBody,
  settingsOf,
} from '../src/settings';
import type { Setting } from '../src/schema';
import { DEFAULT_SCHEDULE, nextBookingDays, slotsForDay } from '../src/slots';

const ctx = (n = 0) => ({ ownerId: 'o1', now: new Date(Date.UTC(2027, 0, 5, 12, n)), newId: () => `id-${n}` });

describe('defaults', () => {
  it('are what the app did before there were settings', () => {
    const s = scheduleOf(DEFAULT_SETTINGS);
    expect(s).toEqual(DEFAULT_SCHEDULE);
  });
  it('are what nothing stored gives', () => {
    expect(resolveSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(resolveSettings('')).toEqual(DEFAULT_SETTINGS);
    expect(resolveSettings('{}')).toEqual(DEFAULT_SETTINGS);
  });
  it('are every group, each with a plain name', () => {
    expect(Object.keys(DEFAULT_SETTINGS).sort()).toEqual([...GROUPS].sort());
  });
});

describe('reading what is stored', () => {
  it('never fails: garbage is the default', () => {
    for (const bad of ['{', 'null', '[]', '"x"', '123', '{"schedule":5,"look":"dark","menus":[],"printed":{"blankRows":"two"}}']) expect(resolveSettings(bad)).toEqual(DEFAULT_SETTINGS);
  });
  it('keeps the groups it can read when another is broken', () => {
    const s = resolveSettings(JSON.stringify({ look: { accent: 'teal' }, schedule: { days: 'all' }, reminders: { minutes: 25 } }));
    expect(s.look.accent).toBe('teal');
    expect(s.reminders.minutes).toBe(25);
    expect(s.schedule).toEqual(DEFAULT_SETTINGS.schedule);
  });
  it('fills in what a group is missing', () => {
    expect(resolveSettings(JSON.stringify({ look: { accent: 'teal' } })).look).toEqual({ ...DEFAULT_SETTINGS.look, accent: 'teal' });
  });
  it('turns away values out of range', () => {
    const s = resolveSettings(JSON.stringify({ schedule: { seats: 99, visitMinutes: 2 }, reminders: { minutes: -4, checkinDays: 400 }, printed: { blankRows: 20, name: 'x'.repeat(200) } }));
    expect(s.schedule.seats).toBe(3);
    expect(s.schedule.visitMinutes).toBe(45);
    expect(s.reminders.minutes).toBe(10);
    expect(s.reminders.checkinDays).toBe(0);
    expect(s.printed.blankRows).toBe(2);
    expect(s.printed.name).toHaveLength(60);
  });
  it('drops an overlapping set of time slots as a whole', () => {
    const s = resolveSettings(JSON.stringify({ schedule: { weekday: [{ start: '12:00', end: '14:00' }, { start: '13:00', end: '15:00' }] } }));
    expect(s.schedule).toEqual(DEFAULT_SETTINGS.schedule);
  });
  it('reads a settings word as one word', () => {
    expect(resolveSettings(JSON.stringify({ messages: { virtWord: 'zoom call' } })).messages.virtWord).toBe('zoom');
    expect(resolveSettings(JSON.stringify({ messages: { virtWord: '!!!' } })).messages.virtWord).toBe('virt');
  });
});

describe('menus', () => {
  it('keeps every tab exactly once, his order first', () => {
    expect(completeOrder(['leads', 'calls', 'calls', 'nope'], ['calls', 'field', 'knock', 'leads'])).toEqual(['leads', 'calls', 'field', 'knock']);
  });
  it('never hides everything, and Settings only while More shows', () => {
    const m = resolveSettings(JSON.stringify({ menus: { phoneHidden: ['calls', 'field', 'knock', 'leads'], desktopHidden: ['settings', 'ask'] } })).menus;
    expect(m.phoneHidden).toHaveLength(3);
    expect(m.desktopHidden).toEqual(['settings', 'ask']);
    expect(resolveSettings(JSON.stringify({ menus: { desktopHidden: ['settings', 'more'] } })).menus.desktopHidden).toEqual(['more']);
  });
  it('opens on a tab that shows', () => {
    const m = resolveSettings(JSON.stringify({ menus: { phoneHidden: ['calls'], phoneFirst: 'calls' } })).menus;
    expect(m.phoneFirst).toBe('field');
  });
});

describe('lists', () => {
  it('keep their usual order whatever the order stored', () => {
    expect(resolveSettings(JSON.stringify({ lists: { leadColumns: ['status', 'phone'] } })).lists.leadColumns).toEqual(['phone', 'status']);
  });
  it('can hide every column and every number', () => {
    const l = resolveSettings(JSON.stringify({ lists: { leadColumns: [], stats: [] } })).lists;
    expect(l).toEqual({ leadColumns: [], stats: [] });
  });
});

describe('outcomes', () => {
  it('rename, hide and add, with the limits that keep the screen readable', () => {
    const o = resolveSettings(
      JSON.stringify({ outcomes: { names: { no_show: 'Did not come', bogus: 'x', thinking: '  ' }, hidden: ['reschedule', 'nope'], extra: [{ id: 'a', label: 'Sent info', body: 'Hi {slot}' }, { id: 'b', label: '', body: 'x' }, { label: 'x' }] } }),
    ).outcomes;
    expect(o.names).toEqual({ no_show: 'Did not come' });
    expect(o.hidden).toEqual(['reschedule']);
    expect(o.extra).toEqual([{ id: 'a', label: 'Sent info', body: 'Hi {slot}' }]);
  });
  it('can not hide every button', () => {
    const all = { ...DEFAULT_SETTINGS.outcomes, hidden: ['closed', 'no_show', 'thinking', 'reschedule', 'cod_signed', 'opai_signed'] as never[] };
    expect(groupProblem('outcomes', all)).toMatch(/at least one/);
    expect(groupProblem('outcomes', { ...all, extra: [{ id: 'a', label: 'x', body: 'y' }] })).toBeNull();
  });
});

describe('driving', () => {
  it('keeps a start point only when it is a real place on earth', () => {
    expect(resolveSettings(JSON.stringify({ driving: { startLat: 300, startLng: -88 } })).driving.startLat).toBeNull();
    const d = resolveSettings(JSON.stringify({ driving: { startAddress: '1 Main St', startLat: 30.1, startLng: -88, mapApp: 'waze', extraMinutes: 5 } })).driving;
    expect([d.startLat, d.startLng, d.mapApp, d.extraMinutes]).toEqual([30.1, -88, 'waze', 5]);
  });
});

describe('saving', () => {
  it('stores only what he changed', () => {
    expect(settingsBody(DEFAULT_SETTINGS)).toBe('{}');
    const { rows } = saveGroup([], 'look', { ...DEFAULT_SETTINGS.look, accent: 'teal' }, ctx());
    expect(JSON.parse(rows[0]!.body)).toEqual({ look: { ...DEFAULT_SETTINGS.look, accent: 'teal' } });
    expect(rows[0]).toMatchObject({ owner_id: 'o1', id: 'id-0' });
  });
  it('writes one row, and updates it the next time', () => {
    const a = saveGroup([], 'look', { ...DEFAULT_SETTINGS.look, accent: 'teal' }, ctx(0));
    const b = saveGroup(a.rows, 'printed', { ...DEFAULT_SETTINGS.printed, name: 'Alex' }, ctx(1));
    expect(b.rows).toHaveLength(1);
    expect(b.rows[0]!.id).toBe('id-0');
    expect(b.settings.look.accent).toBe('teal');
    expect(b.settings.printed.name).toBe('Alex');
  });
  it('says why a group cannot be saved, in plain words, and saves nothing', () => {
    const bad = { ...DEFAULT_SETTINGS.schedule, weekday: [{ start: '12:00', end: '14:00' }, { start: '13:00', end: '15:00' }] };
    expect(groupProblem('schedule', bad)).toMatch(/\w/);
    expect(() => saveGroup([], 'schedule', bad, ctx())).toThrow();
    expect(groupProblem('messages', { ...DEFAULT_SETTINGS.messages, virtWord: 'two words' })).toMatch(/one word/);
  });
  it('resets one group and leaves the others', () => {
    const a = saveGroup([], 'look', { ...DEFAULT_SETTINGS.look, accent: 'teal' }, ctx(0));
    const b = saveGroup(a.rows, 'reminders', { ...DEFAULT_SETTINGS.reminders, minutes: 30 }, ctx(1));
    const c = resetGroup(b.rows, 'look', ctx(2));
    expect(c.settings.look).toEqual(DEFAULT_SETTINGS.look);
    expect(c.settings.reminders.minutes).toBe(30);
    expect(JSON.parse(c.rows[0]!.body)).toEqual({ reminders: { ...DEFAULT_SETTINGS.reminders, minutes: 30 } });
  });
  it('is the same object until a row changes, so screens do not redraw', () => {
    const { rows } = saveGroup([], 'look', { ...DEFAULT_SETTINGS.look, accent: 'teal' }, ctx());
    expect(settingsOf(rows)).toBe(settingsOf(rows));
    expect(scheduleFor(settingsOf(rows))).toBe(scheduleFor(settingsOf(rows)));
  });
  it('uses the newest row if two devices each made one', () => {
    const row = (id: string, at: string, theme: string): Setting => ({ id, owner_id: 'o1', created_at: at, updated_at: at, body: JSON.stringify({ look: { accent: theme } }) });
    expect(settingsOf([row('a', '2027-01-01T00:00:00Z', 'teal'), row('b', '2027-01-02T00:00:00Z', 'purple')]).look.accent).toBe('purple');
  });
});

describe('the schedule he sets', () => {
  const sunday = '2027-01-10';
  it('changes his days, hours and seats everywhere that reads the schedule', () => {
    const { settings } = saveGroup([], 'schedule', { ...DEFAULT_SETTINGS.schedule, days: [0, 2], weekend: [{ start: '09:00', end: '10:00' }], seats: 2 }, ctx());
    const schedule = scheduleOf(settings);
    expect(slotsForDay(sunday, schedule).map((s) => s.start)).toEqual(['09:00']);
    expect(nextBookingDays('2027-01-05', 2, schedule)).toEqual(['2027-01-10', '2027-01-12']);
    expect(schedule.seats).toBe(2);
  });
  it('takes the printed sheet’s blank rows with it', () => {
    const { settings } = saveGroup([], 'printed', { ...DEFAULT_SETTINGS.printed, blankRows: 4 }, ctx());
    expect(scheduleOf(settings).blankRows).toBe(4);
  });
});

describe('directions', () => {
  const to = '12 Oak Ln, Mobile';
  it('open Google Maps the way they always did, until he changes it', () => {
    expect(directionsUrl(DEFAULT_SETTINGS.driving, to)).toBe('https://www.google.com/maps/search/?api=1&query=12%20Oak%20Ln%2C%20Mobile');
  });
  it('open the map app he picked, from where his day starts', () => {
    const d = { ...DEFAULT_SETTINGS.driving, startAddress: '1 Main St' };
    expect(directionsUrl(d, to)).toContain('origin=1%20Main%20St&destination=12%20Oak');
    expect(directionsUrl({ ...d, mapApp: 'apple' }, to)).toBe('https://maps.apple.com/?daddr=12%20Oak%20Ln%2C%20Mobile&saddr=1%20Main%20St');
    expect(directionsUrl({ ...d, mapApp: 'waze' }, to)).toBe('https://waze.com/ul?q=12%20Oak%20Ln%2C%20Mobile&navigate=yes');
  });
});
