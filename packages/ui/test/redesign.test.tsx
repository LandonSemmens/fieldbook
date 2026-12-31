// @vitest-environment jsdom
/** The other pages of the redesign: people in groups, scripts to read, texts ready to send, and the first draft date. */
import { buildSeed } from '@fieldbook/core/seed';
import { resolveSettings } from '@fieldbook/core/settings';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetStores } from '../src/calls/lineStore';
import type { AppData } from '../src/data';
import { DraftDate } from '../src/field/DraftDate';
import { fireEvent } from '@testing-library/react';
import { DesktopApp } from '../src/screens/DesktopApp';
import { PhoneApp } from '../src/screens/PhoneApp';
import { forgetMarks } from '../src/texts/marks';

const DAY = '2026-12-24';
const seed = buildSeed(DAY) as unknown as AppData;
let user: ReturnType<typeof userEvent.setup>;
beforeEach(() => {
  localStorage.clear();
  forgetStores();
  forgetMarks();
  user = userEvent.setup();
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
});
afterEach(cleanup);

const text = () => document.body.textContent!;
const tap = async (name: string | RegExp, i = 0) => user.click(screen.getAllByRole('button', { name })[i]!);
const start = (kind: 'pc' | 'phone', at = '14:20') => {
  const App = kind === 'pc' ? DesktopApp : PhoneApp;
  render(<App initial={seed} fixedNow={new Date(`${DAY}T${at}:00`)} />);
};

describe.each(['pc', 'phone'] as const)('People, on the %s', (kind) => {
  it('is in groups with a reason for each person, and one tap shows a whole group', async () => {
    start(kind);
    await tap('People');
    const booked = screen.getByRole('region', { name: 'Booked' });
    expect(booked.textContent).toMatch(/Today|Tomorrow/);
    const chips = screen.getByRole('group', { name: 'Show' });
    const n = Number(/\d+/.exec(within(chips).getByRole('button', { name: /^Closed/ }).textContent!)![0]);
    await user.click(within(chips).getByRole('button', { name: /^Closed/ }));
    expect(screen.queryByRole('region', { name: 'Booked' })).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Closed' })).getAllByRole('button', { name: /^Open / })).toHaveLength(n);
  });
  it('search looks through every group, and shows everyone it finds', async () => {
    start(kind);
    await tap('People');
    await user.type(screen.getByRole('searchbox', { name: 'Find someone' }), 'Tasha');
    expect(screen.getAllByRole('button', { name: /^Open / }).map((b) => b.getAttribute('aria-label'))).toEqual(['Open Tasha Reed']);
    await user.type(screen.getByRole('searchbox', { name: 'Find someone' }), 'zzz');
    expect(text()).toContain('Nobody matches that.');
  });
});

describe('the scripts page', () => {
  const open = async () => {
    start('phone');
    await tap('More');
    await tap(/^Call scripts|^Scripts/);
  };
  it('is for reading: his words, unchanged, with the names filled in and marked', async () => {
    await open();
    const first = [...seed.scripts].sort((a, b) => a.sort - b.sort)[0]!;
    const steps = seed.script_steps.filter((s) => s.script_id === first.id).sort((a, b) => a.ord - b.ord);
    const list = screen.getByRole('list', { name: first.name });
    expect(within(list).getAllByRole('listitem')).toHaveLength(steps.length);
    // Every plain word between the blanks is there exactly.
    for (const s of steps) for (const part of s.line.split(/\{\w+\}|\n/).filter((p) => p.trim())) expect(list.textContent).toContain(part);
    expect(list.querySelector('mark')).not.toBeNull();
    expect(list.textContent).not.toMatch(/\{\w+\}/);
    expect(screen.queryByRole('textbox')).toBeNull();
  });
  it('Edit opens the boxes, and Done goes back to reading with the change in it', async () => {
    await open();
    await tap('Edit');
    const box = screen.getByRole('textbox', { name: 'Step 1, what to say' });
    await user.clear(box);
    await user.type(box, 'Good evening.');
    await tap('Done editing');
    expect(text()).toContain('Good evening.');
    expect(screen.queryByRole('textbox')).toBeNull();
  });
  it('what to say when they push back reads as a list', async () => {
    await open();
    await tap('When they push back');
    expect(screen.getAllByRole('term').map((t) => t.textContent)).toContain('No time');
    expect(screen.getAllByRole('definition').length).toBeGreaterThan(screen.getAllByRole('term').length);
    expect(text()).not.toMatch(/\{\w+\}/);
  });
});

describe('the texts page', () => {
  const open = async (at: string) => {
    start('phone', at);
    await tap('More');
    await tap(/^Texts/);
    await screen.findAllByRole('article');
  };
  it('has each one written, and one tap opens it in Messages and remembers', async () => {
    await open('20:40');
    expect(screen.getByRole('region', { name: 'For tonight' }).textContent).toContain('Thank yous');
    const card = screen.getAllByRole('article')[0]!;
    const link = within(card).getByRole<HTMLAnchorElement>('link', { name: 'Send this one' });
    expect(link.href).toMatch(/^sms:/);
    expect(decodeURIComponent(link.href)).toContain(card.querySelector('.fb-text__body')!.textContent!);
    link.addEventListener('click', (e) => e.preventDefault());
    await user.click(link);
    expect(card.textContent).toContain('Opened');
  });
  it('one person can be asked something else, or taken off and put back', async () => {
    await open('20:40');
    const card = screen.getAllByRole('article').find((a) => within(a).queryByRole('button', { name: /remind/i }))!;
    const body = () => card.querySelector('.fb-text__body')?.textContent;
    const was = body();
    await user.click(within(card).getAllByRole('button', { name: /remind/i })[0]!);
    expect(body()).not.toBe(was);
    await user.click(within(card).getByRole('button', { name: 'Take off' }));
    expect(body()).toBeUndefined();
    await user.click(within(card).getByRole('button', { name: 'Put back' }));
    expect(body()).toBeTruthy();
  });
});

describe('the first draft date', () => {
  it('saves a whole date, not a half-typed one, and says when the texts get ready', () => {
    const save = vi.fn();
    const { rerender } = render(<DraftDate value={null} onChange={save} ready />);
    const box = screen.getByLabelText<HTMLInputElement>('First draft date');
    fireEvent.change(box, { target: { value: '0002-01-20' } });
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: '2027-01-20' } });
    expect(save).toHaveBeenCalledExactlyOnceWith('2027-01-20');
    rerender(<DraftDate value="2027-01-20" onChange={save} ready />);
    const days = resolveSettings(null).confirm.draftDays;
    expect(screen.getByRole('status').textContent).toBe(`Texts get ready Sun, Jan ${20 - days} and Wed, Jan 20.`);
  });
  it('stays off until the account can keep it', () => {
    render(<DraftDate value={null} onChange={() => {}} ready={false} />);
    expect(screen.getByLabelText<HTMLInputElement>('First draft date').disabled).toBe(true);
    expect(text()).toContain('Turns on once');
  });
});
