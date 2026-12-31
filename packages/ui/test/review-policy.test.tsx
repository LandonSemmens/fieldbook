// @vitest-environment jsdom
/**
 * What Fieldbook tells Call Review about recording: never by itself, until he turns that on. Pressing Record allows the
 * one call, and the "no" goes back when it ends. Nothing is said with practice people.
 */
import { buildSeed } from '@fieldbook/core/seed';
import type { BridgeState } from '@fieldbook/core/review';
import { act, renderHook, waitFor } from '@testing-library/react';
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
  const me = { held, recording: null as object | null };
  const state = (): BridgeState =>
    ({ recording: me.recording, policy: me.held, last_saved: { id: null, auto: false, discarded: false, at: 0 }, alerts: [], job: { call: null, progress: 0, error: null, queued: [] }, model: { name: '', cached: null, downloading: false, error: '' }, autostart: { enabled: true } }) as BridgeState;
  const api = {
    kind: 'shell',
    snapshot: async () => ({ link: { kind: 'ready' }, state: state() }),
    ensure: async () => ({ link: { kind: 'ready' }, state: state() }),
    calls: async () => [],
    startRecording: async () => {
      if (me.held !== 'on') throw new Error('refused');
      me.recording = { id: 'r1', active: true, lead_id: '', lead_name: '' };
    },
    stopRecording: async () => void (me.recording = null),
    setPolicy: async (p: 'on' | 'off' | 'unset') => {
      told.push(p);
      me.held = p === 'unset' ? null : p;
    },
  } as unknown as ReviewApi;
  return { api, told, me };
}

const desk = (api: ReviewApi, o: { practice?: boolean; auto?: boolean } = {}) =>
  renderHook(() => useReviewDesk({ api, data, live: { practice: !!o.practice, update() {} } as unknown as LiveData, now, auto: !!o.auto }));
const settle = () => new Promise((r) => setTimeout(r, 150));

describe('telling Call Review about recording', () => {
  it('says nothing with practice people, and Record there records nothing', async () => {
    const cr = callReview(null);
    const h = desk(cr.api, { practice: true, auto: true });
    await settle();
    await act(() => h.result.current.record());
    expect(cr.told).toEqual([]);
    expect(cr.me.recording).toBeNull();
    expect(h.result.current.problem).toMatch(/practice people/);
  });

  it('says off from the start, so nothing records by itself, and only once', async () => {
    const cr = callReview(null);
    const h = desk(cr.api);
    await waitFor(() => expect(cr.told).toEqual(['off']));
    h.rerender();
    await settle();
    expect(cr.told).toEqual(['off']);
  });

  it('Record allows this one call, and the off comes back when it stops', async () => {
    const cr = callReview('off');
    const h = desk(cr.api);
    await settle();
    expect(cr.told).toEqual([]);
    await act(() => h.result.current.record());
    expect(cr.me).toMatchObject({ held: 'on', recording: { id: 'r1' } });
    expect(h.result.current.light.recording).toBe(true);
    await settle();
    expect(cr.me.held).toBe('on');
    await act(() => h.result.current.stop());
    expect(cr.me.recording).toBeNull();
    await waitFor(() => expect(cr.me.held).toBe('off'), { timeout: 4000 });
  });

  it('says on while every call is to be recorded', async () => {
    const cr = callReview('off');
    desk(cr.api, { auto: true });
    await waitFor(() => expect(cr.told).toEqual(['on']));
  });
});
