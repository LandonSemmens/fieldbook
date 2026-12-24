/**
 * The local database's schema, derived from the Drizzle tables so there is one
 * definition. Used by @powersync/web on Windows, in a browser and on the iPhone.
 */
import { column, Schema, Table } from '@powersync/common';
import { DrizzleAppSchema, type DrizzleTableWithPowerSyncOptions } from '@powersync/drizzle-driver';
import { syncedTables } from '../schema';
import type { SyncTable } from './rows';

/**
 * Fields that only mean something together. Two devices moving the same visit
 * must end on one of the two bookings, never on one's day with the other's
 * time. When one of these changes, the rest go up with it.
 */
export const TOGETHER: Partial<Record<SyncTable, readonly (readonly string[])[]>> = {
  leads: [['address', 'lat', 'lng', 'geo_source']],
  appointments: [['day', 'slot', 'seat', 'exact_time']],
  callbacks: [
    ['due_date', 'due_time'],
    ['status', 'closed_at', 'appointment_id'],
  ],
  doors: [['status', 'try_again', 'come_back_date']],
};

const synced = new DrizzleAppSchema(
  Object.fromEntries(
    Object.entries(syncedTables).map(([name, tableDefinition]): [string, DrizzleTableWithPowerSyncOptions] => {
      const columns = TOGETHER[name as SyncTable]?.flat();
      return [name, { tableDefinition, options: columns ? { trackPrevious: { columns: [...columns] } } : {} }];
    }),
  ),
);

/**
 * What this device has to tell him about sync: a change the account turned
 * down, or two people in one seat. Never leaves the device.
 */
const sync_notes = new Table(
  {
    at: column.text,
    kind: column.text,
    /** A plain sentence. */
    words: column.text,
    /** The change itself (JSON), so Try again can put it back. Empty for a seat. */
    ops: column.text,
    /** Whose page to open. */
    lead_id: column.text,
  },
  { localOnly: true },
);

export const AppSchema = new Schema([...synced.tables, sync_notes.copyWithName('sync_notes')]);
