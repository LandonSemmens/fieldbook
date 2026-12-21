import { describe, expect, it } from 'vitest';
import { findDuplicates, findDuplicatesInBatch, normalizeAddress, normalizePhone, parseNames } from '../src/duplicates';

describe('normalizing', () => {
  it('phones: any punctuation, a leading 1, or a 7-digit local number', () => {
    expect(normalizePhone('251-555-0163')).toBe('2515550163');
    expect(normalizePhone('(251) 555 0163')).toBe('2515550163');
    expect(normalizePhone('1 251 555 0163')).toBe('2515550163');
    expect(normalizePhone('555-0163')).toBe('2515550163');
    expect(normalizePhone('call me')).toBeNull();
    expect(normalizePhone(null)).toBeNull();
  });

  it('addresses: case, punctuation and street suffixes', () => {
    expect(normalizeAddress('2207 Hollow Bend Road.')).toBe('2207 hollow bend rd');
    expect(normalizeAddress('2207 hollow bend rd')).toBe('2207 hollow bend rd');
    expect(normalizeAddress('12 N. Magnolia Court')).toBe('12 n magnolia ct');
  });

  it('names: households, IDK and nicknames', () => {
    expect(parseNames('Polly & Ed Grant')).toEqual([
      { first: 'polly', last: 'grant' },
      { first: 'edward', last: 'grant' },
    ]);
    expect(parseNames('Ray and Lena Fox')).toEqual([
      { first: 'raymond', last: 'fox' },
      { first: 'lena', last: 'fox' },
    ]);
    expect(parseNames('IDK Price')).toEqual([{ first: null, last: 'price' }]);
    expect(parseNames("Bill O'Neil")).toEqual([{ first: 'william', last: 'oneil' }]);
  });
});

const leads = [
  { id: '1', name: 'Dana Whitfield', phone: '251-555-0163', address: '2207 Hollow Bend Rd' },
  { id: '2', name: 'Polly & Ed Grant', phone: '251-555-0120', address: '509 Laurel Ln' },
  { id: '3', name: 'Jamal Price', phone: '251-555-0124', address: '3307 Oakleigh Dr' },
  { id: '4', name: 'Kevin Shaw', phone: '251-555-0117', address: '604 Brookhaven Way' },
];

describe('findDuplicates', () => {
  it('same phone is the same person, even with a different name', () => {
    const m = findDuplicates({ name: 'D. Whitfield', phone: '(251) 555-0163' }, leads);
    expect(m[0]).toMatchObject({ lead: { id: '1' }, level: 'same' });
    expect(m[0]!.reasons).toContain('phone');
  });

  it('same name and address is the same person', () => {
    const m = findDuplicates({ name: 'dana whitfield', address: '2207 Hollow Bend Road' }, leads);
    expect(m[0]).toMatchObject({ lead: { id: '1' }, level: 'same' });
  });

  it('one half of a household matches the couple', () => {
    const m = findDuplicates({ name: 'Eddie Grant', address: '509 Laurel Lane' }, leads);
    expect(m[0]).toMatchObject({ lead: { id: '2' }, level: 'same' });
  });

  it('a nickname or IDK first name is "maybe"', () => {
    expect(findDuplicates({ name: 'IDK Price' }, leads)[0]).toMatchObject({ lead: { id: '3' }, level: 'maybe' });
    expect(findDuplicates({ name: 'Kevn Shaw' }, leads)[0]).toMatchObject({ lead: { id: '4' }, level: 'maybe' });
  });

  it('same name, nothing else, is "likely"', () => {
    expect(findDuplicates({ name: 'Kevin Shaw', phone: '251-555-0199' }, leads)[0]).toMatchObject({ level: 'likely' });
  });

  it('strangers do not match, and a lead never matches itself', () => {
    expect(findDuplicates({ name: 'Andrea Fuller', phone: '251-555-0101', address: '12 Magnolia Ct' }, leads)).toEqual([]);
    expect(findDuplicates(leads[0]!, leads).map((m) => m.lead.id)).not.toContain('1');
  });

  it('strongest match first', () => {
    const m = findDuplicates({ name: 'Kevin Shaw', phone: '251-555-0163' }, leads);
    expect(m.map((x) => [x.lead.id, x.level])).toEqual([
      ['1', 'same'],
      ['4', 'likely'],
    ]);
  });
});

it('flags the same person written twice on one sheet', () => {
  const rows = [
    { name: 'Tasha Reed', phone: '555-0118', address: '2290 Pine Hill Dr' },
    { name: 'Daniel Ruiz', phone: '251-555-0119', address: '880 Old Mill Rd' },
    { name: 'Tasha Reed', phone: '251-555-0118', address: '' },
  ];
  expect(findDuplicatesInBatch(rows)).toEqual([{ a: 0, b: 2, level: 'same', reasons: ['phone', 'name'] }]);
});
