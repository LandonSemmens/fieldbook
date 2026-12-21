/**
 * PowerSync <-> Supabase connector.
 *  - fetchCredentials: the signed-in Supabase session's JWT is what PowerSync
 *    checks (PowerSync is set up with Supabase auth), so sync only ever sees
 *    this user's rows (backend/powersync/sync-rules.yaml).
 *  - uploadData: queued offline writes go to Supabase through PostgREST, where
 *    row-level security checks owner_id again.
 * Only the public URL and publishable (anon) key are ever used on a device.
 */
import {
  type AbstractPowerSyncDatabase,
  type CrudEntry,
  type PowerSyncBackendConnector,
  type PowerSyncCredentials,
  UpdateType,
} from '@powersync/common';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Postgres errors that will never succeed on retry (bad data, constraint, RLS).
 * Retrying them would block every later write in the queue, so they are set
 * aside and reported through onRejected instead.
 */
const FATAL = [/^22...$/, /^23...$/, /^42501$/];

export interface RejectedWrite {
  entry: CrudEntry;
  code: string;
  message: string;
}

export class SupabaseConnector implements PowerSyncBackendConnector {
  constructor(
    private readonly supabase: SupabaseClient,
    private readonly powersyncUrl: string,
    /** Show these in the sync status screen; nothing is dropped silently. */
    private readonly onRejected: (r: RejectedWrite) => void = (r) => console.error('Write rejected', r),
  ) {}

  async fetchCredentials(): Promise<PowerSyncCredentials | null> {
    const { data, error } = await this.supabase.auth.getSession();
    if (error) throw error;
    const session = data.session;
    if (!session) return null;
    return {
      endpoint: this.powersyncUrl,
      token: session.access_token,
      expiresAt: session.expires_at ? new Date(session.expires_at * 1000) : undefined,
    };
  }

  async uploadData(database: AbstractPowerSyncDatabase): Promise<void> {
    const transaction = await database.getNextCrudTransaction();
    if (!transaction) return;
    for (const op of transaction.crud) {
      const table = this.supabase.from(op.table);
      let result: { error: { code?: string; message: string } | null };
      if (op.op === UpdateType.PUT) result = await table.upsert({ ...op.opData, id: op.id });
      else if (op.op === UpdateType.PATCH) result = await table.update(op.opData ?? {}).eq('id', op.id);
      else result = await table.delete().eq('id', op.id);

      if (result.error) {
        const code = result.error.code ?? '';
        if (FATAL.some((re) => re.test(code))) {
          this.onRejected({ entry: op, code, message: result.error.message });
          continue;
        }
        // Network or server trouble: throw so PowerSync retries the whole transaction later.
        throw new Error(`Upload failed (${code}): ${result.error.message}`);
      }
    }
    await transaction.complete();
  }
}
