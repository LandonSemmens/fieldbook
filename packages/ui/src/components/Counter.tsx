import { Button } from './Button';
import { Icon } from './icons';

/** Full name, minus, number, plus. Never goes below zero. */
export function Counter({ name, value, onChange }: { name: string; value: number; onChange: (n: number) => void }) {
  return (
    <div className="fb-counter">
      <span className="fb-counter__name">{name}</span>
      <Button className="fb-btn--square" aria-label={`One less ${name}`} disabled={value === 0} onClick={() => onChange(value - 1)}>
        <Icon name="minus" strokeWidth={2.2} />
      </Button>
      <span className="fb-mono fb-counter__n" aria-live="polite">
        {value}
      </span>
      <Button className="fb-btn--square" aria-label={`One more ${name}`} onClick={() => onChange(value + 1)}>
        <Icon name="plus" strokeWidth={2.2} />
      </Button>
    </div>
  );
}
