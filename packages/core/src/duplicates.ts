/**
 * Duplicate detection for new cards, sheet rows and assistant edits.
 * His sheet has quirks this handles: households ("Polly & Ed Grant"), "IDK"
 * for an unknown name part, 7-digit phones (area code 251 assumed), and
 * addresses with no city or ZIP written in any style ("Rd" / "Road").
 */

export interface PersonLike {
  id?: string;
  name: string;
  phone?: string | null;
  address?: string | null;
}

/** same: almost surely the same person. likely: same household or same person, check. maybe: worth a look. */
export type DuplicateLevel = 'same' | 'likely' | 'maybe';
export type DuplicateReason = 'phone' | 'name' | 'similar-name' | 'address' | 'last-name';

export interface DuplicateMatch<T> {
  lead: T;
  level: DuplicateLevel;
  reasons: DuplicateReason[];
}

const LOCAL_AREA_CODE = '251';

/** Last 10 digits; a 7-digit number gets 251 in front. Null if it is not a phone number. */
export function normalizePhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let d = phone.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  if (d.length === 7) d = LOCAL_AREA_CODE + d;
  return d.length === 10 ? d : null;
}

const NICKNAMES: Record<string, string> = {
  bill: 'william', will: 'william', billy: 'william', liam: 'william',
  bob: 'robert', rob: 'robert', bobby: 'robert',
  mike: 'michael', mikey: 'michael',
  jim: 'james', jimmy: 'james', jamie: 'james',
  tony: 'anthony', chris: 'christopher', kate: 'katherine', katie: 'katherine', kathy: 'katherine',
  liz: 'elizabeth', beth: 'elizabeth', betty: 'elizabeth',
  dan: 'daniel', danny: 'daniel', dave: 'david', joe: 'joseph', joey: 'joseph',
  tom: 'thomas', tommy: 'thomas', steve: 'steven', stephen: 'steven', matt: 'matthew',
  nick: 'nicholas', sam: 'samuel', ben: 'benjamin', jen: 'jennifer', jenny: 'jennifer',
  pam: 'pamela', sue: 'susan', patty: 'patricia', pat: 'patricia', ed: 'edward', eddie: 'edward',
  ray: 'raymond', rick: 'richard', rich: 'richard', dick: 'richard', larry: 'lawrence',
};

const UNKNOWN = new Set(['idk', 'unknown', '?', '??']);

export interface PersonName {
  first: string | null;
  last: string | null;
}

/** "Polly & Ed Grant" -> [{polly, grant}, {edward, grant}]. "IDK Price" -> [{null, price}]. */
export function parseNames(raw: string): PersonName[] {
  const cleaned = raw
    .toLowerCase()
    .replace(/\band\b/g, '&')
    .replace(/[.'’-]/g, '')
    .replace(/[^a-z&?\s]/g, ' ')
    .trim();
  if (!cleaned) return [];
  const parts = cleaned
    .split('&')
    .map((p) => p.split(/\s+/).filter(Boolean))
    .filter((p) => p.length > 0);
  const lastWordOfLast = parts.at(-1)?.at(-1);
  const sharedLast = lastWordOfLast && !UNKNOWN.has(lastWordOfLast) ? lastWordOfLast : null;
  const nick = (w: string | null) => (w ? (NICKNAMES[w] ?? w) : null);
  return parts.map((words, i) => {
    const w = words.map((x) => (UNKNOWN.has(x) ? null : x));
    const isLastPart = i === parts.length - 1;
    if (w.length === 1) {
      // "Polly" in "Polly & Ed Grant" borrows the shared last name.
      return isLastPart ? { first: null, last: w[0] ?? null } : { first: nick(w[0] ?? null), last: sharedLast };
    }
    return { first: nick(w[0] ?? null), last: w.at(-1) ?? null };
  });
}

const SUFFIXES: Record<string, string> = {
  road: 'rd', street: 'st', drive: 'dr', avenue: 'ave', av: 'ave', lane: 'ln', court: 'ct',
  circle: 'cir', boulevard: 'blvd', highway: 'hwy', hiway: 'hwy', place: 'pl', parkway: 'pkwy',
  trail: 'trl', terrace: 'ter', way: 'way', loop: 'loop', north: 'n', south: 's', east: 'e', west: 'w',
};

export function normalizeAddress(address: string | null | undefined): string | null {
  if (!address) return null;
  const words = address
    .toLowerCase()
    .replace(/[.,#]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => SUFFIXES[w] ?? w);
  return words.length ? words.join(' ') : null;
}

/** House number + first street word: "2207 Hollow Bend Rd" and "2207 hollow bend road" share "2207 hollow". */
function addressKey(norm: string): string | null {
  const m = /^(\d+[a-z]?)\s+(\S+)/.exec(norm);
  return m ? `${m[1]} ${m[2]}` : null;
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j]!;
      prev[j] = Math.min(up + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length]!;
}

type NameMatch = 'name' | 'similar-name' | 'last-name' | null;

function compareNames(a: PersonName[], b: PersonName[]): NameMatch {
  let best: NameMatch = null;
  const rank = { name: 3, 'similar-name': 2, 'last-name': 1 } as const;
  for (const x of a) {
    for (const y of b) {
      if (!x.last || !y.last) continue;
      const lastClose = x.last === y.last || (x.last.length > 4 && editDistance(x.last, y.last) <= 1);
      if (!lastClose) continue;
      let m: NameMatch = 'last-name';
      if (x.first && y.first) {
        if (x.first === y.first && x.last === y.last) m = 'name';
        else if (
          x.first === y.first ||
          editDistance(x.first, y.first) <= 1 ||
          (x.first[0] === y.first[0] && (x.first.length === 1 || y.first.length === 1))
        )
          m = 'similar-name';
      } else {
        // One first name unknown ("IDK Price"): the last name is all there is.
        m = 'similar-name';
      }
      if (!best || rank[m] > rank[best]) best = m;
    }
  }
  return best;
}

function compare(a: PersonLike, b: PersonLike): { level: DuplicateLevel; reasons: DuplicateReason[] } | null {
  const reasons: DuplicateReason[] = [];
  const pa = normalizePhone(a.phone);
  const pb = normalizePhone(b.phone);
  const phone = pa !== null && pa === pb;
  if (phone) reasons.push('phone');

  const name = compareNames(parseNames(a.name), parseNames(b.name));
  if (name) reasons.push(name);

  const na = normalizeAddress(a.address);
  const nb = normalizeAddress(b.address);
  const address = na !== null && nb !== null && (na === nb || (addressKey(na) !== null && addressKey(na) === addressKey(nb)));
  if (address) reasons.push('address');

  if (phone) return { level: 'same', reasons };
  if (name === 'name' && address) return { level: 'same', reasons };
  if (address && name) return { level: 'likely', reasons };
  if (name === 'name') return { level: 'likely', reasons };
  if (name === 'similar-name' || address) return { level: 'maybe', reasons };
  return null;
}

const LEVEL_RANK: Record<DuplicateLevel, number> = { same: 3, likely: 2, maybe: 1 };

/** Existing leads that may be the same person as `candidate`, strongest first. */
export function findDuplicates<T extends PersonLike>(candidate: PersonLike, leads: readonly T[]): DuplicateMatch<T>[] {
  const out: DuplicateMatch<T>[] = [];
  for (const lead of leads) {
    if (candidate.id && lead.id === candidate.id) continue;
    const m = compare(candidate, lead);
    if (m) out.push({ lead, ...m });
  }
  return out.sort((x, y) => LEVEL_RANK[y.level] - LEVEL_RANK[x.level]);
}

/** Pairs inside one batch (one photographed sheet) that look like the same person. */
export function findDuplicatesInBatch<T extends PersonLike>(
  rows: readonly T[],
): { a: number; b: number; level: DuplicateLevel; reasons: DuplicateReason[] }[] {
  const out: { a: number; b: number; level: DuplicateLevel; reasons: DuplicateReason[] }[] = [];
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      const m = compare(rows[i]!, rows[j]!);
      if (m) out.push({ a: i, b: j, ...m });
    }
  return out;
}

/**
 * Pairs of people in one list that may be the same person, strongest first.
 * Only people who share a phone, an address or a last name are compared, so a
 * list of thousands is fast. `min` leaves out the weak "maybe" matches.
 */
export function findDuplicatePairs<T extends PersonLike & { id: string }>(
  rows: readonly T[],
  min: DuplicateLevel = 'likely',
  /** Pairs he said are different people: "idA|idB" with the smaller id first. */
  notSame: ReadonlySet<string> = new Set(),
): { a: T; b: T; level: DuplicateLevel; reasons: DuplicateReason[] }[] {
  const buckets = new Map<string, T[]>();
  const put = (key: string | null, row: T) => {
    if (!key) return;
    const list = buckets.get(key);
    if (list) list.push(row);
    else buckets.set(key, [row]);
  };
  for (const r of rows) {
    put(normalizePhone(r.phone) && `p:${normalizePhone(r.phone)}`, r);
    const addr = normalizeAddress(r.address);
    put(addr && addressKey(addr) && `a:${addressKey(addr)}`, r);
    for (const n of new Set(parseNames(r.name).map((x) => x.last))) put(n && `n:${n}`, r);
  }
  const seen = new Set<string>();
  const out: { a: T; b: T; level: DuplicateLevel; reasons: DuplicateReason[] }[] = [];
  for (const list of buckets.values()) {
    if (list.length < 2 || list.length > 200) continue;
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const [a, b] = list[i]!.id < list[j]!.id ? [list[i]!, list[j]!] : [list[j]!, list[i]!];
        const key = pairKey(a.id, b.id);
        if (seen.has(key)) continue;
        seen.add(key);
        if (notSame.has(key)) continue;
        const m = compare(a, b);
        if (m && LEVEL_RANK[m.level] >= LEVEL_RANK[min]) out.push({ a, b, ...m });
      }
  }
  return out.sort((x, y) => LEVEL_RANK[y.level] - LEVEL_RANK[x.level] || x.a.name.localeCompare(y.a.name));
}

/** "idA|idB", the smaller id first: how a pair is written down. */
export const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
