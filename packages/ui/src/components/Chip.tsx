import type { ReactNode } from 'react';

/** time / interest = blue-tint, spot = green-tint, note = sand, check = amber (the app guessed), late = red. */
export type ChipTone = 'time' | 'interest' | 'spot' | 'note' | 'check' | 'late';

export function Chip({ tone, kind, children }: { tone: ChipTone; kind?: string; children: ReactNode }) {
  return (
    <span className={`fb-chip fb-chip--${tone}`}>
      {kind ? <span className="fb-chip__kind">{kind}</span> : null}
      {children}
    </span>
  );
}
