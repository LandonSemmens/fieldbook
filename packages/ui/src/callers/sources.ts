/** Everyone in these rows who could call him. The numbers called but never saved (phase 6d) join through `more`. */
import type { CallerSource } from '@fieldbook/core/callers';
import type { AppData } from '../data';

export function callersIn(data: Pick<AppData, 'leads' | 'doors' | 'sales'>, more: readonly CallerSource[] = []): CallerSource[] {
  const clients = new Set(data.sales.filter((s) => s.kind === 'new').map((s) => s.lead_id));
  return [
    ...data.leads.filter((l) => !l.archived_at && l.phone).map((l): CallerSource => ({ phone: l.phone, name: l.name, kind: clients.has(l.id) ? 'client' : 'lead', doNotCall: Boolean(l.do_not_call), doNotContact: Boolean(l.do_not_contact) })),
    ...data.doors.filter((d) => !d.hidden_at && d.phone).map((d): CallerSource => ({ phone: d.phone, name: d.name, kind: 'door' })),
    ...more,
  ];
}
