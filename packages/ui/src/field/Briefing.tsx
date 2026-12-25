/** The morning line at the top of Today: what the day holds, in one sentence. Counts only, no names. */
import { briefing, showBriefing } from '@fieldbook/core/briefing';
import { toISODate } from '@fieldbook/core/dates';
import { settingsOf } from '@fieldbook/core/settings';
import type { AppData } from '../data';

export function Briefing({ data, now, day, isToday, done }: { data: AppData; now: Date; day: string; isToday: boolean; done: number }) {
  const r = settingsOf(data.settings).reminders;
  if (!showBriefing({ on: r.briefing, isToday, marked: done, now })) return null;
  const b = briefing(day || toISODate(now), data.appointments, data.callbacks, data.leads, r.checkinDays);
  return (
    <p className="fb-f-brief" role="status">
      <span className="fb-label">This morning</span>
      <span>{b.line}</span>
    </p>
  );
}
