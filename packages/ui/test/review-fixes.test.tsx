// @vitest-environment jsdom
/** Recording anyone he calls, and a Review page that waits for the words and grades a booking call. Made-up people. */
import { buildSeed } from '@fieldbook/core/seed';
import { DEFAULT_SETTINGS, saveGroup } from '@fieldbook/core/settings';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { forgetStores, lineStore } from '../src/calls/lineStore';
import type { AppData } from '../src/data';
import { demoReviewApi, type ReviewApi } from '../src/review/api';
import { DesktopApp } from '../src/screens/DesktopApp';

const DAY = '2026-12-24';
const now = new Date(`${DAY}T16:30:00`);
const seed = buildSeed(DAY) as unknown as AppData;
const withRecording = (start: 'call' | 'hand' = 'call'): AppData => ({
  ...seed,
  settings: saveGroup(seed.settings, 'recording', { ...DEFAULT_SETTINGS.recording, on: true, chosen: true, start }, { ownerId: seed.ownerId, now, newId: () => crypto.randomUUID() }).rows,
});

beforeEach(() => {
  localStorage.clear();
  forgetStores();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  Element.prototype.scrollIntoView = () => {};
});
afterEach(() => (cleanup(), vi.unstubAllGlobals()));

function open(data: AppData) {
  const api = demoReviewApi(DAY, data.leads);
  const startRecording = vi.fn<ReviewApi['startRecording']>(async () => {});
  const dial = vi.fn(async () => true);
  render(<DesktopApp initial={data} fixedNow={now} review={{ ...api, startRecording, dial }} />);
  return { startRecording, dial };
}
const tap = async (phone: string) => {
  const a = document.createElement('a');
  a.href = `tel:${phone}`;
  document.body.append(a);
  a.click();
  a.remove();
  await new Promise((r) => setTimeout(r, 50));
};

it('records someone he is calling for the first time, with what he typed', async () => {
  const data = withRecording();
  lineStore(data.ownerId).set({ line: { ...lineStore(data.ownerId).get().line, phone: '251-555-0177', name: 'Pat Quill', sponsor: 'Gina Boyd', address: '12 Pecan St' } });
  const { startRecording } = open(data);
  await tap('2515550177');
  await waitFor(() => expect(startRecording).toHaveBeenCalledTimes(1));
  const p = startRecording.mock.calls[0]![0];
  expect(p).toMatchObject({ lead_id: '', lead_name: 'Pat Quill', phone: '2515550177', script_name: 'Referral', watch_hangup: true });
  expect(p.hints).toEqual(expect.arrayContaining(['Pat Quill', 'Gina Boyd', 'Pecan St']));
});

it('asks first when a new number looks to be in Florida, and never records Do not call', async () => {
  const data = withRecording();
  const marked = { ...data, leads: data.leads.map((l, i) => (i === 0 ? { ...l, phone: '251-555-0178', do_not_call: 1 } : l)) };
  const { startRecording, dial } = open(marked as AppData);
  await tap('8505550123');
  expect(await screen.findByRole('alertdialog')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'They agreed, start recording' })).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Don’t record' }));
  await tap('2515550178');
  expect(dial).toHaveBeenCalled();
  expect(startRecording).not.toHaveBeenCalled();
});

/** From the real list: while Review is still opening, the calls saved in Fieldbook stand in for it. */
const openCall = async (name: string) => {
  await screen.findByRole('heading', { name: 'Recorded calls' });
  await userEvent.click(screen.getByText(name, { selector: '.fb-rv__name' }));
};

it('says nothing about a call until its words are written out', async () => {
  open(seed);
  await userEvent.click(screen.getByRole('button', { name: 'Review' }));
  await openCall('Marissa Tate');
  await screen.findByRole('heading', { name: 'Call with Marissa Tate' });
  expect(await screen.findByText('These show once the words are written out.')).toBeTruthy();
  for (const name of [/^Objections/, 'Coaching']) {
    await userEvent.click(screen.getByRole('tab', { name }));
    expect(screen.getByText(/Writing out the words…/, { selector: '.fb-rv__ledger b' })).toBeTruthy();
    expect(screen.queryByText(/No objections came up/)).toBeNull();
  }
  expect(screen.queryByText('Not heard')).toBeNull();
});

it('grades a booking call by its steps, with pushback from the live rules and his own line', async () => {
  open(seed);
  await userEvent.click(screen.getByRole('button', { name: 'Review' }));
  await openCall('Dana Whitfield');
  await screen.findByText('Gave two times to pick from');
  const steps = screen.getByRole('region', { name: 'Booking steps' });
  expect(within(steps).getByText('Gave two times to pick from').parentElement!.textContent).toContain('Said');
  expect(within(steps).queryByText(/sale|plan/i)).toBeNull();
  await userEvent.click(screen.getByRole('tab', { name: 'Objections (1)' }));
  expect(screen.getByText('Has insurance')).toBeTruthy();
  expect(screen.getByText(/Your line for this:/).textContent).not.toMatch(/\{\w+\}/);
});

it('pastes a script in, picks it for those people, and Undo takes it back', async () => {
  open(seed);
  await userEvent.click(screen.getByRole('button', { name: 'More' }));
  await userEvent.click(await screen.findByRole('button', { name: /^Scripts/ }));
  await userEvent.click(await screen.findByRole('button', { name: 'Paste a script' }));
  await userEvent.click(screen.getByRole('textbox', { name: /Your script/ }));
  await userEvent.paste('# My referral\nFor: referral\n\nIntro: Hi {first}.\n\nTwo times: {time1} or {time2}?');
  await userEvent.click(screen.getByRole('button', { name: 'Add My referral (2 steps)' }));
  expect((screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe('My referral');
  expect(screen.getByRole('button', { name: 'Referral', pressed: true })).toBeTruthy();
  await userEvent.click(within(screen.getByText('Added My referral.').parentElement!).getByRole('button', { name: 'Undo' }));
  expect(screen.queryByRole('button', { name: 'My referral' })).toBeNull();
});

it('pastes the first script in when there are none yet, and Undo takes it back', async () => {
  open({ ...seed, scripts: [], script_steps: [] });
  await userEvent.click(screen.getByRole('button', { name: 'More' }));
  await userEvent.click(await screen.findByRole('button', { name: /^Scripts/ }));
  await screen.findByText('No scripts yet.');
  await userEvent.click(screen.getByRole('button', { name: 'Paste a script' }));
  await userEvent.click(screen.getByRole('textbox', { name: /Your script/ }));
  await userEvent.paste('# My referral\nFor: referral\n\nIntro: Hi {first}.');
  await userEvent.click(screen.getByRole('button', { name: 'Add My referral (1 step)' }));
  expect((screen.getByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe('My referral');
  await userEvent.click(within(screen.getByText('Added My referral.').parentElement!).getByRole('button', { name: 'Undo' }));
  await screen.findByText('No scripts yet.');
});

it('takes the paste Undo away once he changes something else', async () => {
  open(seed);
  await userEvent.click(screen.getByRole('button', { name: 'More' }));
  await userEvent.click(await screen.findByRole('button', { name: /^Scripts/ }));
  await userEvent.click(await screen.findByRole('button', { name: 'Paste a script' }));
  await userEvent.click(screen.getByRole('textbox', { name: /Your script/ }));
  await userEvent.paste('# My referral\nFor: referral\n\nIntro: Hi {first}.');
  await userEvent.click(screen.getByRole('button', { name: 'Add My referral (1 step)' }));
  await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), ' 2');
  expect(screen.queryByText('Added My referral.')).toBeNull();
  expect(screen.getByRole('button', { name: 'My referral 2' })).toBeTruthy();
});
