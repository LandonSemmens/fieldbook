import { describe, expect, it } from 'vitest';
import { missedText } from '../src/confirm';
import { goingCold } from '../src/going-cold';
import type { Lead, Sale } from '../src/schema';
import { readVisitTalk } from '../src/visit-talk';

const TUE = '2027-01-12';

describe('talking a visit in', () => {
  it('reads the counts, how it ended, the callback and the note', () => {
    expect(readVisitTalk('Closed, two will kits, 1 adp, six paper referrals, $52.50. Call back Thursday at 6. Her son Eli plays ball.', TUE)).toEqual({
      counts: { wk: 2, adp: 1, refs: 6, paper: true, bb: '52.50' },
      outcome: 'closed',
      callback: { day: '2027-01-14', time: '18:00' },
      note: 'Her son Eli plays ball',
      health: false,
    });
  });
  it('knows the three endings, and a no before a yes', () => {
    const end = (t: string) => readVisitTalk(t, TUE).outcome;
    expect(end('nobody was home')).toBe('no_show');
    expect(end('They weren’t there')).toBe('no_show');
    expect(end('They want to think about it')).toBe('thinking');
    expect(end('didn’t close, wants to talk it over')).toBe('thinking');
    expect(end('sold her for 31.20')).toBe('closed');
    expect(end('Nice family')).toBeNull();
    expect(end('')).toBeNull();
  });
  it('works with no punctuation, the way a phone writes speech', () => {
    const r = readVisitTalk('they are thinking about it call them tomorrow at noon she wants to see the will kit first', TUE);
    expect(r).toMatchObject({ outcome: 'thinking', callback: { day: '2027-01-13', time: '12:00' } });
    expect(r.note).toContain('wants to see the will kit first');
  });
  it('does not take a time or an address for a count or a sale', () => {
    const r = readVisitTalk('Come after 5. The house is at 12 Oak.', TUE);
    expect(r.counts).toEqual({});
    expect(r.note).toBe('Come after 5. The house is at 12 Oak');
  });
  it('leaves health out and says so', () => {
    const r = readVisitTalk('Thinking about it. He has diabetes. Dog is friendly.', TUE);
    expect(r).toMatchObject({ health: true, note: 'Dog is friendly' });
  });
});

describe('the text after a no-show', () => {
  it('gives two times', () => {
    expect(missedText({ name: 'Dana Whitfield', me: 'Sam Rowe', today: true, offer: { day: '2027-01-14', times: ['17:30', '19:00'] } })).toBe('Hi Dana, it’s Sam. Sorry I missed you today. Would Thu, Jan 14 at 5:30 pm or 7 pm work better?');
    expect(missedText({ name: '', me: '', today: false, offer: null })).toBe('Hi. Sorry I missed you. What day works better for you?');
  });
});

describe('going cold', () => {
  const lead = (id: string, met: string | null, more: Partial<Lead> = {}) => ({ id, name: id, last_met_at: met && `${met}T18:00:00`, archived_at: null, do_not_contact: 0, ...more }) as Lead;
  it('is people he met with nothing set next, warmest first', () => {
    const leads = [lead('old', '2026-12-20'), lead('warm', '2027-01-08'), lead('today', TUE), lead('ages', '2026-06-01'), lead('never', null), lead('booked', '2027-01-05'), lead('calling', '2027-01-05'), lead('client', '2027-01-05'), lead('said no', '2027-01-05'), lead('hidden', '2027-01-05', { archived_at: 'x' }), lead('leave', '2027-01-05', { do_not_contact: 1 })];
    const cold = goingCold(
      {
        leads,
        appointments: [{ lead_id: 'booked', status: 'booked', day: '2027-01-15' }, { lead_id: 'old', status: 'booked', day: '2026-12-20' }],
        callbacks: [{ lead_id: 'calling', status: 'open' }],
        sales: [{ id: 's', lead_id: 'client', kind: 'new' } as Sale],
        call_attempts: [{ lead_id: 'said no', at: '2027-01-06T12:00:00', outcome: 'not_interested', hidden_at: null }],
      },
      TUE,
    );
    expect(cold.map((c) => c.lead.id)).toEqual(['warm', 'old']);
  });
});
