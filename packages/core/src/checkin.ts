/**
 * The 1-year check-in. The date is always worked out from last_met_at, which
 * only a visit or virtual where they met can move (booking.ts recordVisit).
 */
import { type ChangeSet, type Ctx, emptyChanges, RuleError } from './booking';
import { addDays, addYear, type ISODate, isISODate, parseTimestamp, toISODate } from './dates';
import type { Lead } from './schema';

type CheckinLead = Pick<Lead, 'id' | 'last_met_at' | 'checkin_later_until' | 'do_not_contact' | 'archived_at'>;

/** One year after they last met, whatever Later says. Null if they never met. */
export function oneYearDate(lead: Pick<Lead, 'last_met_at'>): ISODate | null {
  return lead.last_met_at ? addYear(toISODate(parseTimestamp(lead.last_met_at))) : null;
}

/** The day he should hear about it: the 1-year date, or the Later day if that is after it. */
export function checkinDate(lead: Pick<Lead, 'last_met_at' | 'checkin_later_until'>): ISODate | null {
  const year = oneYearDate(lead);
  if (!year) return null;
  const later = lead.checkin_later_until;
  return later && later > year ? later : year;
}

export interface CheckinRow<T> {
  lead: T;
  date: ISODate;
}
export interface CheckinList<T> {
  /** On the date or earlier (or a few days before it, when he asked for that), longest waiting first. */
  due: CheckinRow<T>[];
  /** The next 30 days. */
  soon: CheckinRow<T>[];
}

/** `early`: days before the date that someone already counts as due (his setting; 0 is on the date). */
export function checkinList<T extends CheckinLead>(leads: readonly T[], today: ISODate, early = 0): CheckinList<T> {
  const limit = addDays(today, 30);
  const dueBy = addDays(today, early);
  const due: CheckinRow<T>[] = [];
  const soon: CheckinRow<T>[] = [];
  for (const lead of leads) {
    if (lead.do_not_contact || lead.archived_at) continue;
    const date = checkinDate(lead);
    if (!date || date > limit) continue;
    (date <= dueBy ? due : soon).push({ lead, date });
  }
  const byDate = (a: CheckinRow<T>, b: CheckinRow<T>) => a.date.localeCompare(b.date);
  return { due: due.sort(byDate), soon: soon.sort(byDate) };
}

/** Later: off the list until that day. */
export function checkinLater(lead: Pick<Lead, 'id'>, until: ISODate, ctx: Ctx): ChangeSet {
  if (!isISODate(until)) throw new RuleError(`Not a date: ${until}`);
  if (until <= toISODate(ctx.now)) throw new RuleError('Pick a day after today.');
  const changes = emptyChanges();
  changes.update.leads.push({ id: lead.id, patch: { checkin_later_until: until, updated_at: ctx.now.toISOString() } });
  return changes;
}
