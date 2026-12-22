/**
 * The evening-before texts: tomorrow's visits, each with a text ready. The
 * agent's own Messages app opens with it filled in and they press send.
 * Fieldbook never sends anything.
 */
import { addDays, formatDay, formatTime, type ISODate, toMinutes } from './dates';
import type { Appointment, Lead } from './schema';
import type { ConfirmSettings } from './settings';

export const CONFIRM_FIELDS = ['first', 'me', 'day', 'time', 'address'] as const;

export interface ConfirmText {
  appointmentId: string;
  leadId: string;
  name: string;
  phone: string;
  time: string;
  virtual: boolean;
  text: string;
  link: string;
}
export interface ConfirmList {
  day: ISODate;
  ready: ConfirmText[];
  /** On that day, but no text for them, and why. */
  skipped: { leadId: string; name: string; why: string }[];
}

export function fillConfirm(body: string, v: { name: string; me: string; day: ISODate; time: string | null; address: string | null; virtual: boolean }): string {
  const words: Record<string, string> = {
    first: v.name.trim().split(/\s+/)[0] || 'there',
    me: v.me.trim().split(/\s+/)[0] || 'your agent',
    day: formatDay(v.day),
    time: v.time ?? 'the time we set',
    address: v.virtual ? 'by phone' : v.address?.trim() || 'your place',
  };
  return body.replace(/\{(first|me|day|time|address)\}/g, (_, k: string) => words[k]!).trim();
}

/** Opens a new text. iPhone and Android both read this form. */
export const smsLink = (phone: string, text: string): string => `sms:${phone.replace(/[^\d+]/g, '')}${text ? `?&body=${encodeURIComponent(text)}` : ''}`;

/** `day` is left out for tomorrow. */
export function confirmList(
  appointments: readonly Appointment[],
  leads: readonly Lead[],
  settings: ConfirmSettings,
  me: string,
  today: ISODate,
  day: ISODate = addDays(today, 1),
): ConfirmList {
  const byId = new Map(leads.map((l) => [l.id, l]));
  const out: ConfirmList = { day, ready: [], skipped: [] };
  const rows = appointments
    .filter((a) => a.day === day && a.status === 'booked')
    .sort((a, b) => toMinutes(a.exact_time ?? a.slot ?? '23:59') - toMinutes(b.exact_time ?? b.slot ?? '23:59'));
  const seen = new Set<string>();
  for (const a of rows) {
    const lead = byId.get(a.lead_id);
    // One text each, for their first visit of the day.
    if (!lead || lead.archived_at || seen.has(lead.id)) continue;
    seen.add(lead.id);
    const skip = (why: string) => out.skipped.push({ leadId: lead.id, name: lead.name, why });
    if (lead.do_not_contact) skip('Do not contact');
    else if (lead.do_not_call) skip('Do not call');
    else if (!lead.phone) skip('No phone number');
    else {
      const virtual = a.kind === 'virtual';
      const at = a.exact_time ?? a.slot;
      const time = at ? formatTime(at) : null;
      const text = fillConfirm(settings.body, { name: lead.name, me, day, time, address: a.address ?? lead.address, virtual });
      out.ready.push({ appointmentId: a.id, leadId: lead.id, name: lead.name, phone: lead.phone, time: time ?? 'No time', virtual, text, link: smsLink(lead.phone, text) });
    }
  }
  return out;
}
