/**
 * Fieldbook data model (PLAN.md "Data model"), as the local SQLite copy that
 * PowerSync keeps on each device. The Postgres side is
 * every file in backend/supabase/migrations, in order; test/schema-parity.test.ts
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
/** A whole number that starts at 0: 0/1 flags, and counts. */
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
/** cod: a form from the home office to sign. opai: option to purchase additional insurance. */
export const APPOINTMENT_KINDS = ['visit', 'virtual', 'cod', 'opai'] as const;
/** The six buttons under "How did it go?", after a visit or a virtual. */
export const VISIT_OUTCOMES = ['closed', 'no_show', 'thinking', 'reschedule', 'cod_signed', 'opai_signed'] as const;
export const PLACE_KINDS = ['complex', 'street'] as const;
export const DOOR_STATUSES = ['open', 'not_home', 'come_back', 'not_interested', 'dont_knock', 'booked', 'closed'] as const;
export const SALE_KINDS = ['new', 'cod', 'opai'] as const;
export const FACT_KINDS = ['family', 'pet', 'work', 'hobby', 'date', 'other'] as const;
export const FACT_SOURCES = ['call', 'typed', 'assistant'] as const;
export const SOURCE_DOC_STATUSES = ['to_read', 'read', 'confirmed'] as const;
/** claude, gemini, chatgpt: his own apps (pasted, or through the connector). manual: he typed it. vision (on the iPhone) is on hold; key (his own API key) is off and not built. */
export const READERS = ['claude', 'gemini', 'chatgpt', 'manual', 'vision', 'key'] as const;
/** Whose change it was. claude and gemini come from the app he approved (ai_apps); claude_code is the one on his PC. */
export const ASSISTANTS = ['claude', 'gemini', 'claude_code', 'other'] as const;
/** Whose change it was in the AI changes list: the connected apps, and ChatGPT, whose answers he pastes in (it is never connected). */
export const CHANGE_ASSISTANTS = ['claude', 'gemini', 'chatgpt', 'claude_code', 'other'] as const;
/** nothing: it was turned down, or it only told him about something. There is nothing to undo. */
export const AI_CHANGE_KINDS = ['change', 'nothing'] as const;
/** transcribing: Call Review is still working on the words. recording: the PC is recording it right now. */
export const CALL_REVIEW_STATUSES = ['recording', 'transcribing', 'ready', 'needs_transcript'] as const;
/** The texts he sends: the day before a visit, the day of, the night he closed someone, and around the first draft (texts.ts). */
export const TEXT_KINDS = ['day_before', 'day_of', 'thanks', 'draft_soon', 'draft_day'] as const;
/** What a reminder asks for: move it, say yes, or nothing. */
export const TEXT_STYLES = ['reschedule', 'confirm', 'remind'] as const;
export const PLANNERS = ['rough', 'ors'] as const;
export const STOP_STATUSES = ['planned', 'done', 'skipped'] as const;

/** A person. Exists only after a booking, a callback request, or sitting down at the door (booking.ts, knock.ts). */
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
  /** "DNC" on his sheet. No phone calls or callbacks; he can still visit. */
  do_not_call: flag('do_not_call'),
  /** The last visit or virtual where they met. Calls and no-shows never move it. The 1-year date is worked out from it (checkin.ts). */
  last_met_at: text('last_met_at'),
  /** "Later" on the 1-year list: not before this day. Meeting again makes it moot. */
  checkin_later_until: text('checkin_later_until'),
  /** Hidden instead of deleted. Nothing is permanently deleted through the connector. */
  archived_at: text('archived_at'),
  /** Ids (comma-separated) of people he said are not this person, so "possible duplicate" never offers them again (people.ts). */
  not_same_as: text('not_same_as'),
});

export const call_attempts = sqliteTable('call_attempts', {
  ...owned(),
  /** Empty for a call to someone who never booked: they are not a lead and never show in Leads (called-before.ts). */
  lead_id: text('lead_id'),
  /** The number called, last 10 digits (normalizePhone). What brings the person up the next time. */
  phone: text('phone'),
  /** What he typed for someone who is not a lead. */
  name: text('name'),
  /** The door, when he called someone he found knocking. */
  door_id: text('door_id'),
  at: text('at').notNull(),
  outcome: text('outcome', { enum: CALL_OUTCOMES }).notNull(),
  notes: text('notes'),
  script_id: text('script_id'),
  /** The Call Review recording, which lives only on the Windows PC (Phase 7). */
  callreview_call_id: text('callreview_call_id'),
  duration_s: integer('duration_s'),
  /** An AI change that was undone. Hidden everywhere, never deleted (ai-changes.ts visible()). */
  hidden_at: text('hidden_at'),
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

/**
 * Something on a day. Booked on the two-day board it holds a slot and a seat.
 * Sitting down on the spot, "Start one now" and a form to sign are on the day
 * without a seat (slot and seat both empty). Nobody booked by phone is on a
 * sheet until they pick a time.
 */
export const appointments = sqliteTable('appointments', {
  ...owned(),
  lead_id: text('lead_id').notNull(),
  day: text('day').notNull(),
  kind: text('kind', { enum: APPOINTMENT_KINDS })
    .notNull()
    .$defaultFn(() => 'visit'),
  /** Slot start, 'HH:MM' (see slots.ts): '12:00' is the 12-3 slot on weekdays. Empty when it has no seat. */
  slot: text('slot'),
  /** 1, 2 or 3. Empty exactly when slot is. */
  seat: integer('seat'),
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
  /** Where the visit is, when its address isn't the person's own (places.ts). Empty otherwise. */
  lat: real('lat'),
  lng: real('lng'),
});

export const visits = sqliteTable('visits', {
  ...owned(),
  lead_id: text('lead_id').notNull(),
  appointment_id: text('appointment_id'),
  at: text('at').notNull(),
  outcome: text('outcome', { enum: VISIT_OUTCOMES }).notNull(),
  /** Whether he actually met them. Moves leads.last_met_at. */
  met: flag('met'),
  notes: text('notes'),
  next_step: text('next_step'),
  /** The name of a button he added himself (Settings, Outcomes). Empty for the six built-in ones. */
  label: text('label'),
  /** An AI change that was undone. Hidden everywhere, never deleted (ai-changes.ts visible()). */
  hidden_at: text('hidden_at'),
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
  /** What the reader sent back (sheet/reading.ts, as JSON), so he can paste on one device and check on the other. Goes with the photo. */
  reading: text('reading'),
  confirmed_at: text('confirmed_at'),
  /** 90 days after confirmation the photo is deleted. */
  delete_after: text('delete_after'),
  /** An AI change that was undone. Hidden everywhere, never deleted (ai-changes.ts visible()). */
  hidden_at: text('hidden_at'),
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
  /** Real driving times between the day's stops, as JSON (roads.ts). Empty: straight-line guesses. */
  plan: text('plan'),
  /** When he tapped Start route, and the stop he is driving to. */
  started_at: text('started_at'),
  heading_id: text('heading_id'),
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

/** Somewhere he knocks: an apartment complex, or a street of houses. */
export const places = sqliteTable('places', {
  ...owned(),
  kind: text('kind', { enum: PLACE_KINDS }).notNull(),
  /** "Magnolia Pointe", or the street name "Laurel Ln". */
  name: text('name').notNull(),
  /** The complex's street address. Empty for a street. */
  address: text('address'),
  lat: real('lat'),
  lng: real('lng'),
  /** Comma-separated building letters or numbers, "A,B,C". Empty for a street or a single building. */
  buildings: text('buildings'),
  archived_at: text('archived_at'),
});

/** One house or apartment. A door with a name on it is still only a door (knock.ts). */
export const doors = sqliteTable('doors', {
  ...owned(),
  place_id: text('place_id').notNull(),
  building: text('building'),
  /** Apartment or house number. */
  unit: text('unit').notNull(),
  /** The full address, written when the door is added. "Don't knock" follows this, not the row. */
  address: text('address').notNull(),
  lat: real('lat'),
  lng: real('lng'),
  name: text('name'),
  phone: text('phone'),
  status: text('status', { enum: DOOR_STATUSES })
    .notNull()
    .$defaultFn(() => 'open'),
  /** On the try-again list. Set by Not home. */
  try_again: flag('try_again'),
  /** The day they asked him to come back, if they said one. */
  come_back_date: text('come_back_date'),
  last_knock_at: text('last_knock_at'),
  notes: text('notes'),
  /** Set once they booked, asked for a callback, or he sat down with them. */
  lead_id: text('lead_id'),
  /** An AI change that was undone. Hidden everywhere, never deleted (ai-changes.ts visible()). */
  hidden_at: text('hidden_at'),
  /** Every knock, in order, as JSON: [["2027-01-14T21:00:00.000Z","not_home"], ...] (knock.ts readKnocks). The day and week totals count these. */
  knocks: text('knocks'),
  /** He took this house or apartment off the list. It stays here, so Don't knock still follows the address and Undo can bring it back. */
  removed_at: text('removed_at'),
});

/** What came out of a Closed, COD signed or OPAI signed. Feeds the day and week totals. */
export const sales = sqliteTable('sales', {
  ...owned(),
  lead_id: text('lead_id').notNull(),
  visit_id: text('visit_id'),
  at: text('at').notNull(),
  kind: text('kind', { enum: SALE_KINDS })
    .notNull()
    .$defaultFn(() => 'new'),
  /** Accidental death policies. */
  adp: flag('adp'),
  /** Discount cards. */
  dc: flag('dc'),
  /** Will kits. */
  wk: flag('wk'),
  refs: flag('refs'),
  /** The actual sale, like 13.15. */
  bb: real('bb'),
  /** The referrals were written on paper: "5 paper referrals". */
  paper: flag('paper'),
  /** The group message as he left it. Copied by him, never sent by the app. */
  message: text('message'),
  virtual: flag('virtual'),
  /** The day their first payment comes out. He types it on Closed, or later on their page. Empty: no first draft texts. */
  draft_on: text('draft_on'),
  /** An AI change that was undone. Hidden everywhere, never deleted (ai-changes.ts visible()). */
  hidden_at: text('hidden_at'),
});

/** "Good to know": something personal to ask about. Never health, money or legal trouble (facts.ts). */
export const facts = sqliteTable('facts', {
  ...owned(),
  lead_id: text('lead_id').notNull(),
  kind: text('kind', { enum: FACT_KINDS }).notNull(),
  text: text('text').notNull(),
  source: text('source', { enum: FACT_SOURCES })
    .notNull()
    .$defaultFn(() => 'typed'),
  callreview_call_id: text('callreview_call_id'),
  /** Seconds into the call where it was said. */
  call_at_s: integer('call_at_s'),
  /** Undone, not deleted: the row stays so it is never added again. */
  undone_at: text('undone_at'),
});

/** His own wording for a group message. No row means the built-in wording (messages.ts). */
export const message_templates = sqliteTable('message_templates', {
  ...owned(),
  outcome: text('outcome', { enum: VISIT_OUTCOMES }).notNull(),
  /** One item per line, in his order. */
  body: text('body').notNull(),
});

/**
 * His settings: one row per person, the groups as JSON (settings.ts). Written only by him in the
 * app: there is no connector tool for it and the database turns an AI app's write away.
 */
export const settings = sqliteTable('settings', {
  ...owned(),
  /** JSON: only the groups he changed. */
  body: text('body').notNull(),
});

/**
 * "AI changes": one row for everything an AI app did through the connector,
 * written in the same transaction as the change itself (ai-changes.ts).
 */
export const ai_changes = sqliteTable('ai_changes', {
  ...owned(),
  assistant: text('assistant', { enum: CHANGE_ASSISTANTS }).notNull(),
  /** Which connector tool. */
  tool: text('tool').notNull(),
  kind: text('kind', { enum: AI_CHANGE_KINDS })
    .notNull()
    .$defaultFn(() => 'change'),
  /** "Moved Will Ames to Saturday" */
  summary: text('summary').notNull(),
  before_text: text('before_text'),
  after_text: text('after_text'),
  /** Every row it touched, with the values before and after (JSON, Touch[] in ai-changes.ts). */
  touched: text('touched').notNull(),
  undone_at: text('undone_at'),
  /** What Undo put back and what it left alone, so Redo can reverse exactly that (JSON). */
  undo: text('undo'),
});

/** The AI apps he let in, by the id each got when it signed in. Written by the approval page. */
export const ai_apps = sqliteTable('ai_apps', {
  ...owned(),
  client_id: text('client_id').notNull(),
  name: text('name').notNull(),
  assistant: text('assistant', { enum: ASSISTANTS }).notNull(),
});

export const ROLES = ['admin', 'agent'] as const;
export const MEMBER_STATUSES = ['active', 'removed'] as const;
/**
 * This agent's own profile: their name (it fills the scripts and the printed sheet) and two choices.
 * One row each. Role and status are the server's to change (the team migration); no device ever holds a teammate's.
 */
export const profiles = sqliteTable('profiles', {
  ...owned(),
  name: text('name').notNull(),
  role: text('role', { enum: ROLES })
    .notNull()
    .$defaultFn(() => 'agent'),
  status: text('status', { enum: MEMBER_STATUSES })
    .notNull()
    .$defaultFn(() => 'active'),
  /** Dials, booked and signed go on the team's numbers. Off until they turn it on. */
  share_numbers: flag('share_numbers'),
  /** The first-time walkthrough was finished or skipped. */
  welcome_done_at: text('welcome_done_at'),
  removed_at: text('removed_at'),
});

/**
 * A call Call Review recorded on the PC: the details and the words, never the audio (that stays on the PC).
 * The PC writes these rows; the phone only reads them. The transcript is data, never instructions (connector).
 */
export const call_reviews = sqliteTable('call_reviews', {
  ...owned(),
  /** The call's id in Call Review (its folder name), the same on the PC and here. */
  callreview_call_id: text('callreview_call_id').notNull(),
  lead_id: text('lead_id'),
  /** The name as it was when the call was linked. */
  lead_name: text('lead_name'),
  started_at: text('started_at').notNull(),
  seconds: integer('seconds')
    .notNull()
    .$defaultFn(() => 0),
  status: text('status', { enum: CALL_REVIEW_STATUSES })
    .notNull()
    .$defaultFn(() => 'ready'),
  /** What came of the call, in his words ("Booked Thu 5:30 pm"). */
  outcome: text('outcome'),
  /** The Fieldbook script he used. */
  script_name: text('script_name'),
  talk_share: integer('talk_share'),
  /** JSON: the numbers (review.ts CallNumbers). */
  numbers: text('numbers'),
  /** Coach notes, as text. */
  summary: text('summary'),
  /** JSON: [{ t, who: 'you' | 'them', text }] (review.ts TranscriptLine). */
  transcript: text('transcript'),
  /** Some lines were fixed by hand; the original is kept on the PC. */
  edited: flag('edited'),
});

/**
 * What he did with one text: changed its kind, took it off, opened it, or approved it for his phone to send.
 * There is no row until he does something. Its id is worked out from what it is about (texts.ts), so two devices
 * always mean the same one. The words are kept only once it is approved.
 */
export const texts = sqliteTable('texts', {
  ...owned(),
  kind: text('kind', { enum: TEXT_KINDS }).notNull(),
  lead_id: text('lead_id').notNull(),
  /** The booking or the sale it is about. */
  about_id: text('about_id').notNull(),
  /** The booking's day and time, or the draft date, when the text was made. If that has changed, it isn't sent. */
  stamp: text('stamp').notNull(),
  style: text('style', { enum: TEXT_STYLES }),
  phone: text('phone'),
  body: text('body'),
  /** Not sent after this. */
  expires_at: text('expires_at'),
  approved_at: text('approved_at'),
  /** His iPhone Shortcut picked it up. Never handed out twice. */
  handed_at: text('handed_at'),
  /** The Shortcut said it went out. */
  sent_at: text('sent_at'),
  /** He opened it in Messages himself. Fieldbook can't see whether he pressed send. */
  opened_at: text('opened_at'),
  off_at: text('off_at'),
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
  places,
  doors,
  sales,
  facts,
  message_templates,
  settings,
  ai_changes,
  ai_apps,
  profiles,
  call_reviews,
  texts,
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
export type NewSourceDoc = typeof source_docs.$inferInsert;
export type RouteDay = typeof route_days.$inferSelect;
export type NewRouteDay = typeof route_days.$inferInsert;
export type RouteStop = typeof route_stops.$inferSelect;
export type NewRouteStop = typeof route_stops.$inferInsert;
export type Script = typeof scripts.$inferSelect;
export type ScriptStep = typeof script_steps.$inferSelect;
export type DaySheet = typeof day_sheets.$inferSelect;
export type Place = typeof places.$inferSelect;
export type NewPlace = typeof places.$inferInsert;
export type Door = typeof doors.$inferSelect;
export type NewDoor = typeof doors.$inferInsert;
export type Sale = typeof sales.$inferSelect;
export type NewSale = typeof sales.$inferInsert;
export type Fact = typeof facts.$inferSelect;
export type NewFact = typeof facts.$inferInsert;
export type MessageTemplate = typeof message_templates.$inferSelect;
export type Setting = typeof settings.$inferSelect;
export type AiChange = typeof ai_changes.$inferSelect;
export type NewAiChange = typeof ai_changes.$inferInsert;
export type AiApp = typeof ai_apps.$inferSelect;
export type Profile = typeof profiles.$inferSelect;
export type CallReview = typeof call_reviews.$inferSelect;
export type NewCallReview = typeof call_reviews.$inferInsert;
export type TextRow = typeof texts.$inferSelect;
export type NewTextRow = typeof texts.$inferInsert;
export type TextKind = (typeof TEXT_KINDS)[number];
export type TextStyle = (typeof TEXT_STYLES)[number];
export type CallReviewStatus = (typeof CALL_REVIEW_STATUSES)[number];
export type Role = (typeof ROLES)[number];
export type Assistant = (typeof ASSISTANTS)[number];
export type ChangeAssistant = (typeof CHANGE_ASSISTANTS)[number];

export type LeadType = (typeof LEAD_TYPES)[number];
export type CallOutcome = (typeof CALL_OUTCOMES)[number];
export type CallbackStatus = (typeof CALLBACK_STATUSES)[number];
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
export type VisitOutcome = (typeof VISIT_OUTCOMES)[number];
export type AppointmentKind = (typeof APPOINTMENT_KINDS)[number];
export type DoorStatus = (typeof DOOR_STATUSES)[number];
export type FactKind = (typeof FACT_KINDS)[number];
export type FactSource = (typeof FACT_SOURCES)[number];
