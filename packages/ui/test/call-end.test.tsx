// @vitest-environment jsdom
/** Two people never end up in one recording: what Fieldbook tells Call Review when he dials or logs a call. */
import type { BridgeState } from '@fieldbook/core/review';
import { buildSeed } from '@fieldbook/core/seed';
import type { CallAttempt } from '@fieldbook/core/schema';
import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { AppData } from '../src/data';
import type { LiveData } from '../src/live';
import type { ReviewApi } from '../src/review/api';
import { useReviewDesk } from '../src/review/desk';

const now = new Date();
const seed = buildSeed('2026-12-24') as unknown as AppData;

it('says when he dials someone, logs the call, and takes that back', async () => {
  const told: object[] = [];
  const started: object[] = [];
  const state = { recording: { id: 'x', lead_id: '', lead_name: 'Dana' }, policy: 'on', last_saved: { id: null, at: 0 }, alerts: [], job: { call: null, queued: [] } } as unknown as BridgeState;
  const api = { kind: 'shell', snapshot: async () => ({ link: { kind: 'ready' }, state }), calls: async () => [], setPolicy: async () => {}, ensure: async () => ({ link: { kind: 'ready' }, state }), dial: async () => true, startRecording: async (p: object) => void started.push(p), endRecording: async (p: object) => void told.push(p) } as unknown as ReviewApi;
  const live = { practice: false, update() {}, apply() {} } as unknown as LiveData;
  const hook = renderHook(({ data }: { data: AppData }) => useReviewDesk({ api, data, live, now, auto: true }), { initialProps: { data: seed } });
  await waitFor(() => expect(hook.result.current.light.recording).toBe(true));
  expect(told).toEqual([]); // the calls that were there already say nothing

  const attempt = { ...seed.call_attempts[0]!, id: 'new', at: new Date().toISOString(), phone: '2515550142', lead_id: null, outcome: 'booked', hidden_at: null } as CallAttempt;
  hook.rerender({ data: { ...seed, call_attempts: [...seed.call_attempts, attempt] } });
  await waitFor(() => expect(told).toEqual([{ why: 'marked', phone: '2515550142', lead_id: undefined, outcome: 'booked' }]));
  hook.rerender({ data: seed });
  await waitFor(() => expect(told[1]).toMatchObject({ why: 'unmarked' }));
  // One logged hours ago (it only just synced) is not about this call.
  hook.rerender({ data: { ...seed, call_attempts: [...seed.call_attempts, { ...attempt, id: 'old', at: new Date(Date.now() - 3_600_000).toISOString() }] } });
  await new Promise((r) => setTimeout(r, 50));
  expect(told).toHaveLength(2);

  const a = document.body.appendChild(Object.assign(document.createElement('a'), { href: 'tel:2515550177' }));
  await act(async () => a.click());
  await waitFor(() => expect(started).toHaveLength(1));
  expect(told[2]).toMatchObject({ why: 'next', phone: '2515550177' });
});
