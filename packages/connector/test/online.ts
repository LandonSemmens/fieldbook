/**
 * Supabase, small enough to run inside a test: a real Postgres with every
 * migration (packages/core/test/postgres.ts), the part of its data API that
 * supabase-js uses here, and a sign-in key to make tokens with. The connector
 * under test is the real one, talked to by a real MCP client.
 */
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { CLAUDE, database, type Database, ME, type Session } from '../../core/test/postgres';

export const PROJECT = 'https://fictional.supabase.co';
export const FUNCTION = `${PROJECT}/functions/v1/fieldbook`;
const ours = await generateKeyPair('ES256', { extractable: true });
const strangers = await generateKeyPair('ES256', { extractable: true });

export function token(s: Session, opts: { stranger?: boolean; expires?: string } = {}): Promise<string> {
  return new SignJWT({ role: 'authenticated', ...(s.client_id && { client_id: s.client_id }) })
    .setProtectedHeader({ alg: 'ES256', kid: 'test' })
    .setSubject(s.sub)
    .setAudience('authenticated')
    .setIssuer(`${PROJECT}/auth/v1`)
    .setIssuedAt()
    .setExpirationTime(opts.expires ?? '1h')
    .sign((opts.stranger ? strangers : ours).privateKey);
}

const quoted = (s: string) => {
  if (!/^[a-z_]+$/.test(s)) throw new Error(`odd name ${s}`);
  return `"${s}"`;
};
/** The values of `in.(a,"b,c")`. */
const inList = (v: string) => [...v.slice(4, -1).matchAll(/"([^"]*)"|([^,]+)/g)].map((m) => m[1] ?? m[2]!);
const SIGNS: Record<string, string> = { eq: '=', gte: '>=', lte: '<=' };

/** What the data API answers. Rows go out as JSON, like the real one: dates as text. */
async function dataApi(db: Database, req: Request): Promise<Response> {
  const url = new URL(req.url);
  const jwt = (req.headers.get('authorization') ?? '').split('.')[1] ?? '';
  const claims = JSON.parse(Buffer.from(jwt, 'base64url').toString()) as Session;
  const path = url.pathname.replace('/rest/v1/', '');
  try {
    if (path.startsWith('rpc/')) {
      const args = (await req.json()) as Record<string, unknown>;
      const names = Object.keys(args);
      const list = names.map((k, i) => `${quoted(k)} => $${i + 1}`).join(', ');
      await db.as(claims, `select public.${quoted(path.slice(4))}(${list})`, names.map((k) => (k === 'p_ops' ? JSON.stringify(args[k]) : args[k])));
      return new Response(null, { status: 204 });
    }
    if (req.method !== 'GET') return Response.json({ message: 'not used here' }, { status: 405 });
    const where: string[] = [];
    const params: unknown[] = [];
    let order = '';
    let page = '';
    for (const [k, v] of url.searchParams) {
      if (k === 'select') continue;
      if (k === 'order') order = ` order by ${v.split(',').map((o) => `${quoted(o.split('.')[0]!)} ${o.includes('.desc') ? 'desc' : 'asc'}`).join(', ')}`;
      else if (k === 'limit' || k === 'offset') page += ` ${k} ${Number(v)}`;
      else if (v === 'is.null') where.push(`${quoted(k)} is null`);
      else if (v.startsWith('in.')) where.push(`${quoted(k)}::text = any($${params.push(inList(v))})`);
      else {
        const dot = v.indexOf('.');
        where.push(`${quoted(k)} ${SIGNS[v.slice(0, dot)]} $${params.push(v.slice(dot + 1))}`);
      }
    }
    const filter = where.length ? ` where ${where.join(' and ')}` : '';
    const [row] = await db.as<{ rows: unknown[] | null }>(claims, `select json_agg(x) as rows from (select * from public.${quoted(path)}${filter}${order}${page}) x`, params);
    return Response.json(row!.rows ?? []);
  } catch (e) {
    const x = e as { code?: string; message: string };
    return Response.json({ code: x.code ?? '', message: x.message, details: null, hint: null }, { status: x.code?.startsWith('PT') ? Number(x.code.slice(2)) : 400 });
  }
}

export interface Said {
  text: string;
  error: boolean;
  content: { type: string; text?: string; mimeType?: string }[];
}
export interface Online {
  db: Database;
  /** Every request the connector sent to the project. */
  seen: Request[];
  fetch(req: Request): Promise<Response>;
  connect(session?: Session): Promise<Client>;
  tool(client: Client, tool: string, args?: Record<string, unknown>): Promise<Said>;
}
interface Connector {
  default: { fetch(req: Request): Response | Promise<Response> };
}

/** `load` brings in the connector: the source, or the built file. */
export async function online(load: () => Promise<Connector>): Promise<Online> {
  const db = await database();
  const seen: Request[] = [];
  process.env.SUPABASE_URL = PROJECT;
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
  process.env.SUPABASE_JWKS = JSON.stringify({ keys: [{ ...(await exportJWK(ours.publicKey)), kid: 'test', alg: 'ES256', use: 'sig' }] });
  // On Supabase the platform sets this, and it is how the connector finds its own address.
  process.env.SUPABASE_FUNCTION_SLUG = 'fieldbook';
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    if (!req.url.startsWith(PROJECT)) return real(input, init);
    seen.push(req);
    if (req.url.includes('/storage/v1/')) return new Response(new Uint8Array([0xff, 0xd8, 0xff]), { headers: { 'content-type': 'image/jpeg' } });
    return dataApi(db, req);
  }) as typeof fetch;
  const app = (await load()).default;
  // The platform takes /functions/v1 off before the function sees the address.
  const ask = async (req: Request) => {
    const url = new URL(req.url);
    url.pathname = url.pathname.replace('/functions/v1', '');
    const headers = new Headers(req.headers);
    headers.set('x-forwarded-host', url.host);
    headers.set('x-forwarded-proto', 'https');
    const body = req.method === 'GET' ? undefined : await req.text();
    return app.fetch(new Request(url, { method: req.method, headers, body }));
  };
  return {
    db,
    seen,
    fetch: ask,
    async connect(session = { sub: ME, client_id: CLAUDE }) {
      const client = new Client({ name: 'test', version: '1' });
      const headers = { authorization: `Bearer ${await token(session)}` };
      await client.connect(new StreamableHTTPClientTransport(new URL(FUNCTION), { requestInit: { headers }, fetch: (u, i) => ask(new Request(u, i)) }));
      return client;
    },
    async tool(client, tool, args = {}) {
      const r = (await client.callTool({ name: tool, arguments: args })) as { content: Said['content']; isError?: boolean };
      return { text: r.content.map((c) => c.text ?? '').join('\n'), error: Boolean(r.isError), content: r.content };
    },
  };
}
