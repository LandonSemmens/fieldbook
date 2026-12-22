/**
 * COD: about a week after someone signs, the home office may send them a
 * letter. He goes back out to get a form signed. "COD letter came" puts
 * "COD form to sign" on a day, and it stays there until he taps COD signed.
 */
import { addRouteStop, type ChangeSet, type Ctx, emptyChanges, type Existing, RuleError, stamp } from './booking';
import { type HHMM, type ISODate, isHHMM, isISODate } from './dates';
import type { Appointment, Lead, Sale } from './schema';

export const FORM_MINUTES = 15;

/** A client is someone he has signed. */
export function isClient(leadId: string, sales: readonly Pick<Sale, 'lead_id' | 'kind'>[]): boolean {
  return sales.some((s) => s.lead_id === leadId && s.kind === 'new');
}

export function addCodForm(
  input: { lead: Pick<Lead, 'id' | 'name' | 'address'>; day: ISODate; time?: HHMM | null },
  sales: readonly Pick<Sale, 'lead_id' | 'kind'>[],
  existing: Existing,
  ctx: Ctx,
): ChangeSet {
  const { lead, day } = input;
  const time = input.time ?? null;
  if (!isISODate(day)) throw new RuleError(`Not a date: ${day}`);
  if (time !== null && !isHHMM(time)) throw new RuleError(`Not a time: ${time}`);
  if (!isClient(lead.id, sales)) throw new RuleError(`${lead.name} hasn't signed anything yet.`);
  if (existing.appointments.some((a) => a.kind === 'cod' && a.lead_id === lead.id && a.status === 'booked'))
    throw new RuleError(`${lead.name} already has a COD form to sign.`);

  const changes = emptyChanges();
  const id = ctx.newId();
  changes.insert.appointments.push({
    id,
    ...stamp(ctx),
    lead_id: lead.id,
    kind: 'cod',
    day,
    slot: null,
    seat: null,
    exact_time: time,
    length_min: FORM_MINUTES,
    address: lead.address,
    status: 'booked',
  });
  addRouteStop({ leadId: lead.id, appointmentId: id, day, arrival: time }, existing, ctx, changes);
  return changes;
}

/** Every COD form still waiting, oldest day first. One from an earlier day is still waiting. */
export function formsToSign<T extends Pick<Appointment, 'kind' | 'status' | 'day'>>(appointments: readonly T[]): T[] {
  return appointments.filter((a) => a.kind === 'cod' && a.status === 'booked').sort((a, b) => a.day.localeCompare(b.day));
}
