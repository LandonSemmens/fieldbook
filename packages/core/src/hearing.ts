/**
 * The names likely to be said on a call with this person, so the speech model listens for them: who they are, who sent
 * them, their street, and names among what is good to know. Measured 2026-12-25 on made-up calls: names it got right went
 * from 20 of 28 to 28 of 28 on a clear line, 9 to 16 on a bad one, and wrong names on the list were never made up.
 * They go only to Call Review on the same PC.
 */
import type { Fact, Lead } from './schema';

const STREET = /^\s*(?:#|apt|unit|suite|lot)?\s*[\d-]+[a-z]?\s+/i;
const NOT_NAMES = new Set(['The', 'And', 'His', 'Her', 'Their', 'Has', 'Have', 'Likes', 'Works', 'Pet', 'Dog', 'Cat', 'Daughter', 'Son', 'Wife', 'Husband', 'Mother', 'Father', 'Mom', 'Dad', 'Born', 'New', 'Old']);

export function hearingHints(lead: Pick<Lead, 'id' | 'name' | 'address' | 'sponsor_text' | 'sponsor_lead_id'>, leads: readonly Pick<Lead, 'id' | 'name'>[], facts: readonly Pick<Fact, 'lead_id' | 'text' | 'undone_at'>[], me = ''): string[] {
  const out: string[] = [];
  const add = (text: string | null | undefined) => {
    const v = (text ?? '').replace(/[^\p{L}\p{N}' .&-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (v.length > 1 && !/^\d+$/.test(v) && !out.some((o) => o.toLowerCase() === v.toLowerCase())) out.push(v);
  };
  add(lead.name);
  add(leads.find((l) => l.id === lead.sponsor_lead_id)?.name);
  add(lead.sponsor_text);
  add(lead.address?.split(',')[0]?.replace(STREET, ''));
  for (const f of facts)
    if (f.lead_id === lead.id && !f.undone_at) for (const m of f.text.matchAll(/(?<=\S\s)\p{Lu}[\p{L}'-]+(?:\s\p{Lu}[\p{L}'-]+)*/gu)) if (!NOT_NAMES.has(m[0])) add(m[0]);
  add(me);
  return out.slice(0, 20);
}
