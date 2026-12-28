/** What he just did, in one sentence, with Undo beside it. Always in the same place, so a slip is one press away. */
import { forwardRef } from 'react';
import { Icon } from '../components/icons';
import './simple.css';
import type { Desk } from './useLine';

export const NoticeLine = forwardRef<HTMLDivElement, { desk: Pick<Desk, 'notice'>; phone?: boolean }>(function NoticeLine({ desk: { notice }, phone = false }, ref) {
  return (
    // The box stays on the page while empty, so a screen reader hears the words when they come.
    <div role="status" ref={ref} tabIndex={-1} className={notice ? (phone ? 'fb-notice fb-notice--phone' : 'fb-notice') : undefined}>
      {notice ? (
        <>
          <span className="fb-notice__text">{notice.text}</span>
          {notice.undo ? (
            <button type="button" className="fb-l__link" onClick={notice.undo}>
              <Icon name="undo" size={16} />
              {notice.undoLabel ?? 'Undo'}
            </button>
          ) : null}
          {notice.link ? (
            <a className="fb-l__link" href={notice.link.href}>
              {notice.link.label}
            </a>
          ) : null}
          {notice.more ? (
            <button type="button" className="fb-l__link fb-l__link--quiet" onClick={notice.more.run}>
              {notice.more.label}
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
});
