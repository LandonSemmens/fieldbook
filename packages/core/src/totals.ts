/** Day and week totals from what he signed. Weeks run Monday to Sunday. */
import { addDays, endOfWeek, type ISODate, parseTimestamp, startOfWeek, toISODate } from './dates';
import type { CallAttempt, Sale, Visit } from './schema';

export interface Totals {
  /** People he met, in person or on a virtual. */
  met: number;
  closed: number;
  codSigned: number;
  opaiSigned: number;
  adp: number;
  dc: number;
  wk: number;
  refs: number;
  /** Everything he counts as bb, COD and OPAI included. */
  bb: number;
}

type SaleLike = Pick<Sale, 'at' | 'kind' | 'adp' | 'dc' | 'wk' | 'refs' | 'bb'>;
type VisitLike = Pick<Visit, 'at' | 'met'>;

export function totalsBetween(sales: readonly SaleLike[], visits: readonly VisitLike[], from: ISODate, to: ISODate): Totals {
  const t: Totals = { met: 0, closed: 0, codSigned: 0, opaiSigned: 0, adp: 0, dc: 0, wk: 0, refs: 0, bb: 0 };
  const inside = (at: string) => {
    const day = toISODate(parseTimestamp(at));
    return day >= from && day <= to;
  };
  for (const v of visits) if (v.met && inside(v.at)) t.met++;
  // Added up in hundredths, so 13.15 + 8.50 never shows as 21.650000000000002.
  let hundredths = 0;
  for (const s of sales) {
    if (!inside(s.at)) continue;
    if (s.kind === 'new') t.closed++;
    else if (s.kind === 'cod') t.codSigned++;
    else t.opaiSigned++;
    t.adp += s.adp;
    t.dc += s.dc;
    t.wk += s.wk;
    t.refs += s.refs;
    hundredths += Math.round((s.bb ?? 0) * 100);
  }
  t.bb = hundredths / 100;
  return t;
}

export const dayTotals = (sales: readonly SaleLike[], visits: readonly VisitLike[], day: ISODate): Totals =>
  totalsBetween(sales, visits, day, day);

export interface MyWeek {
  dials: number;
  booked: number;
  signed: number;
}
/** The three counts for goals and the scoreboard. The server counts a teammate's the same way (team_numbers). */
export function myWeek(attempts: readonly Pick<CallAttempt, 'at' | 'outcome'>[], sales: readonly Pick<Sale, 'at' | 'kind'>[], day: ISODate): MyWeek {
  const from = startOfWeek(day);
  const to = endOfWeek(day);
  const inside = (at: string) => {
    const d = toISODate(parseTimestamp(at));
    return d >= from && d <= to;
  };
  const calls = attempts.filter((a) => inside(a.at));
  return { dials: calls.length, booked: calls.filter((a) => a.outcome === 'booked').length, signed: sales.filter((s) => s.kind === 'new' && inside(s.at)).length };
}

export interface WeekTotals {
  days: { day: ISODate; totals: Totals }[];
  total: Totals;
}

export function weekTotals(sales: readonly SaleLike[], visits: readonly VisitLike[], day: ISODate): WeekTotals {
  const from = startOfWeek(day);
  return {
    days: Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => ({ day: d, totals: dayTotals(sales, visits, d) })),
    total: totalsBetween(sales, visits, from, endOfWeek(day)),
  };
}
