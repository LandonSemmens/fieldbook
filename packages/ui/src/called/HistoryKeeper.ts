/**
 * Quietly forgets, once a day and only on his say-so, the number, name and
 * note of calls to people who never booked (called-before.ts). The calls stay
 * counted. Does nothing when he chose "Never".
 */
import { forgetOldCalls } from '@fieldbook/core/called-before';
import { emptyChanges } from '@fieldbook/core/booking';
import { toISODate } from '@fieldbook/core/dates';
import { settingsOf } from '@fieldbook/core/settings';
import { useEffect } from 'react';
import { type AppData, makeCtx } from '../data';
import type { LiveData } from '../live';

export function HistoryKeeper({ data, now, live }: { data: AppData; now: Date; live: Pick<LiveData, 'apply'> }) {
  const months = settingsOf(data.settings).history.forgetMonths;
  const day = toISODate(now);
  useEffect(() => {
    if (!months) return;
    const patches = forgetOldCalls(data.call_attempts, months, makeCtx(data, now));
    if (!patches.length) return;
    const changes = emptyChanges();
    changes.update.call_attempts.push(...patches);
    live.apply(changes);
    // Once a day, or when he changes the time. Not on every change to his calls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [months, day]);
  return null;
}
