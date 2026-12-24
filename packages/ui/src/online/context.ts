/** The signed-in account's own database, for the screens. Nothing here on made-up people: useOnline() is then null. */
import type { RowStore, SyncState } from '@fieldbook/core/sync/store';
import { createContext, useContext, useSyncExternalStore } from 'react';

export interface Online {
  email: string;
  store: RowStore;
  /** Changes and photos the account doesn't have yet, turned-down ones too. */
  waiting(): number;
  /** Takes everything off this device. The page warns first. */
  signOut(): Promise<void>;
}

export const OnlineContext = createContext<Online | null>(null);
export const useOnline = () => useContext(OnlineContext);

const never = () => () => {};
/** Null on made-up people. */
export function useSyncState(): SyncState | null {
  const store = useOnline()?.store;
  return useSyncExternalStore(store ? store.subscribe : never, store ? store.status : () => null);
}

export const SYNC_PAGE = 'sync';
/** Opens the page behind the pill. */
export const SyncPageContext = createContext<(() => void) | null>(null);
