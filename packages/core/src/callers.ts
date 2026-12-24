/**
 * Who's calling: the numbers and names the iPhone can show while the phone
 * rings (Apple's Call Directory). It wants each number once, smallest first,
 * country code in front. A label is a name and one short word: never notes,
 * addresses or anything else about them.
 */
import { normalizePhone } from './duplicates';

export type CallerKind = 'client' | 'lead' | 'door' | 'called';

/** One person at one number. Any list can be turned into these: leads, doors, past calls. */
export interface CallerSource {
  phone: string | null | undefined;
  name: string | null | undefined;
  kind: CallerKind;
  doNotCall?: boolean;
  doNotContact?: boolean;
}

export interface CallerEntry {
  /** Country code and number, digits only: 12515550123. */
  number: string;
  label: string;
}

/** Said when there is no name, or the name is being kept back. */
export const NO_NAME = 'Fieldbook contact';

const WORD: Record<CallerKind, string> = { client: 'Client', lead: 'Lead', door: 'Door', called: 'Called before' };
const FIRST: readonly CallerKind[] = ['client', 'lead', 'door', 'called'];
const LONGEST = 40;

/** Digits with the US country code. Null for anything that can't be a US number, so one bad row can't spoil the list. */
export function e164(phone: string | null | undefined): string | null {
  const d = normalizePhone(phone);
  return d && /^[2-9]\d\d[2-9]\d{6}$/.test(d) ? `1${d}` : null;
}

/** The name alone: what he put in parentheses after it is a note. */
function plainName(name: string | null | undefined): string {
  const words = (name ?? '')
    .replace(/\([^)]*\)?/g, ' ')
    .replace(/[\p{C}\s]+/gu, ' ')
    .trim();
  const letters = [...words];
  return letters.length > LONGEST ? `${letters.slice(0, LONGEST - 1).join('').trimEnd()}…` : words;
}

function labelOf(people: readonly CallerSource[]): string {
  const best = FIRST.find((k) => people.some((p) => p.kind === k))!;
  const names = new Map<string, string>();
  for (const kind of FIRST)
    for (const p of people) {
      const name = p.kind === kind ? plainName(p.name) : '';
      if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
    }
  const [first, second] = [...names.values()];
  const who = !first ? NO_NAME : !second ? first : names.size === 2 ? `${first} or ${second}` : `${first} + ${names.size - 1} others`;
  const word = people.some((p) => p.doNotContact) ? 'Do not contact' : people.some((p) => p.doNotCall) ? 'Do not call' : WORD[best];
  return `${who}, ${word}`;
}

/** Each number once, in the order iPhone insists on. `names: false` says only that it is someone in Fieldbook. */
export function callerList(people: Iterable<CallerSource>, { names }: { names: boolean }): CallerEntry[] {
  const at = new Map<string, CallerSource[]>();
  for (const p of people) {
    const number = e164(p.phone);
    if (!number) continue;
    const there = at.get(number);
    if (there) there.push(p);
    else at.set(number, [p]);
  }
  // All the same length, so text order is number order.
  return [...at.keys()].sort().map((number) => ({ number, label: names ? labelOf(at.get(number)!) : NO_NAME }));
}

/** The file the iPhone reads, one line at a time: a stamp to know it by, then number, tab, label. */
export function callerFile(entries: readonly CallerEntry[]): { stamp: string; text: string } {
  const lines = entries.map((e) => `${e.number}\t${e.label}\n`).join('');
  const stamp = `${entries.length}-${hash(lines)}`;
  return { stamp, text: `v1\t${stamp}\n${lines}` };
}

/** Tells two lists apart (cyrb53). Not a secret. */
function hash(s: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
