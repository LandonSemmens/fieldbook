// @vitest-environment jsdom
/** Changing the hours right from the sheet, on the PC and the phone. */
import { buildSeed } from '@fieldbook/core/seed';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { forgetStores } from '../src/calls/lineStore';
import type { AppData } from '../src/data';
import { DesktopApp } from '../src/screens/DesktopApp';
import { PhoneApp } from '../src/screens/PhoneApp';

const DAY = '2026-12-24';
const now = new Date(`${DAY}T14:20:00`);
let user: ReturnType<typeof userEvent.setup>;
beforeEach(() => {
  localStorage.clear();
  forgetStores();
  user = userEvent.setup();
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});
afterEach(cleanup);
const text = () => document.body.textContent!;
const tap = (name: string | RegExp, i = 0) => user.click(screen.getAllByRole('button', { name })[i]!);

describe.each(['pc', 'phone'] as const)('the hours on a sheet: %s', (kind) => {
  const has = (slot: string) => (kind === 'pc' ? screen.getByRole('grid') : document.querySelector('.fb-ps')!).textContent!.includes(slot);
  const open = () => tap(kind === 'pc' ? /^Hours for / : 'Change the hours');
  const start = async () => {
    const App = kind === 'pc' ? DesktopApp : PhoneApp;
    render(<App initial={buildSeed(DAY) as unknown as AppData} fixedNow={now} />);
    await tap('Calls');
  };
  /** The two weekday buttons over the sheet. */
  const day = async (i: number) => user.click(within(screen.getByRole('group', { name: 'Which sheet' })).getAllByRole('button')[i]!);

  it('an hour later for just this day. Undo takes it back', async () => {
    await start();
    const was = screen.getByRole('group', { name: 'Which sheet' }).textContent;
    await open();
    await tap(/An hour earlier/);
    await tap('Save hours');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(text()).toMatch(/New hours for /);
    // The first slot of the day is an hour before the usual first one.
    expect(has('11am-12pm') || has('7am-8am')).toBe(true);
    expect(screen.getByRole('group', { name: 'Which sheet' }).textContent).toBe(was);
    await day(1);
    expect(has('11am-12pm') && has('12pm-3pm')).toBe(false);
    await day(0);
    await tap(/^Undo/);
    expect(has('11am-12pm') && has('12pm-3pm')).toBe(false);
  });
  it('Back to usual shows only on a day with its own hours', async () => {
    await start();
    await open();
    expect(screen.queryByRole('button', { name: 'Back to usual' })).toBeNull();
    await tap(/An hour later/);
    await tap('Save hours');
    expect(has('9pm-10pm') || has('4pm-5pm')).toBe(true);
    await open();
    await tap('Back to usual');
    expect(text()).toMatch(/is back to your usual hours/);
  });
  it('12-3 split by the hour: everyone with an exact time goes in theirs, and Undo puts them back', async () => {
    await start();
    const was = kind === 'pc' ? screen.getByRole('grid').textContent : document.querySelector('.fb-ps')!.textContent;
    if (!was!.includes('12pm-3pm')) await day(1);
    const before = document.querySelector(kind === 'pc' ? '[role=grid]' : '.fb-ps')!.textContent;
    await open();
    await tap('Split into 1-hour slots');
    expect(screen.queryByRole('button', { name: 'Split into 1-hour slots' })).toBeNull();
    await tap('Every weekday');
    await tap('Save hours');
    expect(text()).toMatch(/New hours for every weekday/);
    expect(has('12pm-3pm')).toBe(false);
    expect(has('2pm-3pm')).toBe(true);
    await tap(/^Undo/);
    expect(document.querySelector(kind === 'pc' ? '[role=grid]' : '.fb-ps')!.textContent).toBe(before);
  });
  it('says why it can’t be saved, and keeps what he set', async () => {
    await start();
    await open();
    const box = screen.getByRole('dialog');
    fireEvent.change(within(box).getByLabelText(/slot 1 ends$/), { target: { value: '16:30' } });
    await tap('Save hours');
    expect(within(box).getByRole('alert').textContent).toMatch(/overlap|has to end/);
    expect((within(box).getByLabelText(/slot 1 ends$/) as HTMLInputElement).value).toBe('16:30');
  });
});
