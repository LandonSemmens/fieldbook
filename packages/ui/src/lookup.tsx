/**
 * "Look online" under the Knock search, on both apps. Nothing is sent until he
 * taps it: the same box also finds people by name and phone.
 */
import { addPlace, canLookUp, lookNear, lookupUrl, type OnlinePlace, placeByHand, readLookup, splitNumber } from '@fieldbook/core/lookup';
import type { ChangeSet } from '@fieldbook/core/booking';
import type { Place } from '@fieldbook/core/schema';
import { useRef, useState } from 'react';
import { Button } from './components/Button';
import { Icon } from './components/icons';
import { type AppData, makeCtx } from './data';

type Answer = { text: string; state: 'busy' } | { text: string; state: 'failed' } | { text: string; state: 'done'; found: OnlinePlace[] };

export function LookOnline({
  find,
  data,
  now,
  apply,
  onAdded,
  layout,
}: {
  find: string;
  data: AppData;
  now: Date;
  apply: (c: ChangeSet) => void;
  /** Saved. `unit` is the house number he typed, for a street. */
  onAdded: (placeId: string, kind: Place['kind'], name: string, unit: string | null) => void;
  layout: 'phone' | 'desktop';
}) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const latest = useRef(0);
  const text = find.trim();
  if (!canLookUp(text)) return null;
  // An answer only counts for the words it was asked with.
  const shown = answer?.text === text ? answer : null;
  const name = splitNumber(text).name;

  const look = async () => {
    const turn = ++latest.current;
    setAnswer({ text, state: 'busy' });
    let next: Answer;
    try {
      const res = await fetch(lookupUrl(text, lookNear(data.places)), { signal: AbortSignal.timeout(12_000), referrerPolicy: 'no-referrer', credentials: 'omit' });
      if (!res.ok) throw new Error(String(res.status));
      next = { text, state: 'done', found: readLookup(await res.json(), text, data.places) };
    } catch {
      next = { text, state: 'failed' };
    }
    if (turn === latest.current) setAnswer(next);
  };
  const add = (p: OnlinePlace) => {
    const { placeId, changes } = addPlace(p, data.places, makeCtx(data, now));
    apply(changes);
    onAdded(placeId, p.kind, p.name, p.unit);
  };

  if (!shown || shown.state === 'busy')
    return (
      <Button style={{ minHeight: layout === 'phone' ? 48 : 40 }} disabled={shown !== null} onClick={look}>
        {shown ? 'Looking…' : `Look online for “${name}”`}
      </Button>
    );
  return (
    <section className="fb-online" aria-label="Found online">
      {shown.state === 'failed' ? (
        <>
          <p className="fb-muted" role="status">
            The map didn't answer. Check your internet.
          </p>
          <Button onClick={look}>Try again</Button>
        </>
      ) : (
        <>
          <div className="fb-label" role="status">
            {shown.found.length ? 'Found online. Pick one to save it' : 'Nothing new on the map'}
          </div>
          {shown.found.map((p) => (
            <button key={p.id} type="button" className="fb-line" style={{ minHeight: 60 }} onClick={() => add(p)}>
              <span className="fb-line__icon">
                <Icon name={p.kind === 'complex' ? 'building' : 'knock'} />
              </span>
              <span className="fb-line__main">
                <span className="fb-line__name">{p.unit ? `${p.unit} ${p.name}` : p.name}</span>
                <span className="fb-muted fb-line__sub">{p.sub}</span>
              </span>
              <Icon name="plus" size={18} strokeWidth={2.2} />
            </button>
          ))}
        </>
      )}
      <div className="fb-muted fb-small">Not on the map? Save “{name}” yourself as a:</div>
      <div className="fb-two">
        <Button onClick={() => add(placeByHand(text, 'complex'))}>Complex</Button>
        <Button onClick={() => add(placeByHand(text, 'street'))}>Street</Button>
      </div>
      <div className="fb-muted fb-small">Map data from OpenStreetMap contributors</div>
    </section>
  );
}
