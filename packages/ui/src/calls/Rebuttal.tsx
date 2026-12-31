/** The card that comes up when they push back, and the buttons that bring one up by hand. */
import { BUTTONS, type RebuttalKind, USUAL } from '@fieldbook/core/rebuttals';
import { useId, useState } from 'react';
import type { Desk } from './useLine';
import type { Rebuttal } from './useRebuttal';

/** The ones he hears most stay out. The rest are behind More. */
const FRONT = 6;

export function RebuttalCard({ r, desk }: { r: Rebuttal; desk: Desk }) {
  const { card, ai } = r;
  if (!card) return null;
  const { notes } = desk.line;
  const off = card.kind === 'stop' && !desk.person.doNotCall && !/\bdnc\b/i.test(notes);
  return (
    <div className="fb-reb" role="status">
      <div className="fb-reb__top">
        <b>{USUAL[card.kind].label}</b>
        {card.said ? <span className="fb-reb__said">“{card.said}”</span> : null}
        <button type="button" className="fb-reb__x" aria-label="Close" onClick={r.close}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <p className="fb-reb__line">{card.line}</p>
      {ai ? (
        <p className="fb-reb__ai">
          <span className="fb-reb__tag">AI</span>
          {typeof ai === 'object' ? ai.line : <span className="fb-muted">{ai === 'writing' ? 'Writing one…' : ai === 'limit' ? 'The free limit is used up for now.' : 'Google stopped taking your key. Put it in again in Settings, Rebuttals.'}</span>}
        </p>
      ) : null}
      {card.more || off ? (
        <div className="fb-l__keys">
          {off ? (
            <button type="button" className="fb-l__key" onClick={() => desk.set('notes', notes.trim() ? `${notes.trim()} DNC` : 'DNC')}>
              Mark do not call
            </button>
          ) : null}
          {card.more ? (
            <button type="button" className="fb-l__link" onClick={r.another}>
              Another line
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const EAR = { loading: 'Getting ready to listen…', listening: 'Listening for pushback', paused: 'Paused, not listening', off: 'Can’t listen on this call. Tap one instead.' } as const;

/** What did they say? One tap for the ones he hears most. */
export function RebuttalButtons({ r }: { r: Rebuttal }) {
  const [all, setAll] = useState(false);
  const id = useId();
  const pick = (k: RebuttalKind) => (r.tap(k), setAll(false));
  return (
    <div className="fb-reb__keys" role="group" aria-labelledby={id}>
      <span className="fb-muted" id={id}>
        They said:
      </span>
      {(all ? BUTTONS : BUTTONS.slice(0, FRONT)).map((k) => (
        <button key={k} type="button" className="fb-l__key" aria-pressed={r.card?.kind === k} onClick={() => pick(k)}>
          {USUAL[k].label}
        </button>
      ))}
      <button type="button" className="fb-l__link fb-l__link--quiet" aria-expanded={all} aria-label={all ? 'Fewer answers' : 'More answers'} onClick={() => setAll((a) => !a)}>
        {all ? 'Fewer' : 'More'}
      </button>
      {r.ear ? <span className="fb-muted fb-small fb-reb__ear">{EAR[r.ear]}</span> : null}
    </div>
  );
}
