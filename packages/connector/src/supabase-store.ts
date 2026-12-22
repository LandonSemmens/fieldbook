/**
 * His rows online. `client` is signed in as him with the token his AI app got,
 * so the row rules decide what it can see, and connector_apply() in the
 * database is the only way it can write. No service key is used anywhere.
 */
import { toOps } from '@fieldbook/core/ai-changes';
import { RuleError } from '@fieldbook/core/booking';
import type { Assistant, Setting } from '@fieldbook/core/schema';
import { scheduleFor, settingsOf } from '@fieldbook/core/settings';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ReadTable, RowOf, Store } from './store';

const PAGE = 1000;
const BUCKET = 'sheet-photos';

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

/** Which app this is, from the name he gave it when he let it in. */
export async function assistantFor(client: SupabaseClient, clientId: string | null | undefined): Promise<Assistant> {
  if (!clientId) return 'other';
  const { data } = await client.from('ai_apps').select('assistant').eq('client_id', clientId).order('created_at', { ascending: false }).limit(1);
  return (data?.[0] as { assistant: Assistant } | undefined)?.assistant ?? 'other';
}

export function supabaseStore(client: SupabaseClient, who: { ownerId: string; assistant: Assistant }, now: () => Date = () => new Date()): Store {
  return {
    ...who,
    now,
    async read<T extends ReadTable>(table: T, q = {} as NonNullable<Parameters<Store['read']>[1]>) {
      const out: RowOf<T>[] = [];
      for (let at = 0; ; at += PAGE) {
        let ask = client.from(table).select('*');
        for (const [k, v] of Object.entries(q.is ?? {})) ask = Array.isArray(v) ? ask.in(k, v) : v === null ? ask.is(k, null) : ask.eq(k, v as string | number);
        for (const [k, v] of Object.entries(q.from ?? {})) ask = ask.gte(k, v);
        for (const [k, v] of Object.entries(q.to ?? {})) ask = ask.lte(k, v);
        const { data, error } = await ask.order('id').range(at, at + PAGE - 1);
        if (error) throw new Error(`Fieldbook's database didn't answer: ${error.message}`);
        out.push(...(data as RowOf<T>[]));
        if (data.length < PAGE) return out;
      }
    },
    async write(entry, changes, find) {
      const { error } = await client.rpc('connector_apply', {
        p_id: crypto.randomUUID(),
        p_tool: entry.tool,
        p_summary: entry.summary,
        p_before: entry.before ?? null,
        p_after: entry.after ?? null,
        p_ops: toOps(changes, find),
      });
      if (!error) return 'ok';
      if (error.code === 'PT409') return 'stale';
      if (error.code?.startsWith('PT')) throw new RuleError(error.message);
      throw new Error(`Nothing was saved. The database said: ${error.message}`);
    },
    async schedule() {
      // Read only. There is no tool that changes a setting, and the database turns an AI app's write away.
      const { data } = await client.from('settings').select('*').order('updated_at', { ascending: false }).limit(1);
      return data?.length ? scheduleFor(settingsOf(data as Setting[])) : undefined;
    },
    async photo(_id, path) {
      // "device/..." is a photo that is still only on his phone or PC.
      if (!path || path.startsWith('device/')) return null;
      const { data, error } = await client.storage.from(BUCKET).download(path);
      if (error || !data) return null;
      return { data: toBase64(new Uint8Array(await data.arrayBuffer())), mimeType: data.type || 'image/jpeg' };
    },
  };
}
