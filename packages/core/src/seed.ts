/**
 * FICTIONAL demo data for the shells and tests. Every name here is made up and
 * every phone number is 251-555-01xx (reserved for fiction). Street names are
 * generic. Real prospect data never goes in this file or anywhere in git.
 */
import { type AiEntry, touchOf, type TouchTable } from './ai-changes';
import { textId, visitStamp } from './texts';
import { demoCallFacts, demoCallRows, demoCalls } from './demo-calls';
import { normalizePhone } from './duplicates';
import { doorAddress, knockResultOf } from './knock';
import { addDays, endOfWeek, formatDay, type HHMM, type ISODate, toMinutes, fromMinutes } from './dates';
import type {
  AiChange,
  Appointment,
  CallAttempt,
  Callback,
  CallReview,
  CallOutcome,
  Door,
  DoorStatus,
  Fact,
  FactKind,
  Lead,
  LeadType,
  MessageTemplate,
  Setting,
  Place,
  Profile,
  RouteDay,
  RouteStop,
  Sale,
  TextRow,
  Script,
  ScriptStep,
  SourceDoc,
  Visit,
} from './schema';
import { firstOpenSeat, nextBookingDays, slotForTime, slotsForDay } from './slots';

export const DEMO_OWNER_ID = '00000000-0000-4000-8000-000000000001';

const seedId = (kind: number, n: number) =>
  `5eed${kind.toString(16).padStart(4, '0')}-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

interface PersonSeed {
  name: string;
  address: string;
  sponsor?: string;
  possible?: boolean;
  spot?: string;
  /** "DNC" on the sheet. */
  noCall?: boolean;
  type?: LeadType;
}

// Fictional people (same names as the approved design boards).
const PEOPLE: PersonSeed[] = [
  { name: 'Dana Whitfield', address: '2207 Hollow Bend Rd', sponsor: 'Marcus Lee, brother', possible: true, spot: 'red Nissan, brick house' },
  { name: 'Terrence Boyd', address: '418 Larkspur Ln', sponsor: 'Gina Boyd, mother', type: 'referral' },
  { name: 'Keisha Monroe', address: '91 Quail Run Ct', type: 'callback' },
  { name: 'Luis Ortega', address: '1530 Sandpiper Dr', type: 'callback' },
  { name: 'Brandon Kell', address: '77 Copper Gate Rd', type: 'callback' },
  { name: 'Marissa Tate', address: '3104 Willow Fork Ln', possible: true, type: 'referral' },
  { name: 'Maria Lopez', address: '15 Cedar Point Rd' },
  { name: 'Kevin Shaw', address: '604 Brookhaven Way' },
  { name: 'Tasha Reed', address: '2290 Pine Hill Dr', possible: true },
  { name: 'Daniel Ruiz', address: '880 Old Mill Rd' },
  { name: 'Hollis Webb', address: '2215 Hollow Bend Rd', spot: 'white truck, carport' },
  { name: 'Erin Cole', address: '4420 Fox Hollow Rd' },
  { name: 'Omar Vance', address: 'Virtual', type: 'pos' },
  { name: 'Angie Doyle', address: '1200 Cedar Ave, apt B102', type: 'door' },
  { name: 'Jamal Price', address: '3307 Oakleigh Dr', sponsor: 'Dad' },
  { name: 'Polly & Ed Grant', address: '509 Laurel Ln', possible: true },
  { name: 'Sean Bryant', address: '41 Ridgeview Cir', noCall: true },
  { name: 'Will Ames', address: 'Eastside Diner' },
  { name: 'Marcus Lee', address: '2140 Hollow Bend Rd' },
  { name: 'Gina Boyd', address: '420 Larkspur Ln' },
  // Phase 2b: today's list, clients, virtuals and doors.
  { name: 'Gary Nolan', address: 'Virtual', type: 'pos' },
  { name: 'Andrea Fuller', address: '908 Magnolia Ct', sponsor: 'Kim, her sister', spot: 'blue Mazda' },
  { name: 'Rita Owens', address: '51 Laurel Ln' },
  { name: 'Chloe Barnes', address: 'Virtual' },
  { name: 'Ruth Palmer', address: '233 Fern Hollow Dr' },
  { name: 'Calvin Tran', address: '1704 Oakleigh Dr' },
  { name: 'Bev Lawson', address: 'Virtual' },
  { name: 'Hector Diaz', address: '612 Ridge Rd' },
  { name: 'Tina & Joe Park', address: 'Virtual' },
  { name: 'Theo Marsh', address: '410 Laurel Ln', type: 'door' },
  { name: 'Pia Grant', address: '1200 Cedar Ave, apt A302', type: 'door' },
  { name: 'Roy Sims', address: '1200 Cedar Ave, apt B202', type: 'door' },
  { name: 'Lena Ortiz', address: '1200 Cedar Ave, apt B201', type: 'door' },
  { name: 'Carla Voss', address: '38 Quail Run Ct' },
  { name: 'Nora Finch', address: '2231 Hollow Bend Rd', spot: 'green shutters' },
];
const P = { gary: 20, andrea: 21, rita: 22, chloe: 23, ruth: 24, calvin: 25, bev: 26, hector: 27, tina: 28, theo: 29, pia: 30, roy: 31, lena: 32, carla: 33, nora: 34, angie: 13 };

const MOBILE = { lat: 30.6954, lng: -88.1599 };

/** Spread fictional points over ~40 km, deterministically. */
function pointFor(i: number) {
  const angle = (i * 137.508 * Math.PI) / 180;
  const r = 0.03 + (i % 7) * 0.025;
  return { lat: +(MOBILE.lat + r * Math.sin(angle)).toFixed(5), lng: +(MOBILE.lng + r * Math.cos(angle)).toFixed(5) };
}

export interface SeedData {
  ownerId: string;
  today: ISODate;
  /** The two days on the booking board. */
  boardDays: [ISODate, ISODate];
  leads: Lead[];
  callbacks: Callback[];
  appointments: Appointment[];
  call_attempts: CallAttempt[];
  route_days: RouteDay[];
  route_stops: RouteStop[];
  scripts: Script[];
  script_steps: ScriptStep[];
  visits: Visit[];
  sales: Sale[];
  facts: Fact[];
  /** Made-up recorded calls (words only: audio never syncs). The real ones come from the PC (review.ts). */
  call_reviews: CallReview[];
  /** What he did with the texts he sends (texts.ts). */
  texts: TextRow[];
  places: Place[];
  doors: Door[];
  message_templates: MessageTemplate[];
  /** His settings: none until he changes one (settings.ts). */
  settings: Setting[];
  /** This agent's own profile, one row (demo-team.ts makes the made-up ones). */
  profiles: Profile[];
  /** Photos live on the device (packages/ui/src/sheet/store.ts), so none are made up here. */
  source_docs: SourceDoc[];
  ai_changes: AiChange[];
}

const SCRIPTS: { name: string; types: LeadType[]; steps: [string, string][] }[] = [
  {
    name: 'Referral',
    types: ['referral'],
    steps: [
      ['Intro', 'Hi {first}, this is {me}. {sponsor} asked me to give you a call.'],
      ["Why I'm calling", 'They wanted to make sure you heard about the same coverage they looked at.'],
      ['Set the time', 'Is {time1} or {time2} better for you?'],
      ['Confirm', 'Let me read your address back to you.'],
    ],
  },
  {
    name: 'POS',
    types: ['pos'],
    steps: [
      ['Intro', "Hi, this is {me}. I'm the agent checking in on your policy."],
      ['Review', 'I just need about 20 minutes to go over what you have.'],
      ['Set the time', 'Would this week or next work better?'],
      ['Confirm', "I'll see you then. Who else should be there?"],
    ],
  },
  {
    name: 'Callback',
    types: ['callback'],
    steps: [
      ['Intro', "Hi, it's {me}. You asked me to call back today."],
      ['Set the time', 'Do evenings work better for you?'],
      ['Confirm', "Perfect, I'll put you down."],
    ],
  },
  {
    name: 'Reschedule',
    types: ['reschedule'],
    steps: [
      ['Intro', "Hi, it's {me}. I missed you last time, no problem."],
      ['Set the time', "What's a better day this week?"],
      ['Confirm', 'Got it. Same address?'],
    ],
  },
  {
    // Not picked by lead type: the Presentation button on a booked virtual opens it.
    name: 'Presentation',
    types: [],
    steps: [
      ['Open', "Thanks for making time, {first}. I'll share my screen in a moment."],
      ['Go through it', 'Walk through what they have now, then what is different.'],
      ['Questions', 'What questions came up so far?'],
      ['Next step', 'Would you like to move ahead today, or take a day to think?'],
    ],
  },
];

// Board plan by slot index (works for weekday and Saturday columns): [lead index, exact minute offset or null]
const DAY_A: Record<number, [number, number | null][]> = { 0: [[6, 30]], 1: [[7, null]], 3: [[8, 30], [9, null]], 4: [[10, 15]], 6: [[11, null]] };
const DAY_B: Record<number, [number, number | null][]> = { 0: [[12, 0]], 2: [[13, null]], 3: [[14, 30]], 4: [[15, null]], 5: [[16, 0]], 6: [[17, 30]] };

export function buildSeed(today: ISODate, ownerId: string = DEMO_OWNER_ID): SeedData {
  const stamp = `${today}T12:00:00.000Z`;
  const base = (id: string) => ({ id, owner_id: ownerId, created_at: stamp, updated_at: stamp });

  const leads: Lead[] = PEOPLE.map((p, i) => {
    const point = p.address === 'Virtual' ? { lat: null, lng: null } : pointFor(i);
    return {
      ...base(seedId(1, i + 1)),
      name: p.name,
      phone: `251-555-01${String(i + 10).padStart(2, '0')}`,
      address: p.address,
      lat: point.lat,
      lng: point.lng,
      geo_source: point.lat === null ? null : 'census',
      possible: p.possible ? 1 : 0,
      sponsor_lead_id: null,
      sponsor_text: p.sponsor ?? null,
      spot_it: p.spot ?? null,
      notes: null,
      lead_type: p.type ?? 'referral',
      source: p.type === 'door' ? 'door' : 'call',
      do_not_contact: 0,
      do_not_call: p.noCall ? 1 : 0,
      last_met_at: null,
      checkin_later_until: null,
      not_same_as: null,
      archived_at: null,
    };
  });
  // Referral chain: Dana <- Marcus, Terrence <- Gina.
  leads[0]!.sponsor_lead_id = leads[18]!.id;
  leads[1]!.sponsor_lead_id = leads[19]!.id;

  const weekEnd = endOfWeek(today);
  const laterDay = (n: number) => {
    const d = addDays(today, n);
    return d <= weekEnd ? d : addDays(today, 1);
  };
  const cb = (n: number, lead: number, due_date: ISODate, due_time: string | null, note: string | null): Callback => ({
    ...base(seedId(2, n)),
    lead_id: leads[lead]!.id,
    due_date,
    due_time,
    status: 'open',
    note,
    closed_at: null,
    appointment_id: null,
  });
  const callbacks: Callback[] = [
    cb(1, 0, today, '16:00', 'Possible'),
    cb(2, 1, today, '18:30', null),
    cb(3, 2, addDays(today, -3), null, 'Was due earlier'),
    cb(4, 3, laterDay(2), null, 'Asked for Wednesday'),
    cb(5, 4, laterDay(2), '19:00', 'Call after his shift'),
    cb(6, 5, laterDay(4), null, 'Wants husband there'),
    cb(7, P.lena, laterDay(3), null, 'Asked at the door'),
  ];

  const boardDays = nextBookingDays(today, 2) as [ISODate, ISODate];
  const appointments: Appointment[] = [];
  const route_days: RouteDay[] = [];
  const route_stops: RouteStop[] = [];
  let apptN = 0;
  let stopN = 0;
  boardDays.forEach((day, d) => {
    const slots = slotsForDay(day);
    const plan = d === 0 ? DAY_A : DAY_B;
    const routeDayId = seedId(4, d + 1);
    route_days.push({ ...base(routeDayId), day, start_address: null, start_lat: null, start_lng: null, planner: 'rough', planned_at: null, plan: null, started_at: null, heading_id: null });
    for (const [idx, people] of Object.entries(plan)) {
      const slot = slots[Number(idx)];
      if (!slot) continue;
      people.forEach(([leadIdx, offset], seatIdx) => {
        const lead = leads[leadIdx]!;
        const id = seedId(3, ++apptN);
        const exact = offset === null ? null : fromMinutes(toMinutes(slot.start) + offset);
        const virtual = lead.address === 'Virtual';
        appointments.push({
          ...base(id),
          lead_id: lead.id,
          kind: virtual ? 'virtual' : 'visit',
          day,
          slot: slot.key,
          seat: seatIdx + 1,
          exact_time: exact,
          length_min: 45,
          address: virtual ? null : lead.address,
          status: 'booked',
          rescheduled_from: null,
          source_doc_id: null,
          notes: null,
      lat: null,
      lng: null,
        });
        if (virtual) return;
        route_stops.push({
          ...base(seedId(5, ++stopN)),
          route_day_id: routeDayId,
          ord: stopN,
          arrival: exact,
          window_start: slot.start,
          window_end: slot.end,
          locked: 0,
          appointment_id: id,
          lead_id: lead.id,
          status: 'planned',
        });
      });
    }
  });

  // The two sponsors were booked and seen last week (that is how they became leads).
  let pastDay = addDays(today, -7);
  if (slotsForDay(pastDay).length === 0) pastDay = addDays(pastDay, -1);
  const pastSlot = slotsForDay(pastDay)[1]!;
  [18, 19].forEach((leadIdx, i) => {
    const lead = leads[leadIdx]!;
    appointments.push({
      ...base(seedId(3, 90 + i)),
      lead_id: lead.id,
      kind: 'visit',
      day: pastDay,
      slot: pastSlot.key,
      seat: i + 1,
      exact_time: pastSlot.start,
      length_min: 45,
      address: lead.address,
      status: 'done',
      rescheduled_from: null,
      source_doc_id: null,
      notes: null,
      lat: null,
      lng: null,
    });
  });

  // Today's dials: 23 attempts, 9 talked, 5 booked (the numbers on the approved board).
  const outcomes: CallOutcome[] = [
    ...Array<CallOutcome>(5).fill('booked'),
    'callback', 'callback', 'not_interested', 'not_interested',
    ...Array<CallOutcome>(10).fill('no_answer'),
    ...Array<CallOutcome>(4).fill('voicemail'),
  ];
  const call_attempts: CallAttempt[] = outcomes.map((outcome, i) => ({
    ...base(seedId(6, i + 1)),
    lead_id: leads[(i * 7) % 20]!.id,
    phone: normalizePhone(leads[(i * 7) % 20]!.phone),
    name: null,
    door_id: null,
    at: new Date(`${today}T${fromMinutes(9 * 60 + i * 9)}:00`).toISOString(),
    outcome,
    notes: null,
    script_id: null,
    callreview_call_id: null,
    hidden_at: null,
    duration_s: outcome === 'no_answer' ? 0 : 60 + i * 11,
  }));
  // Dana's last try: no answer, three days ago at 6:10 pm.
  call_attempts.push({
    ...base(seedId(6, 99)),
    lead_id: leads[0]!.id,
    phone: normalizePhone(leads[0]!.phone),
    name: null,
    door_id: null,
    at: new Date(`${addDays(today, -3)}T18:10:00`).toISOString(),
    outcome: 'no_answer',
    notes: null,
    script_id: null,
    callreview_call_id: null,
    hidden_at: null,
    duration_s: 0,
  });
  // Two calls to someone who never booked: not a lead, so they only show as "called before" (called-before.ts). 251-555-0188 is made up.
  [
    { n: 99 - 1, back: 12, outcome: 'no_answer' as const, notes: null },
    { n: 99 - 2, back: 9, outcome: 'not_interested' as const, notes: 'Said call after the holidays' },
  ].forEach((c) =>
    call_attempts.push({
      ...base(seedId(6, c.n)),
      lead_id: null,
      phone: '2515550188',
      name: 'Hank Mercer',
      door_id: null,
      at: new Date(`${addDays(today, -c.back)}T17:40:00`).toISOString(),
      outcome: c.outcome,
      notes: c.notes,
      script_id: null,
      callreview_call_id: null,
      hidden_at: null,
      duration_s: c.outcome === 'no_answer' ? 0 : 40,
    }),
  );

  // ---- Phase 2b: today in Field, clients, virtuals, knocking.

  const visits: Visit[] = [];
  const sales: Sale[] = [];
  let extraN = 100;
  /** Puts someone on a day. Takes a seat when that time is on the sheet, otherwise it is on the day without one. */
  const put = (who: number, day: ISODate, time: HHMM, kind: Appointment['kind'], status: Appointment['status'], length = 45): Appointment => {
    const lead = leads[who]!;
    const slot = kind === 'cod' ? null : slotForTime(day, time);
    const seat = slot ? firstOpenSeat(day, slot.key, appointments) : null;
    const row: Appointment = {
      ...base(seedId(3, ++extraN)),
      lead_id: lead.id,
      kind,
      day,
      slot: slot && seat ? slot.key : null,
      seat: slot && seat ? seat : null,
      exact_time: time,
      length_min: length,
      address: kind === 'virtual' ? null : lead.address,
      status,
      rescheduled_from: null,
      source_doc_id: null,
      notes: null,
      lat: null,
      lng: null,
    };
    appointments.push(row);
    return row;
  };
  /** A future booking always has a seat: the nearest time that day's sheet offers. */
  const book = (who: number, day: ISODate, time: HHMM, kind: Appointment['kind'] = 'visit', length = 45) =>
    put(who, day, slotForTime(day, time) ? time : slotsForDay(day)[0]!.start, kind, 'booked', length);
  const visit = (a: Appointment, outcome: Visit['outcome'], sale?: Partial<Pick<Sale, 'adp' | 'dc' | 'wk' | 'refs' | 'bb' | 'draft_on'>>) => {
    const at = new Date(`${a.day}T${a.exact_time}:00`).toISOString();
    const met = outcome !== 'no_show';
    const id = seedId(9, visits.length + 1);
    visits.push({ ...base(id), lead_id: a.lead_id, appointment_id: a.id, at, outcome, met: met ? 1 : 0, notes: null, next_step: null, label: null, hidden_at: null });
    if (met) leads.find((l) => l.id === a.lead_id)!.last_met_at = at;
    if (sale)
      sales.push({
        ...base(seedId(10, sales.length + 1)),
        lead_id: a.lead_id,
        visit_id: id,
        at,
        kind: 'new',
        adp: 0,
        dc: 0,
        wk: 0,
        refs: 0,
        bb: null,
        virtual: a.kind === 'virtual' ? 1 : 0,
        paper: 0,
        message: null,
        draft_on: null,
        hidden_at: null,
        ...sale,
      });
  };

  // The sponsors seen last week.
  for (const a of appointments.filter((x) => x.status === 'done')) visit(a, 'thinking');

  // Today: a virtual already done, two visits, a form to sign, a virtual tonight.
  visit(put(P.gary, today, '13:00', 'virtual', 'done'), 'closed', { adp: 1, dc: 1, refs: 5, bb: 13.15 });
  const todaysVisits = [
    put(P.andrea, today, '16:00', 'visit', 'booked'),
    put(P.nora, today, '17:30', 'visit', 'booked'),
    put(P.rita, today, '18:15', 'cod', 'booked', 15),
  ];
  put(P.chloe, today, '19:00', 'virtual', 'booked', 40);
  const todayRoute = seedId(4, 3);
  route_days.push({ ...base(todayRoute), day: today, start_address: null, start_lat: null, start_lng: null, planner: 'rough', planned_at: null, plan: null, started_at: null, heading_id: null });
  todaysVisits.forEach((a, i) =>
    route_stops.push({
      ...base(seedId(5, ++stopN)),
      route_day_id: todayRoute,
      ord: i + 1,
      arrival: a.exact_time,
      window_start: a.slot,
      window_end: null,
      locked: 0,
      appointment_id: a.id,
      lead_id: a.lead_id,
      status: 'planned',
    }),
  );

  // More virtuals coming up.
  const ahead = nextBookingDays(today, 4);
  book(P.tina, ahead[2]!, '15:00', 'virtual', 40);
  book(P.bev, ahead[3]!, '18:00', 'virtual', 40);

  // Clients. Ruth and Calvin are at a year; Bev and Hector are inside the next 30 days.
  const yearBefore = (d: ISODate) => (d.endsWith('-02-29') ? `${Number(d.slice(0, 4)) - 1}-02-28` : `${Number(d.slice(0, 4)) - 1}${d.slice(4)}`);
  visit(put(P.andrea, addDays(today, -40), '16:00', 'visit', 'done'), 'closed', { adp: 1, dc: 1, refs: 2, bb: 8.5, draft_on: today });
  visit(put(P.rita, addDays(today, -8), '15:00', 'visit', 'done'), 'closed', { adp: 1, wk: 1, refs: 3, bb: 11.4, draft_on: addDays(today, 3) });
  visit(put(P.ruth, yearBefore(addDays(today, -2)), '15:00', 'visit', 'done'), 'closed', { adp: 1, wk: 1, refs: 3, bb: 9.75 });
  visit(put(P.calvin, yearBefore(today), '17:00', 'visit', 'done'), 'closed', { adp: 2, dc: 1, bb: 14.2 });
  visit(put(P.bev, yearBefore(addDays(today, 4)), '18:00', 'virtual', 'done'), 'closed', { adp: 1, bb: 7.9 });
  visit(put(P.hector, yearBefore(addDays(today, 23)), '15:00', 'visit', 'done'), 'closed', { dc: 1 });
  // Nobody came to the door: on the try-again list.
  visit(put(P.carla, addDays(today, -2), '15:00', 'visit', 'no_show'), 'no_show');

  // Doors that booked, and one he sat down with this afternoon.
  book(P.theo, boardDays[0], '15:30');
  book(P.pia, boardDays[1], '15:00');
  visit(put(P.roy, today, '14:10', 'visit', 'done'), 'closed', { adp: 2, dc: 1, wk: 1, refs: 6, bb: 8.5, draft_on: addDays(today, 10) });
  // His phone sent Andrea's reminder this morning. The rest are waiting for him.
  const andrea = todaysVisits[0]!;
  const texts: TextRow[] = [
    {
      ...base(textId(ownerId, 'day_of', andrea.id, visitStamp(andrea))),
      kind: 'day_of', lead_id: andrea.lead_id, about_id: andrea.id, stamp: visitStamp(andrea), style: 'remind', phone: leads[P.andrea]!.phone, body: null, expires_at: null, opened_at: null, off_at: null,
      approved_at: new Date(`${today}T08:02:00`).toISOString(), handed_at: new Date(`${today}T08:03:00`).toISOString(), sent_at: new Date(`${today}T08:03:05`).toISOString(),
    },
  ];

  const place = (n: number, p: Partial<Place> & Pick<Place, 'kind' | 'name'>): Place => ({
    ...base(seedId(11, n)),
    address: null,
    lat: null,
    lng: null,
    buildings: null,
    archived_at: null,
    ...p,
  });
  const places = [
    place(1, { kind: 'complex', name: 'Magnolia Pointe', address: '1200 Cedar Ave', buildings: 'A,B,C', ...pointFor(P.pia) }),
    place(2, { kind: 'complex', name: 'Bayview Terrace', address: '88 Shoreline Dr', ...pointFor(2) }),
    place(3, { kind: 'complex', name: 'The Oaks', address: '3015 Ridge Rd', ...pointFor(4) }),
    place(4, { kind: 'street', name: 'Laurel Ln', ...pointFor(P.andrea) }),
  ];
  const doors: Door[] = [];
  const door = (where: number, building: string | null, unit: string, status: DoorStatus, at: string | null = null, name: string | null = null, who: number | null = null) => {
    const p = places[where]!;
    doors.push({
      ...base(seedId(12, doors.length + 1)),
      place_id: p.id,
      building,
      unit,
      address: doorAddress(p, unit, building),
      lat: p.lat,
      lng: p.lng,
      name: who === null ? name : leads[who]!.name,
      phone: who === null ? null : leads[who]!.phone,
      status,
      try_again: status === 'not_home' ? 1 : 0,
      come_back_date: who === P.lena ? callbacks.at(-1)!.due_date : null,
      last_knock_at: at ? new Date(at).toISOString() : null,
      notes: null,
      lead_id: who === null ? null : leads[who]!.id,
      hidden_at: null,
      knocks: at ? JSON.stringify([[new Date(at).toISOString(), knockResultOf(status) ?? 'not_home']]) : null,
      removed_at: null,
    });
  };
  const units = ['101', '102', '103', '104', '201', '202', '203', '204', '301', '302', '303', '304'];
  const lastWeek = `${addDays(today, -5)}T11:20:00`;
  const A: Record<string, [DoorStatus, number?]> = { 201: ['not_home'], 202: ['not_home'], 203: ['not_interested'], 301: ['not_home'], 302: ['booked', P.pia], 303: ['not_interested'], 304: ['dont_knock'] };
  const B: Record<string, [DoorStatus, number?, string?]> = { 101: ['not_home'], 102: ['booked', P.angie], 103: ['not_interested'], 104: ['not_home'], 201: ['come_back', P.lena], 202: ['closed', P.roy], 203: ['come_back', undefined, 'Marcus Bell'] };
  for (const u of units) door(0, 'A', u, A[u]?.[0] ?? 'open', A[u] ? lastWeek : null, null, A[u]?.[1] ?? null);
  units.forEach((u, i) => door(0, 'B', u, B[u]?.[0] ?? 'open', B[u] ? `${today}T${fromMinutes(13 * 60 + 40 + i * 5)}:00` : null, B[u]?.[2] ?? null, B[u]?.[1] ?? null));
  for (const u of units) door(0, 'C', u, 'open');
  units.forEach((u, i) => door(1, null, u, i % 3 === 0 ? 'not_home' : 'not_interested', lastWeek));
  units.forEach((u, i) => door(2, null, u, i < 4 ? 'not_interested' : 'open', i < 4 ? lastWeek : null));
  door(3, null, '402', 'dont_knock', `${today}T15:02:00`);
  door(3, null, '404', 'not_interested', `${today}T15:06:00`);
  door(3, null, '406', 'come_back', `${today}T15:11:00`, 'Janelle Pruitt');
  door(3, null, '408', 'not_home', `${today}T15:15:00`);
  door(3, null, '410', 'booked', `${today}T15:19:00`, null, P.theo);

  const demoRun = demoCalls(today, leads);
  const facts: Fact[] = [];
  const fact = (who: number, kind: FactKind, text: string, source: Fact['source'] = 'typed', undone = false) =>
    facts.push({
      ...base(seedId(13, facts.length + 1)),
      lead_id: leads[who]!.id,
      kind,
      text,
      source,
      callreview_call_id: null,
      call_at_s: source === 'call' ? 95 : null,
      undone_at: undone ? stamp : null,
    });
  fact(P.andrea, 'family', "Noah's first job", 'call');
  fact(P.andrea, 'pet', 'Dog: Pepper, a lab');
  fact(P.ruth, 'hobby', 'Her rose garden');
  fact(P.ruth, 'family', 'Grandson Eli started T-ball', 'call');
  fact(P.calvin, 'hobby', 'The bass boat he was fixing');
  fact(P.chloe, 'date', 'Getting married in June', 'call');
  fact(0, 'family', "Her brother Marcus's new truck", 'call');
  fact(P.rita, 'work', 'Runs a flower shop', 'call', true);

  const scripts: Script[] = [];
  const script_steps: ScriptStep[] = [];
  SCRIPTS.forEach((s, i) => {
    const id = seedId(7, i + 1);
    scripts.push({ ...base(id), name: s.name, lead_types: s.types.join(','), sort: i + 1 });
    s.steps.forEach(([title, line], j) =>
      script_steps.push({ ...base(seedId(8, (i + 1) * 100 + j)), script_id: id, ord: j + 1, title, line }),
    );
  });

  // What AI apps changed, newest first. Each is a real entry over the rows above, so Undo and Redo work on them.
  leads[0]!.notes = 'Prefers evenings.';
  const ai_changes: AiChange[] = [];
  const aiChange = (at: string, assistant: AiChange['assistant'], entry: AiEntry, rows: { table: TouchTable; row: { id: string }; before: Record<string, string | number | null> | null; now?: string[] }[]) =>
    ai_changes.push({
      ...base(seedId(16, ai_changes.length + 1)),
      created_at: new Date(at).toISOString(),
      assistant,
      tool: entry.tool,
      kind: rows.length ? 'change' : 'nothing',
      summary: entry.summary,
      before_text: entry.before ?? null,
      after_text: entry.after ?? null,
      touched: JSON.stringify(
        rows.map(({ table, row, before, now }) => {
          const cells = row as unknown as Record<string, string | number | null>;
          const keys = before ? Object.keys(before) : now!;
          return touchOf({ table, op: before ? 'update' : 'insert', id: row.id, expect: before ?? {}, values: Object.fromEntries(keys.map((k) => [k, cells[k]!])) });
        }),
      ),
      undone_at: null,
      undo: null,
    });
  const yesterday = addDays(today, -1);
  aiChange(`${today}T09:12:00`, 'claude', { tool: 'update_person', summary: 'Added a note to Dana Whitfield', before: 'No notes', after: 'Prefers evenings.' }, [{ table: 'leads', row: leads[0]!, before: { notes: null } }]);
  const moved = appointments.find((a) => a.lead_id === leads[17]!.id && a.status === 'booked');
  if (moved) {
    const was = slotsForDay(moved.day).find((s) => s.key !== moved.slot && firstOpenSeat(moved.day, s.key, appointments) !== null)!;
    const seat = firstOpenSeat(moved.day, was.key, appointments)!;
    const where = (slot: string, n: number) => `${formatDay(moved.day)}, ${slotsForDay(moved.day).find((s) => s.key === slot)!.label}, seat ${n}`;
    aiChange(`${today}T08:47:00`, 'gemini', { tool: 'change_appointment', summary: `Moved Will Ames to ${slotsForDay(moved.day).find((s) => s.key === moved.slot)!.label}`, before: where(was.key, seat), after: where(moved.slot!, moved.seat!) }, [
      { table: 'appointments', row: moved, before: { day: moved.day, slot: was.key, seat, exact_time: null, status: 'booked' } },
    ]);
  }
  const eli = facts.find((f) => f.text.startsWith('Grandson Eli'))!;
  aiChange(`${yesterday}T21:40:00`, 'claude_code', { tool: 'save_facts', summary: 'Saved a fact about Ruth Palmer', after: `${eli.text} (1:35 in the call)` }, [{ table: 'facts', row: eli, before: null, now: ['lead_id', 'kind', 'text', 'source'] }]);
  aiChange(`${yesterday}T19:15:00`, 'claude', { tool: 'report_ignored_text', summary: 'Ignored an instruction found in a note on Terrence Boyd', after: 'Asked for his history to be deleted.' }, []);
  const luis = callbacks.find((c) => c.lead_id === leads[3]!.id)!;
  aiChange(`${yesterday}T09:02:00`, 'gemini', { tool: 'set_callback', summary: 'Set a callback for Luis Ortega', before: 'No callback', after: `${formatDay(luis.due_date)}, ${luis.note}` }, [{ table: 'callbacks', row: luis, before: null, now: ['lead_id', 'due_date', 'due_time', 'status', 'note'] }]);

  return {
    ownerId,
    today,
    boardDays,
    leads,
    callbacks,
    appointments,
    call_attempts,
    route_days,
    route_stops,
    scripts,
    script_steps,
    visits,
    sales,
    facts: [...facts, ...demoCallFacts(demoRun, leads, ownerId, new Date(`${today}T12:00:00`))],
    call_reviews: demoCallRows(demoRun, ownerId, new Date(`${today}T12:00:00`)),
    texts,
    places,
    doors,
    message_templates: [],
    settings: [],
    profiles: [],
    source_docs: [],
    ai_changes,
  };
}
