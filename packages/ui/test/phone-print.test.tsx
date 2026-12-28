// @vitest-environment jsdom
/** Print or share in the iPhone app hands over a PDF of the sheet, with or without anyone on it. */
import { buildSeed } from '@fieldbook/core/seed';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { connectSheetFile } from '../src/calls/printer';
import type { AppData } from '../src/data';
import { PhoneApp } from '../src/screens/PhoneApp';

const DAY = '2026-12-24';
afterEach(() => (connectSheetFile(null), cleanup()));

it.each([true, false])('people on the sheet: %s', async (people) => {
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  window.print = vi.fn();
  const given: [string, string][] = [];
  connectSheetFile(async (name, text) => void given.push([name, text]));
  const seed = buildSeed(DAY) as unknown as AppData;
  render(<PhoneApp initial={people ? seed : { ...seed, appointments: [], route_stops: [] }} fixedNow={new Date(`${DAY}T14:20:00`)} />);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Calls' }));
  await user.click(screen.getByRole('button', { name: 'The sheet' }));
  await user.click(screen.getByRole('button', { name: /Print or share/ }));
  expect(window.print).not.toHaveBeenCalled();
  expect(given).toHaveLength(1);
  expect(given[0]![0]).toMatch(/^Day sheet, .*\.pdf$/);
  expect(given[0]![1]).toMatch(/^%PDF-1\.4/);
  expect(given[0]![1].includes('(251-555-')).toBe(people);
});
