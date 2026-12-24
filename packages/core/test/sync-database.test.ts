/** Uploads on a real Postgres with every migration: all or nothing, no doubles, the later edit wins, and who may do what. */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CLAUDE, type Database, database, ME, type Session, SOMEBODY } from './postgres';

const uid = (n: number) => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const me: Session = { sub: ME };
const LEAD = uid(1);
const T0 = '2026-12-20T15:00:00.000Z';
const at = (min: number) => new Date(Date.parse(T0) + min * 60_000).toISOString();

let db: Database;
let key = 0;
type Op = { op: 'PUT' | 'PATCH' | 'DELETE'; table: string; id: string; data?: Record<string, unknown> };
type Answer = { ok: true; notes: Record<string, unknown>[] };
const send = async (ops: Op[], o: { who?: Session | null; key?: string; sent?: string } = {}) =>
  (await db.as<{ r: Answer }>(o.who === undefined ? me : o.who, 'select public.apply_upload($1, $2::jsonb, $3) as r', [o.key ?? `k${++key}`, JSON.stringify(ops), o.sent ?? new Date().toISOString()]))[0]!.r;
const one = async (sql: string, params: unknown[] = []) => (await db.as<Record<string, unknown>>(me, sql, params))[0];
const count = async (t: string) => Number((await one(`select count(*) as n from public.${t}`))!.n);

const lead = (id: string, data: Record<string, unknown> = {}): Op => ({ op: 'PUT', table: 'leads', id, data: { owner_id: ME, name: 'Dana Whitfield', created_at: T0, updated_at: T0, ...data } });
const visit = (id: string, lead_id: string, data: Record<string, unknown> = {}): Op => ({ op: 'PUT', table: 'appointments', id, data: { owner_id: ME, lead_id, day: '2027-01-13', slot: '17:00', seat: 1, length_min: 45, created_at: T0, updated_at: T0, ...data } });
const edit = (table: string, id: string, data: Record<string, unknown>, when: string): Op => ({ op: 'PATCH', table, id, data: { ...data, updated_at: when } });

beforeAll(async () => {
  db = await database();
}, 60_000);
beforeEach(async () => {
  await db.pg.exec(`truncate public.leads, public.places, public.scripts, private.uploads, private.edit_times cascade; update public.profiles set status = 'active'`);
});

describe('one change set', () => {
  it('goes in whole, in any order inside it', async () => {
    // The referral is written before the person who sent them.
    await send([lead(uid(2), { sponsor_lead_id: LEAD }), visit(uid(3), LEAD), lead(LEAD)]);
    expect([await count('leads'), await count('appointments')]).toEqual([2, 1]);
  });
  it('or not at all', async () => {
    await expect(send([lead(LEAD), visit(uid(3), LEAD, { length_min: 9999 })])).rejects.toMatchObject({ code: '23514' });
    await expect(send([lead(LEAD), visit(uid(3), uid(99))])).rejects.toMatchObject({ code: '23503' });
    expect([await count('leads'), await count('appointments')]).toEqual([0, 0]);
  });
  it('sent twice, because the answer got lost, changes nothing', async () => {
    const ops = [lead(LEAD), { op: 'PUT', table: 'call_attempts', id: uid(4), data: { lead_id: LEAD, at: T0, outcome: 'booked' } } as Op];
    const first = await send(ops, { key: 'phone:7' });
    await db.as(me, `update public.leads set name = 'Dana Marsh'`);
    expect(await send(ops, { key: 'phone:7' })).toEqual(first);
    expect(await one('select name from public.leads')).toEqual({ name: 'Dana Marsh' });
    expect(await count('call_attempts')).toBe(1);
  });
  it('that failed can be sent again under the same key once it is fixed', async () => {
    await expect(send([visit(uid(3), LEAD)], { key: 'k' })).rejects.toMatchObject({ code: '23503' });
    await send([lead(LEAD), visit(uid(3), LEAD)], { key: 'k' });
    expect(await count('appointments')).toBe(1);
  });
  it('takes things out, and taking out what is already gone is fine', async () => {
    await send([lead(LEAD), visit(uid(3), LEAD)]);
    await send([{ op: 'DELETE', table: 'appointments', id: uid(3) }]);
    await send([{ op: 'DELETE', table: 'appointments', id: uid(3) }]);
    expect(await count('appointments')).toBe(0);
  });
  it('says so when the row was taken out somewhere else', async () => {
    await expect(send([edit('leads', LEAD, { notes: 'x' }, at(1))])).rejects.toMatchObject({ code: 'PT409' });
  });
  it('waits, instead of being thrown away, when the database is missing its latest setup file', async () => {
    await expect(send([{ op: 'PUT', table: 'recordings', id: uid(5), data: {} }])).rejects.toMatchObject({ code: 'PT426' });
    await expect(send([lead(LEAD, { shoe_size: 9 })])).rejects.toMatchObject({ code: 'PT426' });
  });
});

describe('two devices, one person', () => {
  beforeEach(async () => void (await send([lead(LEAD, { phone: '(251) 555-0142', notes: 'Old' })])));

  it('different fields: both stay', async () => {
    await send([edit('leads', LEAD, { phone: '(251) 555-0177' }, at(10))]);
    await send([edit('leads', LEAD, { notes: 'Gate code is on the box' }, at(5))]);
    expect(await one('select phone, notes from public.leads')).toEqual({ phone: '(251) 555-0177', notes: 'Gate code is on the box' });
  });
  it('the same field: the later edit wins, even when the earlier one arrives last', async () => {
    await send([edit('leads', LEAD, { notes: 'Later' }, at(10))]);
    await send([edit('leads', LEAD, { notes: 'Earlier', spot_it: 'Red truck' }, at(5))]);
    expect(await one('select notes, spot_it from public.leads')).toEqual({ notes: 'Later', spot_it: 'Red truck' });
    await send([edit('leads', LEAD, { notes: 'Latest' }, at(11))]);
    expect(await one('select notes from public.leads')).toEqual({ notes: 'Latest' });
  });
  it('a phone whose clock runs slow is still compared fairly', async () => {
    const now = Date.now();
    await send([edit('leads', LEAD, { notes: 'PC, a minute ago' }, new Date(now - 60_000).toISOString())]);
    // This phone thinks it is ten minutes earlier than it is. The edit was made just now.
    const slow = (ms: number) => new Date(ms - 600_000).toISOString();
    await send([edit('leads', LEAD, { notes: 'Phone, just now' }, slow(now))], { sent: slow(now) });
    expect(await one('select notes from public.leads')).toEqual({ notes: 'Phone, just now' });
  });
  it('a clock set to next year can’t win forever', async () => {
    await send([edit('leads', LEAD, { notes: 'From the future' }, '2030-01-01T00:00:00Z')]);
    await new Promise((r) => setTimeout(r, 5));
    await send([edit('leads', LEAD, { notes: 'Now' }, new Date().toISOString())]);
    expect(await one('select notes from public.leads')).toEqual({ notes: 'Now' });
  });
  it('an edit made straight on the server counts as made now', async () => {
    await db.as(me, `update public.leads set notes = 'By an AI app'`);
    await send([edit('leads', LEAD, { notes: 'Typed an hour ago', possible: 1 }, new Date(Date.now() - 3_600_000).toISOString())]);
    expect(await one('select notes, possible from public.leads')).toEqual({ notes: 'By an AI app', possible: 1 });
  });
});

describe('one seat, two people', () => {
  beforeEach(async () => void (await send([lead(LEAD), lead(uid(2), { name: 'Lou Pratt' }), visit(uid(3), LEAD)])));

  it('the second keeps its day and time, loses the seat, and the agent is told', async () => {
    const { notes } = await send([visit(uid(4), uid(2), { exact_time: '17:30' })]);
    expect(notes).toEqual([{ kind: 'seat', id: uid(4), lead_id: uid(2), other_lead_id: LEAD, day: '2027-01-13', time: '17:30' }]);
    expect(await db.as(me, 'select id, slot, seat, exact_time from public.appointments order by id')).toEqual([
      { id: uid(3), slot: '17:00', seat: 1, exact_time: null },
      { id: uid(4), slot: null, seat: null, exact_time: '17:30' },
    ]);
  });
  it('moving one out and another in, in the same change, is fine', async () => {
    const { notes } = await send([visit(uid(4), uid(2)), edit('appointments', uid(3), { status: 'rescheduled' }, at(3))]);
    expect(notes).toEqual([]);
    expect(await one('select seat from public.appointments where id = $1', [uid(4)])).toEqual({ seat: 1 });
  });
  it('someone else’s seat never matters', async () => {
    const other: Session = { sub: SOMEBODY };
    const { notes } = await send([{ ...lead(uid(6)), data: { name: 'Pat Lowe' } }, visit(uid(7), uid(6))], { who: other });
    expect(notes).toEqual([]);
  });
});

describe('who may send', () => {
  it('nobody signed out, removed, or an AI app', async () => {
    await expect(send([lead(LEAD)], { who: null })).rejects.toThrow(/permission denied/);
    await expect(send([lead(LEAD)], { who: { sub: ME, client_id: CLAUDE } })).rejects.toMatchObject({ code: 'PT401' });
    await expect(db.as({ sub: ME, client_id: CLAUDE }, `select public.upload_done('x', '{}'::jsonb)`)).rejects.toMatchObject({ code: 'PT403' });
    await db.pg.query(`update public.profiles set status = 'removed' where owner_id = $1`, [ME]);
    await expect(send([lead(LEAD)])).rejects.toMatchObject({ code: 'PT401' });
  });
  it('and never into another agent’s rows', async () => {
    await send([lead(LEAD)]);
    const other: Session = { sub: SOMEBODY };
    await expect(send([edit('leads', LEAD, { notes: 'mine now' }, at(1))], { who: other })).rejects.toMatchObject({ code: 'PT409' });
    await expect(send([lead(LEAD, { name: 'Stolen' })], { who: other })).rejects.toMatchObject({ code: '23505' });
    await expect(db.as(other, `select public.claim_fields('leads', $1, '{"notes": "x"}', now())`, [LEAD])).rejects.toMatchObject({ code: 'PT409' });
    await send([{ op: 'DELETE', table: 'leads', id: LEAD }], { who: other });
    // Whatever owner a device claims, the row belongs to who is signed in.
    await send([lead(uid(8), { owner_id: SOMEBODY })]);
    expect(await count('leads')).toBe(2);
    expect(await one('select name from public.leads where id = $1', [LEAD])).toEqual({ name: 'Dana Whitfield' });
  });
  it('never their own role, or being on the team', async () => {
    const { id } = (await one('select id from public.profiles')) as { id: string };
    for (const data of [{ role: 'admin' }, { status: 'active', removed_at: null }]) await expect(send([edit('profiles', id, data, at(1))])).rejects.toMatchObject({ code: '42501' });
    await send([edit('profiles', id, { name: 'Riley Ann Hart', share_numbers: 1 }, at(1))]);
    expect(await one('select name, role from public.profiles')).toEqual({ name: 'Riley Ann Hart', role: 'agent' });
  });
  it('and the server’s own lists stay closed', async () => {
    for (const t of ['uploads', 'edit_times']) await expect(db.as(me, `select * from private.${t}`)).rejects.toThrow(/permission denied/);
    await expect(db.as(me, 'select private.sync_ready()')).rejects.toThrow(/permission denied/);
  });
});

it('every table with an owner has what sync needs. If this fails, add `select private.sync_ready();` to the end of your migration', async () => {
  const missing = await db.pg.query(`
    select c.table_name from information_schema.columns c
    where c.table_schema = 'public' and c.column_name = 'owner_id'
      and not exists (select 1 from pg_trigger g where g.tgrelid = format('public.%I', c.table_name)::regclass and g.tgname = c.table_name || '_edit_times')
    union all
    select k.conname::text from pg_constraint k join pg_class p on p.oid = k.confrelid
    where k.contype = 'f' and not k.condeferrable and k.connamespace = 'public'::regnamespace and p.relnamespace = 'public'::regnamespace`);
  expect(missing.rows).toEqual([]);
});

it('a big change is quick enough: 1,000 people and their calls in one go', async () => {
  const ops = Array.from({ length: 1000 }, (_, i) => [lead(uid(10_000 + i)), { op: 'PUT', table: 'call_attempts', id: uid(20_000 + i), data: { lead_id: uid(10_000 + i), at: T0, outcome: 'no_answer' } } as Op]).flat();
  const start = performance.now();
  await send(ops);
  expect(await count('leads')).toBe(1000);
  // Supabase stops a call at 8 seconds, and the apps send at most half this many at once. GitHub's
  // Intel Mac is about five times slower than a PC at this, so there it only catches a runaway.
  expect(performance.now() - start).toBeLessThan(process.env['CI'] ? 25_000 : 6000);
}, 30_000);
