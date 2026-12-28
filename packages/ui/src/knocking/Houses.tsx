/**
 * Knocking a street, house by house (boards: PhoneKnock). The street and the
 * number come from where he is standing when he asks for it, and + and - walk
 * up the same side. It works without a location: he types them.
 */
import { addPlace } from '@fieldbook/core/lookup';
import { removeDoor } from '@fieldbook/core/places-edit';
import { type DoorAction, doorAddress, isDontKnock, newDoor, placeProgress } from '@fieldbook/core/knock';
import { readReverse, reverseUrl, savedStreet, locateHere, otherSide } from '@fieldbook/core/where';
import type { LatLng } from '@fieldbook/core/route';
import type { Door, Place } from '@fieldbook/core/schema';
import { useId, useMemo, useRef, useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon } from '../components/icons';
import { SureButton } from '../components/Sure';
import { type AppData, makeCtx } from '../data';
import { DOOR_STATE } from '../knock';
import { type Contact, DoorPanel, NOBODY } from './DoorPanel';
import { HERE_WORDS, pinOf, useHere } from './here';
import { KnockStatus } from './Status';
import './knock.css';
import type { KnockWork } from './work';

export interface HousesProps {
  data: AppData;
  now: Date;
  work: KnockWork;
  layout: 'phone' | 'desktop';
  /** Open on this street (a search hit, or the street he was just on). */
  streetId: string | null;
  onStreet: (id: string | null) => void;
  /** Open on this house number. */
  startAt?: string | null;
  onBook: (door: Door) => void;
  onSit: (door: Door) => boolean;
  onAddStreet: () => void;
  onChooseStreet: () => void;
  /** Takes the street off his list. */
  onTakeOff?: (place: Place) => void;
  /** Opens a saved person from the called-before card. */
  onOpenPerson?: (leadId: string) => void;
}

const asNumber = (s: string | null | undefined) => {
  const n = parseInt(s ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

export function Houses(p: HousesProps) {
  const { data, now, work, layout } = p;
  const streets = useMemo(() => data.places.filter((x) => x.kind === 'street' && !x.archived_at), [data.places]);
  const street = streets.find((s) => s.id === p.streetId) ?? streets[0] ?? null;
  const log = useMemo(
    () => (street ? data.doors.filter((d) => d.place_id === street.id && !d.removed_at).sort((a, b) => Number(b.unit) - Number(a.unit)) : []),
    [data.doors, street],
  );
  const [num, setNum] = useState<number | null>(() => asNumber(p.startAt) ?? (log[0] ? Number(log[0].unit) + 2 : null));
  const [contact, setContact] = useState<Contact>(() => {
    const known = log.find((d) => d.unit === p.startAt);
    return known ? { name: known.name ?? '', phone: known.phone ?? '' } : NOBODY;
  });
  /** Where he stood when he asked, for the pin of the house he is at. */
  const [pin, setPin] = useState<{ at: LatLng; num: number | null } | null>(null);
  const [near, setNear] = useState<string | null>(null);
  const [offline, setOffline] = useState<{ at: LatLng; state: 'idle' | 'busy' | 'failed' | 'none' } | null>(null);
  const { here, ask } = useHere();
  const turn = useRef(0);
  const numId = useId();

  const known = log.find((d) => d.unit === String(num));
  const go = (n: number | null) => {
    const k = n === null ? undefined : log.find((d) => d.unit === String(n));
    setNum(n);
    setContact(k ? { name: k.name ?? '', phone: k.phone ?? '' } : NOBODY);
    work.clear();
  };
  const door = (): Door | null => {
    if (!street || num === null) return null;
    const fresh =
      known ??
      ({
        come_back_date: null,
        last_knock_at: null,
        notes: null,
        lead_id: null,
        hidden_at: null,
        knocks: null,
        removed_at: null,
        ...newDoor(street, { unit: String(num), at: pin && pin.num === num ? pinOf(pin.at) : street.lat !== null && street.lng !== null ? { lat: street.lat, lng: street.lng } : null }, data.doors, makeCtx(data, now)),
      } as Door);
    return { ...fresh, name: contact.name.trim() || null, phone: contact.phone.trim() || null };
  };
  const label = (what: string) => `${num} ${street?.name.split(',')[0]}: ${what}`;
  const mark = (action: DoorAction, what: string, next = true) => {
    const d = door();
    if (d && work.act(d, action, label(what)) && next && num !== null) go(num + 2);
  };

  /** "Use my location": his own streets first, the map only if he taps for it. */
  const locate = async () => {
    const mine = ++turn.current;
    setOffline(null);
    const at = await ask();
    if (!at || mine !== turn.current) return;
    const spot = locateHere(at, data.places, data.doors);
    if (spot) {
      p.onStreet(spot.place.id);
      setPin({ at, num: spot.number });
      setNear(spot.meters === null ? `You are on ${spot.place.name.split(',')[0]}. Type the house number.` : `You are near ${spot.number} ${spot.place.name.split(',')[0]}.`);
      const k = spot.number === null ? undefined : data.doors.find((d) => d.place_id === spot.place.id && !d.removed_at && d.unit === String(spot.number));
      setNum(spot.number);
      setContact(k ? { name: k.name ?? '', phone: k.phone ?? '' } : NOBODY);
      work.clear();
    } else {
      setNear(null);
      setOffline({ at, state: 'idle' });
    }
  };

  /** Only now does anything leave the phone: where he is, and nothing else. */
  const findOnline = async () => {
    if (!offline) return;
    const { at } = offline;
    setOffline({ at, state: 'busy' });
    try {
      const res = await fetch(reverseUrl(at), { signal: AbortSignal.timeout(12_000), referrerPolicy: 'no-referrer', credentials: 'omit' });
      if (!res.ok) throw new Error(String(res.status));
      const found = readReverse(await res.json());
      if (!found) return setOffline({ at, state: 'none' });
      let placeId = savedStreet(found, data.places)?.id;
      if (!placeId) {
        const added = addPlace({ id: 'here', kind: 'street', name: found.name, address: null, sub: '', at: found.at, unit: null }, data.places, makeCtx(data, now));
        work.save(`added ${found.name.split(',')[0]}`, () => added.changes);
        placeId = added.placeId;
      }
      p.onStreet(placeId);
      setPin({ at, num: found.number });
      setNum(found.number);
      setContact(NOBODY);
      setNear(found.number ? `You are near ${found.number} ${found.name.split(',')[0]}.` : `You are on ${found.name.split(',')[0]}. Type the house number.`);
      setOffline(null);
    } catch {
      setOffline({ at, state: 'failed' });
    }
  };

  const locateButton = (
    <Button className="fb-knock__where" disabled={here.state === 'asking'} onClick={() => void locate()}>
      <Icon name="field" size={18} />
      {here.state === 'asking' ? 'Finding you…' : 'My location'}
    </Button>
  );
  const located = (
      <div role="status" className="fb-knock__near">
        {here.state === 'denied' || here.state === 'failed' ? <p className="fb-muted fb-small">{HERE_WORDS[here.state]}</p> : null}
        {near ? <p className="fb-small">{near}</p> : null}
        {offline ? (
          <div className="fb-stack">
            <p className="fb-muted fb-small">{offline.state === 'none' ? 'The map has no street here. Add the street yourself.' : offline.state === 'failed' ? 'The map didn’t answer. Check your internet, or add the street yourself.' : 'None of your streets is near you.'}</p>
            <div className="fb-two">
              <Button disabled={offline.state === 'busy'} onClick={() => void findOnline()}>
                {offline.state === 'busy' ? 'Looking…' : 'Find the street online'}
              </Button>
              <Button onClick={p.onAddStreet}>Add a street</Button>
            </div>
            <p className="fb-muted fb-small">Finding it online sends only where you are. No names, numbers or phones.</p>
          </div>
        ) : null}
      </div>
  );

  if (!street)
    return (
      <div className="fb-stack">
        <p className="fb-muted">Your streets show here. Use your location to start on the street you’re on, or add one.</p>
        {locateButton}
        {located}
        <Button variant="dashed" style={{ minHeight: 48 }} onClick={p.onAddStreet}>
          Add a street
        </Button>
        <KnockStatus work={work} />
      </div>
    );

  const blocked = isDontKnock(num === null ? '' : doorAddress(street, String(num)), data.doors);
  const progress = placeProgress(log);
  const body = (
    <>
      <section className="fb-card fb-stack" aria-label="This house">
        <div className="fb-phone__row" style={{ gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="fb-big fb-knock__street">{street.name.split(',')[0]}</div>
            <div className="fb-muted fb-phone__small">{progress.total ? `${progress.knocked} of ${progress.total} knocked${progress.booked ? `, ${progress.booked} booked` : ''}` : 'No houses yet'}</div>
          </div>
          {streets.length > 1 || layout === 'phone' ? <Button onClick={p.onChooseStreet}>Change street</Button> : null}
        </div>
        <div className="fb-numpick">
          <Button className="fb-btn--square fb-btn--big" aria-label="House before" disabled={num === null || num <= 2} onClick={() => num !== null && go(Math.max(1, num - 2))}>
            <Icon name="minus" strokeWidth={2.4} />
          </Button>
          <div className="fb-numpick__n">
            <label className="fb-field-label" htmlFor={numId}>
              House number
            </label>
            <input id={numId} className="fb-field fb-mono fb-numpick__input" inputMode="numeric" autoComplete="off" value={num ?? ''} onChange={(e) => go(asNumber(e.target.value.replace(/\D/g, '').slice(0, 6)))} />
          </div>
          <Button className="fb-btn--square fb-btn--big" aria-label="Next house" disabled={num === null} onClick={() => num !== null && go(num + 2)}>
            <Icon name="plus" strokeWidth={2.4} />
          </Button>
        </div>
        <div className="fb-knock__side">
        <div className="fb-seg fb-seg--small" role="group" aria-label="Side of the street">
          <button type="button" className="fb-seg__btn" aria-pressed={num !== null && num % 2 === 0} disabled={num === null} onClick={() => num !== null && num % 2 !== 0 && go(otherSide(num))}>
            Even side
          </button>
          <button type="button" className="fb-seg__btn" aria-pressed={num !== null && num % 2 === 1} disabled={num === null} onClick={() => num !== null && num % 2 === 0 && go(otherSide(num))}>
            Odd side
          </button>
        </div>
        {locateButton}
        </div>
        {located}
        {num === null ? (
          <p className="fb-muted">Type the house number, or use your location.</p>
        ) : (
          <DoorPanel
            data={data}
            onOpenPerson={p.onOpenPerson}
            key={`${street.id}:${num}`}
            contact={contact}
            onContact={setContact}
            blocked={blocked}
            address={doorAddress(street, String(num))}
            fresh={!known || known.status === 'open'}
            now={now}
            onResult={(a) => mark(a, a.kind === 'come_back' ? 'Come back' : a.kind === 'not_home' ? 'Not home' : a.kind === 'not_interested' ? 'Not interested' : 'Don’t knock')}
            onBook={() => {
              const d = door();
              if (d) p.onBook(d);
            }}
            onSit={() => {
              const d = door();
              if (d && p.onSit(d)) go(num + 2);
            }}
            onLift={() => {
              const d = door();
              if (d && work.act(d, { kind: 'clear' }, label('lifted Don’t knock'))) go(num);
            }}
            onRemove={known ? () => work.save(label('took it off the list'), () => removeDoor(known, makeCtx(data, now))) && go(num) : undefined}
          />
        )}
        <KnockStatus work={work} />
      </section>
      <div className="fb-phone__between" style={{ marginTop: 4 }}>
        <span className="fb-label">This street</span>
        <span className="fb-muted fb-phone__small">Tap one to change it</span>
      </div>
      <div>
        {log.map((d) => {
          const [state, tone] = DOOR_STATE[d.status];
          return (
            <button key={d.id} type="button" className="fb-line" style={{ minHeight: 52 }} aria-current={String(num) === d.unit ? 'true' : undefined} onClick={() => go(Number(d.unit))}>
              <span className="fb-mono" style={{ width: 44, fontWeight: 600 }}>
                {d.unit}
              </span>
              <span className="fb-line__main" style={{ fontWeight: 600 }}>
                {d.name ?? 'No name'}
              </span>
              <Chip tone={tone}>{state}</Chip>
            </button>
          );
        })}
        {log.length === 0 ? <p className="fb-muted">No houses on this street yet. Mark the first one above.</p> : null}
      </div>
      {p.onTakeOff ? (
        <SureButton sure={`Tap again: take ${street.name.split(',')[0]} off your list`} onSure={() => p.onTakeOff!(street)}>
          Take this street off my list
        </SureButton>
      ) : null}
    </>
  );
  return body;
}
