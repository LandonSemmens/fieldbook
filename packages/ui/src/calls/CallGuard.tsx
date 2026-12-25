/**
 * The calling-hours check. A call very early or very late asks once more before
 * it dials. Every Call button in the app is a tel: link, so this watches those
 * clicks in one place instead of every screen doing it. During his hours
 * nothing changes: no extra tap.
 */
import { checkCallHours } from '@fieldbook/core/call-hours';
import { settingsOf } from '@fieldbook/core/settings';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../components/Button';
import type { AppData } from '../data';
import './guard.css';

export function CallGuard({ data, now }: { data: AppData; now: Date }) {
  const r = settingsOf(data.settings).reminders;
  const rules = useRef({ r, now });
  rules.current = { r, now };
  const [held, setHeld] = useState<{ link: HTMLAnchorElement; words: string } | null>(null);
  const title = useId();
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.('a[href^="tel:"]') as HTMLAnchorElement | null;
      if (!link || link.dataset.fbOk) return;
      const { r, now } = rules.current;
      const check = checkCallHours(now, r);
      if (check.ok) return;
      // Stop the call and anything else that was going to happen with it (opening Calls on them).
      e.preventDefault();
      e.stopImmediatePropagation();
      setHeld({ link, words: check.words });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  if (!held) return null;
  const go = () => {
    const { link } = held;
    setHeld(null);
    link.dataset.fbOk = '1';
    link.click();
    delete link.dataset.fbOk;
  };
  return (
    <div className="fb-hold" role="presentation">
      <div className="fb-hold__card" role="alertdialog" aria-modal="true" aria-labelledby={title} onKeyDown={(e) => e.key === 'Escape' && setHeld(null)}>
        <h2 id={title} className="fb-title" style={{ margin: 0 }}>
          Call anyway?
        </h2>
        <p style={{ margin: 0 }}>{held.words}</p>
        <div className="fb-hold__buttons">
          <Button variant="action" onClick={go}>
            Call anyway
          </Button>
          <Button autoFocus onClick={() => setHeld(null)}>
            Not now
          </Button>
        </div>
      </div>
    </div>
  );
}
