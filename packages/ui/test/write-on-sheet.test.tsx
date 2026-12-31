// @vitest-environment jsdom
/** Writing right on the day sheet: click a row and type, like the paper. Nothing he wrote is lost, and nothing lands on the wrong time. */
import { buildSeed } from '@fieldbook/core/seed';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { forgetStores } from '../src/calls/lineStore';
import type { AppData } from '../src/data';
import { DesktopApp } from '../src/screens/DesktopApp';
import { PhoneApp } from '../src/screens/PhoneApp';

const DAY = '2026-12-24';
const now = new Date(`${DAY}T14:20:00`);
const seed = buildSeed(DAY) as unknown as AppData;
/** Nobody booked: every row is open. */
const blank = { ...seed, appointments: [], route_stops: [] } as AppData;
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
const pc = async (data = blank) => {
  render(<DesktopApp initial={data} fixedNow={now} />);
  await user.click(screen.getByRole('button', { name: 'Calls' }));
};
const cell = (row: number, col: number) => document.querySelector<HTMLElement>(`[data-at="${row},${col}"]`)!;
const box = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const status = () => screen.getByRole('region', { name: 'On the line' }).textContent!;
const slotOf = (el: Element) => el.closest('tr')!.querySelector('.fb-c-pagetime')!.textContent!;
const ended = (name: string) => screen.getAllByRole<HTMLButtonElement>('button', { name: new RegExp(`${name}$`) })[0]!;

describe('the PC', () => {
  it('opens the row he clicks, in the box he clicked, and Enter puts them on it', async () => {
    await pc();
    expect(status()).toContain('Click a row and start typing.');
    const time = slotOf(cell(4, 2));
    await user.click(cell(4, 2));
    expect(document.activeElement).toBe(box('Address'));
    expect(slotOf(box('Address'))).toContain(time);
    expect(ended('No answer').disabled).toBe(true);
    await user.keyboard('9 Birch Ln');
    await user.click(box('Name'));
    await user.keyboard('Rosa Whitmore{Enter}');
    expect(text()).toMatch(/Rosa is on Friday’s sheet/);
    expect(slotOf(screen.getAllByText('Rosa Whitmore').find((e) => e.closest('table'))!)).toContain(time);
  });

  it('clicking another row writes the first one down and starts the next', async () => {
    await pc();
    await user.click(cell(0, 1));
    await user.keyboard('Rosa Whitmore');
    await user.click(cell(4, 1));
    expect(text()).toMatch(/Rosa is on/);
    expect(box('Name').value).toBe('');
    await user.keyboard('Jon Pratt{Enter}');
    expect(screen.getAllByRole('button', { name: /^Remove .* from the sheet$/ })).toHaveLength(2);
  });

  it('puts someone from the call list on the row he clicks, ready for the exact time', async () => {
    await pc(seed);
    await user.click(screen.getByRole('button', { name: /^Call list/ }));
    const who = document.querySelector('.fb-desk__drawer .fb-who__name')!.textContent!;
    await user.click(document.querySelector('.fb-desk__drawer .fb-who__open')!);
    expect(document.querySelector('.fb-desk__drawer')).toBeNull();
    expect(status()).toContain(who);
    expect(status()).toContain('Click the time they want.');
    await user.click(document.querySelector('.fb-live__row--blank [data-at]')!);
    expect(document.activeElement).toBe(box('Time'));
    expect(box('Name').value).toBe(who);
    await user.keyboard('{Enter}');
    expect(text()).toMatch(new RegExp(`${who.split(' ')[0]} is on `));
  });

  it('a time that makes no sense keeps the row and his words, and says why', async () => {
    await pc();
    await user.click(cell(4, 0));
    const time = slotOf(box('Time'));
    await user.keyboard('banana{Tab}');
    expect(document.activeElement).toBe(box('Name'));
    expect(box('Time').value).toBe('banana');
    expect(slotOf(box('Time'))).toContain(time);
    await user.keyboard('Rosa Whitmore{Enter}');
    expect(status()).toMatch(/Type the time like 5:30/);
    await user.clear(box('Time'));
    await user.keyboard('{Enter}');
    expect(text()).toMatch(/Rosa is on/);
  });

  it('a day in the Time box takes the row, and the keyboard, to that day’s sheet', async () => {
    await pc();
    await user.click(cell(4, 0));
    await user.keyboard('sat 9{Tab}');
    expect(document.activeElement).toBe(box('Name'));
    expect(screen.getByRole('grid').getAttribute('aria-label')).toMatch(/Saturday|Sat/);
    await user.keyboard('Rosa Whitmore{Enter}');
    expect(text()).toMatch(/Rosa is on Saturday’s sheet/);
  });

  it('Call back asks which day: the time of the row he is on is not one', async () => {
    await pc();
    await user.click(cell(4, 1));
    await user.keyboard('Rosa Whitmore');
    await user.click(ended('Call back'));
    expect(text()).not.toMatch(/Rosa back/);
    // They are still on their row while it asks.
    expect(box('Name').value).toBe('Rosa Whitmore');
    await user.keyboard('mon 4{Enter}');
    expect(text()).toMatch(/Call Rosa back Mon, 4 pm/);
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
  });

  it('Call ended takes them off the row and still saves the call', async () => {
    await pc();
    await user.click(cell(0, 1));
    await user.keyboard('Rosa Whitmore');
    await user.click(ended('Voicemail'));
    expect(text()).toMatch(/Rosa: voicemail. Counted as a dial./);
    expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Undo/ }));
    expect(box('Name').value).toBe('Rosa Whitmore');
  });

  it('nothing written: going to another row leaves nothing behind', async () => {
    await pc();
    await user.click(cell(0, 1));
    await user.click(cell(6, 1));
    expect(document.querySelectorAll('.fb-live__row--line')).toHaveLength(1);
    expect(text()).not.toMatch(/set aside|sheet,/);
  });

  it('shows only what he picked around the sheet, and keeps it', async () => {
    await pc();
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'What shows here' }));
    await user.click(screen.getByRole('switch', { name: 'Your script' }));
    await user.click(screen.getByRole('switch', { name: 'Call list button' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('switch', { name: 'Your script' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Call list/ })).toBeNull();
  });
});

describe('the phone', () => {
  const phone = async (data = blank) => {
    render(<PhoneApp initial={data} fixedNow={now} />);
    await user.click(screen.getByRole('button', { name: 'Calls' }));
  };
  it('a tap on a time opens it with the keyboard on the name, and Call ended saves the call without a booking', async () => {
    await phone();
    await user.click(screen.getAllByRole('button', { name: /^Open, / })[2]!);
    expect(document.activeElement).toBe(box('Name'));
    await user.keyboard('Rosa Whitmore');
    await user.click(screen.getByRole('button', { name: 'Call ended' }));
    await user.click(screen.getByRole('button', { name: 'Not interested' }));
    expect(text()).toMatch(/Rosa: not interested/);
    expect(screen.queryByRole('button', { name: /fix or open$/ })).toBeNull();
  });
  it('tapping another time writes the first one down', async () => {
    await phone();
    await user.click(screen.getAllByRole('button', { name: /^Open, / })[2]!);
    await user.keyboard('Rosa Whitmore');
    await user.click(screen.getAllByRole('button', { name: /^Open, / })[4]!);
    expect(text()).toMatch(/Rosa is on/);
    expect(box('Name').value).toBe('');
  });
});
