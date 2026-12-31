// @vitest-environment jsdom
/**
 * The fewest taps (his rule, 2026-12-24). Each job is done on the real
 * screens, every click is counted, and more than agreed fails. Typing, Tab
 * and Enter are not clicks.
 */
import { buildSeed } from '@fieldbook/core/seed';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetStores } from '../src/calls/lineStore';
import type { AppData } from '../src/data';
import { DesktopApp } from '../src/screens/DesktopApp';
import { PhoneApp } from '../src/screens/PhoneApp';

const DAY = '2026-12-24';
const now = new Date(`${DAY}T14:20:00`);
const initial = buildSeed(DAY) as unknown as AppData;
let clicks = 0;
let user: ReturnType<typeof userEvent.setup>;
let copied: string[] = [];
const count = () => clicks++;
/** jsdom doesn't dial or drive. */
const stay = (e: Event) => (e.target as Element).closest?.('a[href]') && e.preventDefault();

beforeEach(() => {
  localStorage.clear();
  forgetStores();
  user = userEvent.setup();
  copied = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => void copied.push(t) } });
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  window.print = vi.fn();
  document.addEventListener('click', count, true);
  document.addEventListener('click', stay);
});
afterEach(() => {
  document.removeEventListener('click', count, true);
  document.removeEventListener('click', stay);
  cleanup();
});

const pc = () => render(<DesktopApp initial={initial} fixedNow={now} />);
const phone = () => render(<PhoneApp initial={initial} fixedNow={now} />);
/** Getting to the page isn't the job. */
const go = async (tab: string) => {
  await user.click(screen.getByRole('button', { name: tab }));
  clicks = 0;
};
const tap = (name: string | RegExp, i = 0) => user.click(screen.getAllByRole('button', { name })[i]!);
const text = () => document.body.textContent!;

describe('on the PC', () => {
  it('books someone new with Enter alone, and Undo takes them off', async () => {
    pc();
    await go('Calls');
    // Nothing is clicked: the first letter starts a row.
    await user.keyboard('Rosa Whitmore');
    await user.type(screen.getByRole('textbox', { name: 'Time' }), 'fri 5:30');
    await user.type(screen.getByRole('textbox', { name: 'Address' }), '12 Elm St');
    await user.type(screen.getByRole('textbox', { name: 'Phone' }), '2515550177');
    clicks = 0;
    await user.keyboard('{Enter}');
    expect(clicks).toBe(0);
    expect(text()).toMatch(/Rosa is on Friday’s sheet/);
    await tap(/undo/i);
    expect(text()).not.toMatch(/Rosa is on/);
  });
  it('sets a callback in 2 and logs no answer in 1', async () => {
    pc();
    await go('Calls');
    await user.keyboard('Rosa Whitmore');
    clicks = 0;
    await tap(/callback|call back/i, screen.getAllByRole('button', { name: /callback|call back/i }).findIndex((b) => b.closest('.fb-l')));
    await tap(/^Mon/, 0);
    expect(clicks).toBeLessThanOrEqual(2);
    expect(text()).toMatch(/Rosa back/);
    await user.keyboard('Jon Pratt');
    clicks = 0;
    await tap(/no answer/i);
    expect(clicks).toBe(1);
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
    expect(text()).toMatch(/Jon: no answer/);
  });
  it('prints in 1', async () => {
    pc();
    await go('Calls');
    await tap(/^Print/);
    expect(clicks).toBe(1);
    expect(window.print).toHaveBeenCalledTimes(1);
  });
  it('a half-filled line is there after another page, and after closing the app', async () => {
    const first = pc();
    await go('Calls');
    await user.keyboard('Rosa Whitmore');
    await go('People');
    await go('Calls');
    expect((screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe('Rosa Whitmore');
    first.unmount();
    forgetStores();
    pc();
    await go('Calls');
    expect((screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe('Rosa Whitmore');
  });
});

describe('on the phone', () => {
  it('books someone new in 2: the time, then Done', async () => {
    phone();
    await go('Calls');
    await tap(/^Open, /);
    await user.keyboard('Rosa Whitmore');
    await tap('Done');
    expect(clicks).toBe(2);
    expect(text()).toMatch(/Rosa is on .* sheet/);
    // The next person is up, with Call.
    expect(document.querySelector('.fb-nextrow a')).not.toBeNull();
  });
  it('books someone from the call list in 4: the list, them, the time, Done', async () => {
    phone();
    await go('Calls');
    await tap(/^Call list/);
    await user.click(document.querySelector('.fb-who__open')!);
    await tap(/^Open, /);
    await tap('Done');
    expect(clicks).toBe(4);
    expect(text()).toMatch(/ is on .* sheet/);
  });
  it('sets a callback in 2, no answer in 1, and calls the next person in 1', async () => {
    phone();
    await go('Calls');
    await user.click(document.querySelector('.fb-nextrow a')!);
    expect(clicks).toBe(1);
    expect(screen.getByRole('region', { name: 'On the line' })).toBeTruthy();
    clicks = 0;
    await tap('No answer');
    expect(clicks).toBe(1);
    await user.click(document.querySelector('.fb-nextrow a')!);
    clicks = 0;
    await tap('Call back');
    await tap('Tomorrow');
    expect(clicks).toBe(2);
    expect(text()).toMatch(/back tomorrow/);
  });
  it('directions to the next stop in 1, and a sale closed with its message copied in 1', async () => {
    phone();
    await go('Today');
    const drive = document.querySelector<HTMLAnchorElement>('.fb-phone__bar a.fb-f-go')!;
    expect(drive.href).toMatch(/^https?:/);
    await user.click(drive);
    expect(clicks).toBe(1);
    await user.type(screen.getByRole('textbox', { name: /Sale/ }), '42');
    clicks = 0;
    await act(async () => tap(/^Closed$/));
    expect(clicks).toBe(1);
    expect(copied).toHaveLength(1);
    expect(copied[0]).toMatch(/42/);
    expect(copied[0]).not.toMatch(/virt/);
    expect(text()).toMatch(/Saved: Closed/);
    expect(document.querySelector('.fb-phone__bar a.fb-f-go')).not.toBeNull();
    // A misclick costs nothing: the amount is still typed in.
    await tap(/Undo/);
    expect((screen.getByRole('textbox', { name: /Sale/ }) as HTMLInputElement).value).toBe('42');
  });
  it('prints the sheet in 1', async () => {
    phone();
    await go('Calls');
    await tap(/Print/);
    expect(clicks).toBe(1);
    await vi.waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
  });
  it('marks a house not home and is at the next one in 1', async () => {
    phone();
    await go('Knock');
    const num = () => Number((screen.getByRole('textbox', { name: 'House number' }) as HTMLInputElement).value);
    const was = num();
    await tap('Not home');
    expect(clicks).toBe(1);
    expect(num()).toBe(was + 2);
  });
  it('a stop’s counts are still there after another tab', async () => {
    phone();
    await go('Today');
    await user.type(screen.getByRole('textbox', { name: /Sale/ }), '42');
    await go('Calls');
    await go('Today');
    expect((screen.getByRole('textbox', { name: /Sale/ }) as HTMLInputElement).value).toBe('42');
  });
});
