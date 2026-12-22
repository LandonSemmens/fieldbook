import { useEffect, useState } from 'react';

const TICK_MS = 30_000;

/** The time the screens work from. Moves on by itself, so "Leave in 20 min" never goes stale. `fixed` holds it still. */
export function useNow(fixed?: Date): Date {
  const [now, setNow] = useState(() => fixed ?? new Date());
  useEffect(() => {
    if (fixed) return;
    const tick = () => setNow(new Date());
    const id = setInterval(tick, TICK_MS);
    // Timers stop while the phone is locked, so catch up when he comes back.
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [fixed]);
  return now;
}

/** Dev only: ?at=15:12 holds the clock, so screenshots line up with the approved boards. */
export function clockFromAddress(): Date | undefined {
  const at = /^(\d{1,2}):(\d{2})$/.exec(new URLSearchParams(location.search).get('at') ?? '');
  if (!at) return undefined;
  const d = new Date();
  d.setHours(Number(at[1]), Number(at[2]), 0, 0);
  return d;
}
