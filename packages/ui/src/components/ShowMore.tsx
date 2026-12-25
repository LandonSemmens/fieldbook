/**
 * A long list shows its first rows and a button for the rest, so thousands of
 * people open as fast as ten. Searching still looks through all of them; only
 * how many rows are drawn at once is limited.
 */
import { useEffect, useState } from 'react';
import { Button } from './Button';

export const FIRST_ROWS = 80;
const STEP = 200;

/** The rows to draw now. Goes back to the first rows whenever `reset` changes (a new search, a new sort). */
export function useShown<T>(rows: readonly T[], reset: unknown = rows.length): { shown: readonly T[]; more: number; showMore: () => void } {
  const [limit, setLimit] = useState(FIRST_ROWS);
  useEffect(() => setLimit(FIRST_ROWS), [reset]);
  return { shown: rows.length > limit ? rows.slice(0, limit) : rows, more: Math.max(0, rows.length - limit), showMore: () => setLimit((n) => n + STEP) };
}

export function ShowMoreButton({ more, onMore, what = 'more' }: { more: number; onMore: () => void; what?: string }) {
  if (more <= 0) return null;
  return (
    <Button block onClick={onMore}>
      Show {Math.min(more, STEP)} {what} ({more.toLocaleString('en-US')} left)
    </Button>
  );
}
