// @vitest-environment jsdom
/** Settings: every page listed once, nothing hidden, and each one opens. */
import { buildSeed } from '@fieldbook/core/seed';
import { DEFAULT_SETTINGS, GROUPS } from '@fieldbook/core/settings';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AppData } from '../src/data';
import { DesktopApp } from '../src/screens/DesktopApp';
import { PhoneApp } from '../src/screens/PhoneApp';
import { ELSEWHERE, PAGE_WORDS, pageChanged, SETTINGS_SECTIONS } from '../src/screens/settingsList';

const DAY = '2026-12-24';
const now = new Date(`${DAY}T14:20:00`);
const initial = buildSeed(DAY) as unknown as AppData;
const shell = [{ id: 'shell', label: 'The shell page', hint: 'Its own row', icon: 'settings' as const, render: () => <p>From the shell</p> }];
const rows = SETTINGS_SECTIONS.flatMap((s) => s.rows);

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});
afterEach(cleanup);

const tap = (name: string | RegExp) => userEvent.click(screen.getAllByRole('button', { name })[0]!);
const heading = (name: string) => screen.findByRole('heading', { name });
const part = (title: string) => within(screen.getByRole('heading', { name: title }).parentElement!);

describe('the list', () => {
  it('has every group once, here or on the page it is about, and Calling hours', () => {
    expect([...rows.map((r) => r.id), ...Object.keys(ELSEWHERE)].sort()).toEqual([...GROUPS, 'hours'].sort());
    expect(Object.keys(PAGE_WORDS).sort()).toEqual([...GROUPS, 'hours'].sort());
  });
  it('marks Reminders and Calling hours apart, though they are saved together', () => {
    const early = { ...DEFAULT_SETTINGS, reminders: { ...DEFAULT_SETTINGS.reminders, noCallBefore: '09:00' } };
    const loud = { ...DEFAULT_SETTINGS, reminders: { ...DEFAULT_SETTINGS.reminders, minutes: 30 } };
    expect([pageChanged('hours', early), pageChanged('reminders', early)]).toEqual([true, false]);
    expect([pageChanged('hours', loud), pageChanged('reminders', loud)]).toEqual([false, true]);
    expect(rows.filter((r) => pageChanged(r.id, DEFAULT_SETTINGS))).toEqual([]);
  });
});

describe.each([
  ['PC', () => render(<DesktopApp initial={initial} fixedNow={now} moreItems={shell} />)],
  ['phone', () => render(<PhoneApp initial={initial} fixedNow={now} phoneItems={shell} />)],
] as const)('on the %s', (_, open) => {
  const settings = async () => (open(), await tap('More'), await tap(/^Settings/));

  it('opens every page and comes back to the list', async () => {
    await settings();
    for (const r of rows) {
      await tap(new RegExp(`^${PAGE_WORDS[r.id].title}`));
      await heading(PAGE_WORDS[r.id].title);
      expect(await screen.findByRole('button', { name: /Put back the usual/ })).toBeTruthy();
      await tap(/^(Back to )?Settings$/);
      await heading('Calls');
    }
  }, 30_000);
  it('has sign in, lock, backup and the shell’s own page in the last part', async () => {
    await settings();
    const mine = part(screen.getAllByRole('heading').at(-1)!.textContent!);
    for (const name of [/^Sync and account/, /^Lock and devices/, /^Backup and spreadsheet/]) expect(mine.getByRole('button', { name })).toBeTruthy();
    await userEvent.click(mine.getByRole('button', { name: /^The shell page/ }));
    expect(screen.getByText('From the shell')).toBeTruthy();
    await tap(/^(Back to )?Settings$/);
    await heading('Calls');
  });
  it('puts Reminders back without touching his calling hours', async () => {
    await settings();
    await tap(/^Calling hours/);
    await userEvent.click(await screen.findByRole('switch', { name: /early or late/ }));
    await tap(/^(Back to )?Settings$/);
    await tap(/^Reminders/);
    await userEvent.click(await screen.findByRole('switch', { name: /^Visits/ }));
    await tap(/Put back the usual/);
    await tap(/Tap again/);
    await tap(/^(Back to )?Settings$/);
    const said = (name: RegExp) => screen.getByRole('button', { name }).textContent;
    expect(said(/^Calling hours/)).toMatch(/Changed/);
    expect(said(/^Reminders/)).not.toMatch(/Changed/);
  });
});
