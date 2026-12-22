import { memo } from 'react';

/**
 * One seat on the two-day booking board.
 *  booked: white, Edge border, name over place.
 *  open:   dashed Edge border, "Open".
 *  near:   green-tint, dashed green border, "3 min from Hollis".
 *  match:  blue-tint, solid blue border, "Matches your notes".
 *  added:  ink fill, white text ("Just added").
 * Phone seats show initials in mono (a plus when open); the full name is read from the detail line.
 */
export type SeatState = 'booked' | 'open' | 'near' | 'match' | 'added';

export interface SeatProps {
  state: SeatState;
  name?: string;
  place?: string;
  /** For near / match: the hint under "Open". */
  hint?: string;
  /** Phone seats: the few characters shown ("3m" for near, "5:30" for match). */
  short?: string;
  layout: 'desktop' | 'phone';
  /** Accessible name, e.g. "Book Dana Whitfield Tue, Jan 12 5–6". */
  label: string;
  onPick?: () => void;
}

export function initials(name: string): string {
  const words = name.replace(/&/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = words[0]![0] ?? '';
  const last = words.length > 1 ? (words.at(-1)![0] ?? '') : '';
  return (first + last).toUpperCase();
}

function texts(p: SeatProps): [string, string] {
  if (p.state === 'booked' || p.state === 'added') return [p.name ?? '', p.state === 'added' ? 'Just added' : (p.place ?? '')];
  if (p.state === 'match') return ['Matches your notes', p.hint ?? 'Open'];
  return ['Open', p.hint ?? ''];
}

export const Seat = memo(function Seat(p: SeatProps) {
  const cls = `fb-seat fb-seat--${p.state}${p.layout === 'phone' ? ' fb-seat--phone' : ''}`;
  const [top, sub] = texts(p);
  const phoneTop = p.state === 'booked' || p.state === 'added' ? initials(p.name ?? '') : (p.short ?? '+');
  // A booked seat can be tapped to see who it is, when the board gives it something to do.
  const canPick = p.onPick !== undefined;

  const body =
    p.layout === 'phone' ? (
      <span className="fb-seat__top">{phoneTop}</span>
    ) : (
      <>
        <span className="fb-seat__top">{top}</span>
        {sub ? <span className="fb-seat__sub">{sub}</span> : null}
      </>
    );

  return canPick ? (
    <button type="button" className={cls} aria-label={p.label} onClick={p.onPick}>
      {body}
    </button>
  ) : (
    <div className={cls} aria-label={p.label} role="img">
      {body}
    </div>
  );
});
