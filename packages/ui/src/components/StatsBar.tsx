import { memo } from 'react';
import { useSettings } from '../settings';

export interface Stat {
  label: string;
  value: string | number;
  /** Booked and Done are green. */
  good?: boolean;
}

/** Three numbers in the header. Text with numbers, no charts. He can turn them off in Settings, Goals. */
export const StatsBar = memo(function StatsBar({ stats, layout }: { stats: readonly Stat[]; layout: 'desktop' | 'phone' }) {
  const { numbers } = useSettings().settings.goals;
  if (stats.length === 0 || !numbers) return null;
  return (
    <div className={layout === 'phone' ? 'fb-stats fb-stats--phone' : 'fb-stats'} role="group" aria-label="Today so far">
      {stats.map((s) => (
        <span className="fb-stat" key={s.label}>
          <span className={s.good ? 'fb-stat__n fb-stat__n--booked' : 'fb-stat__n'}>{s.value}</span>
          <span className="fb-stat__k">{s.label}</span>
        </span>
      ))}
    </div>
  );
});
