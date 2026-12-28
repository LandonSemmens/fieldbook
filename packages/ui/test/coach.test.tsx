// @vitest-environment jsdom
/** What Claude found, on the screens, and the pieces that came with it: one tap to save, Undo to take it back. */
import { buildSeed } from '@fieldbook/core/seed';
import { demoReviewApi } from '../src/review/api';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { forgetStores } from '../src/calls/lineStore';
import type { AppData } from '../src/data';
import { DesktopApp } from '../src/screens/DesktopApp';
import { PhoneApp } from '../src/screens/PhoneApp';

const DAY = '2026-12-24';
const now = new Date(`${DAY}T17:20:00`);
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
const tap = (name: string | RegExp, i = 0) => user.click(screen.getAllByRole('button', { name })[i]!);
const region = (name: string | RegExp) => screen.getByRole('region', { name });

async function review() {
  render(<DesktopApp initial={initial} fixedNow={now} review={demoReviewApi(DAY, initial.leads, {})} />);
  await tap(/^(Call )?Review$/);
  // The page for one second while Call Review answers has no sound yet: wait for the real one.
  await screen.findByRole('button', { name: 'What to work on' });
}

describe('Call Review on the PC', () => {
  it('opens on one page: one fix, the best and the hardest moment', async () => {
    await review();
    expect(region('Fix this next').textContent).toContain('Locking in the visit');
    expect(within(region('Best moment')).getByRole('button', { name: /^Play 3:41$/ })).toBeTruthy();
    expect(within(region('Hardest moment')).getByRole('button', { name: /^Play 0:40$/ })).toBeTruthy();
    expect(region('What costs you visits').textContent).toContain('Has insurance');
  });
  it('keeps voicemails out of the list until he asks', async () => {
    await review();
    const list = region('Calls');
    expect(list.textContent).not.toContain('Keisha');
    await tap(/^Show 1 voicemail/);
    expect(list.textContent).toContain('Keisha');
  });
  it('puts what they said on their page in one tap, and Undo takes it off', async () => {
    await review();
    const card = region('From the call with Dana');
    expect(within(card).getByLabelText<HTMLInputElement>('Look for').value).toBe('beagle named Scout');
    await user.click(within(card).getByRole('button', { name: 'Save' }));
    expect(screen.queryByRole('region', { name: 'From the call with Dana' })).toBeNull();
    expect(document.body.textContent).toContain('Saved on Dana’s page.');
    await tap('Undo');
    expect(region('From the call with Dana')).toBeTruthy();
  });
  it('adds a winning answer to his lines, once', async () => {
    await review();
    await tap('Add to my lines');
    expect(document.body.textContent).toContain('It comes up first when you hear “Has insurance”');
    expect(screen.queryByRole('button', { name: 'Add to my lines' })).toBeNull();
    await tap('Undo');
    expect(screen.getByRole('button', { name: 'Add to my lines' })).toBeTruthy();
  });
  it('opens a coached call on its coaching, with the numbers put away', async () => {
    await review();
    await tap(/Open Dana’s call/);
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Coaching' }).getAttribute('aria-selected')).toBe('true'));
    await waitFor(() => expect(region(/^Work on next/)).toBeTruthy());
    expect(screen.getByText('Talk time and speed').closest('details')!.open).toBe(false);
    await tap('What to work on');
    expect(region('Fix this next')).toBeTruthy();
  });
});

describe('Calls on the PC', () => {
  it('has the next person to dial, and moves on once he is marked', async () => {
    render(<DesktopApp initial={initial} fixedNow={now} />);
    await tap('Calls');
    const card = () => region('Next call');
    const first = card().textContent!;
    await user.click(within(card()).getByRole('link', { name: /^Call / }));
    expect(screen.queryByRole('region', { name: 'Next call' })).toBeNull(); // on the line now
    await user.keyboard('1');
    await waitFor(() => expect(card().textContent).not.toBe(first));
  });
});

describe('the phone', () => {
  const people = async () => {
    render(<PhoneApp initial={initial} fixedNow={now} />);
    await tap('People');
  };
  it('reads what he says after a visit, and one tap saves it', async () => {
    render(<PhoneApp initial={initial} fixedNow={now} />);
    await tap('Today');
    const box = screen.getAllByLabelText(/^Say how it went/)[0]!;
    await user.type(box, 'Closed, two will kits, six referrals, 52.50. Her son Eli plays ball.');
    const card = region('Say how it went');
    for (const t of ['2 wk', '6 refs', '52.50 bb', 'Note']) expect(card.textContent).toContain(t);
    await user.click(within(card).getByRole('button', { name: /^Save: Closed/ }));
    expect(document.body.textContent).toMatch(/Saved: Closed/);
    expect(screen.getByDisplayValue('Her son Eli plays ball')).toBeTruthy();
    expect(document.body.textContent).toContain('52.50 bb');
  });
  it('has a text ready the moment he taps No show', async () => {
    render(<PhoneApp initial={initial} fixedNow={now} />);
    await tap('Today');
    await tap(/^No show/);
    const link = screen.getByRole<HTMLAnchorElement>('link', { name: /a new time$/ });
    expect(decodeURIComponent(link.href)).toMatch(/^sms:\d+\?&body=Hi \w+.*Sorry I missed you today\. Would .+ at .+ or .+ work better\?$/);
  });
  it('lists who is going cold, and a callback takes them off it', async () => {
    const lead = initial.leads.find((l) => l.name === 'Tasha Reed')!;
    const cold = { ...initial, leads: initial.leads.map((l) => (l === lead ? { ...l, last_met_at: '2026-12-20T18:00:00', phone: '2515550188', do_not_call: 0 } : l)), appointments: initial.appointments.filter((a) => a.lead_id !== lead.id), callbacks: initial.callbacks.filter((c) => c.lead_id !== lead.id), sales: initial.sales.filter((s) => s.lead_id !== lead.id) } as AppData;
    render(<PhoneApp initial={cold} fixedNow={now} />);
    await tap('People');
    const row = () => screen.queryByRole('region', { name: 'Going cold' })?.querySelector('[aria-label="Open Tasha Reed"]')?.closest('.fb-cold__row') as HTMLElement | null;
    expect(row()?.textContent).toContain('Met Sun, Dec 20');
    await user.click(within(row()!).getByRole('button', { name: 'Call tomorrow' }));
    expect(row() ?? null).toBeNull();
  });
  it('shows the same one page, without the sound', async () => {
    await people();
    await tap('More');
    await tap(/^Call Review/);
    expect(region('Fix this next')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Play / })).toBeNull();
  });
});
