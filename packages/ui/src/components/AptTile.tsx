import type { DoorStatus } from '@fieldbook/core/schema';
import { memo } from 'react';

/** Short enough for a tile a quarter of the phone wide. */
const WORD: Record<DoorStatus, string> = {
  open: 'Open',
  not_home: 'Not home',
  come_back: 'Come back',
  not_interested: 'No',
  dont_knock: "Don't knock",
  booked: 'Booked',
  closed: 'Closed',
};

/** Unit number over a status word. The word is always there; the color only backs it up. */
export const AptTile = memo(function AptTile({
  id,
  unit,
  status,
  selected,
  onPick,
}: {
  id: string;
  unit: string;
  status: DoorStatus;
  selected: boolean;
  onPick: (id: string) => void;
}) {
  return (
    <button
      type="button"
      className={`fb-tile fb-tile--${status}`}
      aria-pressed={selected}
      aria-label={`Apartment ${unit}, ${WORD[status]}`}
      onClick={() => onPick(id)}
    >
      <span className="fb-mono fb-tile__n">{unit}</span>
      <span className="fb-tile__word">{WORD[status]}</span>
    </button>
  );
});
