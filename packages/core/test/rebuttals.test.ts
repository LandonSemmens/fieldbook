import { describe, expect, it } from 'vitest';
import { BUTTONS, DEFAULT_REBUTTALS, hear, type HeardLine, kindOf, linesFor, NOTHING_HEARD, PRIVATE_KINDS, REBUTTAL_KINDS, USUAL } from '../src/rebuttals';
import { FINE, PUSHBACK } from './rebuttals/said';
import { FINE2, PUSHBACK2 } from './rebuttals/said2';
import { FINE3, PUSHBACK3 } from './rebuttals/said3';
import { FINE4, PUSHBACK4 } from './rebuttals/said4';

const line = (id: number, text: string, start = id * 10, done = true): HeardLine => ({ id, text, start, end: start + 3, done });
const call = (...said: string[]) => said.reduce((c, t, i) => hear(c, line(i + 1, t)), NOTHING_HEARD);

describe('what kind of pushback it is', () => {
  const all = [...PUSHBACK, ...PUSHBACK2, ...PUSHBACK3, ...PUSHBACK4];
  it('knows the ones it has been taught', () => {
    const wrong = all.filter(([t, k]) => !k.split('|').includes(kindOf(t) ?? '')).map(([t, k]) => `${t} -> ${kindOf(t)}, not ${k}`);
    expect(wrong.length, wrong.join('\n')).toBeLessThanOrEqual(Math.floor(all.length * 0.02));
  });
  it('stays quiet when they answer, agree or make small talk', () => {
    const wrong = [...FINE, ...FINE2, ...FINE3, ...FINE4].filter((t) => kindOf(t)).map((t) => `${t} -> ${kindOf(t)}`);
    expect(wrong, wrong.join('\n')).toEqual([]);
  });
  it('never misses a request to stop, however the rest of it sounds', () => {
    for (const t of ['Sounds good but take me off your list.', 'Yeah that works, no, stop calling me.', 'I’m not interested, don’t call me again.', 'I don’t have time, take my number off your list.']) expect(kindOf(t), t).toBe('stop');
  });
  it('does not take a callback for a request to stop', () => {
    for (const t of ['Don’t call me before noon.', 'Don’t call me tomorrow, call me Friday.']) expect(kindOf(t), t).not.toBe('stop');
  });
  it('counts what comes after the but', () => {
    expect(kindOf('Tuesday works, but I don’t have any money.')).toBe('money');
    expect(kindOf('I’m busy during the day but seven works.')).toBeNull();
  });
  it('listens for what he added himself, with a word misheard in a long one', () => {
    const heard = { covered: ['my buddy at church wrote me up'] };
    expect(kindOf('Well my buddy at church wrote me up.', {})).toBeNull();
    expect(kindOf('Well my buddy at the church wrote me up.', heard)).toBe('covered');
    expect(kindOf('My buddy is at church.', heard)).toBeNull();
  });
  it('is quick, even on a long stretch of talking', () => {
    const long = 'i do not know what my husband and the kids and everybody would have to say about it '.repeat(40);
    const t0 = performance.now();
    kindOf(long);
    expect(performance.now() - t0).toBeLessThan(200);
  });
});

describe('through a call', () => {
  it('shows one card and keeps it when they say something ordinary', () => {
    const c = call('Hey, how are you?', 'I don’t know if I have time.', 'Yeah, she told me.');
    expect(c.now).toMatchObject({ kind: 'time', n: 1, again: 0 });
  });
  it('hears a sentence that comes in two pieces', () => {
    let c = hear(NOTHING_HEARD, { id: 1, text: 'I mean, we just don’t really have', start: 5, end: 7, done: true });
    expect(c.now).toBeNull();
    c = hear(c, { id: 2, text: 'the money for it.', start: 8, end: 9, done: true });
    expect(c.now).toMatchObject({ kind: 'money' });
  });
  it('does not join what they said long before', () => {
    let c = hear(NOTHING_HEARD, { id: 1, text: 'We just don’t have', start: 5, end: 7, done: true });
    c = hear(c, { id: 2, text: 'the money.', start: 20, end: 21, done: true });
    expect(c.now).toBeNull();
  });
  it('counts a sentence once while more of it is heard', () => {
    let c = hear(NOTHING_HEARD, line(1, 'I don’t have time', 5, false));
    c = hear(c, line(1, 'I don’t have time for that this week.', 5));
    expect(c.now!.n).toBe(1);
    expect(c.counts).toEqual({ time: 1 });
  });
  it('changes its mind when the rest of the sentence says something else', () => {
    let c = hear(NOTHING_HEARD, line(1, 'I don’t know', 5, false));
    c = hear(c, line(1, 'I don’t know if we can afford it.', 5));
    expect(c.now).toMatchObject({ kind: 'money', again: 0 });
    expect(c.counts.other).toBe(0);
  });
  it('moves to the next line the second time', () => {
    expect(call('I don’t have time.', 'I told you, I’m busy.').now).toMatchObject({ kind: 'time', again: 1 });
  });
  it('says goodbye after the third clear no', () => {
    const two = call('I’m not interested.', 'No thank you.');
    expect(two.now!.goodbye).toBe(false);
    expect(hear(two, line(3, 'I said I’m not interested.')).now!.goodbye).toBe(true);
  });
  it('offers nothing more once they ask not to be called', () => {
    const c = call('Take me off your list.', 'I don’t have time for this.');
    expect(c.stopped).toBe(true);
    expect(c.now!.kind).toBe('stop');
  });
});

describe('the lines', () => {
  it('has every kind, on a button, with something to say', () => {
    expect([...BUTTONS].sort()).toEqual([...REBUTTAL_KINDS].sort());
    for (const k of REBUTTAL_KINDS) for (const s of [true, false]) expect(linesFor(k, DEFAULT_REBUTTALS, s).length, k).toBeGreaterThan(0);
  });
  it('never names a sponsor when there isn’t one, even in his own lines', () => {
    for (const k of REBUTTAL_KINDS) expect(linesFor(k, DEFAULT_REBUTTALS, false).join(' ')).not.toContain('{sponsor}');
    expect(linesFor('who', { lines: { who: ['{sponsor} sent me.'] } }, false).join(' ')).not.toContain('{sponsor}');
  });
  it('uses his own once he writes them, and ours when he empties them', () => {
    expect(linesFor('time', { lines: { time: ['Mine.'] } }, true)).toEqual(['Mine.']);
    expect(linesFor('time', { lines: { time: [' '] } }, true)).toEqual(USUAL.time.lines);
  });
  it('makes no promises and names no prices', () => {
    for (const k of REBUTTAL_KINDS) expect(USUAL[k].lines.join(' '), k).not.toMatch(/guarantee|approved|\$|\bcheapest\b|\bsave you\b|won’t cost/i);
  });
  it('has no pitch for someone grieving or asking not to be called', () => {
    for (const k of ['hardtime', 'stop'] as const) {
      expect(USUAL[k].lines.join(' ')).not.toMatch(/\{time1\}|benefit|insurance/i);
      expect(PRIVATE_KINDS.has(k)).toBe(true);
    }
  });
});
