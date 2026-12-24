/**
 * The two online accounts, pretended on this PC, so the real apps can be tried signed in before the real accounts
 * exist: `npm run stand-in`. The database is real (Postgres with every setup file run). Signing in, photos and the
 * sync stream answer the way the real services do. Everyone is made up, every code is 123456, and it is all gone
 * when it stops.
 */
import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { database, ME, type Session } from './postgres';
import { services } from './sync-service';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, x-upsert, apikey, content-type, x-client-info, x-supabase-api-version, cache-control', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
const read = (req: IncomingMessage) =>
  new Promise<Buffer>((done) => {
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => parts.push(d));
    req.on('end', () => done(Buffer.concat(parts)));
  });

export async function standIn(port = 0) {
  const db = await database();
  await db.pg.query(`update public.profiles set role = 'admin' where owner_id = $1`, [ME]);
  const online = await services(db, port && port + 1);
  const photos = new Map<string, Buffer>();

  const sessionOf = (token: string): (Session & { sub: string }) | null => {
    try {
      const s = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as Session & { role?: string };
      return s.sub ? s : null;
    } catch {
      return null;
    }
  };
  const signedIn = async (id: string, email: string, session_id: string) => {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const claims = { sub: id, email, role: 'authenticated', session_id, amr: [{ method: 'otp', timestamp: exp - 3600 }], exp };
    const token = [{ alg: 'HS256', typ: 'JWT' }, claims].map((x) => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.');
    const user = { id, email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
    return { access_token: `${token}.c2ln`, refresh_token: `${session_id}|${id}|${email}`, token_type: 'bearer', expires_in: 3600, expires_at: exp, user };
  };

  async function answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const say = (status: number, body: unknown, type = 'application/json') => void res.writeHead(status, { ...CORS, 'content-type': type }).end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
    if (req.method === 'OPTIONS') return void res.writeHead(204, CORS).end();
    const url = new URL(req.url!, 'http://x');
    const path = url.pathname;
    const raw = await read(req);
    const json = () => JSON.parse(raw.toString() || '{}') as Record<string, unknown>;
    // Only for trying things out: pretend trouble, or look at the database.
    if (path === '/pretend') {
      online.net.trouble = (json().trouble as typeof trouble) ?? null;
      if (online.net.trouble) online.cut();
      return say(200, {});
    }
    if (path === '/sql') {
      const { q, params = [] } = json() as { q: string; params?: unknown[] };
      const { rows } = await db.pg.query(q, params);
      await online.replicate();
      return say(200, rows);
    }
    if (path === '/photos') return say(200, [...photos].map(([name, b]) => ({ name, size: b.length })));
    const trouble = online.net.trouble;
    if (trouble === 'no signal') return void req.socket.destroy();
    if (trouble === 'paused') return say(540, { message: 'Project paused' });
    const who = sessionOf(String(req.headers.authorization ?? '').replace('Bearer ', ''));

    if (path === '/auth/v1/otp') {
      const { email } = json() as { email: string };
      const has = (await db.pg.query('select 1 from auth.users where email = $1', [email])).rows.length;
      if (!has)
        try {
          await db.pg.query('insert into auth.users (id, email) values ($1, $2)', [randomUUID(), email]);
        } catch {
          return say(500, { code: 500, error_code: 'unexpected_failure', msg: 'Database error saving new user' });
        }
      return say(200, {});
    }
    if (path === '/auth/v1/verify') {
      const { email, token } = json() as { email: string; token: string };
      if (token !== '123456') return say(403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' });
      const u = (await db.pg.query<{ id: string }>('select id from auth.users where email = $1', [email])).rows[0]!;
      const sid = randomUUID();
      await db.pg.query('insert into auth.sessions (id, user_id, updated_at, user_agent) values ($1, $2, now(), $3)', [sid, u.id, req.headers['user-agent'] ?? '']);
      await online.replicate();
      return say(200, await signedIn(u.id, email, sid));
    }
    if (path === '/auth/v1/token') {
      const [sid, id, email] = String(json().refresh_token).split('|') as [string, string, string];
      const there = (await db.pg.query('select 1 from auth.sessions where id = $1', [sid])).rows.length;
      return there ? say(200, await signedIn(id, email, sid)) : say(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' });
    }
    if (path === '/auth/v1/user') return who ? say(200, (await signedIn(who.sub, (who as unknown as { email: string }).email, who.session_id!)).user) : say(401, { code: 401, msg: 'no' });
    if (path === '/auth/v1/logout') {
      if (who) await db.pg.query(url.searchParams.get('scope') === 'others' ? 'delete from auth.sessions where user_id = $2 and id <> $1' : 'delete from auth.sessions where id = $1 and user_id = $2', [who.session_id, who.sub]);
      return void res.writeHead(204, CORS).end();
    }
    if (path.startsWith('/rest/v1/rpc/')) {
      const { data, error, status } = (await online.supabase(() => who).rpc(path.split('/').pop()!, json())) as { data: unknown; error: unknown; status: number };
      if (status === 0) return void req.socket.destroy();
      return error ? say(status, error) : say(200, data);
    }
    const file = /^\/storage\/v1\/object\/(?:authenticated\/)?sheet-photos\/?(.*)$/.exec(path)?.[1];
    if (file !== undefined) {
      const mine = (p: string) => who !== null && p.startsWith(`${who.sub}/`);
      if (req.method === 'DELETE') {
        const gone = (json().prefixes as string[]).filter(mine);
        gone.forEach((p) => photos.delete(p));
        return say(200, gone.map((name) => ({ name })));
      }
      if (!mine(file)) return say(400, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
      if (req.method === 'GET') return photos.has(file) ? say(200, photos.get(file), 'image/jpeg') : say(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
      // The browser sends the photo inside a form.
      const start = raw.indexOf('\xff\xd8', 0, 'latin1');
      photos.set(file, start > 0 ? raw.subarray(start) : raw);
      return say(200, { Key: `sheet-photos/${file}`, Id: randomUUID() });
    }
    say(404, { message: 'not here' });
  }

  const server = createServer((req, res) => void answer(req, res).catch((e: unknown) => (console.error(req.url, e), res.headersSent || res.writeHead(500, CORS).end())));
  await new Promise<void>((done) => server.listen(port, '127.0.0.1', done));
  return { db, online, photos, url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, powersync: online.url, stop: () => (server.close(), online.stop()) };
}
