/** The team rules on a real Postgres: who sees what, who may do what, and what a nosy agent could learn. */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CLAUDE, type Database, database, type Session } from './postgres';

const uid = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const BOSS = uid(1);
const NIA = uid(2);
const OWEN = uid(3);
const boss: Session = { sub: BOSS };
const nia: Session = { sub: NIA };
const owen: Session = { sub: OWEN };
const NIAS_LEAD = uid(11);
const NIAS_VISIT = uid(12);
const PHONE = '(251) 555-0142';

let db: Database;
const rpc = async <T = Record<string, unknown>>(who: Session | null, call: string, params: unknown[] = []) => (await db.as<{ r: T }>(who, `select public.${call} as r`, params))[0]!.r;
const CLIENT_TABLES = ['leads', 'call_attempts', 'callbacks', 'appointments', 'visits', 'sales', 'facts', 'places', 'doors', 'settings', 'ai_changes', 'source_docs', 'message_templates', 'scripts', 'script_steps', 'day_sheets', 'route_days', 'route_stops', 'ai_apps'];

beforeAll(async () => {
  db = await database();
  await db.invite(BOSS, 'boss@example.com', 'Avery Cole', 'admin');
  await db.invite(NIA, 'nia@example.com', 'Nia Brooks');
  await db.invite(OWEN, 'owen@example.com', 'Owen Pratt');
}, 60_000);

beforeEach(async () => {
  await db.pg.exec(`truncate public.leads, public.places, public.settings, auth.sessions, private.marks, private.lookups, private.handoffs, private.admin_log cascade;
    delete from private.invites where used_at is null;
    update public.profiles set status = 'active', removed_at = null, share_numbers = 0;
    update private.team set shared_dnc = true, double_knock = true, scoreboard = false, starter = null`);
  await db.as(nia, `insert into public.leads (id, name, phone, address, do_not_call) values ($1, 'Dana Whitfield', $2, '2207 Hollow Bend Rd', 1)`, [NIAS_LEAD, PHONE]);
  await db.as(nia, `insert into public.appointments (id, lead_id, day, slot, seat, length_min) values ($1, $2, '2027-01-13', '17:00', 1, 45)`, [NIAS_VISIT, NIAS_LEAD]);
  await db.as(nia, `insert into public.call_attempts (lead_id, at, outcome) values ($1, now(), 'booked'), ($1, now(), 'no_answer')`, [NIAS_LEAD]);
});

describe('the admin can’t see another agent’s clients while they are on the team', () => {
  it('not in any table', async () => {
    for (const t of CLIENT_TABLES) expect({ t, n: (await db.as(boss, `select 1 from public.${t}`)).length }).toEqual({ t, n: 0 });
    expect(await db.as(boss, 'select name from public.profiles')).toEqual([{ name: 'Avery Cole' }]);
    expect(await db.as(boss, `update public.leads set notes = 'x' returning 1`)).toEqual([]);
    expect(await db.as(boss, 'delete from public.leads returning 1')).toEqual([]);
  });
  it('not in anything the Admin page gets back, before or after removing and handing off', async () => {
    const said: unknown[] = [await rpc(boss, 'admin_team()'), await rpc(boss, 'team_numbers(current_date)')];
    await rpc(boss, 'remove_agent($1)', [NIA]);
    said.push(await rpc(boss, 'admin_team()'), await rpc(boss, 'hand_off($1, $2)', [NIA, OWEN]), await rpc(boss, 'admin_team()'));
    for (const word of ['Dana', 'Whitfield', '555', 'Hollow', NIAS_LEAD]) expect(JSON.stringify(said)).not.toContain(word);
    expect(await db.as(boss, 'select 1 from public.leads')).toEqual([]);
  });
  it('not by taking them over, which only works once the agent is removed', async () => {
    await expect(rpc(boss, 'hand_off($1, $2)', [NIA, BOSS])).rejects.toThrow(/Remove them/);
    expect(await db.as(boss, 'select 1 from public.leads')).toEqual([]);
  });
  it('and nobody reaches the server’s own tables', async () => {
    for (const who of [boss, nia, null])
      for (const t of ['invites', 'team', 'marks', 'lookups', 'handoffs', 'handoff_rows', 'admin_log']) await expect(db.as(who, `select * from private.${t}`)).rejects.toThrow(/permission denied/);
    await expect(db.as(nia, `select private.scramble('dnc', '2515550142')`)).rejects.toThrow(/permission denied/);
  });
});

describe('getting in', () => {
  it('needs an invite, whichever way someone tries', async () => {
    await expect(db.pg.query(`insert into auth.users (id, email) values ($1, 'stranger@example.com')`, [uid(90)])).rejects.toThrow(/not been invited/);
    const ask = (email: string) => db.pg.query<{ r: { error?: { message: string } } }>('select public.hook_only_invited($1) as r', [JSON.stringify({ user: { email } })]).then((r) => r.rows[0]!.r);
    expect((await ask('stranger@example.com')).error!.message).toMatch(/not been invited/);
    await rpc(boss, 'invite_agent($1, $2)', ['New.Agent@Example.com', 'Tess Lowe']);
    expect(await ask('new.agent@example.com')).toEqual({});
    await db.pg.query(`update private.invites set expires_at = now() - interval '1 minute' where email = 'new.agent@example.com'`);
    expect((await ask('new.agent@example.com')).error).toBeTruthy();
    for (const who of [boss, nia, null]) await expect(db.as(who, `select public.hook_only_invited('{}')`)).rejects.toThrow(/permission denied/);
  });
  it('makes an ordinary agent with an empty book, once', async () => {
    await rpc(boss, 'invite_agent($1, $2)', ['tess@example.com', 'Tess Lowe']);
    await db.pg.query(`insert into auth.users (id, email) values ($1, 'tess@example.com')`, [uid(20)]);
    expect(await rpc({ sub: uid(20) }, 'my_team()')).toMatchObject({ status: 'active', role: 'agent', name: 'Tess Lowe', welcome_done: false });
    expect(await db.as({ sub: uid(20) }, 'select 1 from public.leads')).toEqual([]);
    await expect(rpc(boss, 'invite_agent($1, $2)', ['tess@example.com', 'Tess'])).rejects.toThrow(/already has an account/);
    await db.pg.query('delete from auth.users where id = $1', [uid(20)]);
  });
  it('a sign-in made with a password opens nothing', async () => {
    expect(await db.as({ ...nia, amr: [{ method: 'password', timestamp: 1 }] }, 'select 1 from public.leads')).toEqual([]);
    expect(await db.as({ ...nia, amr: [{ method: 'otp', timestamp: 1 }] }, 'select 1 from public.leads')).toHaveLength(1);
  });
  it('one admin, set by hand', async () => {
    await expect(db.pg.query(`select private.first_admin('x@example.com', 'X')`)).rejects.toThrow(/an admin already/);
    await expect(db.pg.query(`update public.profiles set role = 'admin' where owner_id = $1`, [NIA])).rejects.toThrow(/profiles_one_admin/);
  });
  it('the team stops at 20', async () => {
    const room = 20 - (await db.pg.query(`select 1 from public.profiles where status = 'active'`)).rows.length;
    for (let i = 0; i < room; i++) await rpc(boss, 'invite_agent($1, $2)', [`agent${i}@example.com`, `Agent ${i}`]);
    await expect(rpc(boss, 'invite_agent($1, $2)', ['onemore@example.com', 'One More'])).rejects.toThrow(/more than 20/);
  });
});

describe('an ordinary agent', () => {
  it('can’t do one thing on the Admin page', async () => {
    const calls: [string, unknown[]][] = [
      ['admin_team()', []],
      ['invite_agent($1, $2)', ['a@example.com', 'A']],
      ['cancel_invite($1)', ['a@example.com']],
      ['remove_agent($1)', [OWEN]],
      ['restore_agent($1)', [OWEN]],
      ['set_team_switch($1, $2)', ['shared_dnc', false]],
      ['save_starter($1)', ['{}']],
      ['hand_off($1, $2)', [OWEN, NIA]],
      ['undo_hand_off($1)', [uid(1)]],
    ];
    for (const [call, params] of calls) await expect(rpc(nia, call, params), call).rejects.toThrow(/Only the admin/);
  });
  it('can change their name and choices, never their role or status', async () => {
    await db.as(nia, `update public.profiles set name = 'Nia B.', share_numbers = 1, welcome_done_at = now()`);
    await expect(db.as(nia, `update public.profiles set role = 'admin'`)).rejects.toThrow(/permission denied/);
    await expect(db.as(nia, `update public.profiles set status = 'active'`)).rejects.toThrow(/permission denied/);
    await expect(db.as(nia, `insert into public.profiles (owner_id, name) values ($1, 'x')`, [uid(1)])).rejects.toThrow(/permission denied/);
    expect(await db.as(nia, `update public.profiles set name = 'x' where owner_id <> $1 returning 1`, [NIA])).toEqual([]);
    await db.as(nia, `update public.profiles set name = 'Nia Brooks'`);
  });
});

describe('an AI app', () => {
  it('can’t use one team function, for an agent or for the admin', async () => {
    const { rows } = await db.pg.query<{ f: string; args: string }>(`select p.proname as f, oidvectortypes(p.proargtypes) as args from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute') and p.proname <> 'may_use'`);
    expect(rows.length).toBe(19);
    for (const { f, args } of rows) {
      const nulls = args ? args.split(', ').map((a) => `null::${a}`).join(', ') : '';
      for (const sub of [BOSS, NIA]) await expect(db.as({ sub, client_id: CLAUDE }, `select public.${f}(${nulls})`), f).rejects.toThrow(/AI app can't/);
      await expect(db.as(null, `select public.${f}(${nulls})`), f).rejects.toThrow(/permission denied/);
    }
  });
  it('can’t change a profile, and gives the admin no more than the admin’s own rows', async () => {
    expect(await db.as({ ...nia, client_id: CLAUDE }, `update public.profiles set name = 'x' returning 1`)).toEqual([]);
    expect(await db.as({ ...boss, client_id: CLAUDE }, 'select 1 from public.leads')).toEqual([]);
    const ops = JSON.stringify([{ table: 'profiles', op: 'update', id: uid(1), values: { name: 'x' } }]);
    await expect(db.as({ ...nia, client_id: CLAUDE }, `select public.connector_apply($1, 't', 's', null, null, $2::jsonb)`, [uid(70), ops])).rejects.toThrow(/can't do that/);
  });
});

describe('removing an agent', () => {
  const S = uid(60);
  it('stops them at once, on a sign-in that has not run out, and keeps every client', async () => {
    await db.pg.query('insert into auth.sessions (id, user_id) values ($1, $2)', [S, NIA]);
    const signedIn: Session = { ...nia, session_id: S };
    expect(await db.as(signedIn, 'select 1 from public.leads')).toHaveLength(1);
    await rpc(boss, 'remove_agent($1)', [NIA]);
    for (const who of [signedIn, nia, { ...nia, client_id: CLAUDE }]) {
      expect(await db.as(who, 'select 1 from public.leads')).toEqual([]);
      await expect(db.as(who, `insert into public.leads (name) values ('x')`)).rejects.toThrow(/row-level security/);
    }
    await expect(rpc(nia, 'team_dnc($1)', [PHONE])).rejects.toThrow(/Sign in again/);
    expect(await rpc(nia, 'my_team()')).toEqual({ status: 'removed' });
    expect((await db.pg.query('select 1 from public.leads where owner_id = $1', [NIA])).rows).toHaveLength(1);
    await rpc(boss, 'restore_agent($1)', [NIA]);
    expect(await db.as(nia, 'select 1 from public.leads')).toHaveLength(1);
  });
  it('can’t be the admin, and the account can’t be deleted while it has clients', async () => {
    await expect(rpc(boss, 'remove_agent($1)', [BOSS])).rejects.toThrow(/yourself/);
    await expect(db.pg.query('delete from auth.users where id = $1', [NIA])).rejects.toThrow(/still has clients/);
  });
});

describe('a lost phone', () => {
  it('signed out from another device, stops working at once', async () => {
    const [phone, pc, theirs] = [uid(61), uid(62), uid(63)];
    await db.pg.query(`insert into auth.sessions (id, user_id, user_agent) values ($1, $3, 'iPhone'), ($2, $3, 'Windows'), ($4, $5, 'Owen')`, [phone, pc, NIA, theirs, OWEN]);
    const onPc: Session = { ...nia, session_id: pc };
    const list = await rpc<{ id: string; this_one: boolean }[]>(onPc, 'my_devices()');
    expect(list.map((d) => [d.id, d.this_one]).sort()).toEqual([[phone, false], [pc, true]]);
    expect(await rpc(onPc, 'sign_out_device($1)', [theirs])).toBe(false);
    expect(await rpc(onPc, 'sign_out_device($1)', [pc])).toBe(false);
    expect(await rpc(onPc, 'sign_out_device($1)', [phone])).toBe(true);
    expect(await db.as({ ...nia, session_id: phone }, 'select 1 from public.leads')).toEqual([]);
    expect(await db.as(onPc, 'select 1 from public.leads')).toHaveLength(1);
    expect(await rpc({ ...nia, session_id: phone }, 'my_team()')).toEqual({ status: 'signed_out' });
  });
});

describe('warnings between agents', () => {
  it('do not call: yes or no, however the number is typed, and never to the agent whose client it is', async () => {
    for (const p of ['251-555-0142', '1 (251) 555 0142', '5550142']) expect(await rpc(owen, 'team_dnc($1)', [p])).toEqual({ state: 'yes' });
    expect(await rpc(owen, 'team_dnc($1)', ['251-555-0143'])).toEqual({ state: 'no' });
    expect(await rpc(nia, 'team_dnc($1)', [PHONE])).toEqual({ state: 'no' });
    await db.as(nia, 'update public.leads set do_not_call = 0');
    expect(await rpc(owen, 'team_dnc($1)', [PHONE])).toEqual({ state: 'no' });
  });
  it('a door: yes and the day, for a knock or a visit, and not for the same street name in another town', async () => {
    const place = (await db.as<{ id: string }>(nia, `insert into public.places (kind, name) values ('street', 'Larkspur Ln') returning id`))[0]!.id;
    await db.as(nia, `insert into public.doors (place_id, unit, address, lat, lng, last_knock_at, name) values ($1, '418', '418 Larkspur Ln', 30.7, -88.1, now(), 'Pat Doyle')`, [place]);
    await db.pg.exec(`update private.marks set on_day = current_date - 5 where kind = 'door'`);
    const day = (await db.pg.query<{ d: string }>(`select (current_date - 5)::text as d`)).rows[0]!.d;
    expect(await rpc(owen, 'team_door($1, $2, $3)', ['418 Larkspur Lane', 30.701, -88.102])).toEqual({ state: 'yes', on: day });
    expect(await rpc(owen, 'team_door($1)', ['418 larkspur ln.'])).toEqual({ state: 'yes', on: day });
    expect(await rpc(owen, 'team_door($1, $2, $3)', ['418 Larkspur Ln', 31.4, -87.2])).toEqual({ state: 'no' });
    expect(await rpc(owen, 'team_door($1)', ['420 Larkspur Ln'])).toEqual({ state: 'no' });
    expect(await rpc(owen, 'team_door($1)', ['2207 Hollow Bend Road'])).toEqual({ state: 'no' });
    await db.as(nia, `insert into public.visits (lead_id, at, outcome, met) values ($1, now(), 'closed', 1)`, [NIAS_LEAD]);
    expect(await rpc(owen, 'team_door($1)', ['2207 Hollow Bend Road'])).toMatchObject({ state: 'yes' });
    expect(await rpc(owen, 'team_door($1)', ['Eastside Diner'])).toEqual({ state: 'off' });
  });
  it('the admin can turn each one off', async () => {
    await rpc(boss, `set_team_switch('shared_dnc', false)`);
    await rpc(boss, `set_team_switch('double_knock', false)`);
    expect(await rpc(owen, 'team_dnc($1)', [PHONE])).toEqual({ state: 'off' });
    expect(await rpc(owen, 'team_door($1)', ['2207 Hollow Bend Rd'])).toEqual({ state: 'off' });
  });
  it('a curious agent gets 60 tries, then nothing, and an answer holds no name, phone, address or agent', async () => {
    const heard: string[] = [];
    for (let i = 0; i < 60; i++) heard.push(JSON.stringify(await rpc(owen, 'team_dnc($1)', [`251-555-0${100 + i}`])));
    expect(new Set(heard)).toEqual(new Set(['{"state":"no"}', '{"state":"yes"}']));
    // The number that is on the list, asked again: no answer either way.
    expect(await rpc(owen, 'team_dnc($1)', [PHONE])).toEqual({ state: 'limited' });
    expect(await rpc(owen, 'team_door($1)', ['2207 Hollow Bend Rd'])).toEqual({ state: 'limited' });
    await db.pg.exec(`update private.lookups set at = now() - interval '11 minutes'`);
    expect(await rpc(owen, 'team_dnc($1)', [PHONE])).toEqual({ state: 'yes' });
    await db.pg.query(`insert into private.lookups select $1, now() - interval '3 hours' from generate_series(1, 400)`, [OWEN]);
    expect(await rpc(owen, 'team_dnc($1)', [PHONE])).toEqual({ state: 'limited' });
  });
  it('what the server keeps for them can’t be read back or guessed without its secret', async () => {
    const { rows } = await db.pg.query<Record<string, unknown>>('select * from private.marks');
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toMatch(/0142|Dana/);
    const plain = (await db.pg.query<{ h: string }>(`select encode(sha256('2515550142'), 'hex') as h`)).rows[0]!.h;
    expect(rows[0]!.mark).not.toBe(plain);
  });
});

describe('team numbers', () => {
  const rows = async (who: Session) => (await rpc<{ rows: unknown[] }>(who, `team_numbers((now() at time zone 'America/Chicago')::date)`)).rows;
  it('only agents who said yes, only counts, and only the admin while the scoreboard is off', async () => {
    expect(await rows(boss)).toEqual([]);
    await db.as(nia, 'update public.profiles set share_numbers = 1');
    expect(await rows(boss)).toEqual([{ name: 'Nia Brooks', me: false, dials: 2, booked: 1, signed: 0 }]);
    expect(await rows(owen)).toEqual([]);
    await rpc(boss, `set_team_switch('scoreboard', true)`);
    expect(await rows(owen)).toHaveLength(1);
  });
});

describe('the starter pack', () => {
  it('is the admin’s to write and everyone’s to copy', async () => {
    await rpc(boss, 'save_starter($1)', [JSON.stringify({ scripts: [] })]);
    expect(await rpc(nia, 'get_starter()')).toEqual({ scripts: [] });
  });
});

describe('handing clients to another agent', () => {
  const owned = async (who: Session, t: string) => (await db.as(who, `select 1 from public.${t}`)).length;
  it('only after they are removed, all of them, by count, and it can be taken back with what was added since', async () => {
    await expect(rpc(boss, 'hand_off($1, $2)', [NIA, OWEN])).rejects.toThrow(/Remove them/);
    await db.as(owen, `insert into public.leads (id, name) values ($1, 'His own')`, [uid(30)]);
    await db.as(owen, `insert into public.appointments (lead_id, day, slot, seat, length_min) values ($1, '2027-01-13', '17:00', 1, 45)`, [uid(30)]);
    await rpc(boss, 'remove_agent($1)', [NIA]);
    const { id, people } = await rpc<{ id: string; people: number }>(boss, 'hand_off($1, $2)', [NIA, OWEN]);
    expect(people).toBe(1);
    expect(await owned(owen, 'leads')).toBe(2);
    expect(await owned(owen, 'call_attempts')).toBe(2);
    // That seat was taken, so hers keeps the day and time without one.
    expect(await db.as(owen, 'select slot, seat, exact_time from public.appointments where id = $1', [NIAS_VISIT])).toEqual([{ slot: null, seat: null, exact_time: '17:00' }]);
    await db.as(owen, `insert into public.facts (lead_id, kind, text) values ($1, 'pet', 'A lab')`, [NIAS_LEAD]);

    expect(await rpc(boss, 'undo_hand_off($1)', [id])).toEqual({ people: 1 });
    await rpc(boss, 'restore_agent($1)', [NIA]);
    expect([await owned(nia, 'leads'), await owned(nia, 'call_attempts'), await owned(nia, 'facts')]).toEqual([1, 2, 1]);
    expect(await db.as(nia, 'select slot, seat, exact_time from public.appointments')).toEqual([{ slot: '17:00', seat: 1, exact_time: null }]);
    expect([await owned(owen, 'leads'), await owned(owen, 'appointments'), await owned(owen, 'facts')]).toEqual([1, 1, 0]);
    await expect(rpc(boss, 'undo_hand_off($1)', [id])).rejects.toThrow(/already/);
    const { log, handoffs } = await rpc<{ log: { what: string }[]; handoffs: { undone_at: string | null }[] }>(boss, 'admin_team()');
    expect(log.map((l) => l.what)).toContain('Handed 1 person from Nia Brooks to Owen Pratt');
    expect(handoffs[0]!.undone_at).not.toBeNull();
  });
  it('calls to people who never booked stay with the agent who made them', async () => {
    await db.as(nia, `insert into public.call_attempts (at, outcome, phone, name) values (now(), 'no_answer', '2515550188', 'Hank Mercer')`);
    await rpc(boss, 'remove_agent($1)', [NIA]);
    await rpc(boss, 'hand_off($1, $2)', [NIA, OWEN]);
    expect(await owned(owen, 'call_attempts')).toBe(2);
    expect(await db.as(owen, `select 1 from public.call_attempts where phone = '2515550188'`)).toHaveLength(0);
    expect(await db.as(boss, `select 1 from public.call_attempts`)).toHaveLength(0);
    await rpc(boss, 'restore_agent($1)', [NIA]);
    expect(await db.as(nia, `select 1 from public.call_attempts where phone = '2515550188'`)).toHaveLength(1);
  });
  it('the admin can take them over, it is in the history, and taking it back closes them again', async () => {
    await rpc(boss, 'remove_agent($1)', [NIA]);
    const { id, people } = await rpc<{ id: string; people: number }>(boss, 'hand_off($1, $2)', [NIA, BOSS]);
    expect(people).toBe(1);
    expect(await db.as(boss, 'select name from public.leads')).toEqual([{ name: 'Dana Whitfield' }]);
    expect(await owned(owen, 'leads')).toBe(0);
    const { log } = await rpc<{ log: { what: string }[] }>(boss, 'admin_team()');
    expect(log.map((l) => l.what)).toContain('Handed 1 person from Nia Brooks to Avery Cole');
    await rpc(boss, 'undo_hand_off($1)', [id]);
    expect([await owned(boss, 'leads'), await owned(boss, 'appointments'), await owned(boss, 'call_attempts')]).toEqual([0, 0, 0]);
  });
  it('an agent can’t take anyone’s clients', async () => {
    await rpc(boss, 'remove_agent($1)', [NIA]);
    await expect(rpc(owen, 'hand_off($1, $2)', [NIA, OWEN])).rejects.toThrow();
    expect(await owned(owen, 'leads')).toBe(0);
  });
  it('not after 30 days', async () => {
    await rpc(boss, 'remove_agent($1)', [NIA]);
    const { id } = await rpc<{ id: string }>(boss, 'hand_off($1, $2)', [NIA, OWEN]);
    await db.pg.query(`update private.handoffs set at = now() - interval '31 days'`);
    await expect(rpc(boss, 'undo_hand_off($1)', [id])).rejects.toThrow(/30 days/);
  });
});
