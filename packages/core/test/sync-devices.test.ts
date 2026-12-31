/** Whole devices, with PowerSync's real client and a real Postgres. Only the two online services in between are stand-ins (sync-service.ts). */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase } from '@powersync/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bookCall } from './sync-help';
import { SupabaseConnector } from '../src/sync/connector';
import { AppSchema } from '../src/sync/powersync-schema';
import { fromChangeSet, noRowChanges, type Row, type RowChanges } from '../src/sync/rows';
import { RowStore } from '../src/sync/store';
import { type Database, database, ME, type Session, SOMEBODY } from './postgres';
import { type Services, services } from './sync-service';

const uid = (n: number) => `40000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const LEAD = uid(1);
const T0 = '2026-12-20T15:00:00.000Z';

let db: Database;
let online: Services;
let dir: string;
const devices: { close(): Promise<void> }[] = [];

type Device = Awaited<ReturnType<typeof device>>;
async function device(name: string, who: Session | null = { sub: ME }, patience = 0) {
  const pdb = new PowerSyncDatabase({ schema: AppSchema, database: { dbFilename: `${name}.db`, dbLocation: dir }, logger: { log: () => {} } });
  await pdb.init();
  const store = await new RowStore(pdb, who!.sub, patience).open();
  const state = { who };
  const connector = new SupabaseConnector(online.supabase(() => state.who), online.url, { onWait: (r) => store.waits(r) });
  const d = {
    pdb,
    store,
    state,
    go: () => pdb.connect(connector, { retryDelayMs: 50, crudUploadThrottleMs: 10 }),
    off: () => pdb.disconnect(),
    rows: (t: 'leads' | 'appointments' | 'call_attempts' | 'callbacks' | 'profiles') => store.all()[t],
    lead: (id = LEAD) => store.all().leads.find((l) => l.id === id),
    async close() {
      store.close();
      await pdb.close();
      devices.splice(devices.indexOf(d), 1);
    },
  };
  devices.push(d);
  return d;
}

async function until(what: () => unknown, ms = process.env['CI'] ? 60_000 : 8000): Promise<void> {
  const stop = Date.now() + ms;
  for (;;) {
    if (await what()) return;
    if (Date.now() > stop) throw new Error(`Waited too long for: ${String(what)}`);
    await new Promise((r) => setTimeout(r, 15));
  }
}
const settled = (d: Device) => until(() => d.store.status().waiting === 0 && d.pdb.currentStatus.connected);
const lead = (id: string, more: Partial<Row> = {}): Row => ({ id, owner_id: ME, created_at: T0, updated_at: T0, name: 'Dana Whitfield', possible: 0, lead_type: 'referral', source: 'call', do_not_contact: 0, do_not_call: 0, ...more });
const visit = (id: string, lead_id: string, more: Partial<Row> = {}): Row => ({ id, owner_id: ME, created_at: T0, updated_at: T0, lead_id, day: '2027-01-13', kind: 'visit', slot: '17:00', seat: 1, exact_time: null, length_min: 45, status: 'booked', ...more });
const put = (rows: RowChanges['insert']): RowChanges => ({ ...noRowChanges(), insert: rows });
const patch = (table: 'leads' | 'appointments', id: string, p: Record<string, unknown>): RowChanges => ({ ...noRowChanges(), update: { [table]: [{ id, patch: p }] } });
const onServer = async <T = Record<string, unknown>>(sql: string) => (await db.pg.query<T>(sql)).rows;
const calm = () => new Promise((r) => setTimeout(r, 30));

beforeAll(async () => {
  db = await database();
}, 60_000);
beforeEach(async () => {
  await db.pg.exec(`truncate public.leads, public.places, public.scripts, public.settings, private.uploads, private.edit_times cascade; update public.profiles set status = 'active', removed_at = null`);
  dir = mkdtempSync(join(tmpdir(), 'fieldbook-sync-'));
  online = await services(db);
  await online.replicate();
});
afterEach(async () => {
  for (const d of [...devices]) await d.close();
  online.stop();
  rmSync(dir, { recursive: true, force: true });
});
afterAll(() => db.pg.close());

describe('one device', () => {
  it('gets the account’s rows, in the app’s own shapes', async () => {
    await db.as({ sub: ME }, `insert into public.leads (id, name, lat, possible) values ($1, 'Dana Whitfield', 30.69, 1)`, [LEAD]);
    await online.replicate();
    const d = await device('pc');
    await d.go();
    await until(() => d.lead());
    expect(d.lead()).toMatchObject({ name: 'Dana Whitfield', lat: 30.69, possible: 1, phone: null });
    expect(d.lead()!.created_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    expect(d.rows('profiles')).toHaveLength(1);
    expect(d.store.status()).toMatchObject({ is: 'saved', waiting: 0 });
  });

  it('works with no signal, keeps it through a restart, and sends it all in order when the signal is back', async () => {
    online.net.trouble = 'no signal';
    let d = await device('phone');
    await d.go();
    await d.store.write(put({ leads: [lead(LEAD)] }));
    await d.store.write(put({ appointments: [visit(uid(2), LEAD)] }));
    await d.store.write(patch('leads', LEAD, { notes: 'Gate code is on the box' }));
    await until(() => d.store.status().waiting === 3);
    expect(d.store.status()).toMatchObject({ is: 'offline', waiting: 3 });
    await d.close();

    d = await device('phone');
    expect(d.lead()).toMatchObject({ notes: 'Gate code is on the box' });
    expect(d.store.status()).toMatchObject({ is: 'offline', waiting: 3 });
    online.net.trouble = null;
    await d.go();
    await settled(d);
    expect(await onServer('select l.name, l.notes, a.day::text, a.seat from public.leads l join public.appointments a on a.lead_id = l.id')).toEqual([{ name: 'Dana Whitfield', notes: 'Gate code is on the box', day: '2027-01-13', seat: 1 }]);
    await until(() => d.store.status().is === 'saved');
  });

  it('a short drop is only syncing. Gone for longer is offline, and coming back to the app starts the wait over', async () => {
    const d = await device('phone', { sub: ME }, 400);
    expect(d.store.status().is).toBe('syncing');
    await d.go();
    await until(() => d.store.status().is === 'saved');
    const seen: string[] = [];
    d.store.subscribe(() => seen.push(d.store.status().is));
    await d.off();
    await d.store.count();
    await d.go();
    await until(() => d.store.status().is === 'saved');
    expect(seen).not.toContain('offline');

    online.net.trouble = 'no signal';
    await d.go();
    await until(() => d.store.status().is === 'offline');
    expect(d.store.status()).toMatchObject({ signal: true, said: expect.any(String) });
    d.store.woke();
    await d.store.count();
    expect(d.store.status().is).toBe('syncing');
    await until(() => d.store.status().is === 'offline');
    online.net.trouble = null;
    await until(() => d.store.status().is === 'saved');
    expect(d.store.status().said).toBeNull();
  });

  it('a real booking from the rules goes up whole', async () => {
    const d = await device('pc');
    await d.go();
    await d.store.write(fromChangeSet(bookCall(ME)));
    await settled(d);
    const [n] = await onServer<Record<string, number>>('select (select count(*)::int from public.leads) l, (select count(*)::int from public.appointments) a, (select count(*)::int from public.call_attempts) c, (select count(*)::int from public.route_stops) s');
    expect(n).toEqual({ l: 1, a: 1, c: 1, s: 1 });
  });

  it('the app dies, or the answer is lost, after the account already has it: nothing doubles', async () => {
    const d = await device('phone');
    online.net.trouble = 'answer lost';
    await d.go();
    await d.store.write(put({ leads: [lead(LEAD)], call_attempts: [{ id: uid(3), owner_id: ME, created_at: T0, updated_at: T0, lead_id: LEAD, at: T0, outcome: 'no_answer' }] }));
    await until(async () => (await onServer('select 1 from public.leads')).length === 1);
    expect(d.store.status().waiting).toBe(1);
    await d.close();
    await db.pg.exec(`update public.leads set notes = 'Changed since'`);

    const again = await device('phone');
    online.net.trouble = null;
    await again.go();
    await settled(again);
    expect(await onServer('select notes from public.leads')).toEqual([{ notes: 'Changed since' }]);
    expect(await onServer('select 1 from public.call_attempts')).toHaveLength(1);
  });

  it('a device that starts over never has a new change mistaken for an old one', async () => {
    const d = await device('phone');
    await d.go();
    await d.store.write(put({ leads: [lead(LEAD)] }));
    await settled(d);
    await d.pdb.disconnectAndClear();
    await d.store.write(put({ leads: [lead(uid(5), { name: 'Lou Pratt' })] }));
    await d.go();
    await settled(d);
    expect(await onServer('select name from public.leads order by name')).toEqual([{ name: 'Dana Whitfield' }, { name: 'Lou Pratt' }]);
  });

  it('a paused project keeps everything here, and says so', async () => {
    const d = await device('phone');
    await d.go();
    await until(() => d.store.status().is === 'saved');
    online.net.trouble = 'paused';
    await d.store.write(put({ leads: [lead(LEAD)] }));
    await until(() => d.store.status().why === 'paused');
    expect(d.store.status()).toMatchObject({ is: 'problem', waiting: 1 });
    online.net.trouble = null;
    await settled(d);
    await until(() => d.store.status().is === 'saved');
  });

  it('a lost sign-in waits for the next one, and nothing is taken for turned down', async () => {
    const d = await device('phone');
    await d.go();
    await until(() => d.store.status().is === 'saved');
    d.state.who = null;
    await d.store.write(put({ leads: [lead(LEAD)] }));
    await until(() => d.store.status().why === 'signin');
    expect(await d.store.count()).toMatchObject({ waiting: 1, notes: [] });
    d.state.who = { sub: ME };
    await settled(d);
    expect(await onServer('select name from public.leads')).toEqual([{ name: 'Dana Whitfield' }]);
  });
});

describe('a change the account turns down', () => {
  it('is kept and said in words, and the rest carry on', async () => {
    const d = await device('pc');
    await d.go();
    await d.store.write(put({ leads: [lead(LEAD)] }));
    await d.store.write(put({ appointments: [visit(uid(2), LEAD, { length_min: 9999 })], call_attempts: [{ id: uid(3), owner_id: ME, created_at: T0, updated_at: T0, lead_id: LEAD, at: T0, outcome: 'booked' }] }));
    await d.store.write(patch('leads', LEAD, { notes: 'After' }));
    await settled(d);
    await until(() => d.store.status().notes.length === 1);
    expect(d.store.status()).toMatchObject({ is: 'problem', why: 'refused' });
    expect(d.store.status().notes[0]).toMatchObject({ kind: 'refused', lead_id: LEAD, words: 'Dana Whitfield: a call and a visit didn’t go into your account. The account found something wrong with it.' });
    expect(await onServer('select notes, (select count(*)::int from public.call_attempts) c from public.leads')).toEqual([{ notes: 'After', c: 0 }]);
    // Half of it never shows either: this device goes back to what the account has.
    await until(() => d.rows('appointments').length === 0 && d.rows('call_attempts').length === 0);
  });

  it('can be tried again, or let go', async () => {
    const d = await device('pc');
    await d.go();
    await d.store.write(put({ appointments: [visit(uid(2), LEAD)] }));
    await until(() => d.store.status().notes.length === 1);
    expect(d.store.status().notes[0]!.words).toContain('What it belongs to was taken out on another device.');
    await db.as({ sub: ME }, `insert into public.leads (id, name) values ($1, 'Dana Whitfield')`, [LEAD]);
    await online.replicate();
    await until(() => d.lead());
    await d.store.tryAgain(d.store.status().notes[0]!.id);
    await settled(d);
    expect(await onServer('select seat from public.appointments')).toEqual([{ seat: 1 }]);
    await until(() => d.store.status().is === 'saved');

    await d.store.write(put({ appointments: [visit(uid(4), uid(99))] }));
    await until(() => d.store.status().notes.length === 1);
    await d.store.letGo(d.store.status().notes[0]!.id);
    await until(() => d.store.status().is === 'saved');
  });

  it('a fault nobody understands can’t block the rest forever', async () => {
    const d = await device('pc');
    online.net.trouble = 'server error';
    await d.go();
    await d.store.write(put({ leads: [lead(LEAD)] }));
    await until(() => d.store.status().why === 'server');
    await until(() => d.store.status().notes.length === 1);
    online.net.trouble = null;
    await d.store.write(put({ leads: [lead(uid(5))] }));
    await until(async () => (await onServer('select 1 from public.leads')).length === 1);
  }, process.env['CI'] ? 120_000 : 20_000);
});

describe('two devices', () => {
  async function pair() {
    const [pc, phone] = [await device('pc'), await device('phone')];
    await pc.go();
    await pc.store.write(put({ leads: [lead(LEAD, { phone: '(251) 555-0142' }), lead(uid(5), { name: 'Lou Pratt' })] }));
    await phone.go();
    await until(() => phone.lead());
    await settled(pc);
    return [pc, phone] as const;
  }

  it('see each other’s changes', async () => {
    const [pc, phone] = await pair();
    await phone.store.write(patch('leads', LEAD, { spot_it: 'Red truck' }));
    await until(() => pc.lead()?.spot_it === 'Red truck');
  });

  it('offline on the same person: different fields both stay, the later edit wins the same one', async () => {
    const [pc, phone] = await pair();
    await pc.off();
    await phone.off();
    await phone.store.write(patch('leads', LEAD, { notes: 'Phone, first', phone: '(251) 555-0177' }));
    await calm();
    await pc.store.write(patch('leads', LEAD, { notes: 'PC, second', address: '2207 Hollow Bend Rd' }));
    // The PC gets a signal first, and the phone last.
    await pc.go();
    await settled(pc);
    await phone.go();
    await settled(phone);
    const want = { notes: 'PC, second', phone: '(251) 555-0177', address: '2207 Hollow Bend Rd' };
    await until(() => pc.lead()?.phone === want.phone && phone.lead()?.notes === want.notes);
    expect(pc.lead()).toMatchObject(want);
    expect(phone.lead()).toMatchObject(want);
  });

  it('the same visit moved on both ends on one of the two bookings, never half of each', async () => {
    const [pc, phone] = await pair();
    await pc.store.write(put({ appointments: [visit(uid(2), LEAD)] }));
    await until(() => phone.rows('appointments').length === 1);
    await pc.off();
    await phone.off();
    await pc.store.write(patch('appointments', uid(2), { day: '2027-01-14' }));
    await calm();
    await phone.store.write(patch('appointments', uid(2), { slot: '15:00', seat: 2 }));
    await phone.go();
    await settled(phone);
    await pc.go();
    await settled(pc);
    await until(() => pc.rows('appointments')[0]?.slot === '15:00');
    expect(pc.rows('appointments')[0]).toMatchObject({ day: '2027-01-13', slot: '15:00', seat: 2 });
  });

  it('two people in one seat: both stay on the day, and the second device says so', async () => {
    const [pc, phone] = await pair();
    await pc.off();
    await phone.off();
    await pc.store.write(put({ appointments: [visit(uid(2), LEAD)] }));
    await phone.store.write(put({ appointments: [visit(uid(3), uid(5), { exact_time: '17:30' })] }));
    await pc.go();
    await settled(pc);
    await phone.go();
    await until(() => phone.store.status().notes.length === 1);
    expect(phone.store.status().notes[0]).toMatchObject({ kind: 'seat', lead_id: uid(5), words: 'Lou Pratt and Dana Whitfield were both booked in the same seat, on two devices. Lou Pratt is still on Wed, Jan 13 at 5:30 pm, without a seat. Pick them a new time, or leave it.' });
    await until(() => pc.rows('appointments').length === 2 && phone.rows('appointments').find((a) => a.id === uid(3))?.seat === null);
    expect(phone.rows('appointments').find((a) => a.id === uid(3))).toMatchObject({ day: '2027-01-13', exact_time: '17:30', slot: null });
  });
});

describe('leaving the team', () => {
  it('takes every row off the device, and nothing more goes up', async () => {
    const d = await device('phone');
    await d.go();
    await d.store.write(put({ leads: [lead(LEAD)] }));
    await settled(d);
    await db.pg.query(`update public.profiles set status = 'removed' where owner_id = $1`, [ME]);
    await online.replicate();
    await until(() => d.rows('leads').length === 0 && d.rows('profiles').length === 0);
    await d.store.write(put({ leads: [lead(uid(6))] }));
    await until(() => d.store.status().why === 'signin');
    expect(d.store.status().waiting).toBe(1);
    expect(await onServer('select 1 from public.leads')).toHaveLength(1);
  });

  it('another agent’s device never gets a row of it', async () => {
    const mine = await device('mine');
    const theirs = await device('theirs', { sub: SOMEBODY });
    await mine.go();
    await theirs.go();
    await mine.store.write(put({ leads: [lead(LEAD)] }));
    await settled(mine);
    await until(() => theirs.rows('profiles').length === 1);
    await calm();
    expect(theirs.rows('leads')).toEqual([]);
  });
});

it('many thousands of rows: a restore goes up in parts, and another device opens with all of it', async () => {
  const pc = await device('pc');
  await pc.go();
  const leads = Array.from({ length: 3000 }, (_, i) => lead(uid(100_000 + i), { name: `Person ${i}`, sponsor_lead_id: i ? uid(100_000 + ((i * 7) % i)) : null }));
  const calls = Array.from({ length: 9000 }, (_, i) => ({ id: uid(200_000 + i), owner_id: ME, created_at: T0, updated_at: T0, lead_id: uid(100_000 + (i % 3000)), at: T0, outcome: 'no_answer' }));
  await pc.store.write(put({ call_attempts: calls, leads: leads.reverse() }));
  await until(() => pc.store.status().waiting === 0, 90_000);
  expect(pc.store.status().notes).toEqual([]);
  expect(await onServer('select count(*)::int n from public.call_attempts')).toEqual([{ n: 9000 }]);

  const phone = await device('phone');
  await phone.go();
  await until(() => phone.rows('call_attempts').length === 9000 && phone.rows('leads').length === 3000, 60_000);
  await phone.close();
  const start = performance.now();
  const again = await device('phone');
  expect(again.rows('call_attempts')).toHaveLength(9000);
  expect(performance.now() - start).toBeLessThan(process.env['CI'] ? 20_000 : 4000);
}, 180_000);

it('a sale with no first draft date says nothing about one, so an account that isn’t updated yet still takes it', async () => {
  const d = await device('draft', { sub: ME });
  const sale = { id: uid(9), owner_id: ME, created_at: T0, updated_at: T0, lead_id: LEAD, kind: 'new', adp: 1, dc: 0, wk: 0, refs: 0, bb: null, draft_on: null } as unknown as Row;
  await d.store.write(put({ sales: [sale] } as unknown as RowChanges['insert']));
  const tx = await until(() => d.pdb.getNextCrudTransaction()).then(() => d.pdb.getNextCrudTransaction());
  const sent = tx!.crud.find((c) => c.table === 'sales')!;
  expect(sent.opData).toMatchObject({ adp: 1, kind: 'new' });
  expect(Object.keys(sent.opData!)).not.toContain('draft_on');
});
