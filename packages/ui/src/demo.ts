/**
 * What every shell starts with until the accounts exist: made-up people and a
 * made-up team. ?as=agent (or admin, or new) in the address picks who to look
 * as, and so does the You page.
 */
import { toISODate } from '@fieldbook/core/dates';
import { demoData, demoTeam, type DemoView, demoView } from '@fieldbook/core/demo-team';
import type { TeamApi } from '@fieldbook/core/team';
import type { AppData } from './data';

const KEY = 'fieldbook.demo.as';

function current(): DemoView {
  const asked = new URLSearchParams(location.search).get('as');
  if (asked) return demoView(asked);
  try {
    return demoView(localStorage.getItem(KEY));
  } catch {
    return 'admin';
  }
}

export function demoStart(fixedNow?: Date): { data: AppData; team: TeamApi; view: DemoView } {
  const view = current();
  const today = toISODate(fixedNow ?? new Date());
  return { data: demoData(view, today), team: demoTeam(view, today), view };
}

export const demoLooksAs = current;

export function lookAs(view: DemoView) {
  try {
    localStorage.setItem(KEY, view);
  } catch {
    /* storage blocked: the address still works */
  }
  const url = new URL(location.href);
  url.searchParams.delete('as');
  location.replace(url);
  location.reload();
}
