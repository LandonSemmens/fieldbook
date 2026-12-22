import { Button } from './Button';
import { Icon } from './icons';

/** A number he steps one notch at a time. It never goes outside min and max. */
export function Stepper({
  name,
  value,
  min,
  max,
  step = 1,
  words,
  onChange,
}: {
  /** What it counts, for VoiceOver: "Seats per slot". */
  name: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** The number in words: 45 → "45 min". Left out, the plain number. */
  words?: (n: number) => string;
  onChange: (n: number) => void;
}) {
  const go = (n: number) => onChange(Math.min(max, Math.max(min, n)));
  return (
    <div className="fb-stepper" role="group" aria-label={name}>
      <Button className="fb-btn--square" aria-label={`Less ${name}`} disabled={value <= min} onClick={() => go(value - step)}>
        <Icon name="minus" strokeWidth={2.2} />
      </Button>
      <span className="fb-stepper__n fb-mono" aria-live="polite">
        {words ? words(value) : value}
      </span>
      <Button className="fb-btn--square" aria-label={`More ${name}`} disabled={value >= max} onClick={() => go(value + step)}>
        <Icon name="plus" strokeWidth={2.2} />
      </Button>
    </div>
  );
}
