import { beforeEach, describe, expect, it } from 'vitest';
import { autoUpdate, type Release } from '../../../apps/ios/src/autoUpdate';

const HOUR = 3_600_000;
let latest: Release | Error;
let used: string[];
let fetched: string[];
let store: Map<string, string>;
let clock: number;
let asked: number;
const phone = (build: string, use: (id: string) => Promise<void> = async (id) => void used.push(id)) =>
  autoUpdate(
    {
      latest: async () => {
        asked++;
        if (latest instanceof Error) throw latest;
        return latest;
      },
      fetch: async (v) => (fetched.push(v), `id-${v}`),
      use,
    },
    { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
    { build, nativeKey: 'K' },
    () => clock,
  );
beforeEach(() => {
  latest = { version: '18', nativeKey: 'K' };
  [used, fetched, store, clock, asked] = [[], [], new Map(), 1_000 * HOUR, 0];
});

describe('the iPhone app updating itself', () => {
  it('downloads quietly, never switches while it is open, and switches once at the next opening', async () => {
    const open = phone('17');
    expect(await open.useWaiting()).toBe(false);
    await open.checkQuietly();
    expect([fetched, used, open.state()]).toEqual([['18'], [], 'ready']);
    expect(await phone('17').useWaiting()).toBe(true);
    expect(used).toEqual(['id-18']);
    const after = phone('18');
    expect(await after.useWaiting()).toBe(false);
    expect(await after.check()).toBe('up-to-date');
  });
  it('one that did not start is not tried again by itself, but the button and the next version still work', async () => {
    await phone('17').check();
    await phone('17').useWaiting(); // it starts, breaks, and the phone goes back to 17
    clock += 2 * HOUR;
    const back = phone('17');
    await back.checkQuietly();
    expect(back.state()).toBe('did-not-start');
    expect(await phone('17').useWaiting()).toBe(false);
    expect(await back.check(true)).toBe('ready');
    latest = { version: '19', nativeKey: 'K' };
    expect(await phone('17').check()).toBe('ready');
  });
  it('one that needs a new IPA is never downloaded, only said', async () => {
    latest = { version: '18', nativeKey: 'other' };
    expect(await phone('17').check()).toBe('needs-new-ipa');
    expect([fetched, await phone('17').useWaiting()]).toEqual([[], false]);
  });
  it('never goes back to an older one, even when it was waiting before he installed a newer IPA', async () => {
    await phone('17').check();
    expect(await phone('19').useWaiting()).toBe(false);
    expect(await phone('19').check()).toBe('up-to-date');
    expect(await phone('local').check()).toBe('up-to-date');
    expect(used).toEqual([]);
  });
  it('asks at most once an hour, and a dead spot is quiet and tried again', async () => {
    const p = phone('17');
    latest = new Error('no signal');
    await p.checkQuietly();
    latest = { version: '18', nativeKey: 'K' };
    await p.checkQuietly();
    await p.checkQuietly();
    expect(asked).toBe(2);
    clock += HOUR + 1;
    await p.checkQuietly();
    expect(asked).toBe(3);
  });
  it('opens the app as it is when switching fails or what it kept is damaged', async () => {
    await phone('17').check();
    expect(await phone('17', async () => Promise.reject(new Error('gone'))).useWaiting()).toBe(false);
    for (const bad of ['{', 'null', '[]', '"x"']) {
      store.set('fieldbook.update', bad);
      expect(await phone('17').useWaiting()).toBe(false);
    }
  });
});
