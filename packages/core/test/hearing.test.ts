import { expect, it } from 'vitest';
import { hearingHints } from '../src/hearing';

it('gives the names likely to be said, and nothing that is not one', () => {
  const lead = { id: 'a', name: 'Dana Whitfield', address: '4210 Magnolia Ridge Ct, Mobile', sponsor_text: 'Marcus Lee', sponsor_lead_id: 'b' };
  const facts = [
    { lead_id: 'a', text: 'Beagle named Scout', undone_at: null },
    { lead_id: 'a', text: 'Daughter Lily plays softball', undone_at: null },
    { lead_id: 'a', text: 'Works at Austal', undone_at: '2026-12-01' },
    { lead_id: 'b', text: 'Son Theo', undone_at: null },
  ];
  expect(hearingHints(lead, [{ id: 'b', name: 'Marcus Lee' }], facts, 'Morgan Ellis')).toEqual(['Dana Whitfield', 'Marcus Lee', 'Magnolia Ridge Ct', 'Scout', 'Lily', 'Morgan Ellis']);
  expect(hearingHints({ id: 'c', name: 'Jo', address: null, sponsor_text: null, sponsor_lead_id: null }, [], [])).toEqual(['Jo']);
});
