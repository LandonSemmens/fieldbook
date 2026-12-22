import type { ReactNode } from 'react';

export interface Choice<T extends string> {
  id: T;
  label: ReactNode;
  /** A small mark before the words (the accent color). The words are always there too. */
  dot?: string;
}

/** For four or more choices (Segments holds three). The chosen one is filled ink, like every other pick. */
export function Choices<T extends string>({ label, options, value, onChange }: { label: string; options: readonly Choice<T>[]; value: T; onChange: (id: T) => void }) {
  return (
    <div className="fb-choices" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" className="fb-choice" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.dot ? <span className={`fb-choice__dot fb-choice__dot--${o.dot}`} aria-hidden="true" /> : null}
          {o.label}
        </button>
      ))}
    </div>
  );
}
