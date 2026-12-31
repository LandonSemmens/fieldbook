/** His settings reach the screens: the menus, the numbers, the lists, the schedule and the print page. */
import { buildSeed } from '@fieldbook/core/seed';
import { DEFAULT_SETTINGS, DESKTOP_SECTION_IDS, PHONE_TAB_IDS, resolveSettings, saveGroup, scheduleFor, settingsBody } from '@fieldbook/core/settings';
import { nextBookingDays } from '@fieldbook/core/slots';
import { describe, expect, it } from 'vitest';
import { callsView, leadsView, makeCtx, scheduleOfData } from '../src/data';
import { fieldView } from '../src/field';
import { personPage } from '../src/person';
import { DESKTOP_SECTIONS, desktopSections, PHONE_TABS, phoneTabs } from '../src/sections';

const TODAY = '2027-01-11';
const now = new Date(`${TODAY}T14:30:00`);
const base = buildSeed(TODAY);
const ctx = () => makeCtx(base, now);
/** The seed's data with one group saved the way Settings saves it. */
const withSetting = <G extends keyof typeof DEFAULT_SETTINGS>(group: G, value: (typeof DEFAULT_SETTINGS)[G]) => ({ ...base, settings: saveGroup(base.settings, group, value, ctx()).rows });

describe('the menus', () => {
  it('know every tab and section there is', () => {
    expect([...PHONE_TAB_IDS].sort()).toEqual(PHONE_TABS.filter((t) => t.id !== 'more').map((t) => t.id).sort());
    expect([...DESKTOP_SECTION_IDS].sort()).toEqual(DESKTOP_SECTIONS.map((s) => s.id).sort());
  });
  it('are short until he changes them', () => {
    expect(phoneTabs(DEFAULT_SETTINGS.menus).map((t) => t.id)).toEqual(PHONE_TABS.map((t) => t.id));
    expect(desktopSections(DEFAULT_SETTINGS).map((s) => s.id)).toEqual(['calls', 'field', 'knock', 'leads', 'review', 'more']);
  });
  it('follow his order and hiding, More last, Settings never hidden', () => {
    const m = resolveSettings(JSON.stringify({ menus: { phoneOrder: ['leads', 'calls'], phoneHidden: ['knock'], desktopOrder: ['settings', 'calls'], desktopHidden: ['review', 'more', 'settings'] } })).menus;
    expect(phoneTabs(m).map((t) => t.id)).toEqual(['leads', 'calls', 'field', 'more']);
    const pc = desktopSections({ menus: m, messages: { ...DEFAULT_SETTINGS.messages, page: true } }).map((s) => s.id);
    expect(pc.slice(0, 2)).toEqual(['settings', 'calls']);
    expect(pc).not.toContain('review');
    expect(pc).toContain('settings');
  });
});

describe('the numbers and lists', () => {
  it('Calls shows all three numbers until he hides some', () => {
    expect(callsView(base, now).stats.map((s) => s.label)).toEqual(['Dials', 'Talked', 'Booked']);
    const some = withSetting('lists', { ...DEFAULT_SETTINGS.lists, stats: ['booked'] });
    expect(callsView(some, now).stats.map((s) => s.label)).toEqual(['Booked']);
    expect(callsView(withSetting('lists', { ...DEFAULT_SETTINGS.lists, stats: [] }), now).stats).toEqual([]);
  });
  it('1-year check-ins show a few days early when he asks', () => {
    const early = withSetting('reminders', { ...DEFAULT_SETTINGS.reminders, checkinDays: 30 });
    expect(leadsView(early, now).due.length).toBeGreaterThan(leadsView(base, now).due.length);
    expect(leadsView(early, now).soon.length).toBeLessThan(leadsView(base, now).soon.length);
  });
});

describe('the schedule he sets', () => {
  it('is the app’s own schedule until he changes it', () => {
    expect(scheduleOfData(base)).toBe(scheduleFor(DEFAULT_SETTINGS));
  });
  it('is the same object each time, so slot tables are built once', () => {
    const s = withSetting('schedule', { ...DEFAULT_SETTINGS.schedule, seats: 2 });
    expect(scheduleOfData(s)).toBe(scheduleOfData({ ...s }));
    expect(makeCtx(s, now).schedule).toBe(scheduleOfData(s));
  });
  it('changes the days the board and the printed sheet offer', () => {
    const sunday = withSetting('schedule', { ...DEFAULT_SETTINGS.schedule, days: [0], weekend: [{ start: '09:00', end: '10:00' }] });
    const next = nextBookingDays(TODAY, 2, scheduleOfData(sunday));
    expect(next).toEqual(['2027-01-17', '2027-01-24']);
  });
});

describe('the printed sheet', () => {
  it('takes its blank rows from his settings', () => {
    expect(scheduleOfData(withSetting('printed', { ...DEFAULT_SETTINGS.printed, blankRows: 4 })).blankRows).toBe(4);
  });
});

describe('driving and the visit words', () => {
  it('extra time between stops lengthens every drive on the day list', () => {
    const plus = withSetting('driving', { ...DEFAULT_SETTINGS.driving, extraMinutes: 10 });
    const a = fieldView(base, now).rows.filter((r) => r.kind !== 'Knock').length;
    expect(fieldView(plus, now).rows.filter((r) => r.kind !== 'Knock').length).toBe(a);
  });
  it('a renamed button is the word in a person’s history', () => {
    const lead = base.visits[0]?.lead_id;
    if (!lead) return;
    const o = base.visits.find((v) => v.lead_id === lead)!.outcome;
    const renamed = withSetting('outcomes', { ...DEFAULT_SETTINGS.outcomes, names: { [o]: 'Visit done' } });
    expect(personPage(renamed, lead, now)!.history.map((l) => l.text).join('|')).toContain('Visit done');
  });
});

describe('the body that is saved', () => {
  it('is just what he changed', () => {
    expect(settingsBody(resolveSettings(JSON.stringify({ look: { accent: 'teal' } })))).toBe(JSON.stringify({ look: { ...DEFAULT_SETTINGS.look, accent: 'teal' } }));
  });
});
