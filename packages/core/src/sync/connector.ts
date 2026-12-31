/**
 * Between the device's own database and the account.
 *  - fetchCredentials: the signed-in session's token is what PowerSync checks,
 *    so a device only ever gets this agent's rows (backend/powersync/sync-rules.yaml).
 *  - uploadData: each change set made on this device goes up whole, through
 *    apply_upload() (backend/supabase/migrations/*_sync.sql), in the order it was made.
 *
 * A change either goes in, waits, or is turned down. Waiting is for anything
 * that can get better by itself: no signal, a paused project, a sign-in that
 * ran out. A change that is turned down is kept in sync_notes, in words, and
 * the rest carry on past it.
 *
 * Only the public address and publishable key are ever on a device.
 */
import type { AbstractPowerSyncDatabase, CrudEntry, CrudTransaction, PowerSyncBackendConnector, PowerSyncCredentials } from '@powersync/common';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { formatDay, formatTime } from '../dates';
import { TOGETHER } from './powersync-schema';
import type { SyncTable } from './rows';

export interface UploadOp {
  op: 'PUT' | 'PATCH' | 'DELETE';
  table: string;
  id: string;
  data?: Record<string, unknown>;
}

/** Why changes are waiting. offline is normal; the others need somebody. */
export type WaitReason = 'offline' | 'signin' | 'paused' | 'setup' | 'server';

export class UploadWaits extends Error {
  override name = 'UploadWaits';
  constructor(readonly reason: WaitReason) {
    super(`Changes are waiting: ${reason}`);
  }
}

export function toUploadOp(e: CrudEntry): UploadOp {
  if (String(e.op) === 'DELETE') return { op: 'DELETE', table: e.table, id: e.id };
  const data: Record<string, unknown> = { ...e.opData };
  if (String(e.op) === 'PATCH')
    for (const group of TOGETHER[e.table as SyncTable] ?? []) if (group.some((c) => c in data)) for (const c of group) if (!(c in data)) data[c] = e.previousValues?.[c] ?? null;
  return { op: String(e.op) as 'PUT' | 'PATCH', table: e.table, id: e.id, data };
}

/** Short fingerprint of a change set. With it in the key, a device whose counter started over can never be taken for a retry. */
function fingerprint(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

type Fault = { code?: string; message: string };
/** The database looked at the change and it can't go in, however often it is sent. */
const REFUSED = /^(22...|23...|42501|P0001|PT4\d\d|54...)$/;
const SETUP = /^(PT426|PGRST202|PGRST204|PGRST205|42P01|42703|42883)$/;
const SIGN_IN = /^(PT401|PT403|PGRST30\d)$/;
/** An error with no meaning we know, from a server that did answer. After this many, it steps aside like any other refusal. */
const MOST_TRIES = 12;

export function sortFault({ code = '', message }: Fault, status: number): WaitReason | 'refused' {
  if (status === 540 || /project.{0,20}paused|paused.{0,20}project/i.test(message)) return 'paused';
  if (SIGN_IN.test(code) || status === 401) return 'signin';
  if (SETUP.test(code)) return 'setup';
  if (REFUSED.test(code)) return 'refused';
  return code && status >= 400 ? 'server' : 'offline';
}

export interface SeatNote {
  kind: 'seat';
  id: string;
  lead_id: string;
  other_lead_id: string | null;
  day: string;
  time: string;
}

export interface ConnectorEvents {
  /** Null once something went through. */
  onWait?(reason: WaitReason | null): void;
}

export class SupabaseConnector implements PowerSyncBackendConnector {
  private tries = new Map<string, number>();
  constructor(
    private readonly supabase: Pick<SupabaseClient, 'auth' | 'rpc'>,
    private readonly powersyncUrl: string,
    private readonly events: ConnectorEvents = {},
  ) {}

  async fetchCredentials(): Promise<PowerSyncCredentials> {
    const session = await this.session();
    if (this.saidPaused) {
      this.saidPaused = false;
      this.events.onWait?.(null);
    }
    return { endpoint: this.powersyncUrl, token: session.access_token, expiresAt: session.expires_at ? new Date(session.expires_at * 1000) : undefined };
  }

  async uploadData(database: AbstractPowerSyncDatabase): Promise<void> {
    for (let next = await database.getNextCrudTransaction(); next; next = await database.getNextCrudTransaction()) await this.send(database, next);
  }

  private saidPaused = false;
  /** The sign-in, made fresh if it is old. Without one nothing is sent: the server would only see a stranger, and say no for good. */
  private async session(): Promise<Session> {
    const { data, error } = await this.supabase.auth.getSession();
    if (data?.session) return data.session;
    const fault = error ? sortFault(error as Fault, error.status ?? 0) : 'signin';
    const reason = fault === 'refused' ? 'signin' : fault;
    if (reason === 'paused') this.saidPaused = true;
    if (reason !== 'offline') this.events.onWait?.(reason);
    throw new UploadWaits(reason);
  }

  private async send(db: AbstractPowerSyncDatabase, change: CrudTransaction): Promise<void> {
    const ops = change.crud.map(toUploadOp);
    const text = JSON.stringify(ops);
    await this.session();
    const key = `${await db.getClientId()}:${change.transactionId ?? change.crud[0]!.clientId}:${fingerprint(text)}`;
    const { data, error, status } = await this.supabase.rpc('apply_upload', { p_key: key, p_ops: ops, p_sent: new Date().toISOString() });

    if (!error) {
      const notes = ((data as { notes?: SeatNote[] } | null)?.notes ?? []).filter((n) => n.kind === 'seat');
      if (notes.length)
        await db.writeTransaction(async (tx) => {
          for (const n of notes) await keepNote(tx, { id: `seat:${key}:${n.id}`, kind: 'seat', words: seatWords(n, await nameOf(tx, n.lead_id), n.other_lead_id ? await nameOf(tx, n.other_lead_id) : null), ops: null, lead_id: n.lead_id });
        });
      await change.complete();
      this.tries.delete(key);
      this.events.onWait?.(null);
      return;
    }

    let fault = sortFault(error, status);
    if (fault === 'server') {
      const n = (this.tries.get(key) ?? 0) + 1;
      this.tries.set(key, n);
      if (n >= MOST_TRIES) fault = 'refused';
    }
    if (fault !== 'refused') {
      this.events.onWait?.(fault);
      throw new UploadWaits(fault);
    }
    // Kept first, then taken off the list: a crash in between only writes the same note again.
    await db.writeTransaction(async (tx) => {
      const lead_id = personIn(ops);
      await keepNote(tx, { id: `refused:${key}`, kind: 'refused', words: await refusedWords(tx, ops, error), ops: text, lead_id });
    });
    await change.complete();
    this.tries.delete(key);
  }
}

// ---------------------------------------------------------------- in words

type Reader = { getOptional<T>(sql: string, params?: unknown[]): Promise<T | null> };
type Writer = Reader & { execute(sql: string, params?: unknown[]): Promise<unknown> };

async function keepNote(tx: Writer, n: { id: string; kind: 'refused' | 'seat'; words: string; ops: string | null; lead_id: string | null }): Promise<void> {
  await tx.execute('DELETE FROM sync_notes WHERE id = ?', [n.id]);
  await tx.execute('INSERT INTO sync_notes (id, at, kind, words, ops, lead_id) VALUES (?, ?, ?, ?, ?, ?)', [n.id, new Date().toISOString(), n.kind, n.words, n.ops, n.lead_id]);
}

const nameOf = async (tx: Reader, id: string) => (await tx.getOptional<{ name: string }>('SELECT name FROM leads WHERE id = ?', [id]))?.name ?? 'Someone';

const seatWords = (n: SeatNote, who: string, other: string | null): string => {
  const when = `${formatDay(n.day)} at ${formatTime(n.time)}`;
  return `${who} and ${other ?? 'someone else'} were both booked in the same seat, on two devices. ${who} is still on ${when}, without a seat. Pick them a new time, or leave it.`;
};

const personIn = (ops: readonly UploadOp[]): string | null => {
  for (const o of ops) {
    if (o.table === 'leads') return o.id;
    if (typeof o.data?.lead_id === 'string') return o.data.lead_id;
  }
  return null;
};

const NOUN: Record<string, string> = {
  leads: 'their details', call_attempts: 'a call', callbacks: 'a callback', appointments: 'a visit', visits: 'a visit’s result', sales: 'a sale', facts: 'something good to know',
  places: 'a place you knock', doors: 'a door', scripts: 'a script', script_steps: 'a script', message_templates: 'a GroupMe message', settings: 'your settings', profiles: 'your name or choices',
  source_docs: 'a day sheet', route_days: 'a route', route_stops: 'a route', day_sheets: 'a printed sheet', ai_changes: 'an AI change', ai_apps: 'an AI app', texts: 'a text to send',
};

async function refusedWords(tx: Reader, ops: readonly UploadOp[], fault: Fault): Promise<string> {
  const lead = personIn(ops);
  const inOps = ops.find((o) => o.id === lead)?.data?.name;
  const who = lead ? (typeof inOps === 'string' ? inOps : await nameOf(tx, lead)) : null;
  const things = [...new Set(ops.map((o) => NOUN[o.table] ?? 'a change'))].slice(0, 3);
  const what = things.length > 1 ? `${things.slice(0, -1).join(', ')} and ${things.at(-1)}` : things[0]!;
  const why = /^PT4/.test(fault.code ?? '') ? fault.message : fault.code === '23503' ? 'What it belongs to was taken out on another device.' : fault.code === '42501' ? 'It isn’t yours to change any more.' : 'The account found something wrong with it.';
  return `${who ? `${who}: ` : ''}${what} didn’t go into your account. ${why}`;
}
