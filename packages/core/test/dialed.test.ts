import { describe, expect, it } from 'vitest';
import { BLANK_LINE } from '../src/call-line';
import { joinFor, whoIsDialed } from '../src/dialed';
import type { Lead } from '../src/schema';

const lead = (id: string, name: string, phone: string, more: Partial<Lead> = {}) =>
  ({ id, name, phone, address: '4210 Magnolia Ct', sponsor_text: 'Marcus Lee', sponsor_lead_id: null, lead_type: 'pos', archived_at: null, do_not_call: 0, do_not_contact: 0, created_at: '2026-12-01T00:00:00.000Z', last_met_at: null, ...more }) as Lead;
const data = (leads: Lead[] = [], call_attempts: unknown[] = []) => ({ leads, call_attempts: call_attempts as never[], doors: [] });
const NEW = { ...BLANK_LINE, phone: '251-555-0160', name: 'Pat Quill', sponsor: 'Gina Boyd', address: '12 Pecan St' };

describe('who a tapped number is', () => {
  it('knows someone he has saved', () => {
    expect(whoIsDialed('2515550110', BLANK_LINE, data([lead('a', 'Dana Whitfield', '(251) 555-0110')]))).toMatchObject({ id: 'a', name: 'Dana Whitfield', lead_type: 'pos' });
  });
  it('takes someone new from the line, before they are saved', () => {
    expect(whoIsDialed('2515550160', { ...NEW, scriptId: 's2' }, data())).toMatchObject({ id: null, name: 'Pat Quill', phone: '2515550160', address: '12 Pecan St', sponsor_text: 'Gina Boyd', lead_type: 'referral', scriptId: 's2' });
  });
  it('works with only a number, and never takes the name of whoever else is on the line', () => {
    expect(whoIsDialed('2515550199', NEW, data())).toMatchObject({ id: null, name: '', address: null, sponsor_text: null, scriptId: null });
  });
  it('gives nobody who is not to be called or contacted, saved or taken off the list', () => {
    for (const mark of [{ do_not_call: 1 }, { do_not_contact: 1 }, { do_not_call: 1, archived_at: '2026-12-02T00:00:00.000Z' }])
      expect(whoIsDialed('2515550110', BLANK_LINE, data([lead('a', 'Dana Whitfield', '251-555-0110', mark)]))).toBeNull();
    // The one on the line is the one he is calling, whoever else shares the number.
    const two = data([lead('a', 'Dana Whitfield', '251-555-0110', { do_not_call: 1 }), lead('b', 'Rob Whitfield', '251-555-0110')]);
    expect(whoIsDialed('2515550110', { ...BLANK_LINE, phone: '251-555-0110', leadId: 'a' }, two)).toBeNull();
    expect(whoIsDialed('2515550110', BLANK_LINE, two)?.id).toBe('b');
  });
  it('lets go of the old person once he says the number is someone else’s now', () => {
    const line = { ...NEW, phone: '251-555-0110', fresh: '2515550110' };
    expect(whoIsDialed('2515550110', line, data([lead('a', 'Dana Whitfield', '251-555-0110')]))).toMatchObject({ id: null, name: 'Pat Quill' });
  });
});

describe('putting a recording on the call he logged', () => {
  const started = '2026-12-24T16:08:00';
  const at = (min: number) => new Date(new Date(started).getTime() + min * 60_000).toISOString();
  const NOW = new Date(started).getTime() + 20 * 60_000;
  const rec = (link: object | null, more = {}) => ({ started, seconds: 400, status: 'ready', link: link as never, ...more });
  const log = (id: string, more = {}) => ({ id, lead_id: null, phone: '2515550160', name: 'Pat Quill', at: at(7), outcome: 'booked', script_id: null, callreview_call_id: null, hidden_at: null, ...more }) as never;
  const pat = [{ id: 'p', name: 'Pat Quill' }];

  it('finds the person’s own call near the recording, and no one else’s', () => {
    const logs = [log('old', { lead_id: 'p', at: at(-900) }), log('mine', { lead_id: 'p' }), log('other', { lead_id: 'q' })];
    expect(joinFor(rec({ lead_id: 'p' }), logs, pat, NOW)).toMatchObject({ attempt: { id: 'mine' }, lead: { id: 'p' }, fresh: true });
    expect(joinFor(rec({ lead_id: 'p' }), [log('x', { lead_id: 'p', callreview_call_id: 'taken' })], pat, NOW)).toBeNull();
    expect(joinFor(rec({ lead_id: 'p' }, { status: 'recording' }), logs, pat, NOW)).toBeNull();
    expect(joinFor(rec(null), logs, pat, NOW)).toBeNull();
    expect(joinFor(rec({ lead_id: 'p' }), logs, pat, NOW + 7 * 3_600_000)).toBeNull();
  });
  it('someone new: the booking made on that call puts them on the recording', () => {
    expect(joinFor(rec({ phone: '2515550160' }), [log('a', { lead_id: 'p' })], pat, NOW)).toMatchObject({ attempt: { id: 'a' }, lead: { id: 'p' } });
  });
  it('someone who said no is joined to the call, and to the person if they book weeks later', () => {
    expect(joinFor(rec({ phone: '2515550160' }), [log('a', { outcome: 'not_interested' })], [], NOW)).toMatchObject({ attempt: { id: 'a' }, lead: null, fresh: true });
    const link = { phone: '2515550160', attempt_id: 'a' };
    expect(joinFor(rec(link), [log('a', { callreview_call_id: 'c' })], [], NOW)).toBeNull();
    expect(joinFor(rec(link), [log('a', { callreview_call_id: 'c', lead_id: 'p' })], pat, NOW + 30 * 86_400_000)).toMatchObject({ lead: { id: 'p' }, fresh: false });
  });
  it('a booking he took back and made again moves the recording to the new one', () => {
    const link = { lead_id: 'gone', phone: '2515550160', attempt_id: 'gone' };
    expect(joinFor(rec(link), [], pat, NOW)).toBeNull();
    expect(joinFor(rec(link), [log('b', { lead_id: 'p' })], pat, NOW)).toMatchObject({ attempt: { id: 'b' }, lead: { id: 'p' }, fresh: true });
  });
  it('waits when the person has not loaded yet', () => {
    expect(joinFor(rec({ lead_id: 'p', phone: '2515550160' }), [log('a', { lead_id: 'p' })], [], NOW)).toBeNull();
  });
});
