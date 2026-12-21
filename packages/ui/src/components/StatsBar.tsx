import type { DayStats } from '@fieldbook/core/stats';
import { memo } from 'react';

/** Dials and Talked in ink, Booked in booked-green. Text with numbers, no charts. */
export const StatsBar = memo(function StatsBar({ stats, layout }: { stats: DayStats; layout: 'desktop' | 'phone' }) {
  return (
    <div className={layout === 'phone' ? 'fb-stats fb-stats--phone' : 'fb-stats'} aria-label="Today so far">
      <span className="fb-stat">
        <span className="fb-stat__n">{stats.dials}</span>
        <span className="fb-stat__k">Dials</span>
      </span>
      <span className="fb-stat">
        <span className="fb-stat__n">{stats.talked}</span>
        <span className="fb-stat__k">Talked</span>
      </span>
      <span className="fb-stat">
        <span className="fb-stat__n fb-stat__n--booked">{stats.booked}</span>
        <span className="fb-stat__k">Booked</span>
      </span>
    </div>
  );
});
