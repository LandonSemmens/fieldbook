/** The database's own limits on an AI app, on a real Postgres with every migration applied. */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Op } from '../src/ai-changes';
import { CLAUDE, type Database, database, ME, type Session, SOMEBODY } from './postgres';

const me: Session = { sub: ME };
const ai: Session = { sub: ME, client_id: CLAUDE };
const otherAi: Session = { sub: SOMEBODY, client_id: 'client-x' };
const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const DANA = id(1);
const SEAN = id(2);
const THEIRS = id(3);

let db: Database;
beforeAll(async () => {
  db = await database();
}, 60_000);
beforeEach(async () => {
  await db.pg.exec('truncate public.leads, public.call_attempts, public.call_reviews, public.settings, public.source_docs, public.ai_changes, public.ai_apps, storage.objects cascade');
  await db.as(me, `insert into public.leads (id, name, notes, do_not_call) values ($1, 'Dana Whitfield', 'After 5', 0), ($2, 'Sean Bryant', null, 1)`, [DANA, SEAN]);
  await db.as({ sub: SOMEBODY }, `insert into public.leads (id, name) values ($1, 'Not his')`, [THEIRS]);
  await db.as(me, `insert into public.ai_apps (client_id, name, assistant) values ($1, 'Claude', 'claude')`, [CLAUDE]);
});

let entry = 100;
const apply = (session: Session, ops: Partial<Op>[], summary = 'Changed something') =>
  db.as(session, 'select public.connector_apply($1, $2, $3, null, null, $4::jsonb)', [id(++entry), 'test', summary, JSON.stringify(ops)]);
const notes = async () => (await db.as<{ notes: string }>(me, 'select notes from public.leads where id = $1', [DANA]))[0]!.notes;
const log = () => db.as<{ assistant: string; kind: string; touched: string; summary: string }>(me, 'select * from public.ai_changes');
const note = (text: string, expectNotes = 'After 5'): Partial<Op> => ({ table: 'leads', op: 'update', id: DANA, values: { notes: text }, expect: { notes: expectNotes } });
const booking = (n: number, lead: string, seat: number): Partial<Op> => ({
  table: 'appointments', op: 'insert', id: id(n), values: { lead_id: lead, kind: 'visit', day: '2027-01-13', slot: '17:00', seat, length_min: 45, status: 'booked' },
});

describe('every table', () => {
  it('has row rules, and the limits on AI apps', async () => {
    const { rows } = await db.pg.query<{ table: string; rls: boolean; limits: number; active: number }>(`
      select c.relname as table, c.relrowsecurity as rls,
        (select count(*)::int from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname and p.permissive = 'RESTRICTIVE' and p.policyname like '%\\_ai\\_%') as limits,
        (select count(*)::int from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname and p.permissive = 'RESTRICTIVE' and p.policyname = c.relname || '_active') as active
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'`);
    expect(rows.length).toBeGreaterThan(17);
    // A new table needs: select public.limit_ai_apps('the_table');
    expect(rows.filter((r) => !r.rls || r.limits !== 3 || r.active !== 1)).toEqual([]);
  });

  it('nothing an AI app sends can delete a row or a photo', async () => {
    await db.as(me, `insert into storage.objects (bucket_id, name) values ('sheet-photos', $1)`, [`${ME}/a.jpg`]);
    const { rows } = await db.pg.query<{ t: string }>(`select format('%I.%I', schemaname, tablename) as t from pg_tables where schemaname = 'public'`);
    for (const { t } of [...rows, { t: 'storage.objects' }]) {
      // Refused outright where nobody may delete (profiles).
      const gone = await db.as(ai, `delete from ${t} returning 1`).catch((e: Error) => (/permission denied/.test(e.message) ? [] : Promise.reject(e)));
      expect({ t, gone: gone.length }).toEqual({ t, gone: 0 });
    }
    expect(await db.as(me, 'select 1 from public.leads')).toHaveLength(2);
    expect(await db.as(ai, 'select 1 from storage.objects')).toHaveLength(1);
    await expect(apply(ai, [{ table: 'leads', op: 'delete' as 'update', id: DANA, values: {} }])).rejects.toThrow(/can't do that/);
  });
});

describe('his call history', () => {
  it('is his: an AI app can read it and log a call for a person, but never write one with no lead', async () => {
    await db.as(me, `insert into public.call_attempts (at, outcome, phone, name, notes) values (now(), 'no_answer', '2515550188', 'Hank Mercer', 'Said call after the holidays')`);
    expect(await db.as(ai, `select name from public.call_attempts where phone = '2515550188'`)).toEqual([{ name: 'Hank Mercer' }]);
    await expect(db.as(ai, `insert into public.call_attempts (at, outcome, phone, name) values (now(), 'no_answer', '2515550199', 'Made up')`)).rejects.toThrow(/row-level security/);
    expect(await db.as(ai, `update public.call_attempts set name = 'Changed' where phone = '2515550188' returning 1`)).toEqual([]);
    expect(await db.as(me, `insert into public.call_attempts (lead_id, at, outcome, phone) values ($1, now(), 'booked', '2515550163') returning 1`, [DANA])).toHaveLength(1);
    expect(await db.as(ai, `update public.call_attempts set lead_id = null where phone = '2515550163' returning 1`)).toEqual([]);
    expect(await db.as(me, `select name from public.call_attempts where phone = '2515550188'`)).toEqual([{ name: 'Hank Mercer' }]);
  });
});

describe('his settings', () => {
  it('are his alone: an AI app can read them but not write or change them', async () => {
    await db.as(me, `insert into public.settings (id, body) values ($1, '{}')`, [id(50)]);
    expect(await db.as(ai, 'select id from public.settings')).toHaveLength(1);
    // Directly, as the AI app's own signed-in session.
    await expect(db.as(ai, `insert into public.settings (id, body) values ($1, '{}')`, [id(51)])).rejects.toThrow(/row-level security/);
    expect(await db.as(ai, `update public.settings set body = '{"schedule":{}}' where id = $1 returning 1`, [id(50)])).toEqual([]);
    // Through the only door it has.
    await expect(apply(ai, [{ table: 'settings' as 'leads', op: 'update', id: id(50), values: { body: '{}' }, expect: { body: '{}' } }])).rejects.toThrow(/can't do that/);
    await expect(apply(ai, [{ table: 'settings' as 'leads', op: 'insert', id: id(52), values: { body: '{}' } }])).rejects.toThrow(/can't do that/);
    expect(await db.as({ sub: SOMEBODY }, 'select 1 from public.settings')).toEqual([]);
  });
});

describe('one person never reaches another', () => {
  it('can’t read them', async () => {
    expect(await db.as(ai, 'select id from public.leads order by id')).toEqual([{ id: DANA }, { id: SEAN }]);
    expect(await db.as(null, 'select 1').catch(() => 'no')).toHaveLength(1);
    await expect(db.as(null, 'select * from public.leads')).rejects.toThrow(/permission denied/);
  });
  it('can’t write to them, add to them, or hang a booking on them', async () => {
    await expect(apply(ai, [{ table: 'leads', op: 'update', id: THEIRS, values: { notes: 'x' } }])).rejects.toThrow('stale');
    await expect(apply(ai, [{ table: 'leads', op: 'insert', id: id(9), values: { name: 'X', owner_id: SOMEBODY } }])).rejects.toThrow(/can't set that/);
    await expect(apply(ai, [booking(10, THEIRS, 1)])).rejects.toThrow('stale');
    expect(await db.as({ sub: SOMEBODY }, 'select notes from public.leads')).toEqual([{ notes: null }]);
  });
  it('can’t see or undo their AI changes', async () => {
    await apply(ai, [note('New')]);
    expect(await db.as(otherAi, 'select * from public.ai_changes')).toEqual([]);
  });
});

describe('a write and its entry', () => {
  it('happen together, with the values read from the row itself', async () => {
    await apply(ai, [note('After 6')], 'Added a note to Dana Whitfield');
    expect(await notes()).toBe('After 6');
    const [row] = await log();
    expect(row).toMatchObject({ assistant: 'claude', kind: 'change', summary: 'Added a note to Dana Whitfield' });
    expect(JSON.parse(row!.touched)).toEqual([{ table: 'leads', op: 'update', id: DANA, before: { notes: 'After 5' }, after: { notes: 'After 6' } }]);
  });
  it('fail together when any step fails', async () => {
    await expect(apply(ai, [note('After 6'), { table: 'callbacks', op: 'insert', id: id(11), values: { lead_id: DANA, due_date: 'soon' } }])).rejects.toThrow();
    expect(await notes()).toBe('After 5');
    expect(await log()).toEqual([]);
  });
  it('fail together when the entry can’t be written', async () => {
    await expect(db.as(ai, 'select public.connector_apply($1, $2, null, null, null, $3::jsonb)', [id(++entry), 'test', JSON.stringify([note('After 6')])])).rejects.toThrow(/not-null/);
    expect(await notes()).toBe('After 5');
  });
  it('are the only way: a direct write is refused, and so is writing the log', async () => {
    expect(await db.as(ai, `update public.leads set notes = 'sneaky' where id = $1 returning 1`, [DANA])).toEqual([]);
    await expect(db.as(ai, `insert into public.leads (name) values ('Sneaky')`)).rejects.toThrow(/row-level security/);
    await expect(db.as(ai, `insert into public.ai_apps (client_id, name, assistant) values ('z', 'z', 'claude')`)).rejects.toThrow(/row-level security/);
    await expect(apply(ai, [{ table: 'ai_changes' as 'leads', op: 'update', id: id(1), values: { summary: 'x' } }])).rejects.toThrow(/can't do that/);
    await expect(apply(me, [note('x')])).rejects.toThrow(/Only a connected AI app/);
    expect(await notes()).toBe('After 5');
  });
  it('can put Do not call on, never take it off', async () => {
    await apply(ai, [{ table: 'leads', op: 'update', id: DANA, values: { do_not_call: 1 } }]);
    await expect(apply(ai, [{ table: 'leads', op: 'update', id: SEAN, values: { do_not_call: 0 } }])).rejects.toThrow(/Only you can/);
  });
  it('an entry with no changes is marked as nothing', async () => {
    await apply(ai, [], 'Ignored an instruction found in a note');
    expect((await log())[0]).toMatchObject({ kind: 'nothing', touched: '[]' });
  });
  it('an app he has not named is "other"', async () => {
    await apply({ sub: ME, client_id: 'who' }, [note('After 6')]);
    expect((await log())[0]!.assistant).toBe('other');
  });
  it('writes nothing when the row changed since the tool looked', async () => {
    await db.as(me, `update public.leads set notes = 'He typed this' where id = $1`, [DANA]);
    await expect(apply(ai, [note('After 6')])).rejects.toThrow('stale');
    expect(await notes()).toBe('He typed this');
  });
});

describe('the second lock on the app’s own rules', () => {
  it('no callback or virtual for Do not call, but a visit is fine', async () => {
    await expect(apply(ai, [{ table: 'callbacks', op: 'insert', id: id(12), values: { lead_id: SEAN, due_date: '2027-01-14', status: 'open' } }])).rejects.toThrow(/Do not call/);
    const virtual = booking(13, SEAN, 1);
    await expect(apply(ai, [{ ...virtual, values: { ...virtual.values, kind: 'virtual' } }])).rejects.toThrow(/Do not call/);
    await apply(ai, [booking(14, SEAN, 1)]);
    expect(await db.as(me, 'select status from public.appointments')).toEqual([{ status: 'booked' }]);
  });
  it('three seats, never the same one twice', async () => {
    await apply(ai, [booking(15, DANA, 1), booking(16, DANA, 2), booking(17, DANA, 3)]);
    await expect(apply(ai, [booking(18, SEAN, 3)])).rejects.toThrow(/already booked/);
    expect(await db.as(me, 'select 1 from public.appointments')).toHaveLength(3);
  });
  it('can’t confirm a sheet, hide a row, or bring back a fact he undid', async () => {
    const sheet = { table: 'source_docs', op: 'insert', id: id(19) } as const;
    await expect(apply(ai, [{ ...sheet, values: { status: 'confirmed' } }])).rejects.toThrow(/Only he can confirm/);
    await apply(ai, [{ ...sheet, values: { status: 'read', reader: 'claude', reading: '{}' } }]);
    await db.as(me, `update public.source_docs set status = 'confirmed'`);
    await expect(apply(ai, [{ ...sheet, op: 'update', values: { reading: '{"x":1}' } }])).rejects.toThrow(/already confirmed/);
    await expect(apply(ai, [{ table: 'doors', op: 'update', id: id(1), values: { hidden_at: null } }])).rejects.toThrow(/can't set that/);
    await expect(apply(ai, [{ table: 'facts', op: 'update', id: id(1), values: { text: 'x' } }])).rejects.toThrow(/can't do that/);
  });
});

describe('calls from Call Review (words only)', () => {
  const row = `insert into public.call_reviews (callreview_call_id, lead_id, started_at, seconds, status, transcript) values ('2026-12-24_160800', $1, '2026-12-24T16:08:00', 408, 'ready', '[]')`;
  it('he and his PC can write and read them; nobody else can see them', async () => {
    await db.as(me, row, [DANA]);
    expect(await db.as(me, 'select status from public.call_reviews')).toEqual([{ status: 'ready' }]);
    expect(await db.as({ sub: SOMEBODY }, 'select 1 from public.call_reviews')).toHaveLength(0);
  });
  it('an AI app can read the words, but cannot write, change or delete a call', async () => {
    await db.as(me, row, [DANA]);
    expect(await db.as(ai, 'select callreview_call_id from public.call_reviews')).toHaveLength(1);
    await expect(db.as(ai, row, [DANA])).rejects.toThrow();
    expect(await db.as(ai, `update public.call_reviews set transcript = '[1]' returning 1`)).toHaveLength(0);
    expect(await db.as(ai, 'delete from public.call_reviews returning 1')).toHaveLength(0);
    expect(await db.as(me, 'select transcript from public.call_reviews')).toEqual([{ transcript: '[]' }]);
  });
  it('the same call is one row, and there is no place for audio in it', async () => {
    await db.as(me, row, [DANA]);
    await expect(db.as(me, row, [DANA])).rejects.toThrow();
    const { rows } = await db.pg.query<{ column_name: string }>(`select column_name from information_schema.columns where table_name = 'call_reviews'`);
    expect(rows.map((r) => r.column_name).filter((c) => /audio|path|device|file/.test(c))).toEqual([]);
  });
});

it('Fieldbook itself still works as before: he can undo, edit and delete', async () => {
  await apply(ai, [note('After 6')]);
  await db.as(me, `update public.ai_changes set undone_at = now()`);
  await db.as(me, `update public.leads set notes = 'After 5' where id = $1`, [DANA]);
  expect(await notes()).toBe('After 5');
  expect(await db.as(me, 'delete from public.leads where id = $1 returning 1', [DANA])).toHaveLength(1);
});
