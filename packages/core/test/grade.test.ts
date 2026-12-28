import { describe, expect, it } from 'vitest';
import { bookingKind, coachQuestion, gradeBooking, pushbacks } from '../src/grade';
import { DEFAULT_REBUTTALS } from '../src/rebuttals';
import type { TranscriptLine, Who } from '../src/review';

// Made-up people and made-up wording: the shape of a call, not anyone's script.
const talk = (...said: [Who, string][]): TranscriptLine[] => said.map(([who, text], i) => ({ i, t: i * 8, end: i * 8 + 5, who, text }));
const ME = { me: 'Morgan', name: 'Dana Whitfield', sponsor: 'Marcus Lee' };
const kinds = (...said: [Who, string][]) => pushbacks(talk(...said), DEFAULT_REBUTTALS, ME)!.map((p) => p.kind);

const BOOKED = talk(
  ['you', 'Hey Dana, how are you? My name is Morgan, I got your number from Marcus.'],
  ['them', 'I’m good.'],
  ['you', 'He wanted you to have the no-cost benefits too. I’ll be out your way Tuesday, what time do you get off work?'],
  ['them', 'I don’t know if I have time.'],
  ['you', 'I get it, I keep it short. Are you married, any kids?'],
  ['them', 'Married, two kids.'],
  ['you', 'I could stop by Tuesday between 5 and 6, or between 7 and 8. Which works for you?'],
  ['them', 'Seven works.'],
  ['you', 'Great, Tuesday at 7. Will your husband be home too?'],
  ['them', 'Yes, he will.'],
  ['you', 'What’s the address there, and is it a house or an apartment?'],
  ['them', '12 Pecan Street, it’s a house.'],
  ['you', 'Any dogs I should know about? And this is a good number for you?'],
  ['them', 'One beagle. Yes it is.'],
  ['you', 'So Tuesday at 7. I have to tell another family I can’t see them at 7, so is there anything that would stop you?'],
  ['them', 'No, I’ll be here.'],
);

describe('pushback on a recorded call', () => {
  it('follows the same rules as the live lines', () => {
    expect(kinds(['you', 'How are you today?'], ['them', 'I’m good, how are you?'])).toEqual([]);
    expect(kinds(['them', 'My husband and I talk about that sometimes.'])).toEqual([]);
    expect(kinds(['them', 'I don’t know if I have time.'], ['them', 'Just mail it to me.'], ['them', 'Why does my wife have to be there?'], ['them', 'How long does it take?'])).toEqual(['time', 'send', 'whyspouse', 'howlong']);
  });
  it('an answer to “how are you” is not a no, and the same words later are', () => {
    expect(kinds(['you', 'How are you doing?'], ['them', 'I’m good.'])).toEqual([]);
    expect(kinds(['them', 'Hello?'], ['them', 'Yes.'], ['them', 'Okay.'], ['them', 'Uh huh.'], ['you', 'Can I stop by?'], ['them', 'I’m good.'])).toEqual(['no']);
    expect(kinds(['them', 'No, I never filled it out.'])).toEqual([]);
  });
  it('shows what he answered, past an “okay”, and his own line for it', () => {
    const [p] = pushbacks(talk(['them', 'I don’t know if I have time.'], ['you', 'Okay.'], ['you', 'I keep it to a few minutes.']), { ...DEFAULT_REBUTTALS, lines: { time: ['Quick one, {first}. {sponsor} liked it.'] } }, ME)!;
    expect(p).toMatchObject({ label: 'No time', t: 0, reply: { t: 16, text: 'I keep it to a few minutes.' }, line: 'Quick one, Dana. Marcus Lee liked it.' });
    expect(pushbacks(talk(['them', 'I don’t know if I have time.']), DEFAULT_REBUTTALS, ME)![0]!.reply).toBeNull();
  });
  it('hears pushback inside a long turn', () => {
    const long = `${'We went to the lake with the kids and it was a lot of fun for everybody. '.repeat(4)}Honestly I can’t afford anything right now.`;
    const [p] = pushbacks(talk(['them', long]), DEFAULT_REBUTTALS, ME)!;
    expect(p).toMatchObject({ kind: 'money' });
    expect(p!.said).toContain('afford');
    expect(p!.t).toBeGreaterThan(0);
  });
  it('doesn’t guess when the call is one mixed sound', () => {
    expect(pushbacks(talk(['call', 'I don’t have time.']), DEFAULT_REBUTTALS, ME)).toBeNull();
  });
});

describe('the steps of a booking call', () => {
  const day = '2026-12-24';
  const not = (g: ReturnType<typeof gradeBooking>) => g!.rows.filter((r) => r.said !== 'yes').map((r) => r.label);

  it('a call that booked has its steps, with where each was said', () => {
    const g = gradeBooking({ lines: BOOKED, kind: 'referral', day, outcome: 'booked' })!;
    expect(not(g)).toEqual(['Said the time again at the end']);
    expect(g.rows.at(-1)).toMatchObject({ said: 'partly', note: expect.stringMatching(/of 3 times/) });
    expect(g.rows.find((r) => r.label === 'Gave two times to pick from')!.at).toBe(48);
  });
  it('a missing step is not heard', () => {
    const g = gradeBooking({ lines: BOOKED.filter((l) => !/dogs|two|between/.test(l.text) || l.who === 'them'), kind: 'referral', day, outcome: 'booked' });
    expect(not(g)).toEqual(expect.arrayContaining(['Gave two times to pick from', 'Asked about dogs']));
  });
  it('after a no, nothing about the address or the dog', () => {
    const g = gradeBooking({ lines: talk(['you', 'This is Morgan, your insurance agent, about your free policy.'], ['them', 'No thank you, not interested.'], ['you', 'Would 5:30 or 7 be easier?'], ['them', 'No, please don’t.']), kind: 'pos', day, outcome: 'not_interested' })!;
    expect(g.booked).toBe(false);
    expect(g.rows.map((r) => r.label)).toEqual(['Said who you are', 'Said why you’re calling', 'Asked when they’re home', 'Gave two times to pick from']);
    expect(not(g)).toEqual(['Asked when they’re home']);
  });
  it('each kind has its own steps, and someone on their own isn’t asked about a spouse', () => {
    const labels = (kind: 'referral' | 'pos' | 'reschedule' | 'other', lines = BOOKED) => gradeBooking({ lines, kind, day, outcome: 'booked' })!.rows.map((r) => r.label);
    expect(labels('pos')).toContain('Brought up the will');
    expect(labels('reschedule')).toContain('Checked that nobody came by');
    expect(labels('reschedule')).not.toContain('Asked about dogs');
    expect(labels('other')).not.toContain('Said who gave you their number');
    expect(labels('referral')).toContain('Asked if their spouse will be home');
    expect(labels('referral', [...BOOKED, ...talk(['them', 'It’s just me.'])])).not.toContain('Asked if their spouse will be home');
  });
  it('two times, however he puts them, and one window is only one', () => {
    const two = (text: string) => gradeBooking({ lines: talk(['you', text], ['them', 'Oh wow, that is nice.'], ['them', 'Okay, sure.']), kind: 'other', day })!.rows.find((r) => r.label === 'Gave two times to pick from')!.said;
    for (const t of ['Is 5:30 or 7 better?', 'I have five thirty and again at seven, which one?', 'I’m out there at 5:30 and 7:00.', 'I have between 5 and 6 and again between 7 and 8.', 'Between 5 and 6, or between 7 and 8?', 'I’m free at 5:30 and again at 7:00, which is better?']) expect([t, two(t)]).toEqual([t, 'yes']);
    for (const t of ['I can come between 5 and 6.', 'Is five good?', 'We could do Tuesday or Thursday.']) expect([t, two(t)]).toEqual([t, 'no']);
  });
  it('money and headcounts are not times', () => {
    const g = gradeBooking({ lines: talk(['you', 'It covers $3,000 or 1,000 for each of the 2 kids or 3 kids.'], ['them', 'Oh wow, that is nice.'], ['them', 'Okay, sure.']), kind: 'other', day });
    expect(g!.rows.find((r) => r.label === 'Gave two times to pick from')!.said).toBe('no');
  });
  it('says nothing about a call with no conversation', () => {
    expect(gradeBooking({ lines: BOOKED, kind: 'referral', day, outcome: 'voicemail' })).toBeNull();
    expect(gradeBooking({ lines: talk(['you', 'Hi, this is Morgan, call me back.']), kind: 'referral', day })).toBeNull();
    expect(gradeBooking({ lines: [], kind: 'referral', day })).toBeNull();
  });
  it('knows a booking call from the script, then the person', () => {
    expect(bookingKind(['pos'], 'referral')).toBe('pos');
    expect(bookingKind(['referral', 'pos'], 'pos')).toBe('pos');
    expect(bookingKind(null, 'reschedule')).toBe('reschedule');
    expect(bookingKind(null, undefined)).toBe('other');
    expect(bookingKind([], 'referral')).toBeNull(); // the Presentation
  });
});

describe('the question for coach notes', () => {
  const ask = (lines: TranscriptLine[], kind: 'referral' | null = 'referral') =>
    coachQuestion({ name: 'Dana Whitfield', seconds: 128, outcome: 'Booked', kind, lines, grade: kind && gradeBooking({ lines, kind, day: '2026-12-24', outcome: 'booked' }), pushbacks: pushbacks(lines, DEFAULT_REBUTTALS, ME), numbers: null, script: { name: 'Referral', steps: [{ title: 'Intro', line: 'Hi {first}.' }] } });
  it('asks about booking, never about a sale', () => {
    const q = ask(BOOKED);
    expect(q).toContain('to book a visit');
    expect(q).toContain('Don’t mark me down for not presenting a plan');
    expect(q).toContain('No time: "I don’t know if I have time."');
    expect(q).toContain('MY SCRIPT (Referral)');
    expect(ask(BOOKED, null)).not.toContain('to book a visit');
  });
  it('leaves out phone, card and social security numbers, and private pushback', () => {
    const q = ask(talk(['them', 'It’s 251-555-0142, and my social is 123-45-6789.'], ['them', 'My mom passed away last week.'], ['you', 'I’m so sorry.']));
    expect(q).not.toMatch(/555|6789/);
    expect(q).toContain('PUSHBACK AND MY ANSWERS:\n- none found');
  });
});
