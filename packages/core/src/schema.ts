/**
 * Fieldbook data model (PLAN.md "Data model"), as the local SQLite copy that
 * PowerSync keeps on each device. The Postgres side is
 * backend/supabase/migrations/*_foundations.sql; test/schema-parity.test.ts
 * fails if the two drift apart.
 *
 * Conventions
 *  - Every row has `id` (uuid text), `owner_id` (the Supabase user), and
 *    created_at / updated_at (ISO text). owner_id is what row-level security
 *    and the sync rules key on, so a team can join later without a migration.
 *  - Property names are the column names (snake_case), so rows read from the
 *    synced database and rows built by the rules are the same shape.
 *  - Booleans are integers 0/1, dates are 'YYYY-MM-DD', times are 'HH:MM'.
 *    That is how PowerSync stores them, so no conversion happens anywhere.
 *  - Defaults are set in JS ($defaultFn), because PowerSync's local tables are
 *    views without SQL defaults.
 */
import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Fresh builders per table (Drizzle builders must not be shared). */
function owned() {
  return {
    id: text('id').primaryKey(),
    owner_id: text('owner_id').notNull(),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  };
}
const flag = (name: string) =>
  integer(name)
    .notNull()
    .$defaultFn(() => 0);

export const LEAD_TYPES = ['referral', 'pos', 'callback', 'reschedule', 'door'] as const;
export const LEAD_SOURCES = ['call', 'sheet', 'door', 'assistant'] as const;
export const GEO_SOURCES = ['census', 'ors', 'pin'] as const;
export const CALL_OUTCOMES = [
  'booked',
  'callback',
  'no_answer',
  'voicemail',
  'not_interested',
  'wrong_number',
] as const;
export const CALLBACK_STATUSES = ['open', 'booked', 'done', 'missed', 'cancelled'] as const;
export const APPOINTMENT_STATUSES = ['booked', 'done', 'no_show', 'rescheduled', 'cancelled'] as const;
export const VISIT_OUTCOMES = ['sold', 'seen_thinking', 'not_home', 'reschedule'] as const;
export const SOURCE_DOC_STATUSES = ['to_read', 'read', 'confirmed'] as const;
export const READERS = ['vision', 'ollama', 'gemini', 'assistant', 'manual'] as const;
export const PLANNERS = ['rough', 'ors'] as const;
export const STOP_STATUSES = ['planned', 'done', 'skipped'] as const;

/** A person. Exists only after a booking or a callback request (see booking.ts). */
export const leads = sqliteTable('leads', {
  ...owned(),
  /** As he writes it: one person, or a household ("Polly & Ed Grant"). */
  name: text('name').notNull(),
  phone: text('phone'),
  /** Street address, or a stand-in such as a restaurant. No city or ZIP on his sheet. */
  address: text('address'),
  lat: real('lat'),
  lng: real('lng'),
  geo_source: text('geo_source', { enum: GEO_SOURCES }),
  possible: flag('possible'),
  /** Referral chain: the lead who sent him here. */
  sponsor_lead_id: text('sponsor_lead_id'),
  /** Sponsor as written: "Marcus Lee, brother", "Dad". */
  sponsor_text: text('sponsor_text'),
  /** Spot-it details: car, house. */
  spot_it: text('spot_it'),
  notes: text('notes'),
  /** Picks the script automatically. */
  lead_type: text('lead_type', { enum: LEAD_TYPES })
    .notNull()
    .$defaultFn(() => 'referral'),
  source: text('source', { enum: LEAD_SOURCES })
    .notNull()
    .$defaultFn(() => 'call'),
  do_not_contact: flag('do_not_contact'),
  /** Hidden instead of deleted. Nothing is permanently deleted through the connector. */
  archived_at: text('archived_at'),
});

export const call_attempts = sqliteTable('call_attempts', {
  ...owned(),
  lead_id: text('lead_id').notNull(),
  at: text('at').notNull(),
  outcome: text('outcome', { enum: CALL_OUTCOMES }).notNull(),
  notes: text('notes'),
  script_id: text('script_id'),
  /** The Call Review recording, which lives only on the Windows PC (Phase 7). */
  callreview_call_id: text('callreview_call_id'),
  duration_s: integer('duration_s'),
});

/** Feeds the Call Clinic list: due today and overdue, then later this week. */
export const callbacks = sqliteTable('callbacks', {
  ...owned(),
  lead_id: text('lead_id').notNull(),
  due_date: text('due_date').notNull(),
  due_time: text('due_time'),
  status: text('status', { enum: CALLBACK_STATUSES })
    .notNull()
    .$defaultFn(() => 'open'),
  note: text('note'),
  closed_at: text('closed_at'),
  /** Set when a booking closed this callback. */
  appointment_id: text('appointment_id'),
});

/** A seat on a day's sheet. Nobody is on a sheet until they pick a time. */
export const appointments = sqliteTable('appointments', {
  ...owned(),
  lead_id: text('lead_id').notNull(),
  day: text('day').notNull(),
  /** Slot start, 'HH:MM' (see slots.ts): '12:00' is the 12-3 slot on weekdays. */
  slot: text('slot').notNull(),
  /** 1, 2 or 3. */
  seat: integer('seat').notNull(),
  exact_time: text('exact_time'),
  length_min: integer('length_min').notNull(),
  address: text('address'),
  status: text('status', { enum: APPOINTMENT_STATUSES })
    .notNull()
    .$defaultFn(() => 'booked'),
  rescheduled_from: text('rescheduled_from'),
  /** The day-sheet photo this row was read from, if any. */
  source_doc_id: text('source_doc_id'),
  notes: text('notes'),
});

export const visits = sqliteTable('visits', {
  ...owned(),
  lead_id: text('lead_id').notNull(),
  /** Empty for a door knock. */
  appointment_id: text('appointment_id'),
  at: text('at').notNull(),
  outcome: text('outcome', { enum: VISIT_OUTCOMES }).notNull(),
  notes: text('notes'),
  next_step: text('next_step'),
});

/** A photographed day sheet. The photo itself sits in the private storage bucket. */
export const source_docs = sqliteTable('source_docs', {
  ...owned(),
  sheet_date: text('sheet_date'),
  storage_path: text('storage_path'),
  status: text('status', { enum: SOURCE_DOC_STATUSES })
    .notNull()
    .$defaultFn(() => 'to_read'),
  reader: text('reader', { enum: READERS }),
  confirmed_at: text('confirmed_at'),
  /** 90 days after confirmation the photo is deleted. */
  delete_after: text('delete_after'),
});

export const route_days = sqliteTable('route_days', {
  ...owned(),
  day: text('day').notNull(),
  start_address: text('start_address'),
  start_lat: real('start_lat'),
  start_lng: real('start_lng'),
  planner: text('planner', { enum: PLANNERS })
    .notNull()
    .$defaultFn(() => 'rough'),
  planned_at: text('planned_at'),
});

/** A stop is an appointment or a door knock (lead_id without appointment_id). */
export const route_stops = sqliteTable('route_stops', {
  ...owned(),
  route_day_id: text('route_day_id').notNull(),
  ord: integer('ord').notNull(),
  arrival: text('arrival'),
  window_start: text('window_start'),
  window_end: text('window_end'),
  locked: flag('locked'),
  appointment_id: text('appointment_id'),
  lead_id: text('lead_id'),
  status: text('status', { enum: STOP_STATUSES })
    .notNull()
    .$defaultFn(() => 'planned'),
});

export const scripts = sqliteTable('scripts', {
  ...owned(),
  name: text('name').notNull(),
  /** Comma-separated LEAD_TYPES this script is picked for automatically. */
  lead_types: text('lead_types').notNull(),
  sort: integer('sort').notNull(),
});

export const script_steps = sqliteTable('script_steps', {
  ...owned(),
  script_id: text('script_id').notNull(),
  ord: integer('ord').notNull(),
  title: text('title').notNull(),
  line: text('line').notNull(),
});

/** The printed sheet's own fields. Its rows are derived from appointments (slots.ts printedRows). */
export const day_sheets = sqliteTable('day_sheets', {
  ...owned(),
  day: text('day').notNull(),
  why_line: text('why_line'),
  printed_at: text('printed_at'),
});

/** Every table PowerSync keeps on the device, by table name. */
export const syncedTables = {
  leads,
  call_attempts,
  callbacks,
  appointments,
  visits,
  source_docs,
  route_days,
  route_stops,
  scripts,
  script_steps,
  day_sheets,
};

export type Lead = typeof leads.$inferSelect;
export type NewLead = typeof leads.$inferInsert;
export type CallAttempt = typeof call_attempts.$inferSelect;
export type NewCallAttempt = typeof call_attempts.$inferInsert;
export type Callback = typeof callbacks.$inferSelect;
export type NewCallback = typeof callbacks.$inferInsert;
export type Appointment = typeof appointments.$inferSelect;
export type NewAppointment = typeof appointments.$inferInsert;
export type Visit = typeof visits.$inferSelect;
export type NewVisit = typeof visits.$inferInsert;
export type SourceDoc = typeof source_docs.$inferSelect;
export type RouteDay = typeof route_days.$inferSelect;
export type NewRouteDay = typeof route_days.$inferInsert;
export type RouteStop = typeof route_stops.$inferSelect;
export type NewRouteStop = typeof route_stops.$inferInsert;
export type Script = typeof scripts.$inferSelect;
export type ScriptStep = typeof script_steps.$inferSelect;
export type DaySheet = typeof day_sheets.$inferSelect;

export type LeadType = (typeof LEAD_TYPES)[number];
export type CallOutcome = (typeof CALL_OUTCOMES)[number];
export type CallbackStatus = (typeof CALLBACK_STATUSES)[number];
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
export type VisitOutcome = (typeof VISIT_OUTCOMES)[number];
