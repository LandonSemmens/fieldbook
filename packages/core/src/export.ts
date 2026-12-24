/** An agent's own people as a spreadsheet file (CSV: Excel, Numbers and Google Sheets all open it). */
import { formatDay, formatTime, parseTimestamp, toISODate } from './dates';
import type { Appointment, CallAttempt, Lead, Sale } from './schema';

/** Quoted when it has to be. A cell that starts like a formula gets an apostrophe, so a spreadsheet shows it instead of running it. */
export function cell(v: string | number | null | undefined): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const HEAD = ['Name', 'Phone', 'Address', 'Sponsor', 'Type', 'Client', 'Next booking', 'Last met', 'Accidental death', 'Discount cards', 'Will kits', 'Referrals', 'bb', 'Do not call', 'Do not contact', 'Look for', 'Notes', 'Added'];

export function peopleCsv(leads: readonly Lead[], appointments: readonly Appointment[], sales: readonly Sale[]): string {
  const day = (iso: string | null) => (iso ? toISODate(parseTimestamp(iso)) : '');
  const rows = leads
    .filter((l) => !l.archived_at)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((l) => {
      const mine = sales.filter((s) => s.lead_id === l.id);
      const sum = (k: 'adp' | 'dc' | 'wk' | 'refs') => mine.reduce((n, s) => n + s[k], 0) || '';
      const bb = mine.reduce((n, s) => n + Math.round((s.bb ?? 0) * 100), 0) / 100;
      const next = appointments.filter((a) => a.lead_id === l.id && a.status === 'booked').sort((a, b) => a.day.localeCompare(b.day))[0];
      const at = next ? (next.exact_time ?? next.slot) : null;
      return [
        l.name, l.phone, l.address, l.sponsor_text, l.lead_type, mine.length ? 'Yes' : '', next ? `${formatDay(next.day)}${at ? ` ${formatTime(at)}` : ''}` : '', day(l.last_met_at),
        sum('adp'), sum('dc'), sum('wk'), sum('refs'), bb || '', l.do_not_call ? 'Yes' : '', l.do_not_contact ? 'Yes' : '', l.spot_it, l.notes, day(l.created_at),
      ];
    });
  // The mark at the front tells Excel the file is UTF-8, so names with accents read right.
  return `\uFEFF${[HEAD, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

const CALL_HEAD = ['When', 'Number', 'Name', 'How it ended', 'Note', 'Saved as a person'];
const ENDED: Record<string, string> = { booked: 'Booked', callback: 'Call back', no_answer: 'No answer', voicemail: 'Voicemail', not_interested: 'Not interested', wrong_number: 'Wrong number' };

/** Every call he made through Fieldbook, with the people who never booked, as a spreadsheet file. Newest first. */
export function callsCsv(calls: readonly Pick<CallAttempt, 'at' | 'phone' | 'name' | 'outcome' | 'notes' | 'lead_id' | 'hidden_at'>[], leads: readonly Pick<Lead, 'id' | 'name' | 'phone'>[]): string {
  const byId = new Map(leads.map((l) => [l.id, l]));
  const rows = calls
    .filter((c) => !c.hidden_at)
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((c) => {
      const l = c.lead_id ? byId.get(c.lead_id) : undefined;
      return [`${toISODate(parseTimestamp(c.at))} ${formatTime(`${String(parseTimestamp(c.at).getHours()).padStart(2, '0')}:${String(parseTimestamp(c.at).getMinutes()).padStart(2, '0')}`)}`, c.phone ?? l?.phone ?? '', l?.name ?? c.name ?? '', ENDED[c.outcome] ?? c.outcome, c.notes, l ? 'Yes' : ''];
    });
  return `\uFEFF${[CALL_HEAD, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
