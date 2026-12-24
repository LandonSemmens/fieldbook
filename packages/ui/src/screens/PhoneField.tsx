import { formatDay } from '@fieldbook/core/dates';
import { DaySwitch } from '../components/DaySwitch';
import type { AppData } from '../data';
import { DayMap } from '../field/DayMap';
import { FieldBar, FieldList } from '../field/FieldList';
import { driveStat } from '../field';
import { useFieldPages } from '../field/useFieldPages';
import type { LiveData } from '../live';
import { TextsLine } from '../team/Gate';
import { PhoneScreen } from './PhoneScreen';

export function PhoneField({ data, now, live, onOpen, onTexts, onTry, startStop }: { data: AppData; now: Date; live: Pick<LiveData, 'apply' | 'update' | 'now'>; onOpen: (leadId: string) => void; onTexts?: () => void; onTry?: () => void; startStop?: { id: string; day: string } | null }) {
  const f = useFieldPages({ data, now, live, layout: 'phone', onPerson: onOpen, startStop });
  const { view, day } = f;
  if (f.page) return f.page;
  if (f.onMap) return <DayMap view={view} data={data} live={live} onStop={f.openStop} onBack={f.openList} onGo={f.go} />;
  return (
    <PhoneScreen
      title="Field"
      sub={day === f.today ? formatDay(day) : `${formatDay(day)}, not today`}
      stats={[
        { label: 'Left', value: view.left },
        driveStat(view),
        { label: 'Done', value: view.done, good: true },
      ]}
      bar={view.rows.length ? <FieldBar view={view} data={data} now={now} live={live} onStop={f.openStop} onMap={f.openMap} /> : undefined}
    >
      <DaySwitch day={day} today={f.today} days={f.days} onPick={f.pickDay} />
      {onTexts ? <TextsLine data={data} now={now} onOpen={onTexts} /> : null}
      <FieldList view={view} data={data} now={now} live={live} onStop={f.openStop} onGap={onTry} />
    </PhoneScreen>
  );
}
