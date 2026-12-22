/** His shorthand, on made-up people. */
import { describe, expect, it } from 'vitest';
import { callbackDay, meaningOf, parseSlotLabel, parseTimeField, parseWrittenTime, sheetKind, sortCells, tidyAddress, tidyName, tidyPhone, tidyRow } from '../../src/sheet/clean';
import { readRow } from './helpers';

const THU = '2027-01-14';
const SAT = '2027-01-16';

describe('the time box', () => {
  it('reads both printed sheets', () => {
    expect(parseSlotLabel('12pm-3pm')).toEqual({ start: '12:00', saturday: false });
    expect(parseSlotLabel('5pm-6pm')?.start).toBe('17:00');
    expect(parseSlotLabel('8pm - 9pm')?.start).toBe('20:00');
    expect(parseSlotLabel('8am-9am')).toEqual({ start: '08:00', saturday: true });
    expect(parseSlotLabel('11am-12pm')?.start).toBe('11:00');
    expect(parseSlotLabel('12pm-1pm')?.start).toBe('12:00');
    expect(parseSlotLabel('5-6')?.start).toBe('17:00');
    expect(parseSlotLabel('hello')).toBeNull();
  });
  it('tells a Saturday sheet from a weekday one', () => {
    expect(sheetKind(['12pm-3pm', '5pm-6pm'].map((slot) => ({ slot })))).toBe('weekday');
    expect(sheetKind(['8am-9am', '12pm-1pm'].map((slot) => ({ slot })))).toBe('saturday');
    expect(sheetKind([{ slot: '3pm-4pm' }])).toBeNull();
  });
  it('reads a time the ways he writes it', () => {
    for (const t of ['5:30', '530', '5 30', '5:30pm', ':30', '30']) expect(parseWrittenTime(t, '17:00')).toBe('17:30');
    expect(parseWrittenTime('8:15', '08:00')).toBe('08:15');
    expect(parseWrittenTime('8:15', '20:00')).toBe('20:15');
    expect(parseWrittenTime('12', '12:00')).toBe('12:00');
    expect(parseWrittenTime('1:15', '12:00')).toBe('13:15');
    expect(parseWrittenTime('soon', '17:00')).toBeNull();
  });
  it('no time written means the slot, and nothing to check', () => {
    const r = tidyRow(readRow('4pm-5pm', { name: 'Andrea Fuller', address: '908 Magnolia ct', phone: '251-555-0177' }), THU);
    expect(r.fields.time).toBe('4–5 pm');
    expect(r.check).toEqual({});
    expect(meaningOf(r.fields, THU)).toMatchObject({ slot: '16:00', exactTime: null });
  });
  it('half of the label crossed out: the half that is left is the time', () => {
    const r = tidyRow(readRow('6pm-7pm', { time: '7pm', name: 'Sean Bryant', address: '76 Ridgeview cir', phone: '251-555-0185' }), THU);
    expect(r.fields.time).toBe('7:00 pm');
    expect(r.slot).toBe('19:00');
    expect(r.check.time).toContain('6–7 pm');
  });
  it('a time after the last slot keeps the row and asks', () => {
    const r = tidyRow(readRow('8pm-9pm', { time: '9pm', name: 'Will Ames', address: 'Eastside Diner', phone: '251-555-0128' }), THU);
    expect(r.slot).toBe('20:00');
    expect(r.check.time).toContain('9 pm');
  });
  it('reads the box back after he edits it', () => {
    expect(parseTimeField(THU, '5:30', '16:00')).toEqual({ slot: '17:00', exactTime: '17:30' });
    expect(parseTimeField(THU, '4–5 pm')).toEqual({ slot: '16:00', exactTime: null });
    expect(parseTimeField(SAT, '11 am–12 pm')).toEqual({ slot: '11:00', exactTime: null });
    expect(parseTimeField(SAT, '9:15')).toEqual({ slot: '09:00', exactTime: '09:15' });
    // Outside the usual times he has to say am or pm.
    expect(parseTimeField(THU, '10am')).toEqual({ slot: '10:00', exactTime: '10:00' });
    expect(parseTimeField(THU, '9–10 am')).toEqual({ slot: '09:00', exactTime: null });
    expect(parseTimeField(THU, '10')).toEqual({ slot: null, exactTime: null });
  });
  it('reads back a row the app printed for an unusual hour, marked to check', () => {
    const r = tidyRow(readRow('9am-10am', { time: '9:30', name: 'Will Ames', address: 'Eastside Diner', phone: '251-555-0128' }), THU);
    expect(r.slot).toBe('09:00');
    expect(r.check.time).toContain('outside the usual times');
  });
});

describe('names', () => {
  it('makes a couple one household', () => {
    for (const t of ['Polly/Ed Grant', 'Polly / Ed Grant', 'Polly & Ed Grant', 'Polly and Ed Grant', 'polly + ed Grant'])
      expect(tidyName(t)).toEqual({ name: 'Polly & Ed Grant', names: ['Polly', 'Ed Grant'] });
    expect(tidyName('Sandy Anderson').names).toHaveLength(1);
  });
  it('keeps IDK for the part he does not know', () => {
    expect(tidyName('idk Price').name).toBe('IDK Price');
    expect(tidyName('Omar IDK').name).toBe('Omar IDK');
  });
  it('moves "CB Monday" off the name', () => {
    const r = tidyRow(readRow('4pm-5pm', { name: 'CB Monday Tina Park', address: '2290 Hollow Bend rd', phone: '251-555-0109' }), THU);
    expect(r.fields.name).toBe('Tina Park');
    expect(r.fields.notes).toBe('Callback Monday');
    expect(meaningOf(r.fields, THU).callback).toEqual({ weekday: 1 });
  });
});

describe('phones and addresses', () => {
  it('adds 251 and evens out the dashes', () => {
    expect(tidyPhone('555-0142').phone).toBe('251-555-0142');
    expect(tidyPhone('(251) 555 0142')).toEqual({ phone: '251-555-0142' });
  });
  it('uses the rewritten number', () => {
    expect(tidyPhone('251-~~555-0111~~ 555-0142')).toEqual({ phone: '251-555-0142' });
    expect(tidyPhone('251-555-0111 / 251-555-0142')).toMatchObject({ phone: '251-555-0142', why: 'Two numbers are written here.' });
  });
  it('marks short numbers, other area codes and none at all', () => {
    expect(tidyPhone('251-555-014').why).toBe('That has 9 digits, not 10.');
    expect(tidyPhone('850-555-0142').why).toBe('Not a 251 number.');
    expect(tidyPhone('')).toEqual({ phone: '', why: 'None written.' });
  });
  it('tidies roads and leaves a restaurant alone', () => {
    expect(tidyAddress('1180 pinecrest road')).toBe('1180 Pinecrest Rd');
    expect(tidyAddress('76 ridgeview circle n')).toBe('76 Ridgeview Cir N');
    const r = tidyRow(readRow('8pm-9pm', { name: 'Will Ames', address: 'Eastside diner', phone: '251-555-0128' }), THU);
    expect(r.fields.address).toBe('Eastside Diner');
    expect(r.check.address).toBeUndefined();
  });
});

describe('the mixed Sponsor column', () => {
  const s = (sponsor: string, notes = '') => sortCells(sponsor, notes);
  it('"Pos" is Possible, however he writes it', () => {
    for (const t of ['Pos', 'POS', 'P.O.S.', 'pos.', 'p.o.s']) expect(s(t)).toMatchObject({ possible: true, sponsor: [], spot: [], notes: [] });
    expect(s('Postal worker')).toMatchObject({ possible: false });
  });
  it('a relation or a person is the sponsor', () => {
    expect(s('Dad').sponsor).toEqual(['Dad']);
    expect(s('Kim Fuller sis.').sponsor).toEqual(['Kim Fuller, sister']);
    expect(s('Marcus Lee / Pos')).toMatchObject({ sponsor: ['Marcus Lee'], possible: true });
  });
  it('cars and houses are what to look for', () => {
    expect(s('red Nissan P.O.S.')).toMatchObject({ possible: true, spot: ['red Nissan'], sponsor: [], notes: [] });
    expect(s('Pos', 'gray Toyota / brick house').spot).toEqual(['gray Toyota', 'brick house']);
    expect(s('', 'big trailer').spot).toEqual(['big trailer']);
  });
  it('call notes are notes, never a sponsor', () => {
    expect(s("Wasn't seen")).toMatchObject({ sponsor: [], notes: ["Wasn't seen"] });
    expect(s('Pos / truck driver')).toMatchObject({ possible: true, spot: [], notes: ['truck driver'] });
    expect(s('shoot a text')).toMatchObject({ sponsor: [], notes: ['shoot a text'] });
    expect(s('Pos. reschedule').notes).toEqual(['reschedule']);
  });
  it('never keeps anything about health', () => {
    const r = tidyRow(readRow('5pm-6pm', { name: 'Jamal Price', address: '4415 Oakleigh dr', phone: '251-555-0119', notes: 'brick house / has diabetes' }), THU);
    expect(r.fields.notes).toBe('Brick house');
    expect(r.check.notes).toBe('Something about health was left out.');
    expect(meaningOf({ ...r.fields, notes: 'on oxygen' }, THU).notes).toBeNull();
  });
  it('keeps every other word he wrote somewhere', () => {
    const r = s('Pos / Kim Fuller / white Jeep', '2 kids - asked about price');
    expect(r).toMatchObject({ possible: true, sponsor: ['Kim Fuller'], spot: ['white Jeep'], notes: ['2 kids - asked about price'] });
  });
});

describe('a whole row', () => {
  it('matches the approved board', () => {
    const r = tidyRow(readRow('6pm-7pm', { time: '6:15', name: 'Polly/Ed Grant', address: '3120 Laurel ln', sponsor: 'Pos / gray Toyota' }), THU);
    expect(r.fields).toEqual({
      time: '6:15 pm',
      name: 'Polly & Ed Grant',
      address: '3120 Laurel Ln',
      phone: '',
      sponsor: 'Possible',
      notes: 'Gray Toyota · one household, two names',
    });
    expect(r.check).toEqual({ phone: 'None written.' });
  });
  it('marks what the reader was unsure of', () => {
    const r = tidyRow(readRow('5pm-6pm', { name: 'Jamal Price', address: '4415 Oakleigh dr', phone: '251-555-0119' }, { phone: 0.4 }), THU);
    expect(Object.keys(r.check)).toEqual(['phone']);
  });
  it('a virtual needs no address', () => {
    const r = tidyRow(readRow('12pm-3pm', { name: 'Gary Nolan', phone: '251-555-0142', notes: 'virtual' }), THU);
    expect(r.check.address).toBeUndefined();
    expect(meaningOf(r.fields, THU)).toMatchObject({ virtual: true, notes: null });
  });
  it('saves what is on the screen, after an edit too', () => {
    const r = tidyRow(readRow('5pm-6pm', { name: 'Dana Whitfield', address: '2207 Hollow Bend rd', phone: '251-555-0163', sponsor: 'Marcus Lee / Pos', notes: 'red Nissan / 2 kids / CB' }), THU);
    expect(r.check.notes).toBe('Callback, but no day is written.');
    expect(meaningOf({ ...r.fields, notes: 'Red Nissan · 2 kids · callback Tuesday' }, THU, r.slot)).toEqual({
      slot: '17:00',
      exactTime: null,
      name: 'Dana Whitfield',
      names: ['Dana Whitfield'],
      address: '2207 Hollow Bend Rd',
      phone: '251-555-0163',
      possible: true,
      sponsor: 'Marcus Lee',
      virtual: false,
      spotIt: 'Red Nissan',
      notes: '2 kids',
      callback: { weekday: 2 },
      doNotCall: false,
    });
  });
  it('a callback day is the next one after the sheet', () => {
    expect(callbackDay(THU, { weekday: 1 })).toBe('2027-01-18');
    expect(callbackDay(THU, { weekday: 4 })).toBe('2027-01-21');
    expect(callbackDay(THU, { weekday: null })).toBeNull();
  });
});
