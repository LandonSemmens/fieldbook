import type { ReactNode } from 'react';

export interface Segment<T extends string> {
  id: T;
  label: ReactNode;
}

/** Splits a tab in two or three. Never more than three. The chosen one is filled ink. */
export function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  /** What the choice is, for VoiceOver: "Kind of call". */
  label: string;
  options: readonly Segment<T>[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="fb-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" className="fb-seg__btn" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
