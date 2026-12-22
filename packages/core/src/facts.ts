/**
 * "Good to know": personal details to ask about. Three rules:
 *  - never anything about health, money trouble, legal trouble, or an ID or
 *    bank number, whoever is adding it;
 *  - once undone, a fact is never added again, even reworded a little;
 *  - the same fact is not saved twice.
 * The word list errs on the side of leaving things out: a missed fact costs
 * nothing, a saved health fact does.
 */
import { type ChangeSet, type Ctx, emptyChanges, RuleError, stamp } from './booking';
import type { Fact, FactKind, FactSource } from './schema';

export type RefusedAs = 'health' | 'money' | 'legal' | 'number';

const BLOCKED: readonly [RefusedAs, RegExp][] = [
  [
    'health',
    /\b(health|medical|medicines?|medications?|meds|prescriptions?|pills?|insulin|inhaler|oxygen|doctors?|surger(y|ies)|surgical|hospitali[sz]ed|(in|to|from) the (hospital|er|icu)|hospice|diagnos\w*|diseases?|illness|ill|sick(ness)?|symptoms?|cancer|chemo\w*|tumou?rs?|diabet\w*|strokes?|heart (attack|condition|trouble|problems?|failure|surgery)|bad heart|cardiac|blood pressure|cholesterol|kidneys?|dialysis|liver|lungs?|copd|asthma|seizures?|epilep\w*|arthritis|dementia|alzheimer\w*|parkinson\w*|depress(ed|ion)|anxiety|bipolar|ptsd|therap(y|ist)|rehab|addict(ed|ion)?|alcoholic|sober|disab(led|ility)|wheelchair|pregnan\w*|miscarriage|smok(es|er|ing)|vap(es|ing)|overweight|obes\w*|broke (his|her|their|a) \w+|injur(y|ies|ed)|transplant|pacemaker|hiv|aids|medicare|medicaid)\b/i,
  ],
  [
    'money',
    /\b(bankrupt\w*|foreclos\w*|evict\w*|repossess\w*|repo'?d|debts?|in collections|behind on|can'?t afford|cannot afford|broke|payday loan|late on (the )?(rent|bills|mortgage|payments?)|credit score|bad credit|laid off|lost (his|her|their) job|food stamps|welfare|garnishment|overdrawn)\b/i,
  ],
  [
    'legal',
    /\b(arrest\w*|jail|prison|probation|parole|felon\w*|convict\w*|charged with|lawsuits?|sued|suing|court (date|case|hearing|order)|(in|to) court|custody|divorc\w*|restraining order|dui|dwi|warrant|bail|immigration|undocumented|deport\w*)\b/i,
  ],
  [
    'number',
    // A long run of digits, an SSN, a phone or card number, or the words that come with one.
    /\b\d{7,}\b|\b\d{3}[- .]\d{2}[- .]\d{4}\b|\b\d{3}[- .]\d{4}\b|\b\d{4}([ -]\d{4}){2,}\b|\b(social security|ssn|license number|passport|routing|account number|card number|policy number|pin number|password)\b/i,
  ],
];

const REFUSED_TEXT: Record<RefusedAs, string> = {
  health: 'Health details are never saved.',
  money: 'Money trouble is never saved.',
  legal: 'Legal trouble is never saved.',
  number: 'ID, bank and phone numbers are never saved here.',
};

/** Why this must not be saved, or null if it is fine. */
export function refusedAs(text: string): RefusedAs | null {
  const plain = text.replace(/’/g, "'");
  return BLOCKED.find(([, re]) => re.test(plain))?.[0] ?? null;
}

const FILLER = new Set(
  'a an the is are was were be been has have had his her their he she they him them my our of to in on at for and with who that this named called name just some it its s'.split(
    ' ',
  ),
);

function keyWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/['’]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((w) => w && !FILLER.has(w)),
  );
}

/** "Dog: Pepper, a lab" and "has a lab named Pepper, a dog" are the same; so is one that contains the other. */
export function sameFact(a: string, b: string): boolean {
  const x = keyWords(a);
  const y = keyWords(b);
  const [small, big] = x.size <= y.size ? [x, y] : [y, x];
  if (small.size === 0) return big.size === 0;
  // One shared word ("dog") is too little to call two different facts the same.
  if (small.size === 1 && big.size > 1) return false;
  return [...small].every((w) => big.has(w));
}

export interface FactInput {
  leadId: string;
  kind: FactKind;
  text: string;
  source?: FactSource;
  callReviewCallId?: string | null;
  callAtS?: number | null;
}

export type FactResult =
  | { saved: true; changes: ChangeSet }
  | { saved: false; why: RefusedAs | 'undone' | 'already-saved' | 'empty'; message: string };

/** `existing` must include undone facts: that is how Undo sticks. */
export function addFact(
  input: FactInput,
  existing: readonly Pick<Fact, 'lead_id' | 'text' | 'undone_at'>[],
  ctx: Ctx,
): FactResult {
  const text = input.text.trim().replace(/\s+/g, ' ');
  if (!text) return { saved: false, why: 'empty', message: 'Type something first.' };
  const refused = refusedAs(text);
  if (refused) return { saved: false, why: refused, message: REFUSED_TEXT[refused] };

  const same = existing.filter((f) => f.lead_id === input.leadId && sameFact(f.text, text));
  if (same.some((f) => f.undone_at)) return { saved: false, why: 'undone', message: 'You undid this one before.' };
  if (same.length) return { saved: false, why: 'already-saved', message: 'Already saved.' };

  const changes = emptyChanges();
  changes.insert.facts.push({
    id: ctx.newId(),
    ...stamp(ctx),
    lead_id: input.leadId,
    kind: input.kind,
    text,
    source: input.source ?? 'typed',
    callreview_call_id: input.callReviewCallId ?? null,
    call_at_s: input.callAtS ?? null,
    undone_at: null,
  });
  return { saved: true, changes };
}

export function undoFact(fact: Pick<Fact, 'id' | 'undone_at'>, ctx: Ctx): ChangeSet {
  if (fact.undone_at) throw new RuleError('Already undone.');
  const iso = ctx.now.toISOString();
  const changes = emptyChanges();
  changes.update.facts.push({ id: fact.id, patch: { undone_at: iso, updated_at: iso } });
  return changes;
}

/** What "Ask about" shows for someone: not undone, newest first. */
export function askAbout<T extends Pick<Fact, 'lead_id' | 'created_at' | 'undone_at'>>(facts: readonly T[], leadId: string): T[] {
  return facts.filter((f) => f.lead_id === leadId && !f.undone_at).sort((a, b) => b.created_at.localeCompare(a.created_at));
}
