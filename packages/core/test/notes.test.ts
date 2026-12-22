import { describe, expect, it } from 'vitest';
import { callbackDateFrom, clockFor, matchOnBoard, nextWeekday, parseExact, readNotes } from '../src/notes';

describe('the notes box reads what he types', () => {
  const r = readNotes('husband home after 5, red nissan, brick house, pos, thu 5:30');
  it('finds the time, Possible, the spot-it details and the note', () => {
    expect(r.time).toEqual({ weekday: 4, time: '17:30' });
    expect(r.possible).toBe(true);
    expect(r.spotIt).toBe('red nissan, brick house');
    expect(r.notes).toBe('husband home after 5');
    expect(r.chips.map((c) => `${c.kind}: ${c.text}`)).toEqual([
      'Note: husband home after 5',
      'Spot it: red nissan',
      'Spot it: brick house',
      'Interest: Possible',
      'Time: Thu 5:30 pm',
    ]);
  });
  it('knows a callback from a time', () => {
    const cb = readNotes('cb monday');
    expect(cb.callback).toEqual({ weekday: 1, time: null });
    expect(cb.time).toBeNull();
    expect(cb.chips).toEqual([{ kind: 'Callback', text: 'Mon' }]);
    expect(readNotes('call back tue 6:30').callback).toEqual({ weekday: 2, time: '18:30' });
  });
  it('knows do not call', () => {
    expect(readNotes('DNC, blue mazda').doNotCall).toBe(true);
    expect(readNotes("don't call").chips[0]).toEqual({ kind: 'Do not call', text: 'Do not call' });
  });
  it('an empty box reads as nothing', () => {
    expect(readNotes('')).toMatchObject({ chips: [], time: null, callback: null, notes: null, spotIt: null });
  });
});

describe('which hour he means', () => {
  it('weekday hours 1-11 are pm, 12 is noon', () => {
    expect(clockFor(5, 30, undefined, 4)).toBe('17:30');
    expect(clockFor(12, 0, undefined, 4)).toBe('12:00');
    expect(clockFor(9, 0, undefined, 4)).toBe('21:00');
  });
  it('Saturday 8-11 is morning, 1-3 is afternoon', () => {
    expect(clockFor(9, 0, undefined, 6)).toBe('09:00');
    expect(clockFor(2, 0, undefined, 6)).toBe('14:00');
  });
  it('plain am and pm and 24-hour times are taken as said', () => {
    expect(clockFor(8, 0, 'am', 4)).toBe('08:00');
    expect(clockFor(17, 30, undefined, 4)).toBe('17:30');
    expect(clockFor(25, 0, undefined, 4)).toBeNull();
  });
  it('the confirm box accepts 5:30, 530, 5:30 pm and rejects nonsense', () => {
    expect(parseExact('5:30', '2027-01-14')).toBe('17:30');
    expect(parseExact('530', '2027-01-14')).toBe('17:30');
    expect(parseExact('5:30 pm', '2027-01-14')).toBe('17:30');
    expect(parseExact('', '2027-01-14')).toBeNull();
    expect(parseExact('later', '2027-01-14')).toBe('bad');
    expect(parseExact('10', '2027-01-16')).toBe('10:00');
  });
});

describe('matching the board', () => {
  const days = ['2027-01-12', '2027-01-14']; // Tue, Thu
  it('points at the seat on that day', () => {
    expect(matchOnBoard({ weekday: 4, time: '17:30' }, days)).toEqual({ day: '2027-01-14', slot: '17:00', exact: '17:30' });
    expect(matchOnBoard({ weekday: 2, time: '13:00' }, days)).toEqual({ day: '2027-01-12', slot: '12:00', exact: '13:00' });
  });
  it('says nothing when the day is not on the board', () => {
    expect(matchOnBoard({ weekday: 5, time: '17:30' }, days)).toBeNull();
    expect(matchOnBoard(null, days)).toBeNull();
  });
  it('points a time outside the usual slots at its own hour', () => {
    expect(matchOnBoard({ weekday: 4, time: '21:30' }, days)).toEqual({ day: '2027-01-14', slot: '21:00', exact: '21:30' });
    expect(matchOnBoard({ weekday: 4, time: '09:30' }, days)).toEqual({ day: '2027-01-14', slot: '09:00', exact: '09:30' });
  });
  it('turns "cb monday" into a real day after today', () => {
    expect(callbackDateFrom({ weekday: 1 }, '2027-01-11')).toBe('2027-01-18');
    expect(nextWeekday('2027-01-11', 1)).toBe('2027-01-11');
  });
});
