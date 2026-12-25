// @vitest-environment jsdom
/**
 * What Fieldbook tells Call Review about recording. Call Review may already record his calls by itself, so
 * Fieldbook says nothing until the agent has set the switch, never with practice people, and takes back anything
 * left over that this agent didn't choose.
 */
import { buildSeed } from '@fieldbook/core/seed';
import type { BridgeState } from '@fieldbook/core/review';
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AppData } from '../src/data';
import type { LiveData } from '../src/live';
import { type ReviewApi } from '../src/review/api';
import { useReviewDesk } from '../src/review/desk';

const DAY = '2026-12-24';
const data = buildSeed(DAY) as unknown as AppData;
const now = new Date(`${DAY}T10:00:00`);

/** A Call Review that holds one policy, the way the real one does. */
function callReview(held: 'on' | 'off' | null) {
  const told: string[] = [];
  const me = { held };
  const state = (): BridgeState =>
    ({ recording: null, policy: me.held, last_saved: { id: null, auto: false, discarded: false, at: 0 }, alerts: [], job: { call: null, progress: 0, error: null, queued: [] }, model: { name: '', cached: null, downloading: false, error: '' }, autostart: { enabled: true } }) as BridgeState;
  const api = {
    kind: 'shell',
    snapshot: async () => ({ link: { kind: 'ready' }, state: state() }),
    calls: async () => [],
    setPolicy: async (p: 'on' | 'off' | 'unset') => {
      told.push(p);
      me.held = p === 'unset' ? null : p;
    },
  } as unknown as ReviewApi;
  return { api, told, me };
}

const desk = (api: ReviewApi, o: { practice?: boolean; chosen?: boolean; on?: boolean }) =>
  renderHook(() => useReviewDesk({ api, data, live: { practice: !!o.practice, update() {} } as unknown as LiveData, now, recordingOn: !!o.on, recordingChosen: !!o.chosen, start: 'call' }));
const settle = () => new Promise((r) => setTimeout(r, 150));

describe('telling Call Review about recording', () => {
  it('says nothing with practice people, whatever the setting', async () => {
    const cr = callReview('off');
    desk(cr.api, { practice: true, chosen: true, on: true });
    await settle();
    expect(cr.told).toEqual([]);
    expect(cr.me.held).toBe('off');
  });

  it('says nothing while the switch is untouched and Call Review holds nothing', async () => {
    const cr = callReview(null);
    desk(cr.api, {});
    await settle();
    expect(cr.told).toEqual([]);
  });

  it('says on or off once he has chosen, and only once', async () => {
    const on = callReview(null);
    const a = desk(on.api, { chosen: true, on: true });
    await waitFor(() => expect(on.told).toEqual(['on']));
    a.rerender();
    await settle();
    expect(on.told).toEqual(['on']);
    const off = callReview(null);
    desk(off.api, { chosen: true, on: false });
    await waitFor(() => expect(off.told).toEqual(['off']));
  });

  it('takes back a policy that this agent did not choose (the last agent’s, or after a reset)', async () => {
    const cr = callReview('off');
    desk(cr.api, {});
    await waitFor(() => expect(cr.told).toEqual(['unset']));
    expect(cr.me.held).toBeNull();
  });

  it('leaves a policy alone when it is the one he chose', async () => {
    const cr = callReview('off');
    desk(cr.api, { chosen: true, on: false });
    await settle();
    expect(cr.told).toEqual([]);
  });
});
