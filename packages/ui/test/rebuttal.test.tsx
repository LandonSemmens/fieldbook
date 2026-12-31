// @vitest-environment jsdom
/** The line for pushback on the real screens: it comes up with no clicks, on the phone it is one tap, and what must not leave doesn't. */
import { saveGroup, DEFAULT_SETTINGS } from '@fieldbook/core/settings';
import { buildSeed } from '@fieldbook/core/seed';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { forgetStores } from '../src/calls/lineStore';
import { type AppData, makeCtx } from '../src/data';
import { demoReviewApi, type LiveHeard, type ReviewApi } from '../src/review/api';
import { DesktopApp } from '../src/screens/DesktopApp';
import { PhoneApp } from '../src/screens/PhoneApp';

const DAY = '2026-12-24';
const now = new Date(`${DAY}T14:20:00`);
const seed = buildSeed(DAY) as unknown as AppData;
let clicks = 0;
const count = () => clicks++;

beforeEach(() => {
  localStorage.clear();
  forgetStores();
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  document.addEventListener('click', count, true);
});
afterEach(() => {
  document.removeEventListener('click', count, true);
  cleanup();
});

/** A call being recorded, where they say these things. */
function onACall(said: string[], initial = seed) {
  const api = demoReviewApi(DAY, seed.leads, { recording: true });
  const live = vi.fn(async (rev: number): Promise<LiveHeard> => {
    const lines = said.map((text, i) => ({ id: i + 1, start: i * 8, end: i * 8 + 3, text, done: true }));
    return { call: 'c1', state: 'listening', paused: false, rev: lines.length, lines: lines.slice(rev) };
  });
  const line = vi.fn(async () => ({ line: 'I hear you. Would {day} at {time1} or {time2} be better?', why: '' }) as { line: string | null; why: string });
  const mine: ReviewApi = { ...api, live, ai: { ...api.ai!, line } };
  render(<DesktopApp initial={initial} fixedNow={now} review={mine} />);
  return { live, line, mine };
}
const calls = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Calls' }));
  clicks = 0;
};
const card = () => document.querySelector('.fb-reb');

it('comes up by itself, with the AI line under it', async () => {
  const { line } = onACall(['Hey, how are you?', 'I don’t know if I have time.']);
  await calls();
  await waitFor(() => expect(card()?.textContent).toContain('everybody’s busy'));
  expect(card()!.textContent).toContain('I don’t know if I have time.');
  await waitFor(() => expect(card()!.textContent).toContain('I hear you. Would'));
  expect(card()!.textContent).not.toMatch(/\{\w+\}/);
  expect(line).toHaveBeenCalledTimes(1);
  expect(clicks).toBe(0);
});

it('shows nothing when they are only talking', async () => {
  const { live } = onACall(['Hey, how are you?', 'Thursday works for me.']);
  await calls();
  await waitFor(() => expect(live.mock.calls.length).toBeGreaterThan(1));
  expect(card()).toBeNull();
});

it('asked to stop: no pitch, nothing sent, and one click marks it', async () => {
  const { line } = onACall(['Take me off your list.']);
  await calls();
  await waitFor(() => expect(card()?.textContent).toContain('take you off my list'));
  await userEvent.click(screen.getByRole('button', { name: 'Mark do not call' }));
  expect(screen.getByRole('region', { name: 'On the line' }).textContent).toContain('Notes: DNC');
  expect(clicks).toBe(1);
  expect(line).not.toHaveBeenCalled();
});

it('never sends health or a loss to the AI', async () => {
  const { line } = onACall(['I’ve been turned down before.', 'My husband just passed away.']);
  await calls();
  await waitFor(() => expect(card()?.textContent).toContain('so sorry'));
  expect(line).not.toHaveBeenCalled();
});

it('does not listen while he has it off', async () => {
  const off = { ...seed, settings: saveGroup(seed.settings, 'rebuttals', { ...DEFAULT_SETTINGS.rebuttals, listen: false }, makeCtx(seed, now)).rows };
  const { live } = onACall(['I don’t have time.'], off);
  await calls();
  await new Promise((r) => setTimeout(r, 500));
  expect(live).not.toHaveBeenCalled();
});

it('says so when this Call Review can’t listen, and a tap still works', async () => {
  const api = demoReviewApi(DAY, seed.leads, { recording: true });
  render(<DesktopApp initial={seed} fixedNow={now} review={{ ...api, live: async () => Promise.reject(new Error('404')) }} />);
  await calls();
  await screen.findByText(/Can’t listen on this call/);
  await userEvent.click(screen.getByRole('button', { name: 'Money' }));
  expect(card()?.textContent).toContain('you don’t have to buy anything');
});

it('is always there on the PC, unless he turned it off', async () => {
  render(<DesktopApp initial={seed} fixedNow={now} />);
  await calls();
  expect(screen.getByText('They said:')).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'What shows here' }));
  await userEvent.click(screen.getByRole('switch', { name: 'Pushback buttons' }));
  expect(screen.queryByText('They said:')).toBeNull();
});

it('is one tap on the phone', async () => {
  render(<PhoneApp initial={seed} fixedNow={now} />);
  await calls();
  await userEvent.click(screen.getByRole('button', { name: 'They said' }));
  clicks = 0;
  await userEvent.click(screen.getByRole('button', { name: 'No time' }));
  expect(clicks).toBe(1);
  expect(card()?.textContent).toContain('everybody’s busy');
});

it('his own words are the ones that come up', async () => {
  const own = { ...seed, settings: saveGroup(seed.settings, 'rebuttals', { ...DEFAULT_SETTINGS.rebuttals, lines: { time: ['Two minutes, that’s it.'] } }, makeCtx(seed, now)).rows };
  onACall(['I don’t have time.'], own);
  await calls();
  await waitFor(() => expect(card()?.textContent).toContain('Two minutes, that’s it.'));
});
