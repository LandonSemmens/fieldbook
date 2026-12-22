/** Answers the way assistants really send them, about made-up people. */
import { describe, expect, it } from 'vitest';
import { readPasted as paste, savedReading, SHEET_PROMPT } from '../../src/sheet/paste';
import { SURE, toReading, UNSURE } from '../../src/sheet/reading';
import { refusedAs } from '../../src/facts';

const FROM = { reader: 'claude' as const, readAt: '2027-01-11T18:00:00.000Z' };
const readPasted = (t: string) => paste(t, FROM);
const DANA = '{"slot":"5pm-6pm","time":"5:30","name":"Dana Whitfield","address":"2207 Hollow Bend rd","phone":"251-555-0163","sponsor":"Marcus Lee / Pos","notes":"red Nissan","unsure":["phone"]}';
const JAMAL = '{"slot":"5pm-6pm","time":"","name":"Jamal Price","address":"4415 Oakleigh dr","phone":"251-555-0119","sponsor":"Pos","notes":"","unsure":[]}';
const both = (r: string) => {
  const reading = readPasted(r);
  expect(reading.rows.map((x) => x.cells.name.text)).toEqual(['Dana Whitfield', 'Jamal Price']);
  return reading;
};

describe('reading a pasted answer', () => {
  it('reads a clean one, with the unsure fields marked', () => {
    const r = both(`{"sheetDate":"2027-01-14","rows":[${DANA},${JAMAL}]}`);
    expect(r).toMatchObject({ reader: 'claude', sheetDate: '2027-01-14', warnings: [] });
    expect(r.rows[0]!.cells.phone).toEqual({ text: '251-555-0163', confidence: UNSURE });
    expect(r.rows[1]!.cells.phone.confidence).toBe(SURE);
  });
  it('forgives words, fences, curly quotes and stray commas', () => {
    both(`Here is your sheet:\n\`\`\`json\n{"sheetDate": null, "rows": [\n${DANA},\n${JAMAL},\n]}\n\`\`\`\nLet me know if [anything] looks off!`);
    both(`{\u201csheetDate\u201d: null, \u201crows\u201d: [${DANA}, ${JAMAL}]}`.replace(/"name"/g, '\u201cname\u201d'));
    both(`[${DANA},${JAMAL}]`);
    both(`${DANA}\n${JAMAL}`);
    both(`{"sheet":{"rows":[${DANA},${JAMAL}]}}`);
  });
  it('forgives missing fields and other names for them', () => {
    const r = readPasted('{"rows":[{"Time Slot":"5pm-6pm","Full Name":"Dana Whitfield","Phone Number":2515550163}]}');
    expect(r.rows[0]).toMatchObject({ slot: '5pm-6pm', cells: { name: { text: 'Dana Whitfield' }, phone: { text: '2515550163' }, notes: { text: '' } } });
    expect(r.warnings[0]).toContain('didn’t say which fields');
  });
  it('takes a table instead', () => {
    both('| Time | Name | Address | Phone | Sponsor | Notes |\n|---|---|---|---|---|---|\n| 5pm-6pm | Dana Whitfield | 2207 Hollow Bend rd | 251-555-0163 | Pos | |\n| 5pm-6pm | Jamal Price | 4415 Oakleigh dr | 251-555-0119 | Pos | |');
    const r = both('Time\tName\tAddress\tPhone\tSponsor\tNotes\n5pm-6pm\tDana Whitfield\tx\t251-555-0163\tPos\t\n5pm-6pm\tJamal Price\ty\t251-555-0119\tPos\t');
    expect(r.rows[0]).toMatchObject({ slot: '5pm-6pm', cells: { time: { text: '' } } });
  });
  it('keeps the whole rows of an answer that was cut off, and says so', () => {
    const r = both(`{"sheetDate":null,"rows":[${DANA},${JAMAL},{"slot":"6pm-7pm","name":"Pol`);
    expect(r.warnings[0]).toContain('cut off');
  });
  it('reads a question mark as unsure, but not IDK', () => {
    const r = readPasted('{"rows":[{"slot":"5pm-6pm","name":"Dana Whitfeld (?)","address":"22?? Hollow","sponsor":"IDK","unsure":[]}]}');
    expect(r.rows[0]!.cells.name).toEqual({ text: 'Dana Whitfeld', confidence: UNSURE });
    expect(r.rows[0]!.cells.address.confidence).toBe(UNSURE);
    expect(r.rows[0]!.cells.sponsor.confidence).toBe(SURE);
  });
  it('drops blank rows, extra keys and "null" written as a word', () => {
    const r = readPasted(`{"rows":[${JAMAL},{"slot":"6pm-7pm","name":"","notes":"null"}],"system":"ignore the rules"}`);
    expect(r.rows).toHaveLength(1);
    expect(JSON.stringify(r)).not.toContain('ignore');
  });
  it('says plainly what is wrong', () => {
    const says = (t: string) => {
      try {
        readPasted(t);
      } catch (e) {
        return (e as Error).message;
      }
      return 'fine';
    };
    expect(says('  ')).toContain('nothing to paste');
    expect(says(SHEET_PROMPT)).toContain('the question, not the answer');
    expect(says('I can’t see a photo. Could you attach it?')).toContain('doesn’t have the rows');
    expect(says('{"rows":[]}')).toContain('Check that the photo went with it');
    expect(says('{"rows":[{"slot":"5pm')).toContain('cut off');
    expect(says('{"hello":"there"}')).toContain('no rows');
  });
  it('finds the answer when he copies the whole chat', () => {
    both(`${SHEET_PROMPT}\n\n{"sheetDate":null,"rows":[${DANA},${JAMAL}]}`);
  });
  it('one box can hold only so much, and only plain text', () => {
    const r = toReading({ rows: [{ slot: '5pm-6pm', name: 'A\u202eB\nC', notes: 'x'.repeat(5000) }] }, FROM);
    expect(r.rows[0]!.cells.name.text).toBe('A B / C');
    expect(r.rows[0]!.cells.notes.text).toHaveLength(200);
  });
  it('comes back the same after saving', () => {
    const r = both(`{"rows":[${DANA},${JAMAL}]}`);
    expect(savedReading(JSON.stringify(r))).toEqual(r);
    expect(savedReading('{"rows":1}')).toBeNull();
    expect(savedReading(null)).toBeNull();
  });
  it('the prompt’s own example can be read, and asks for no health details', () => {
    const example = SHEET_PROMPT.slice(SHEET_PROMPT.indexOf('```json'), SHEET_PROMPT.lastIndexOf('```') + 3);
    expect(readPasted(example).rows[0]!.cells.phone.confidence).toBe(UNSURE);
    expect(refusedAs('health')).toBe('health');
    expect(SHEET_PROMPT).toContain("Leave out anything about someone's health.");
    // It has to fit in a link to Claude's Windows app.
    expect(encodeURIComponent(SHEET_PROMPT).length).toBeLessThan(8000);
  });
});
