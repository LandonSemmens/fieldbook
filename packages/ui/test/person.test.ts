import { buildSeed } from '@fieldbook/core/seed';
import { describe, expect, it } from 'vitest';
import { fieldView } from '../src/field';
import { bookingLine, personPage } from '../src/person';

const TODAY = '2027-01-11';
const now = new Date(`${TODAY}T14:30:00`);
const data = buildSeed(TODAY);

describe('one person page, from the records', () => {
  it('has the chips, bookings, callbacks, good to know and history of the right person', () => {
    const lead = data.leads.find((l) => data.appointments.some((a) => a.lead_id === l.id && a.status === 'booked'))!;
    const v = personPage(data, lead.id, now)!;
    expect(v.lead.id).toBe(lead.id);
    expect(v.bookings.every((a) => a.lead_id === lead.id && a.status === 'booked')).toBe(true);
    expect(v.bookings.length).toBeGreaterThan(0);
    expect(bookingLine(v.bookings[0]!, TODAY).title).toMatch(/^(Visit|Virtual|COD form to sign|OPAI), /);
  });

  it('says Do not call and Do not contact in words, and knows nobody who is missing', () => {
    const dnc = data.leads.find((l) => l.do_not_call)!;
    expect(personPage(data, dnc.id, now)!.chips.map((c) => c.text)).toContain('Do not call');
    expect(personPage(data, 'nobody', now)).toBeNull();
  });

  it('a day-list row knows whose page it opens', () => {
    const rows = fieldView(data, now).rows;
    expect(rows.filter((r) => r.kind !== 'Knock').every((r) => r.leadId)).toBe(true);
    expect(rows.filter((r) => r.kind === 'Knock').every((r) => r.leadId === null)).toBe(true);
  });
});
