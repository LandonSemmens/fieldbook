/**
 * The PowerSync client schema, derived from the Drizzle tables so there is one
 * definition of the local database. Used by @powersync/web (Windows, browser)
 * and @powersync/capacitor (iPhone) when the database is opened.
 */
import { DrizzleAppSchema } from '@powersync/drizzle-driver';
import { syncedTables } from '../schema';

export const AppSchema = new DrizzleAppSchema(syncedTables);
