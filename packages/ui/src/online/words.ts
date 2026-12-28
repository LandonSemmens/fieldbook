/** How sync says things, in one place, so the pill and its page never disagree. */
import type { SyncState } from '@fieldbook/core/sync/store';

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function pillWords(s: SyncState | null): string {
  if (!s) return 'Practice people';
  if (s.is === 'saved') return 'Saved';
  if (s.is === 'syncing') return s.waiting ? `Sending ${s.waiting}` : 'Syncing';
  if (s.is === 'offline') {
    const word = s.signal ? 'Reconnecting' : 'Offline';
    return s.waiting ? `${word}, ${s.waiting} waiting` : word;
  }
  return 'Needs a look';
}

export function headline(s: SyncState, waiting: number): string {
  if (s.why === 'device') return 'Your last change didn’t save';
  if (s.why === 'paused') return 'The account is paused';
  if (s.why === 'signin') return 'Sign in again to carry on syncing';
  if (s.why === 'setup') return 'The account needs its newest setup file';
  if (s.why === 'server') return 'The account isn’t answering properly';
  if (s.why === 'refused') return 'A change was turned down';
  if (s.is === 'offline') {
    const word = s.signal ? 'Can’t reach your account yet' : 'No signal';
    return waiting ? `${word}. ${count(waiting, 'change')} safe on this device` : `${word}. Everything was already sent`;
  }
  if (waiting) return `Sending ${count(waiting, 'change')}`;
  return s.is === 'syncing' ? 'Getting what’s new' : 'Everything is saved to your account';
}

export const safeWords = (waiting: number): string =>
  !waiting ? 'Nothing is waiting to go up.' : waiting === 1 ? '1 change is safe on this device and goes up by itself as soon as this is sorted.' : `${waiting} changes are safe on this device and go up by themselves as soon as this is sorted.`;
