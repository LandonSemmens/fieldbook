import { Button } from '../components/Button';
import type { KnockWork } from './work';

/** One line under the work: the sentence when a rule said no, or what was just saved with Undo. */
export function KnockStatus({ work, said }: { work: KnockWork; said?: string | null }) {
  return (
    <div role="status" className="fb-knock__status">
      {work.problem ? <div className="fb-result fb-result--bad">{work.problem}</div> : null}
      {!work.problem && said ? <div className="fb-said">{said}</div> : null}
      {!work.problem && work.last ? (
        <div className="fb-result fb-result--ok fb-person__saved">
          <span>Saved: {work.last}.</span>
          <Button onClick={work.undo} aria-label={`Undo: ${work.last}`}>
            Undo
          </Button>
        </div>
      ) : null}
    </div>
  );
}
