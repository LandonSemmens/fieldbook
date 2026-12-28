import { describe, expect, it } from 'vitest';
import { callRecap, coachedCalls, dayReview, newLines, patterns, sheetEdit, sheetFill, waitingForCoaching, withLine } from '../src/call-insights';
import { cleanCoaching, coachingNotes, coachingOf, healthIn } from '../src/coaching';
import { demoCallRows, demoCalls } from '../src/demo-calls';
import { gradeBooking } from '../src/grade';
import { DEFAULT_REBUTTALS } from '../src/rebuttals';
import { isJunk, mirrorRow, needsMirror, numbersOf, summaryOfRow } from '../src/review';
import type { CallReview, Lead } from '../src/schema';

const DAY = '2027-01-12';
const now = new Date(`${DAY}T21:30:00`);
const leads = [{ id: 'dana', name: 'Dana Whitfield' }, { id: 'luis', name: 'Luis Ortega' }];
const calls = demoCalls(DAY, leads);
const rows = demoCallRows(calls, 'me', now);
const row = (name: string) => rows.find((r) => r.lead_name === name)!;

describe('what Claude sends', () => {
  const good = { recap: 'Set Thursday.', outcome: 'booked', agreed: { kind: 'visit', day: '2027-01-14', time: '17:30', t: 20, quote: 'Five thirty works' } };
  it('keeps what fits and drops the rest', () => {
    expect(cleanCoaching(null)).toBeNull();
    expect(cleanCoaching({ outcome: 'booked' })).toBeNull();
    expect(cleanCoaching(good, DAY)).toMatchObject({ outcome: 'booked', agreed: { day: '2027-01-14', time: '17:30' }, steps: [], pushbacks: [] });
    // Before the call, far off, or a visit with no time: nothing was agreed.
    for (const agreed of [{ ...good.agreed, day: '2027-01-11' }, { ...good.agreed, day: '2027-09-14' }, { ...good.agreed, time: undefined }, { ...good.agreed, time: '25:00' }]) expect(cleanCoaching({ ...good, agreed }, DAY)!.agreed).toBeUndefined();
    const c = cleanCoaching({ ...good, best: { t: 5, end: 900, quote: 'Call 251-555-0142 any time', why: '', weight: 9 }, pushbacks: [{ kind: 'nonsense', t: 3, said: 'No', reply: null, won: true }, { kind: 'money', t: 4, said: 'Too much', reply: { t: 6, text: 'It is free' }, won: true, line: 'See {spouse} then' }, { said: 'no time' }] })!;
    expect(c.best).toMatchObject({ end: 65, weight: 3, quote: 'Call [number] any time' });
    expect(c.pushbacks).toEqual([{ kind: 'other', t: 3, said: 'No', reply: null, won: false }, { kind: 'money', t: 4, said: 'Too much', reply: { t: 6, text: 'It is free' }, won: true }]);
  });
  it('says which part has something about health', () => {
    const c = cleanCoaching({ recap: 'She had surgery last week.', sheet: { spouse: 'Ray, on dialysis' }, pushbacks: [{ kind: 'time', t: 1, said: 'I have a doctor visit' }] })!;
    expect(healthIn(c)).toEqual(['recap', 'sheet', 'pushbacks[0]']);
    expect(healthIn(cleanCoaching(good)!)).toEqual([]);
  });
  it('reads as notes', () => {
    expect(coachingNotes(coachingOf(row('Luis Ortega'))!)).toContain('**Hardest moment (0:03).** “No thanks, we’re all set.”');
    expect(coachingNotes({ junk: true, recap: '', outcome: 'unclear', steps: [], pushbacks: [] })).toBe('');
  });
});

describe('the synced row', () => {
  const dana = calls.find((c) => c.summary.link?.lead_name === 'Dana Whitfield')!;
  it('carries the coaching, and the numbers stay what they were', () => {
    expect(coachingOf(row('Dana Whitfield'))!.sheet!.car).toBe('red Nissan');
    expect(numbersOf(row('Dana Whitfield'))).toEqual(dana.detail.numbers);
    expect(coachingOf(row('Terrence Boyd'))).toBeNull();
    expect(coachingOf({ numbers: '{"coaching":' } as CallReview)).toBeNull();
  });
  it('is fetched again when the coaching is newer, and keeps it when the words can’t be read', () => {
    const r = row('Dana Whitfield');
    expect(needsMirror(dana.summary, r)).toBe(false);
    const later = { ...dana.summary, coached_at: '2027-01-13T21:00:00.000' };
    expect(needsMirror(later, r)).toBe(true);
    expect(coachingOf(mirrorRow(later, null, r, { ownerId: 'me', now }))!.recap).toBe(dana.detail.coaching!.recap);
  });
});

describe('junk', () => {
  it('is a voicemail, no answer or wrong number, unless he kept it or wrote on it', () => {
    const junk = calls.filter((c) => isJunk(c.summary)).map((c) => c.summary.link?.lead_name);
    expect(junk).toEqual(['Keisha Monroe']);
    const k = calls.find((c) => c.summary.link?.lead_name === 'Keisha Monroe')!.summary;
    expect(isJunk({ ...k, keep: true })).toBe(false);
    expect(isJunk({ ...k, has_review: true })).toBe(false);
    expect(isJunk({ ...k, status: 'transcribing' })).toBe(false);
    expect(isJunk(summaryOfRow(row('Keisha Monroe')))).toBe(true);
    const of = (name: string) => calls.find((c) => c.summary.link?.lead_name === name)!.summary;
    expect(isJunk({ ...of('Terrence Boyd'), junk: true })).toBe(true);
    expect(isJunk({ ...of('Dana Whitfield'), junk: true })).toBe(false); // he marked a moment on it
  });
});

describe('the one page', () => {
  it('has one fix, one best and one worst from the newest coached day', () => {
    expect(coachedCalls(rows)).toHaveLength(3);
    expect(dayReview(rows)).toMatchObject({ day: DAY, calls: 1, booked: 1, fix: { label: 'Locking in the visit', times: 1 }, best: { moment: { t: 221 } }, worst: { moment: { t: 40 } } });
    expect(dayReview([])).toBeNull();
  });
  it('knows which calls are waiting', () => {
    const waiting = waitingForCoaching(rows, now).map((r) => r.lead_name);
    expect(waiting).toContain('Terrence Boyd');
    expect(waiting).not.toContain('Keisha Monroe');
    expect(waiting).not.toContain('Dana Whitfield');
    expect(waitingForCoaching(rows, new Date('2027-03-01T12:00:00'))).toEqual([]);
  });
  it('counts which pushback cost a visit, and what still worked', () => {
    const covered = patterns(rows, DEFAULT_REBUTTALS, now).find((p) => p.kind === 'covered')!;
    expect(covered).toMatchObject({ calls: 2, won: 1, lost: 1 });
    expect(covered.worked[0]!.text).toContain('a lot of families do');
  });
  it('offers a winning answer once, and puts it first', () => {
    const [n, ...more] = newLines(rows, DEFAULT_REBUTTALS, []);
    expect(more).toEqual([]);
    expect(n).toMatchObject({ kind: 'covered', label: 'Has insurance', t: 46 });
    expect(newLines(rows, DEFAULT_REBUTTALS, [n!.key])).toEqual([]);
    const saved = withLine(DEFAULT_REBUTTALS, n!.kind, n!.line);
    expect(saved.lines.covered![0]).toBe(n!.line);
    expect(saved.lines.covered!.length).toBeGreaterThan(1);
    expect(newLines(rows, saved, [])).toEqual([]);
    const full = { ...DEFAULT_REBUTTALS, lines: { covered: ['1', '2', '3', '4', '5', '6'] } };
    expect(newLines(rows, full, [])).toEqual([]); // never pushes one of his own out
  });
});

describe('the sheet from the call', () => {
  const lead = { address: '2207 Hollow Bend Rd', spot_it: 'red Nissan, brick house', notes: null } as Lead;
  it('only offers what is new, and adds to what is there', () => {
    const f = sheetFill(lead, { address: '2207 Hollow Bend Road', car: 'red Nissan', dogs: 'beagle named Scout', spouse: 'Ray, home by five' })!;
    expect(f).toEqual({ address: null, lookFor: 'beagle named Scout', note: 'Spouse: Ray, home by five' });
    expect(sheetEdit(lead, f)).toEqual({ spotIt: 'red Nissan, brick house, beagle named Scout', notes: 'Spouse: Ray, home by five' });
    expect(sheetFill({ ...lead, spot_it: 'red Nissan, beagle named Scout', notes: 'Spouse: Ray, home by five' }, { car: 'red Nissan', dogs: 'beagle named Scout', spouse: 'Ray, home by five' })).toBeNull();
    expect(sheetFill({ ...lead, address: null }, { address: '12 Oak St' })).toMatchObject({ address: '12 Oak St' });
    expect(sheetFill(lead, { spouse: 'Ray, on oxygen' })).toBeNull();
  });
});

describe('before the knock', () => {
  it('has the recap and the pushback', () => {
    expect(callRecap('dana', rows, DEFAULT_REBUTTALS)).toMatchObject({ day: DAY, pushed: 'Pushed back: has insurance.' });
    expect(callRecap('nobody', rows, DEFAULT_REBUTTALS)).toBeNull();
  });
});

describe('grading', () => {
  it('goes by what Claude heard over the word rules', () => {
    const lines = [
      { t: 1, end: 2, who: 'you' as const, text: 'Hey it is me from the insurance company' },
      { t: 5, end: 6, who: 'them' as const, text: 'Oh hey there, how are you doing today' },
      { t: 9, end: 10, who: 'them' as const, text: 'Yeah that would be good for us' },
    ];
    const input = { lines, kind: 'referral' as const, day: DAY };
    const with_ = gradeBooking({ ...input, coaching: { outcome: 'booked', steps: [{ id: 'dogs', said: 'yes', at: 7 }, { id: 'who', said: 'no', at: null }] } })!;
    expect(gradeBooking(input)!.booked).toBe(false);
    expect(with_.booked).toBe(true);
    expect(with_.rows.find((r) => r.label === 'Asked about dogs')).toMatchObject({ said: 'yes', at: 7 });
    expect(with_.rows.find((r) => r.label === 'Said who you are')).toMatchObject({ said: 'no' });
    expect(gradeBooking({ ...input, coaching: { junk: true, outcome: 'unclear', steps: [] } })).toBeNull();
  });
  it('hears the spouse by name and "what are y’all driving"', () => {
    const lines = [
      { t: 1, end: 2, who: 'you' as const, text: 'Is Ray gonna be there too?' },
      { t: 5, end: 6, who: 'them' as const, text: 'Yes he will be here with me' },
      { t: 7, end: 8, who: 'you' as const, text: 'What are y’all driving?' },
      { t: 9, end: 10, who: 'them' as const, text: 'A blue truck' },
    ];
    const g = gradeBooking({ lines, kind: 'referral', day: DAY, outcome: 'booked' })!;
    for (const l of ['Asked if their spouse will be home', 'Asked what to look for']) expect(g.rows.find((r) => r.label === l)).toMatchObject({ said: 'yes' });
  });
});
