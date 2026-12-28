/**
 * Made-up recorded calls, so every Review screen can be looked at (and tested) before a real call exists. Fictional
 * people, 251-555-01xx numbers, no real call content. The same shapes the Call Review server sends (review.ts).
 */
import { type Coaching, coachingNotes } from './coaching';
import { addDays, type ISODate } from './dates';
import {
  type CallAnalysis,
  type CallDetail,
  type CallNumbers,
  type CallSummary,
  toCallReviewRow,
  type TranscriptLine,
  type Waveform,
  type Who,
} from './review';
import type { CallReview, Fact, Lead } from './schema';

export interface DemoCall {
  summary: CallSummary;
  detail: CallDetail;
  wave: Waveform;
}

const day = (today: ISODate, back: number, time: string) => `${addDays(today, -back)}T${time}`;
const id = (today: ISODate, back: number, time: string) => `${addDays(today, -back)}_${time.replace(/:/g, '')}`;

const line = (i: number, t: number, who: Who, text: string, over: Partial<TranscriptLine> = {}): TranscriptLine => ({ i, t, end: t + Math.max(2, Math.round(text.length / 14)), who, text, ...over });

const DANA: TranscriptLine[] = [
  line(0, 4, 'you', 'Hi Dana, this is Morgan. Marcus asked me to give you a call.'),
  line(1, 9, 'them', 'Oh right, he said you might.'),
  line(2, 31, 'you', 'He said you two talked about coverage for the kids. Did he tell you what I do?'),
  line(3, 40, 'them', 'A little. We already have something through my husband’s job though.', { unsure: [[47, 60]] }),
  line(4, 46, 'you', 'That’s great, a lot of families do. The visit just makes sure it’s still there if he ever changes jobs. It takes about thirty minutes.'),
  line(5, 132, 'them', 'Sorry, that’s Scout, our beagle. He barks at everything.'),
  line(6, 150, 'them', 'Lily has softball Tuesdays and Thursdays, first game is in March.'),
  line(7, 221, 'you', 'Would 5:30 or 7:00 on Thursday work better for you and your husband?', { edited: true, was: 'Would five thirty or seven on Thursday work better for you and your husband?' }),
  line(8, 227, 'them', 'Five thirty. He’s home by five.'),
  line(9, 245, 'them', 'Sounds good. The red Nissan will be in the drive.', { unsure: [[17, 27]] }),
];

const DANA_NUMBERS: CallNumbers = {
  duration_seconds: 408,
  you_talk_share_pct: 46,
  you: { talk_seconds: 188, words: 473, words_per_minute: 151 },
  them: { talk_seconds: 220, words: 410, words_per_minute: 112 },
  your_questions: 7,
  filler_total: 4,
  your_filler_words: { just: 3, actually: 1 },
  you_cut_in_on_them: 1,
  they_cut_in_on_you: 0,
  your_longest_turn_seconds: 48,
  avg_pause_before_you_reply_seconds: 1.2,
  insights: { good: ['You gave two times instead of asking “when works?”'], tips: ['When she said they have coverage through work, you moved on fast.'] },
};

const DANA_ANALYSIS: CallAnalysis = {
  flow: [
    { name: 'Introduction', required: true, hit: { t: 4 } },
    { name: 'Discovery questions', required: true, hit: { t: 31 } },
    { name: 'Next step set', required: true, hit: { t: 221 } },
  ],
  close_attempts: [{ t: 221, text: 'Would 5:30 or 7:00 on Thursday work better for you and your husband?' }],
  objections: [
    {
      type: 'Already covered',
      t: 40,
      text: 'We already have something through my husband’s job though.',
      reply: { t: 46, text: 'That’s great, a lot of families do. The visit just makes sure it’s still there if he ever changes jobs.' },
      script: ['Good. What happens to it if he changes jobs?'],
    },
  ],
  risky: [],
  sensitive: [],
  money: [],
  script: null,
};

const DANA_REVIEW = `**Call in one line.** Dana, referred by her brother, booked for Thursday 5:30 with her husband.

**Went well.** You named Marcus in the first ten seconds, and gave two times instead of asking “when works?”

**Work on next.** When she said they have coverage through work, you moved on fast. Try: “Good. What happens to it if he changes jobs?”

**Practice before the next call.** Confirm the address out loud before you hang up.`;

/** What his Claude would send for the made-up calls. */
const COACHED = (today: ISODate): Record<string, Coaching> => ({
  Dana: {
    at: `${today}T21:02:00.000`,
    recap: 'Dana, Marcus’s sister, set Thursday at 5:30 with her husband there. They have coverage through his job and want it to still be there if he changes jobs.',
    outcome: 'booked',
    fix: { skill: 'lock_in', what: 'You never said the address out loud or asked what would stop them, so a small thing could cancel this visit.', say: 'You’re at 2207 Hollow Bend, right? Is there anything that would keep you two from being there Thursday?' },
    best: { t: 221, end: 234, quote: 'Would 5:30 or 7:00 on Thursday work better for you and your husband?', why: 'Two times and both of them in one question. She just picked.', weight: 3 },
    worst: { t: 40, end: 58, quote: 'We already have something through my husband’s job though.', why: 'You gave a good answer but didn’t ask for the time right after it.', say: 'A lot of families do. This makes sure it’s still there if he changes jobs. Would Thursday at 5:30 or 7 be better?', weight: 2 },
    steps: [
      { id: 'who', said: 'yes', at: 4 },
      { id: 'sponsor', said: 'yes', at: 4 },
      { id: 'why', said: 'yes', at: 46 },
      { id: 'home', said: 'no', at: null },
      { id: 'family', said: 'partly', at: 31 },
      { id: 'two_times', said: 'yes', at: 221 },
      { id: 'spouse_home', said: 'yes', at: 221 },
      { id: 'contact', said: 'no', at: null },
      { id: 'address', said: 'no', at: null },
      { id: 'look_for', said: 'yes', at: 245 },
      { id: 'dogs', said: 'yes', at: 132 },
      { id: 'nothing_stops', said: 'no', at: null },
      { id: 'time_again', said: 'no', at: null },
    ],
    sheet: { car: 'red Nissan', dogs: 'beagle named Scout', spouse: 'home by five' },
    pushbacks: [
      {
        kind: 'covered',
        t: 40,
        said: 'We already have something through my husband’s job though.',
        reply: { t: 46, text: 'That’s great, a lot of families do. The visit just makes sure it’s still there if he ever changes jobs. It takes about thirty minutes.' },
        won: true,
        line: 'That’s great, a lot of families do. The visit just makes sure it’s still there if the job ever changes. Would {day} at {time1} or {time2} be better?',
      },
    ],
    promises: ['You said it takes about thirty minutes'],
  },
  Andrea: {
    at: `${today}T21:01:00.000`,
    recap: 'Andrea, Kim’s sister, wants you to come to the house on Thursday.',
    outcome: 'booked',
    fix: { skill: 'two_times', what: 'You let her pick the day before you offered two times.', say: 'Would Thursday at 5:30 or 7 be better?' },
    best: { t: 3, end: 12, quote: 'Hi Andrea, Kim said you might want to hear from me.', why: 'Kim’s name in the first sentence got a yes.', weight: 2 },
    steps: [],
    pushbacks: [],
  },
  Luis: {
    at: `${today}T21:00:00.000`,
    recap: 'Luis said they’re all set and the call ended there.',
    outcome: 'no',
    fix: { skill: 'pushback', what: 'You took the first no.', say: 'I hear that a lot. It costs nothing to sit down. Would Thursday at 5:30 or 7 be easier?' },
    worst: { t: 3, end: 10, quote: 'No thanks, we’re all set.', why: 'There was no answer to it, so the call was over.', say: 'I hear that a lot. It costs nothing to sit down. Would Thursday at 5:30 or 7 be easier?', weight: 3 },
    steps: [],
    pushbacks: [{ kind: 'covered', t: 3, said: 'No thanks, we’re all set.', reply: null, won: false }],
  },
});
const coach = (c: DemoCall, coaching: Coaching): DemoCall => {
  Object.assign(c.summary, { coached_at: coaching.at, has_review: true });
  c.detail.coaching = coaching;
  c.detail.review ||= coachingNotes(coaching);
  return c;
};

function bars(seed: number, n: number, until: number): number[] {
  let x = seed;
  return Array.from({ length: n }, (_, i) => {
    x = (x * 9301 + 49297) % 233280;
    const r = x / 233280;
    return i > until ? 0 : Math.sin(i / 6 + seed) > -0.1 ? 30 + Math.round(r * 70) : 4 + Math.round(r * 10);
  });
}
const wave = (seconds: number, a: number, b: number, n = 160): Waveform => ({ seconds, you: bars(a, n, n), them: bars(b, n, n - 6), source: 'audio' });

function summary(today: ISODate, back: number, time: string, seconds: number, over: Partial<CallSummary> & { who?: string; leadId?: string; outcome?: string }): CallSummary {
  const { who, leadId, outcome: fbOutcome, ...rest } = over;
  return {
    id: id(today, back, time),
    started: day(today, back, time),
    seconds,
    title: '',
    contact: who ?? '',
    ctype: '',
    outcome: '',
    imported: false,
    audio: true,
    status: 'ready',
    recovered: false,
    needs_finishing: false,
    gaps: 0,
    talk_share: 46,
    words: 800,
    has_review: false,
    demo: false,
    highlights: 0,
    keep: false,
    audio_deleted: false,
    link: who ? { lead_id: leadId, lead_name: who, outcome: fbOutcome, script_name: 'Referral' } : null,
    transcribed: true,
    ...rest,
  };
}

function plain(today: ISODate, back: number, time: string, seconds: number, over: Parameters<typeof summary>[4], lines: TranscriptLine[]): DemoCall {
  const s = summary(today, back, time, seconds, over);
  return {
    summary: s,
    detail: { summary: s, meta: {}, turns: lines, edited: false, numbers: { ...DANA_NUMBERS, duration_seconds: seconds }, analysis: { ...DANA_ANALYSIS, objections: [] }, review: '', highlights: [], link: s.link, notices: [], job_error: null },
    wave: wave(seconds, back + 3, back + 11),
  };
}

/** A very long call: hundreds of lines, so the list, the transcript and the waveform have to cope. */
function longLines(): TranscriptLine[] {
  const talk = ['Tell me a little about the family.', 'We have two kids and a dog.', 'And what would you want to happen if something came up?', 'We’d want the house taken care of.', 'That makes sense. Let me show you how that works.'];
  return Array.from({ length: 520 }, (_, i) => line(i, 12 + i * 8, i % 2 ? 'them' : 'you', `${talk[i % talk.length]} (part ${Math.floor(i / 5) + 1})`));
}

/** The calls, newest first. `leads` is who exists, so a call can name a real row. */
export function demoCalls(today: ISODate, leads: readonly Pick<Lead, 'id' | 'name'>[]): DemoCall[] {
  const lead = (name: string) => leads.find((l) => l.name === name)?.id;
  const dana = summary(today, 0, '16:08:00', 408, { who: 'Dana Whitfield', leadId: lead('Dana Whitfield'), outcome: 'booked', has_review: true, highlights: 2, words: 883 });
  const out: DemoCall[] = [
    {
      summary: dana,
      detail: {
        summary: dana,
        meta: {},
        turns: DANA,
        edited: true,
        numbers: DANA_NUMBERS,
        analysis: DANA_ANALYSIS,
        review: DANA_REVIEW,
        highlights: [
          { id: 'h1', t: 221, text: 'Asked for the time', note: '', kind: 'good' },
          { id: 'h2', t: 40, text: '“We already have something”', note: '', kind: 'learn' },
        ],
        link: dana.link,
        notices: [],
        job_error: null,
      },
      wave: wave(408, 3, 11),
    },
    plain(today, 0, '15:52:00', 130, { who: 'Terrence Boyd', leadId: lead('Terrence Boyd'), outcome: 'callback', talk_share: 58 }, [
      line(0, 3, 'you', 'Hi Terrence, it’s Morgan. Your mom Gina gave me your number.'),
      line(1, 8, 'them', 'Yeah, can you call me Wednesday? I’m at work.'),
      line(2, 14, 'you', 'Sure. Wednesday around noon?'),
      line(3, 18, 'them', 'Noon works.'),
    ]),
    plain(today, 0, '15:31:00', 44, { who: 'Keisha Monroe', leadId: lead('Keisha Monroe'), outcome: 'voicemail', talk_share: 100 }, [line(0, 2, 'you', 'Hi Keisha, this is Morgan. I’ll try you again tomorrow.')]),
    plain(today, 0, '14:10:00', 96, { talk_share: null, status: 'ready' }, [
      line(0, 3, 'you', 'Hello, is this the Hartley house?'),
      line(1, 7, 'them', 'No, you have the wrong one.'),
    ]),
    plain(today, 1, '17:12:00', 570, { who: 'Gary Nolan', leadId: lead('Gary Nolan'), outcome: 'booked', has_review: false }, [
      line(0, 3, 'you', 'Gary, thanks for hopping on a video call.'),
      line(1, 8, 'them', 'Sure thing, I have about twenty minutes.'),
    ]),
    plain(today, 1, '16:40:00', 65, { who: 'Luis Ortega', leadId: lead('Luis Ortega'), outcome: 'not_interested' }, [line(0, 3, 'them', 'No thanks, we’re all set.')]),
    plain(today, 1, '16:02:00', 435, { who: 'Andrea Fuller', leadId: lead('Andrea Fuller'), outcome: 'booked', gaps: 1 }, [
      line(0, 3, 'you', 'Hi Andrea, Kim said you might want to hear from me.'),
      line(1, 9, 'them', 'Yes, Thursday works if you can come to the house.'),
    ]),
    plain(today, 2, '10:15:00', 4360, { who: 'Calvin Tran', leadId: lead('Calvin Tran'), outcome: 'booked', talk_share: 41, words: 11800 }, longLines()),
  ];
  const coached = COACHED(today);
  for (const c of out) {
    const has = coached[(c.summary.link?.lead_name ?? '').split(' ')[0]!];
    if (has) coach(c, has);
  }
  const wait = summary(today, 0, '16:20:00', 212, { who: 'Marissa Tate', leadId: lead('Marissa Tate'), status: 'transcribing', transcribed: false, talk_share: null, words: null });
  out.splice(1, 0, {
    summary: wait,
    detail: { summary: wait, meta: {}, turns: [], edited: false, numbers: null, analysis: null, review: '', highlights: [], link: wait.link, notices: [], job_error: null },
    wave: { seconds: 212, you: bars(5, 160, 160), them: bars(9, 160, 154), source: 'audio' },
  });
  out.sort((a, b) => b.summary.started.localeCompare(a.summary.started));
  return out;
}

/** The synced rows these calls make, as the PC would send them. */
export function demoCallRows(calls: readonly DemoCall[], ownerId: string, now: Date): CallReview[] {
  // Fixed ids, so the made-up data is the same every time it is built.
  return calls.map((c, i) => toCallReviewRow(c.summary, c.summary.transcribed ? c.detail : null, { ownerId, now }, { id: `5eed00cb-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, created_at: now.toISOString() }));
}

/** What his AI found in the Dana call, already saved: so Good to know on her page shows time stamps and Undo. */
export function demoCallFacts(calls: readonly DemoCall[], leads: readonly Pick<Lead, 'id' | 'name'>[], ownerId: string, now: Date): Fact[] {
  const dana = calls.find((c) => c.summary.link?.lead_name === 'Dana Whitfield');
  const id = leads.find((l) => l.name === 'Dana Whitfield')?.id;
  if (!dana || !id) return [];
  const iso = now.toISOString();
  const row = (n: number, kind: Fact['kind'], text: string, at: number): Fact => ({
    id: `5eed00ca-0000-4000-8000-${String(n).padStart(12, '0')}`,
    owner_id: ownerId,
    created_at: iso,
    updated_at: iso,
    lead_id: id,
    kind,
    text,
    source: 'assistant',
    callreview_call_id: dana.summary.id,
    call_at_s: at,
    undone_at: null,
  });
  return [row(1, 'pet', 'Beagle named Scout', 132), row(2, 'family', 'Daughter Lily plays softball', 150), row(3, 'family', 'Husband is home by five', 227)];
}
