/** The last person he deleted, so Undo is still there after he leaves their page. Gone when the app closes. */
import type { Deleted } from '@fieldbook/core/person-delete';
import { useSyncExternalStore } from 'react';

export interface Gone {
  id: string;
  name: string;
  what: Deleted;
}
let gone: Gone | null = null;
const heard = new Set<() => void>();

export function setGone(next: Gone | null): void {
  gone = next;
  for (const h of heard) h();
}
export const useGone = (): Gone | null =>
  useSyncExternalStore(
    (h) => (heard.add(h), () => void heard.delete(h)),
    () => gone,
  );
