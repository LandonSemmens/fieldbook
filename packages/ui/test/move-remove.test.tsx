// @vitest-environment jsdom
/** Moving someone and taking them off, on both sheets, a stop and a person's page. Everything can be undone. */
import { buildSeed } from '@fieldbook/core/seed';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { forgetStores } from '../src/calls/lineStore';
import type { AppData } from '../src/data';
import { DesktopApp } from '../src/screens/DesktopApp';
import { PhoneApp } from '../src/screens/PhoneApp';

const DAY = '2026-12-24';
const now = new Date(`${DAY}T14:20:00`);
const initial = buildSeed(DAY) as unknown as AppData;
let user: ReturnType<typeof userEvent.setup>;
const stay = (e: Event) => (e.target as Element).closest?.('a[href]') && e.preventDefault();

beforeEach(() => {
  localStorage.clear();
  forgetStores();
  user = userEvent.setup();
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  document.addEventListener('click', stay);
});
afterEach(() => {
  document.removeEventListener('click', stay);
  cleanup();
});
const text = () => document.body.textContent!;
const buttons = (name: RegExp) => screen.queryAllByRole('button', { name });
const tap = (name: string | RegExp, i = 0) => user.click(screen.getAllByRole('button', { name })[i]!);
const nameOf = (b: HTMLElement) => b.getAttribute('aria-label')!.replace(/^(Move|Remove) /, '').replace(/ from the sheet$/, '');
/** On the phone, Move and Remove are inside the row: one tap opens it. */
const openRow = (kind: 'pc' | 'phone', who = '') => (kind === 'phone' ? tap(new RegExp(`${who}: fix or open$`)) : undefined);
const rows = () => buttons(/: fix or open$/).length;

async function sheet(kind: 'pc' | 'phone') {
  render(kind === 'pc' ? <DesktopApp initial={initial} fixedNow={now} /> : <PhoneApp initial={initial} fixedNow={now} />);
  await user.click(screen.getByRole('button', { name: 'Calls' }));
}

describe.each(['pc', 'phone'] as const)('the sheet: %s', (kind) => {
  it('Remove takes them off, and Undo puts them back', async () => {
    await sheet(kind);
    await openRow(kind);
    const who = nameOf(buttons(/^Remove .* from the sheet$/)[0]!);
    const same = () => (kind === 'phone' ? rows() : buttons(new RegExp(`^Remove ${who} from the sheet$`)).length);
    const was = same();
    await tap(`Remove ${who} from the sheet`);
    if (kind === 'pc') await tap(`Yes, take ${who} off the sheet`);
    expect(same()).toBe(was - 1);
    expect(text()).toMatch(/is off .*’s sheet/);
    await tap(/^Undo/);
    expect(same()).toBe(was);
  });
  it('Move, then a time. Undo puts them back', async () => {
    await sheet(kind);
    await openRow(kind);
    const who = nameOf(buttons(/^Move [A-Z]/)[0]!);
    await tap(`Move ${who}`);
    expect(text()).toMatch(new RegExp(`Moving ${who.split(' ')[0]}`));
    await tap(/^Move to /, 1);
    expect(text()).toMatch(new RegExp(`${who.split(' ')[0]} moved to `));
    expect(buttons(/^Move to /)).toHaveLength(0);
    await tap(/^Undo/);
    expect(text()).not.toMatch(/ moved to /);
    await openRow(kind, who);
    expect(buttons(new RegExp(`^Move ${who}$`)).length).toBeGreaterThan(0);
  });
  it('Cancel lets go of them', async () => {
    await sheet(kind);
    await openRow(kind);
    await tap(/^Move [A-Z]/);
    await tap('Cancel');
    expect(buttons(/^Move to /)).toHaveLength(0);
    expect(text()).not.toMatch(/Moving /);
  });
});

it('the PC: the X asks first. Keep, Escape or clicking away leaves them on', async () => {
  await sheet('pc');
  const who = nameOf(buttons(/^Remove .* from the sheet$/)[0]!);
  const all = buttons(/^Remove .* from the sheet$/).length;
  const asked = () => buttons(/^Yes, take .* off the sheet$/).length;
  const x = `Remove ${who} from the sheet`;
  await tap(x);
  expect(asked()).toBe(1);
  expect(text()).not.toMatch(/is off .*’s sheet/);
  await tap(`Keep ${who} on the sheet`);
  expect(asked()).toBe(0);
  await tap(x);
  await user.keyboard('{Escape}');
  expect(asked()).toBe(0);
  await tap(x);
  await user.click(document.body);
  expect(asked()).toBe(0);
  // The Delete key asks the same way.
  const cell = screen.getAllByRole('gridcell', { name: `Name: ${who}` })[0]!;
  cell.focus();
  await user.keyboard('{Delete}');
  expect(asked()).toBe(1);
  expect(text()).not.toMatch(/is off .*’s sheet/);
  await user.keyboard('{Escape}');
  expect(buttons(/^Remove .* from the sheet$/)).toHaveLength(all);
  await tap(x);
  await user.keyboard('{Enter}');
  expect(buttons(/^Remove .* from the sheet$/)).toHaveLength(all - 1);
});

it('the PC: someone typed but not saved can be added or cleared from their row', async () => {
  await sheet('pc');
  await user.keyboard('Rosa Whitmore');
  await user.type(screen.getByRole('textbox', { name: 'Time' }), '5:30');
  await tap('Clear Rosa Whitmore, not saved yet');
  await tap('Keep Rosa Whitmore');
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveProperty('value', 'Rosa Whitmore');
  await tap('Clear Rosa Whitmore, not saved yet');
  await tap('Yes, clear Rosa Whitmore');
  expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
  await tap('Put it back');
  await tap('Add Rosa Whitmore');
  expect(text()).toMatch(/Rosa is on .*sheet/);
});

it('the phone: a tap on a name opens everything to fix, and a wrong time says why', async () => {
  await sheet('phone');
  await tap(/: fix or open$/);
  const time = screen.getByRole('textbox', { name: /^Time/ });
  await user.clear(time);
  await user.type(time, 'banana{Enter}');
  expect(screen.getByRole('alert').textContent).toMatch(/time/i);
  const notes = screen.getByRole('textbox', { name: /^Notes/ });
  await user.clear(notes);
  await user.type(notes, 'gate code 4411');
  await tap('Done');
  expect(text()).toMatch(/gate code 4411/);
});

it('booking someone who is already on a sheet moves them, unless he keeps both', async () => {
  await sheet('pc');
  const who = nameOf(buttons(/^Remove .* from the sheet$/)[0]!);
  const on = () => buttons(new RegExp(`^Remove ${who} from the sheet$`)).length;
  expect(on()).toBe(1);
  await user.keyboard(who);
  const suggested = within(document.querySelector<HTMLElement>('.fb-l')!).getByRole('button', { name: who });
  await user.click(suggested);
  expect(text()).toMatch(/Booked /);
  await user.type(screen.getByRole('textbox', { name: 'Time' }), 'fri 7{Enter}');
  expect(text()).toMatch(/instead of/);
  expect(on()).toBe(1);
  await tap('Keep both times');
  expect(on()).toBe(2);
});

it('a stop: They cancelled takes them off the day, with Undo', async () => {
  render(<PhoneApp initial={initial} fixedNow={now} />);
  await user.click(screen.getByRole('button', { name: 'Today' }));
  await tap(/^They cancelled/);
  expect(text()).toMatch(/Saved: off your day/);
  await tap(/^Undo/);
  expect(buttons(/^They cancelled/)).toHaveLength(1);
});
