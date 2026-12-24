/** Who's calling: who is on the list, and how it gets to the phone and off it again. */
import { callerList } from '@fieldbook/core/callers';
import { buildSeed } from '@fieldbook/core/seed';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callerFeed, type CallerList, type CallerPort, type CallerStatus } from '../src/callers/feed';
import { callersIn } from '../src/callers/sources';
import type { AppData } from '../src/data';

const seed = buildSeed('2027-01-14') as unknown as AppData;
const lead = (id: string, name: string, phone: string | null, more = {}) => ({ ...seed.leads[0]!, id, name, phone, do_not_call: 0, do_not_contact: 0, archived_at: null, ...more });
const door = (id: string, name: string | null, phone: string | null, more = {}) => ({ ...seed.doors[0]!, id, name, phone, hidden_at: null, ...more });
const sale = (lead_id: string, kind: 'new' | 'cod') => ({ ...seed.sales[0]!, lead_id, kind });

describe('who is on the list', () => {
  it('leads, clients and doors, but nobody hidden and nobody without a number', () => {
    const people = callersIn({
      leads: [lead('a', 'Ann Test', '251-555-0101'), lead('b', 'Ben Test', '251-555-0102'), lead('c', 'Cy Test', null), lead('d', 'Di Test', '251-555-0104', { archived_at: 'x' }), lead('e', 'Ed Test', '251-555-0105', { do_not_call: 1 })],
      doors: [door('1', 'Flo Test', '251-555-0106'), door('2', 'Gus Test', '251-555-0107', { hidden_at: 'x' })],
      sales: [sale('a', 'new'), sale('b', 'cod')],
    } as never);
    expect(callerList(people, { names: true }).map((e) => e.label)).toEqual(['Ann Test, Client', 'Ben Test, Lead', 'Ed Test, Do not call', 'Flo Test, Door']);
  });
  it('nothing else of theirs is anywhere in it', () => {
    const people = callersIn({ leads: [lead('a', 'Ann Test', '251-555-0101', { address: '12 Fern Ln', notes: 'SECRET', spot_it: 'SECRET', sponsor_text: 'SECRET' })], doors: [door('1', 'Flo Test', '251-555-0106', { address: '14 Fern Ln', notes: 'SECRET' })], sales: [] } as never);
    expect(JSON.stringify(people)).not.toMatch(/SECRET|Fern/);
  });
});

/** A pretend iPhone. */
function phone() {
  const s: CallerStatus = { installed: true, sharedFolder: true, iphone: 'on', saved: false };
  const jobs: string[] = [];
  let hold: Promise<void> | null = null;
  const port: CallerPort = {
    status: async () => ({ ...s }),
    async save(l) {
      jobs.push(l.stamp);
      s.saved = true;
      await hold;
      if (s.iphone === 'on') s.loaded = l.stamp;
      return { ...s };
    },
    async clear() {
      jobs.push('clear');
      s.saved = false;
      delete s.loaded;
      return { ...s };
    },
  };
  return { s, jobs, port, hold: (p: Promise<void> | null) => void (hold = p) };
}
const list = (stamp: string, namesWithPin = false): CallerList => ({ stamp, text: stamp, namesWithPin });

describe('getting it to the phone', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const settle = () => vi.advanceTimersByTimeAsync(5000);

  it('turned on goes at once, then a burst of changes is one update', async () => {
    const { jobs, port } = phone();
    const feed = callerFeed(port, () => {});
    feed.show(list('a'));
    await vi.advanceTimersByTimeAsync(0);
    expect(jobs).toEqual(['a']);
    feed.show(list('b'));
    feed.show(list('c'));
    expect(feed.waiting()).toBe(true);
    await settle();
    expect(jobs).toEqual(['a', 'c']);
  });
  it('the same list again, even after the app starts over, is no work', async () => {
    const { jobs, port } = phone();
    callerFeed(port, () => {}).show(list('a'));
    await settle();
    const next = callerFeed(port, () => {});
    next.show(list('a'));
    await settle();
    expect(jobs).toEqual(['a']);
  });
  it('switched off, everything goes, and a phone that never had any is left alone', async () => {
    const { jobs, port, s } = phone();
    const feed = callerFeed(port, () => {});
    feed.show(null);
    await settle();
    expect(jobs).toEqual([]);
    feed.show(list('a'));
    await settle();
    feed.show(null);
    await settle();
    expect(jobs).toEqual(['a', 'clear']);
    expect(s).toMatchObject({ saved: false });
  });
  it('a sign-out in the middle of an update still ends with nothing', async () => {
    const { jobs, port, s, hold } = phone();
    let go = () => {};
    hold(new Promise((r) => (go = r)));
    const feed = callerFeed(port, () => {});
    feed.show(list('a'));
    await vi.advanceTimersByTimeAsync(0);
    const cleared = feed.clear();
    go();
    await cleared;
    expect(jobs).toEqual(['a', 'clear']);
    expect(s.saved).toBe(false);
    expect(s.loaded).toBeUndefined();
  });
  it('the next agent’s list goes up after that, even when it is the same one', async () => {
    const { jobs, port } = phone();
    const feed = callerFeed(port, () => {});
    feed.show(list('a'));
    await feed.clear();
    feed.show(list('a'));
    await settle();
    expect(jobs.at(-1)).toBe('a');
  });
  it('while the device is being emptied, nothing goes back up', async () => {
    const { jobs, port } = phone();
    const feed = callerFeed(port, () => {});
    feed.show(list('a'));
    await feed.clear(true);
    feed.show(list('b'));
    await settle();
    expect(jobs).toEqual(['a', 'clear']);
  });
  it('coming back from iPhone Settings with its switch on loads the waiting list', async () => {
    const { s, port } = phone();
    s.iphone = 'off';
    const heard: CallerStatus[] = [];
    const feed = callerFeed(port, (x) => heard.push(x));
    feed.show(list('a'));
    await settle();
    expect(heard.at(-1)).toMatchObject({ iphone: 'off', saved: true });
    s.iphone = 'on';
    await feed.flush();
    expect(heard.at(-1)).toMatchObject({ iphone: 'on', loaded: 'a' });
  });
  it('opening the app, before it knows its choice, never touches the list', async () => {
    const { s, jobs, port } = phone();
    s.saved = true;
    s.loaded = 'a';
    await callerFeed(port, () => {}).flush();
    expect(jobs).toEqual([]);
  });
  it('an error leaves it ready to try again', async () => {
    const { jobs, port, s } = phone();
    const save = port.save;
    port.save = async () => {
      throw new Error('busy');
    };
    const feed = callerFeed(port, () => {});
    feed.show(list('a'));
    await settle();
    port.save = save;
    await feed.flush();
    expect(jobs).toEqual(['a']);
    expect(s.loaded).toBe('a');
  });
});
