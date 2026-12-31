/** The iPhone Shortcut's side, on a real Postgres with every migration, and the online function in front of it. */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { answer } from '../../../backend/supabase/functions/texts/index';
import { visitStamp } from '../src/texts';
import { CLAUDE, type Database, database, ME, type Session, SOMEBODY } from './postgres';

const uid = (n: number) => `40000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const me: Session = { sub: ME };
const [LEAD, VISIT, SALE, TEXT] = [uid(1), uid(2), uid(3), uid(4)];
const T0 = '2026-12-20T15:00:00.000Z';
const soon = () => new Date(Date.now() + 3_600_000).toISOString();
const DAY = '2027-01-13';
const STAMP = visitStamp({ day: DAY, slot: '17:00', exact_time: '17:30' });

let db: Database;
let link = '';
let key = 0;
type Taken = { id: string; to: string; words: string }[];
const upload = (ops: object[], who: Session = me) => db.as(who, 'select public.apply_upload($1, $2::jsonb)', [`t${++key}`, JSON.stringify(ops)]);
const put = (table: string, id: string, data: object, who?: Session) => upload([{ op: 'PUT', table, id, data: { created_at: T0, updated_at: T0, ...data } }], who);
const text = (id: string, more: object = {}) => put('texts', id, { kind: 'day_before', lead_id: LEAD, about_id: VISIT, stamp: STAMP, phone: '251-555-0110', body: 'Hi Dana', approved_at: T0, expires_at: soon(), ...more });
const take = async (l = link) => (await db.as<{ r: Taken }>(null, 'select public.texts_take($1) as r', [l]))[0]!.r;
const row = async (id = TEXT) => (await db.pg.query<Record<string, unknown>>('select * from public.texts where id = $1', [id])).rows[0]!;

beforeAll(async () => {
  db = await database();
}, 60_000);
beforeEach(async () => {
  await db.pg.exec(`truncate public.leads, private.uploads, private.edit_times, private.text_links cascade; update public.profiles set status = 'active'`);
  await put('leads', LEAD, { name: 'Dana Whitfield', phone: '251-555-0110' });
  await put('appointments', VISIT, { lead_id: LEAD, day: DAY, slot: '17:00', seat: 1, exact_time: '17:30', length_min: 45 });
  link = (await db.as<{ r: string }>(me, 'select public.texts_link_new() as r'))[0]!.r;
});

describe('handing out approved texts', () => {
  it('gives each one once, with exactly the words he approved', async () => {
    await text(TEXT);
    expect(await take()).toEqual([{ id: TEXT, to: '251-555-0110', words: 'Hi Dana' }]);
    expect((await row()).handed_at).not.toBeNull();
    expect(await take()).toEqual([]);
    expect((await db.as<{ r: boolean }>(null, 'select public.texts_sent($1, $2) as r', [link, TEXT]))[0]!.r).toBe(true);
    expect((await row()).sent_at).not.toBeNull();
  });

  it('nothing he hasn’t approved, has taken off, or that is out of date', async () => {
    await text(uid(10), { approved_at: null });
    await text(uid(11), { off_at: T0 });
    await text(uid(12), { expires_at: T0 });
    await text(uid(13), { sent_at: T0 });
    expect(await take()).toEqual([]);
  });

  it.each([
    ['the visit moved', `update public.appointments set exact_time = '18:00'`],
    ['the visit is off', `update public.appointments set status = 'cancelled'`],
    ['they said do not call', `update public.leads set do_not_call = 1`],
    ['they said do not contact', `update public.leads set do_not_contact = 1`],
    ['their number changed', `update public.leads set phone = '251-555-0111'`],
    ['they are off the list', `update public.leads set archived_at = now()`],
  ])('not after %s', async (_, change) => {
    await text(TEXT);
    await db.pg.exec(change);
    expect(await take()).toEqual([]);
    expect((await row()).handed_at).toBeNull();
  });

  it('a first draft text only while the date is the same', async () => {
    await put('sales', SALE, { lead_id: LEAD, at: T0, kind: 'new', draft_on: '2027-01-20' });
    await text(uid(20), { kind: 'draft_soon', about_id: SALE, stamp: '2027-01-20' });
    await text(uid(21), { kind: 'draft_day', about_id: SALE, stamp: '2027-01-15' });
    await text(uid(22), { kind: 'thanks', about_id: SALE, stamp: '2026-12-20' });
    expect((await take()).map((t) => t.id)).toEqual([uid(20), uid(22)]);
  });

  it('his taking one back, after his phone has it, doesn’t bring it round again', async () => {
    await text(TEXT);
    await take();
    await upload([{ op: 'PATCH', table: 'texts', id: TEXT, data: { off_at: null, approved_at: T0, updated_at: soon() } }]);
    expect(await take()).toEqual([]);
  });
});

describe('the link', () => {
  it('a new one ends the old one, and off ends it for good', async () => {
    await text(TEXT);
    const next = (await db.as<{ r: string }>(me, 'select public.texts_link_new() as r'))[0]!.r;
    await expect(take(link)).rejects.toMatchObject({ code: 'PT401' });
    expect(await take(next)).toHaveLength(1);
    await db.as(me, 'select public.texts_link_off()');
    await expect(take(next)).rejects.toMatchObject({ code: 'PT401' });
  });
  it('is kept only as a fingerprint, and says when it was last used', async () => {
    const kept = JSON.stringify((await db.pg.query('select * from private.text_links')).rows);
    expect(kept).not.toContain(link);
    const state = async () => (await db.as<{ r: { made: string | null; used: string | null } }>(me, 'select public.texts_link() as r'))[0]!.r;
    expect((await state()).used).toBeNull();
    await take();
    expect((await state()).used).not.toBeNull();
    expect((await db.as<{ r: object }>({ sub: SOMEBODY }, 'select public.texts_link() as r'))[0]!.r).toEqual({ made: null, used: null });
  });
  it('only reaches his own texts, and nothing once he is off the team', async () => {
    const theirs = (await db.as<{ r: string }>({ sub: SOMEBODY }, 'select public.texts_link_new() as r'))[0]!.r;
    await text(TEXT);
    expect(await take(theirs)).toEqual([]);
    expect((await db.as<{ r: boolean }>(null, 'select public.texts_sent($1, $2) as r', [theirs, TEXT]))[0]!.r).toBe(false);
    await db.pg.exec(`update public.profiles set status = 'removed' where owner_id = '${ME}'`);
    await expect(take()).rejects.toMatchObject({ code: 'PT401' });
  });
  it('an AI app can’t make one, or approve a text', async () => {
    const ai: Session = { sub: ME, client_id: CLAUDE };
    await expect(db.as(ai, 'select public.texts_link_new()')).rejects.toMatchObject({ code: 'PT403' });
    await text(TEXT, { approved_at: null });
    await db.as(ai, `update public.texts set approved_at = now()`).catch(() => {});
    expect((await row()).approved_at).toBeNull();
    await expect(db.as(ai, `insert into public.texts (kind, lead_id, about_id, stamp) values ('thanks', '${LEAD}', '${VISIT}', 'x')`)).rejects.toThrow();
  });
});

describe('the online function', () => {
  const supabase = (async (url: string, init: RequestInit) => {
    const [name, args] = [String(url).split('/rpc/')[1]!, JSON.parse(String(init.body)) as Record<string, string>];
    try {
      const sql = name === 'texts_take' ? ['select public.texts_take($1) as r', [args.p_token]] : ['select public.texts_sent($1, $2) as r', [args.p_token, args.p_id]];
      return Response.json((await db.as<{ r: unknown }>(null, sql[0] as string, sql[1] as unknown[]))[0]!.r);
    } catch (e) {
      return Response.json({ code: (e as { code?: string }).code }, { status: 401 });
    }
  }) as unknown as typeof fetch;
  const get = async (q: string, method = 'GET') => {
    const r = await answer(new Request(`https://p.test/functions/v1/texts${q}`, { method }), { supabaseUrl: 'https://p.test', supabaseKey: 'public', fetch: supabase });
    return [r.status, await r.json()] as [number, { texts?: { to: string; words: string; done: string }[]; ok?: boolean; problem?: string }];
  };

  it('gives the Shortcut what it needs, and takes “it went” back', async () => {
    await text(TEXT);
    const [status, body] = await get(`?k=${link}`);
    expect([status, body.texts]).toEqual([200, [{ to: '+12515550110', words: 'Hi Dana', done: `https://p.test/functions/v1/texts?k=${link}&sent=${TEXT}` }]]);
    expect(await get(new URL(body.texts![0]!.done).search)).toEqual([200, { ok: true }]);
    expect((await row()).sent_at).not.toBeNull();
    expect(await get(`?k=${link}`)).toEqual([200, { texts: [] }]);
  });
  it('turns away a wrong link, a wrong id and anything but reading', async () => {
    expect((await get('?k=nope'))[0]).toBe(401);
    expect((await get(`?k=${'0'.repeat(64)}`))[0]).toBe(401);
    expect((await get(`?k=${link}&sent=1`))[0]).toBe(400);
    expect((await get(`?k=${link}`, 'POST'))[0]).toBe(405);
  });
});
