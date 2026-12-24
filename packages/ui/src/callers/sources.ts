/** Everyone in these rows who could call him: his people, doors that gave a number, and numbers called but never saved. */
import { calledSources, releasedAt } from '@fieldbook/core/called-before';
import type { CallerSource } from '@fieldbook/core/callers';
import { parseTimestamp } from '@fieldbook/core/dates';
import { normalizePhone } from '@fieldbook/core/duplicates';
import type { AppData } from '../data';

export function callersIn(data: Pick<AppData, 'leads' | 'doors' | 'sales'> & Partial<Pick<AppData, 'call_attempts' | 'settings'>>): CallerSource[] {
  const clients = new Set(data.sales.filter((s) => s.kind === 'new').map((s) => s.lead_id));
  /** False for someone he had before he said the number is somebody else's now. */
  const still = (row: { phone: string | null; created_at: string }) => {
    const n = normalizePhone(row.phone);
    const since = n && releasedAt(data.settings, n);
    return !since || parseTimestamp(row.created_at) > parseTimestamp(since);
  };
  return [
    ...data.leads.filter((l) => !l.archived_at && l.phone && still(l)).map((l): CallerSource => ({ phone: l.phone, name: l.name, kind: clients.has(l.id) ? 'client' : 'lead', doNotCall: Boolean(l.do_not_call), doNotContact: Boolean(l.do_not_contact) })),
    ...data.doors.filter((d) => !d.hidden_at && !d.removed_at && d.phone && still(d)).map((d): CallerSource => ({ phone: d.phone, name: d.name, kind: 'door' })),
    ...calledSources({ call_attempts: data.call_attempts ?? [], settings: data.settings ?? [] }),
  ];
}
