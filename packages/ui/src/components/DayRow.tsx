import { memo } from 'react';
import type { DayListRow } from '../field';
import { Chip } from './Chip';
import { Icon } from './icons';

/** One line of the day: time, name, place, what it is, and one state chip. A gap to knock is dashed. */
export const DayRow = memo(function DayRow({ row, onOpen }: { row: DayListRow; onOpen?: (leadId: string) => void }) {
  return (
    <div className={row.kind === 'Knock' ? 'fb-dayrow fb-dayrow--gap' : 'fb-dayrow'}>
      <div className="fb-mono fb-dayrow__time">{row.time}</div>
      <div style={{ minWidth: 0 }}>
        <div className="fb-dayrow__name">
          {onOpen && row.leadId ? (
            <button type="button" className="fb-namelink" onClick={() => onOpen(row.leadId!)} aria-label={`Open ${row.name}`}>
              {row.name}
            </button>
          ) : (
            row.name
          )}
        </div>
        <div className="fb-muted fb-dayrow__sub">{row.sub}</div>
        <div className="fb-chips">
          <Chip tone="note">
            <Icon name={row.icon} size={16} />
            {row.kind}
          </Chip>
          {row.hint ? <Chip tone="spot">{row.hint}</Chip> : null}
        </div>
      </div>
      <Chip tone={row.tone}>{row.state}</Chip>
    </div>
  );
});
