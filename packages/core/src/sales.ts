/** A sale after it is saved: each count is kept the moment he taps it, so nothing is lost if the phone dies in the car. */
import { type ChangeSet, type Ctx, emptyChanges, saleCounts, type SaleInput } from './booking';
import { refuseHealth } from './person-edit';
import type { Sale } from './schema';

export function editSale(sale: Pick<Sale, 'id'>, edit: SaleInput, ctx: Ctx): ChangeSet {
  refuseHealth(edit.message);
  const changes = emptyChanges();
  const patch = saleCounts(edit);
  if (Object.keys(patch).length) changes.update.sales.push({ id: sale.id, patch: { ...patch, updated_at: ctx.now.toISOString() } });
  return changes;
}
