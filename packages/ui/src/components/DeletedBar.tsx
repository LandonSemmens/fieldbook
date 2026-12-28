import { bringBackPerson } from '@fieldbook/core/person-delete';
import { useEffect } from 'react';
import type { LiveData } from '../live';
import { setGone, useGone } from '../personUndo';
import { Button } from './Button';

const STAYS_MS = 60_000;

/** "Dana Reyes is deleted. Undo", for a minute after he leaves their page. */
export function DeletedBar({ live }: { live: Pick<LiveData, 'update'> }) {
  const gone = useGone();
  useEffect(() => {
    if (!gone) return;
    const t = setTimeout(() => setGone(null), STAYS_MS);
    return () => clearTimeout(t);
  }, [gone]);
  if (!gone) return null;
  return (
    <div className="fb-opened" role="status">
      <span>{gone.name} is deleted.</span>
      <Button onClick={() => (live.update((d) => bringBackPerson(d, gone.what)), setGone(null))} aria-label={`Undo: delete ${gone.name}`}>
        Undo
      </Button>
      <Button onClick={() => setGone(null)}>OK</Button>
    </div>
  );
}
