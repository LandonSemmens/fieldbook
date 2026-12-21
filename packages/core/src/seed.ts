/**
 * FICTIONAL demo data for the shells and tests. Every name here is made up and
 * every phone number is 251-555-01xx (reserved for fiction). Street names are
 * generic. Real prospect data never goes in this file or anywhere in git.
 */
import { addDays, endOfWeek, type ISODate, toMinutes, fromMinutes } from './dates';
import type {
  Appointment,
  CallAttempt,
  Callback,
  CallOutcome,
  Lead,
  LeadType,
  RouteDay,
  RouteStop,
  Script,
  ScriptStep,
} from './schema';
import { nextBookingDays, slotsForDay } from './slots';

export const DEMO_OWNER_ID = '00000000-0000-4000-8000-000000000001';

const seedId = (kind: number, n: number) =>
  `5eed${kind.toString(16).padStart(4, '0')}-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

interface PersonSeed {
  name: string;
  address: string;
  sponsor?: string;
  possible?: boolean;
  spot?: string;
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
  { name: 'Gary Nolan', address: 'Virtual', type: 'pos' },
  { name: 'Andrea Fuller', address: '12 Magnolia Ct' },
  { name: 'Jamal Price', address: '3307 Oakleigh Dr', sponsor: 'Dad' },
  { name: 'Polly & Ed Grant', address: '509 Laurel Ln', possible: true },
  { name: 'Sean Bryant', address: '41 Ridgeview Cir' },
  { name: 'Will Ames', address: 'Eastside Diner' },
  { name: 'Marcus Lee', address: '2140 Hollow Bend Rd' },
  { name: 'Gina Boyd', address: '420 Larkspur Ln' },
];

const MOBILE = { lat: 30.6954, lng: -88.0399 };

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
}

const SCRIPTS: { name: string; types: LeadType[]; steps: [string, string][] }[] = [
  {
    name: 'Referral',
    types: ['referral'],
    steps: [
      ['Intro', 'Hi {first}, this is Landon. {sponsor} asked me to give you a call.'],
      ["Why I'm calling", 'They wanted to make sure you heard about the same coverage they looked at.'],
      ['Set the time', 'Is {time1} or {time2} better for you?'],
      ['Confirm', 'Let me read your address back to you.'],
    ],
  },
  {
    name: 'POS',
    types: ['pos'],
    steps: [
      ['Intro', "Hi, this is Landon. I'm the agent checking in on your policy."],
      ['Review', 'I just need about 20 minutes to go over what you have.'],
      ['Set the time', 'Would this week or next work better?'],
      ['Confirm', "I'll see you then. Who else should be there?"],
    ],
  },
  {
    name: 'Callback',
    types: ['callback'],
    steps: [
      ['Intro', "Hi, it's Landon. You asked me to call back today."],
      ['Set the time', 'Do evenings work better for you?'],
      ['Confirm', "Perfect, I'll put you down."],
    ],
  },
  {
    name: 'Reschedule',
    types: ['reschedule'],
    steps: [
      ['Intro', "Hi, it's Landon. I missed you last time, no problem."],
      ['Set the time', "What's a better day this week?"],
      ['Confirm', 'Got it. Same address?'],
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
      source: 'call',
      do_not_contact: 0,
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
    route_days.push({ ...base(routeDayId), day, start_address: null, start_lat: null, start_lng: null, planner: 'rough', planned_at: null });
    for (const [idx, people] of Object.entries(plan)) {
      const slot = slots[Number(idx)];
      if (!slot) continue;
      people.forEach(([leadIdx, offset], seatIdx) => {
        const lead = leads[leadIdx]!;
        const id = seedId(3, ++apptN);
        const exact = offset === null ? null : fromMinutes(toMinutes(slot.start) + offset);
        appointments.push({
          ...base(id),
          lead_id: lead.id,
          day,
          slot: slot.key,
          seat: seatIdx + 1,
          exact_time: exact,
          length_min: 45,
          address: lead.address,
          status: 'booked',
          rescheduled_from: null,
          source_doc_id: null,
          notes: null,
        });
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
    lead_id: leads[(i * 7) % leads.length]!.id,
    at: new Date(`${today}T${fromMinutes(9 * 60 + i * 9)}:00`).toISOString(),
    outcome,
    notes: null,
    script_id: null,
    callreview_call_id: null,
    duration_s: outcome === 'no_answer' ? 0 : 60 + i * 11,
  }));
  // Dana's last try: no answer, three days ago at 6:10 pm.
  call_attempts.push({
    ...base(seedId(6, 99)),
    lead_id: leads[0]!.id,
    at: new Date(`${addDays(today, -3)}T18:10:00`).toISOString(),
    outcome: 'no_answer',
    notes: null,
    script_id: null,
    callreview_call_id: null,
    duration_s: 0,
  });

  const scripts: Script[] = [];
  const script_steps: ScriptStep[] = [];
  SCRIPTS.forEach((s, i) => {
    const id = seedId(7, i + 1);
    scripts.push({ ...base(id), name: s.name, lead_types: s.types.join(','), sort: i + 1 });
    s.steps.forEach(([title, line], j) =>
      script_steps.push({ ...base(seedId(8, (i + 1) * 100 + j)), script_id: id, ord: j + 1, title, line }),
    );
  });

  return { ownerId, today, boardDays, leads, callbacks, appointments, call_attempts, route_days, route_stops, scripts, script_steps };
}
