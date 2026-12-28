// @vitest-environment jsdom
/** Nothing he types or taps lands on the wrong person, or gets lost: Today's card, the note after a visit, the PC sheet, a delete. */
import { LINE_FIELDS } from '@fieldbook/core/call-line';
import { buildSeed } from '@fieldbook/core/seed';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetStores } from '../src/calls/lineStore';
import type { AppData } from '../src/data';
import { setGone } from '../src/personUndo';
import { DesktopApp } from '../src/screens/DesktopApp';
import { PhoneApp } from '../src/screens/PhoneApp';

const DAY = '2026-12-24';
const at = (t: string) => new Date(`${DAY}T${t}:00`);
const seed = buildSeed(DAY) as unknown as AppData;
/** Only these two today, so nothing else on the day decides who shows. */
const [ann, ben] = seed.leads.filter((l) => !l.do_not_call && !l.do_not_contact && !l.archived_at && l.phone && !seed.doors.some((d) => d.lead_id === l.id));
const base = seed.appointments.find((a) => a.kind === 'visit' && a.status === 'booked')!;
const book = (id: string, leadId: string, time: string) => ({ ...base, id, lead_id: leadId, day: DAY, exact_time: time, slot: time as never, seat: 1, length_min: 60, rescheduled_from: null });
const withDay = (first: string, second: string) => ({ ...seed, appointments: [book('one', ann!.id, first), book('two', ben!.id, second)], visits: [], sales: [], route_days: [], route_stops: [] }) as AppData;

const user = userEvent.setup();
const later = (t: string) => act(() => (vi.setSystemTime(at(t)), void document.dispatchEvent(new Event('visibilitychange'))));
const card = () => document.querySelector<HTMLElement>('.fb-f-here')!;
const tap = (name: string | RegExp, inside: HTMLElement = document.body) => user.click(within(inside).getAllByRole('button', { name })[0]!);

beforeEach(() => {
  localStorage.clear();
  forgetStores();
  setGone(null);
  vi.useFakeTimers({ toFake: ['Date'] });
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const today = async (data: AppData, t: string) => {
  vi.setSystemTime(at(t));
  render(<PhoneApp initial={data} />);
  await tap('Today');
};

describe('Today', () => {
  it('keeps the visit he is in, with what he typed, when the next one’s time comes', async () => {
    await today(withDay('16:00', '16:40'), '16:30');
    expect(card().getAttribute('aria-label')).toBe(ann!.name);
    const bb = within(card()).getByRole('textbox', { name: /bb/i });
    await user.type(bb, '13.15');
    later('16:45');
    expect(card().getAttribute('aria-label')).toBe(ann!.name);
    expect(within(card()).getByRole<HTMLInputElement>('textbox', { name: /bb/i }).value).toBe('13.15');
    await tap(/^Closed/, card());
    expect(card().textContent).toMatch(/Saved: Closed/);
    expect(card().getAttribute('aria-label')).toBe(ann!.name);
  });
  it('asks who he is with when two are at the same time, and one tap answers', async () => {
    await today(withDay('16:00', '16:00'), '16:01');
    const ask = screen.getByRole('region', { name: 'Who are you with?' });
    const other = card().getAttribute('aria-label') === ann!.name ? ben! : ann!;
    await tap(new RegExp(`^${other.name.split(' ')[0]}`), ask);
    expect(card().getAttribute('aria-label')).toBe(other.name);
    later('16:20');
    expect(card().getAttribute('aria-label')).toBe(other.name);
  });
  it('says at the top who still needs an outcome', async () => {
    await today(withDay('10:00', '16:00'), '15:00');
    await tap(`How did it go with ${ann!.name}?`);
    expect(screen.getByRole('heading', { name: ann!.name })).toBeTruthy();
  });
  it('still drives to someone he is a few minutes late for', async () => {
    await today(withDay('16:00', '18:00'), '16:05');
    expect(document.querySelector('.fb-phone__bar')!.textContent).toContain(`Drive to ${ann!.name.split(' ')[0]}`);
  });
});

describe('the note after a visit', () => {
  const noteBox = () => within(card()).getByRole<HTMLTextAreaElement>('textbox', { name: 'Note for next time' });
  it('is saved on leaving the box, and is in their history', async () => {
    await today(withDay('16:00', '18:00'), '16:30');
    await tap(/^Thinking/i, card());
    await user.type(noteBox(), 'Come after 5, gate code is on the box');
    await user.tab();
    expect(card().textContent).toContain('Note saved.');
    await tap('Their page', card());
    expect(screen.getByRole('region', { name: 'History' }).textContent).toContain('Come after 5');
  });
  it('is saved when he goes straight to another tab, and goes with Undo', async () => {
    await today(withDay('16:00', '18:00'), '16:30');
    await tap(/^Thinking/i, card());
    await user.type(noteBox(), 'Has two dogs');
    await tap('Calls');
    await tap('Today');
    await tap(new RegExp(ann!.name));
    const box = () => screen.queryByRole<HTMLTextAreaElement>('textbox', { name: 'Note for next time' });
    expect(box()!.value).toBe('Has two dogs');
    await tap(/^Undo/);
    expect(box()).toBeNull();
    expect(screen.getAllByRole('button', { name: /^Closed/ })).toHaveLength(1);
  });
  it('refuses health details and leaves his words there to fix', async () => {
    await today(withDay('16:00', '18:00'), '16:30');
    await tap(/^Thinking/i, card());
    await user.type(noteBox(), 'She has diabetes');
    await user.tab();
    expect(card().textContent).toContain('Health details are never saved');
    expect(noteBox().value).toBe('She has diabetes');
  });
});

describe('a person', () => {
  const open = async () => {
    vi.setSystemTime(at('14:20'));
    render(<PhoneApp initial={seed} />);
    await tap('Today');
    await tap('People');
    await tap(new RegExp(ann!.name));
  };
  it('gets a note from one small box, under the one already there', async () => {
    await open();
    await tap('Add a note');
    await user.type(screen.getByRole('textbox', { name: 'Your note' }), 'Likes to be texted first');
    await tap('Save');
    const details = screen.getByRole('region', { name: 'Details' }).textContent!;
    expect(details).toContain('Likes to be texted first');
    if (ann!.notes) expect(details).toContain(ann!.notes);
  });
  it('can still be brought back after he leaves their page', async () => {
    await open();
    await tap('Delete');
    await tap(/^Tap again to delete/);
    await tap('Today');
    expect(document.body.textContent).toContain(`${ann!.name} is deleted.`);
    await tap(`Undo: delete ${ann!.name}`);
    await tap('People');
    expect(screen.getAllByRole('button', { name: new RegExp(ann!.name) }).length).toBeGreaterThan(0);
  });
});

it('the PC sheet keeps what he typed when it can’t be saved', async () => {
  vi.setSystemTime(at('14:20'));
  // The sheet opens on tomorrow: today's is already in his hand.
  const two = withDay('16:00', '18:00');
  render(<DesktopApp initial={{ ...two, appointments: two.appointments.map((a) => ({ ...a, day: '2026-12-25' })) }} />);
  await tap('Calls');
  const row = screen.getAllByText(ann!.name).find((el) => el.closest('[role="grid"]'))!.closest('tr')!;
  await user.click(row.querySelectorAll<HTMLElement>('[data-at]')[LINE_FIELDS.indexOf('time')]!);
  const box = () => document.querySelector<HTMLInputElement>('.fb-live__box')!;
  await user.clear(box());
  await user.type(box(), 'banana');
  await user.click(screen.getAllByText(ben!.name).find((el) => el.closest('[role="grid"]'))!);
  expect(box().value).toBe('banana');
  expect(document.querySelector('.fb-live__error')).toBeTruthy();
  await user.keyboard('{Escape}');
  expect(document.querySelector('.fb-live__box')).toBeNull();
});
