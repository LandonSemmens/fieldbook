import { memo } from 'react';
import type { DayListRow } from '../field';
import { Chip } from './Chip';
import { Icon } from './icons';

/** One line of the day: time, name, place, what it is, and one state chip. The whole line opens it. A gap to knock is dashed. */
export const DayRow = memo(function DayRow({ row, onOpen, current }: { row: DayListRow; onOpen?: (stopId: string) => void; current?: boolean }) {
  const cls = ['fb-dayrow', row.kind === 'Knock' ? 'fb-dayrow--gap' : '', row.past ? 'fb-dayrow--past' : '', onOpen && row.kind !== 'Knock' ? 'fb-dayrow--opens' : ''].filter(Boolean).join(' ');
  return (
    <div className={cls} aria-current={current ? 'true' : undefined}>
      <div className="fb-mono fb-dayrow__time">
        {row.time}
        {row.number ? <span className="fb-dayrow__n" title={`Number ${row.number} on the map`}>{row.number}</span> : null}
      </div>
      <div style={{ minWidth: 0 }}>
        <div className="fb-dayrow__name">
          {onOpen && row.kind !== 'Knock' ? (
            <button type="button" className="fb-namelink fb-dayrow__open" onClick={() => onOpen(row.id)}>
              {row.name}
            </button>
          ) : (
            row.name
          )}
        </div>
        <div className="fb-muted fb-dayrow__sub">{row.sub}</div>
        {row.note ? <div className="fb-dayrow__sub">{row.note}</div> : null}
        <div className="fb-chips">
          <Chip tone="note">
            <Icon name={row.icon} size={16} />
            {row.kind}
          </Chip>
          {row.held ? (
            <Chip tone="note">
              <Icon name="lock" size={16} />
              Held here
            </Chip>
          ) : null}
          {row.hint ? <Chip tone="spot">{row.hint}</Chip> : null}
          {row.lost ? <Chip tone="check">Not on the map</Chip> : null}
        </div>
      </div>
      <Chip tone={row.tone}>{row.state}</Chip>
    </div>
  );
});
