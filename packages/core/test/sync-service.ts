/**
 * Stands in for the two online services in the sync tests, on this computer:
 *  - Supabase's API: rpc() runs on a real Postgres with the real migrations, as the signed-in agent.
 *  - PowerSync: reads that Postgres and streams each agent's rows the way the real one does, in its real
 *    wire format, following backend/powersync/sync-rules.yaml (an agent's own rows, only while active).
 * The device side is the real thing: PowerSync's own Node client, with its own database file and upload list.
 */
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { SupabaseClient } from '@supabase/supabase-js';
import { syncedTables } from '../src/schema';
import type { Database, Session } from './postgres';

interface Op {
  op_id: string;
  op: 'PUT' | 'REMOVE';
  object_type: string;
  object_id: string;
  checksum: number;
  data: string | null;
}
type Bucket = { ops: Op[]; rows: Map<string, string>; listeners: Set<() => void> };

export type Trouble = null | 'no signal' | 'paused' | 'answer lost' | 'server error';

export async function services(db: Database, port = 0) {
  const buckets = new Map<string, Bucket>();
  const open = new Set<ServerResponse>();
  let lastOp = 0;
  let checkpoints = 0;
  const net = { trouble: null as Trouble, calls: 0 };
  const bucketOf = (owner: string): Bucket => {
    let b = buckets.get(owner);
    if (!b) buckets.set(owner, (b = { ops: [], rows: new Map(), listeners: new Set() }));
    return b;
  };

  /** What replication does: every changed row becomes one more line in its owner's list. */
  async function replicate(): Promise<void> {
    const owners = (await db.pg.query<{ owner_id: string }>(`select owner_id from public.profiles where status = 'active'`)).rows.map((r) => r.owner_id);
    const now = new Map<string, Map<string, string>>();
    for (const o of new Set([...owners, ...buckets.keys()])) now.set(o, new Map());
    for (const t of Object.keys(syncedTables)) {
      const { rows } = await db.pg.query<{ owner_id: string; id: string; j: Record<string, unknown> }>(`select owner_id, id, to_jsonb(t) as j from public.${t} t`);
      for (const r of rows) {
        if (!owners.includes(r.owner_id)) continue;
        const { id: _, ...data } = r.j;
        // Its times, in the older of its two formats: a space, and as many digits as Postgres kept.
        for (const [k, v] of Object.entries(data)) if ((k === 'at' || k.endsWith('_at')) && typeof v === 'string') data[k] = v.replace('T', ' ').replace(/\+00:00$/, 'Z');
        now.get(r.owner_id)!.set(`${t}/${r.id}`, JSON.stringify(data));
      }
    }
    for (const [owner, rows] of now) {
      const b = bucketOf(owner);
      const add = (key: string, data: string | null) => {
        const [object_type, object_id] = key.split('/') as [string, string];
        b.ops.push({ op_id: String(++lastOp), op: data === null ? 'REMOVE' : 'PUT', object_type, object_id, checksum: lastOp, data });
      };
      let changed = false;
      for (const [key, data] of rows) if (b.rows.get(key) !== data) (add(key, data), (changed = true));
      for (const key of b.rows.keys()) if (!rows.has(key)) (add(key, null), (changed = true));
      b.rows = rows;
      if (changed) b.listeners.forEach((l) => l());
    }
  }

  const server = createServer((req, res) => {
    // For a browser, which asks first.
    for (const h of ['origin', 'headers', 'methods']) res.setHeader(`access-control-allow-${h}`, h === 'headers' ? 'authorization, content-type, x-user-agent, *' : '*');
    if (req.method === 'OPTIONS') return void res.writeHead(204).end();
    if (net.trouble === 'no signal' || net.trouble === 'paused') return void req.socket.destroy();
    const owner = (JSON.parse(Buffer.from(String(req.headers.authorization).split('.')[1] ?? 'e30', 'base64').toString()) as { sub?: string }).sub;
    if (!owner) return void res.writeHead(401).end();
    if (req.url!.startsWith('/write-checkpoint2.json')) {
      checkpoints++;
      void replicate().then(() => {
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: { write_checkpoint: String(checkpoints) } }));
        // The stream says it has caught up to that write.
        bucketOf(owner).listeners.forEach((l) => l());
      });
      return;
    }
    let body = '';
    req.on('data', (d: Buffer) => (body += d.toString()));
    req.on('end', () => {
      const ask = JSON.parse(body || '{}') as { buckets?: { name: string; after: string }[] };
      const name = `by_owner["${owner}"]`;
      const b = bucketOf(owner);
      let after = Number(ask.buckets?.find((x) => x.name === name)?.after ?? 0);
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      open.add(res);
      const say = (line: object) => void res.write(`${JSON.stringify(line)}\n`);
      const push = () => {
        const last_op_id = String(Math.max(0, ...b.ops.slice(-1).map((o) => Number(o.op_id))));
        // Their checksums are added up in 32 bits, with a sign.
        const checksum = b.ops.reduce((n, o) => (n + o.checksum) | 0, 0);
        say({ checkpoint: { last_op_id, write_checkpoint: String(checkpoints), buckets: [{ bucket: name, checksum, count: b.ops.length, priority: 3, subscriptions: [] }], streams: [] } });
        const fresh = b.ops.filter((o) => Number(o.op_id) > after);
        if (fresh.length) say({ data: { bucket: name, after: String(after), next_after: last_op_id, has_more: false, data: fresh.map((o) => ({ ...o, subkey: 'x' })) } });
        after = Number(last_op_id);
        say({ checkpoint_complete: { last_op_id } });
      };
      push();
      b.listeners.add(push);
      const beat = setInterval(() => say({ token_expires_in: 3600 }), 1000);
      res.on('close', () => {
        clearInterval(beat);
        b.listeners.delete(push);
        open.delete(res);
      });
    });
  });
  await new Promise<void>((done) => server.listen(port, '127.0.0.1', done));

  /** One device's signed-in Supabase client: only the parts the app uses for sync. */
  function supabase(who: () => Session | null): Pick<SupabaseClient, 'auth' | 'rpc'> {
    const rpc = async (fn: string, args: Record<string, unknown> = {}) => {
      net.calls++;
      const fault = (code: string, message: string, status: number) => ({ data: null, error: { code, message }, status });
      if (net.trouble === 'no signal') return fault('', 'TypeError: fetch failed', 0);
      if (net.trouble === 'paused') return fault('', 'Project paused', 540);
      if (net.trouble === 'server error') return fault('XX000', 'something broke', 500);
      const names = Object.keys(args);
      try {
        const rows = await db.as<{ r: unknown }>(who(), `select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`, names.map((n) => (typeof args[n] === 'object' ? JSON.stringify(args[n]) : args[n])));
        await replicate();
        if (net.trouble === 'answer lost') return fault('', 'TypeError: network connection was lost', 0);
        return { data: rows[0]!.r, error: null, status: 200 };
      } catch (e) {
        const { code = '', message } = e as { code?: string; message: string };
        return fault(code, message, /^PT\d{3}$/.test(code) ? Number(code.slice(2)) : 400);
      }
    };
    const getSession = async () => {
      const s = who();
      const token = `x.${Buffer.from(JSON.stringify(s ?? {})).toString('base64')}.x`;
      return { data: { session: s ? { access_token: token, expires_at: Math.floor(Date.now() / 1000) + 3600 } : null }, error: null };
    };
    return { rpc, auth: { getSession } } as unknown as Pick<SupabaseClient, 'auth' | 'rpc'>;
  }

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    net,
    supabase,
    replicate,
    /** Every open stream drops, like walking into a stairwell. */
    cut: () => open.forEach((r) => r.destroy()),
    stop: () => {
      open.forEach((r) => r.destroy());
      server.close();
    },
  };
}
export type Services = Awaited<ReturnType<typeof services>>;
