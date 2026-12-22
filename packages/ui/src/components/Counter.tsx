import { type ReactNode, useId } from 'react';
import { Button } from './Button';
import { Icon } from './icons';

/** Full name, minus, a number he can type over, plus. Never goes below zero. */
export function Counter({ name, value, onChange, extra }: { name: string; value: number; onChange: (n: number) => void; extra?: ReactNode }) {
  const id = useId();
  return (
    <div className="fb-counter">
      <label className="fb-counter__name" htmlFor={id}>
        {name}
      </label>
      {extra}
      <Button className="fb-btn--square" aria-label={`One less ${name}`} disabled={value === 0} onClick={() => onChange(value - 1)}>
        <Icon name="minus" strokeWidth={2.2} />
      </Button>
      {/* A zero shows as a hint, so he types right over it. */}
      <input
        id={id}
        className="fb-field fb-mono fb-counter__n"
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        value={value || ''}
        onFocus={(e) => e.target.select()}
        onClick={(e) => e.currentTarget.select()}
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '').slice(0, 5)))}
      />
      <Button className="fb-btn--square" aria-label={`One more ${name}`} onClick={() => onChange(value + 1)}>
        <Icon name="plus" strokeWidth={2.2} />
      </Button>
    </div>
  );
}
