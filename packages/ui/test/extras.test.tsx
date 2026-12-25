// @vitest-environment jsdom
/** The two small extras: the morning line on Today, and the question before a late call. */
import { buildSeed } from '@fieldbook/core/seed';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetStores } from '../src/calls/lineStore';
import type { AppData } from '../src/data';
import { PhoneApp } from '../src/screens/PhoneApp';

const DAY = '2026-12-24';
const seed = buildSeed(DAY) as unknown as AppData;
/** The morning: nothing on the day has been marked yet. */
const initial = { ...seed, appointments: seed.appointments.map((a) => (a.day === DAY && a.status !== 'cancelled' ? { ...a, status: 'booked' as const } : a)) } as AppData;
const at = (t: string) => new Date(`${DAY}T${t}:00`);
let dialed: string[] = [];
const dial = (e: Event) => {
  const a = (e.target as Element).closest?.('a[href^="tel:"]');
  if (a) (dialed.push(a.getAttribute('href')!), e.preventDefault());
};

beforeEach(() => {
  localStorage.clear();
  forgetStores();
  dialed = [];
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  document.addEventListener('click', dial);
});
afterEach(() => {
  document.removeEventListener('click', dial);
  cleanup();
});

const open = async (time: string, tab = 'Today') => {
  const user = userEvent.setup();
  render(<PhoneApp initial={initial} fixedNow={at(time)} />);
  await user.click(screen.getByRole('button', { name: tab }));
  return user;
};
const callLinks = () => [...document.querySelectorAll<HTMLAnchorElement>('a[href^="tel:"]')];

describe('the morning line', () => {
  it('is on Today in the morning, in one sentence', async () => {
    await open('09:00');
    expect(document.querySelector('.fb-f-brief')?.textContent).toMatch(/This morning.*\d+ stops?/);
  });
  it('is gone by the evening', async () => {
    await open('18:30');
    expect(document.querySelector('.fb-f-brief')).toBeNull();
  });
});

describe('the question before a late call', () => {
  it('lets a call go straight through in his hours', async () => {
    const user = await open('14:20', 'Calls');
    const link = callLinks()[0];
    expect(link).toBeTruthy();
    await user.click(link!);
    expect(dialed).toHaveLength(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
  it('asks at 9:40 pm, and Call anyway dials', async () => {
    const user = await open('21:40', 'Calls');
    const link = callLinks()[0];
    expect(link).toBeTruthy();
    await user.click(link!);
    expect(dialed).toHaveLength(0);
    expect(screen.getByRole('alertdialog').textContent).toMatch(/It is 9:40 pm/);
    await user.click(screen.getByRole('button', { name: 'Call anyway' }));
    expect(dialed).toHaveLength(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
  it('asks again next time, and Not now dials nothing', async () => {
    const user = await open('07:15', 'Calls');
    await user.click(callLinks()[0]!);
    expect(screen.getByRole('alertdialog').textContent).toMatch(/7:15 am/);
    await user.click(screen.getByRole('button', { name: 'Not now' }));
    expect(dialed).toHaveLength(0);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});
