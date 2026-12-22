import { describe, expect, it } from 'vitest';
import { type Ctx, RuleError } from '../../src/booking';
import { buildSeed } from '../../src/seed';
import { tidyRow } from '../../src/sheet/clean';
import { readPasted, type ReadRow, toReading } from '../../src/sheet/reading';
import { confirmSheet, dayChoices, dayFits, openItems, photosToDelete, planSheet, type ReviewRow, type SheetData } from '../../src/sheet/review';
import { readRow } from './helpers';

const THU = '2027-01-14';
const NOW = new Date(2027, 0, 11, 18, 0);
const makeCtx = (): Ctx => {
  let n = 0;
  return { ownerId: 'me', now: NOW, newId: () => `id-${++n}` };
};
const NONE: SheetData = { leads: [], appointments: [], callbacks: [] };
const review = (rows: ReadRow[], day = THU): ReviewRow[] => rows.map((r, i) => ({ ...tidyRow(r, day), id: `r${i + 1}` }));
const jamal = readRow('5pm-6pm', { name: 'Jamal Price', address: '4415 Oakleigh Dr', phone: '251-555-0119', sponsor: 'Pos' });
const dana = readRow('5pm-6pm', { time: '30', name: 'Dana Whitfield', address: '2207 Hollow Bend Rd', phone: '251-555-0163', notes: 'red Nissan' });
const confirm = (rows: ReviewRow[], data: SheetData = NONE, day = THU) => confirmSheet({ docId: 'doc', reader: 'pc', day, rows }, data, makeCtx());

describe('adding a sheet', () => {
  it('every row becomes a lead with an appointment and a stop', () => {
    const { changes, added } = confirm(review([jamal, dana]));
    expect(added).toBe(2);
    expect(changes.insert.leads.map((l) => [l.name, l.source, l.lead_type, l.spot_it])).toEqual([
      ['Jamal Price', 'sheet', 'pos', null],
      ['Dana Whitfield', 'sheet', 'referral', 'Red Nissan'],
    ]);
    // Double-booked on purpose: two seats in the same slot.
    expect(changes.insert.appointments.map((a) => [a.slot, a.seat, a.exact_time, a.source_doc_id])).toEqual([
      ['17:00', 1, null, 'doc'],
      ['17:00', 2, '17:30', 'doc'],
    ]);
    expect(changes.insert.route_stops).toHaveLength(2);
    expect(changes.update.source_docs[0]!.patch).toMatchObject({ status: 'confirmed', sheet_date: THU, delete_after: '2027-04-11' });
  });
  it('three in a slot fit, a fourth has to move', () => {
    const more = ['Sean Bryant', 'Tina Park', 'Omar Vance'].map((name, i) => readRow('5pm-6pm', { name, address: `${i + 1} Pinecrest Rd`, phone: `251-555-013${i}` }));
    expect(confirm(review([jamal, dana, more[0]!])).added).toBe(3);
    const plan = planSheet(review([jamal, dana, more[0]!, more[1]!]), THU, NONE);
    expect(plan[3]!.problem).toEqual({ field: 'time', text: '5–6 already has three people. Change the time.' });
    expect(() => confirm(review([jamal, dana, more[0]!, more[1]!]))).toThrow(RuleError);
  });
  it('a virtual takes a seat but no stop, and a callback is added too', () => {
    const { changes } = confirm(review([readRow('12pm-3pm', { name: 'CB Monday Gary Nolan', phone: '251-555-0142', notes: 'virtual' })]));
    expect(changes.insert.appointments[0]).toMatchObject({ kind: 'virtual', slot: '12:00' });
    expect(changes.insert.route_stops).toHaveLength(0);
    expect(changes.insert.callbacks[0]).toMatchObject({ due_date: '2027-01-18', status: 'open' });
  });
  it('a row left out is not added', () => {
    const rows = review([jamal, dana]);
    rows[1]!.skip = true;
    expect(confirm(rows).added).toBe(1);
  });
  it('refuses a row with no name or no time', () => {
    expect(() => confirm(review([readRow('5pm-6pm', { phone: '251-555-0119' })]))).toThrow('Add a name');
    expect(() => confirm(review([readRow('', { name: 'Jamal Price' })]))).toThrow('Add a time');
  });
});

describe('duplicates', () => {
  const first = confirm(review([jamal]));
  const blank = { sponsor_lead_id: null, archived_at: null, do_not_contact: 0 };
  const data = {
    leads: first.changes.insert.leads.map((l) => ({ ...blank, ...l })),
    appointments: first.changes.insert.appointments.map((a) => ({ rescheduled_from: null, ...a })),
    callbacks: [],
  } as unknown as SheetData;

  it('flags someone already booked that day, and waits for an answer', () => {
    const plan = planSheet(review([jamal]), THU, data);
    expect(plan[0]!.duplicate).toMatchObject({ level: 'same', lead: { name: 'Jamal Price' }, appointment: { day: THU } });
    expect(openItems(plan)).toEqual({ duplicates: 1, problems: 0 });
    expect(() => confirm(review([jamal]), data)).toThrow('Settle the duplicates first.');
  });
  it('merge adds nothing twice; keep both adds a second person', () => {
    const [row] = review([jamal]);
    const merged = confirm([{ ...row!, choice: 'merge' }], data);
    expect([merged.added, merged.merged, merged.changes.insert.leads.length]).toEqual([0, 1, 0]);
    const both = confirm([{ ...row!, choice: 'both' }], data);
    expect(both.changes.insert.leads).toHaveLength(1);
    expect(both.changes.insert.appointments[0]!.seat).toBe(2);
  });
  it('merging on another day books the same person again', () => {
    const [row] = review([jamal], '2027-01-15');
    const r = confirm([{ ...row!, choice: 'merge' }], data, '2027-01-15');
    expect(r.changes.insert.leads).toHaveLength(0);
    expect(r.changes.insert.appointments[0]).toMatchObject({ lead_id: data.leads[0]!.id, day: '2027-01-15' });
  });
  it('merging fills blanks and never writes over', () => {
    const fuller = readRow('5pm-6pm', { name: 'Jamal Price', address: '99 Other Rd', phone: '251-555-0119', notes: 'brick house' });
    const r = confirm([{ ...review([fuller])[0]!, choice: 'merge' }], data);
    expect(r.changes.update.leads[0]!.patch).toMatchObject({ spot_it: 'Brick house' });
    expect(r.changes.update.leads[0]!.patch.address).toBeUndefined();
  });
  it('catches the same person twice on one sheet', () => {
    const rows = review([jamal, readRow('7pm-8pm', { name: 'Jamal Price', address: '4415 Oakleigh Dr', phone: '251-555-0119' })]);
    expect(planSheet(rows, THU, NONE)[1]!.duplicate).toMatchObject({ rowId: 'r1' });
    rows[1]!.choice = 'merge';
    expect(confirm(rows)).toMatchObject({ added: 1, merged: 1 });
  });
  it('never books someone marked Do not contact', () => {
    const dnc = { ...data, leads: data.leads.map((l) => ({ ...l, do_not_contact: 1 })) };
    expect(planSheet([{ ...review([jamal])[0]!, choice: 'merge' }], THU, dnc)[0]!.problem!.text).toContain('Do not contact');
  });
  it('works against the whole demo data', () => {
    const seed = buildSeed('2027-01-11');
    expect(() => planSheet(review([jamal, dana]), THU, seed as unknown as SheetData)).not.toThrow();
  });
});

describe('the date, the photo and pasted answers', () => {
  it('offers the days around a written date, or the next booking days', () => {
    expect(dayChoices('2027-01-11', THU, 'weekday')).toEqual({ days: ['2027-01-13', THU, '2027-01-15'], guess: THU });
    expect(dayChoices('2027-01-11', null, 'weekday')).toEqual({ days: ['2027-01-12', '2027-01-13', '2027-01-14'], guess: '2027-01-12' });
    expect(dayChoices('2027-01-14', null, 'saturday').guess).toBe('2027-01-16');
    expect(dayChoices('2027-01-11', null, 'saturday')).toEqual({ days: ['2027-01-12', '2027-01-13', '2027-01-16'], guess: '2027-01-16' });
    expect(dayFits('2027-01-16', 'weekday')).toBe(false);
  });
  it('deletes a photo 90 days after he confirms, never before', () => {
    const doc = { status: 'confirmed' as const, storage_path: 'x', delete_after: '2027-04-11' };
    expect(photosToDelete([doc], '2027-04-10')).toEqual([]);
    expect(photosToDelete([doc], '2027-04-11')).toEqual([doc]);
    expect(photosToDelete([{ ...doc, status: 'read' as const }], '2028-01-01')).toEqual([]);
  });
  it('reads an answer pasted from an AI app, fence and all', () => {
    const r = readPasted('Here you go:\n```json\n{"sheetDate":null,"rows":[{"slot":"5pm-6pm","time":"5:30","name":"Dana Whitfield","phone":2515550163,"evil":"x"},{"slot":"6pm-7pm","name":""}]}\n```', NOW.toISOString());
    expect(r.rows).toHaveLength(1);
    expect(r.reader).toBe('assistant');
    expect(r.rows[0]!.cells.phone).toEqual({ text: '2515550163', confidence: 0.6 });
    expect(JSON.stringify(r)).not.toContain('evil');
  });
  it('says what is wrong with a bad paste', () => {
    expect(() => readPasted('sorry', '')).toThrow('No answer found');
    expect(() => readPasted('{"rows":[{"slot":', '')).toThrow();
    expect(() => readPasted('{"rows":[]}', '')).toThrow('no rows');
  });
  it('survives its own round trip', () => {
    const reading = toReading({ sheetDate: THU, rows: [{ slot: '5pm-6pm', name: 'A B', box: [[0, 0], [1, 0], [1, 1], [0, 1]] }] }, { reader: 'pc', readAt: 'x' });
    expect(toReading(JSON.parse(JSON.stringify(reading)), { reader: 'pc', readAt: 'x' })).toEqual(reading);
  });
});
