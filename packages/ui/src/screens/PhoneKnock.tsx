import { type ChangeSet, emptyChanges, RuleError } from '@fieldbook/core/booking';
import { formatDay, formatTime, toISODate } from '@fieldbook/core/dates';
import { doorAddress, type DoorAction, knockStats, newDoor, nextOpenDoor, type PlaceHit, placeProgress, progressText, resolveDoor, searchPlaces } from '@fieldbook/core/knock';
import { addApartments } from '@fieldbook/core/lookup';
import { applyChanges } from '@fieldbook/core/apply';
import type { Door, Place } from '@fieldbook/core/schema';
import { type ReactNode, useCallback, useDeferredValue, useId, useMemo, useRef, useState } from 'react';
import { AptTile } from '../components/AptTile';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon } from '../components/icons';
import { Segments } from '../components/Segments';
import type { Stat } from '../components/StatsBar';
import { type AppData, makeCtx } from '../data';
import { DOOR_STATE } from '../knock';
import { LookOnline } from '../lookup';
import { PhoneBoard } from './PhoneCalls';
import { AddPlace } from './AddPlace';
import { TeamDoorNote } from '../team/context';
import { PhoneScreen } from './PhoneScreen';

type Tab = 'houses' | 'apartments';
type Contact = { name: string; phone: string };
const NOBODY: Contact = { name: '', phone: '' };

const RESULTS: [DoorAction['kind'] & ('not_home' | 'come_back' | 'not_interested' | 'dont_knock'), string][] = [
  ['not_home', 'Not home'],
  ['come_back', 'Come back'],
  ['not_interested', 'Not interested'],
  ['dont_knock', "Don't knock"],
];

/** `startAt`: the door to open on, for the live card's Next door. */
export function PhoneKnock({ data, now, apply, startAt = null }: { data: AppData; now: Date; apply: (c: ChangeSet) => void; startAt?: PlaceHit | null }) {
  const [tab, setTab] = useState<Tab>('houses');
  const [placeId, setPlaceId] = useState<string | null>(startAt?.kind === 'apartment' ? startAt.placeId : null);
  const [find, setFind] = useState('');
  const searchBox = useRef<HTMLInputElement>(null);
  const query = useDeferredValue(find);
  /** What he picked from the search: the house or apartment to open on. */
  const [picked, setPicked] = useState<PlaceHit | null>(startAt);
  /** The door waiting for a seat on the two-day board. */
  const [booking, setBooking] = useState<Door | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  /** The Add a complex or street page is open. */
  const [adding, setAdding] = useState<Place['kind'] | null>(null);

  const sub = formatDay(toISODate(now));
  const stats = useMemo((): Stat[] => {
    const s = knockStats(data.doors, toISODate(now));
    return [
      { label: 'Doors', value: s.doors },
      { label: 'Talked', value: s.talked },
      { label: 'Booked', value: s.booked, good: true },
    ];
  }, [data.doors, now]);
  const leadsById = useMemo(() => new Map(data.leads.map((l) => [l.id, l])), [data.leads]);

  /** Runs the rule on a door and saves what it says. False means it was refused, and `said` tells why. */
  const act = useCallback(
    (door: Door, action: DoorAction): boolean => {
      const ctx = makeCtx(data, now);
      try {
        // A house he has not knocked before is added first, then the result goes on it.
        const known = data.doors.some((d) => d.id === door.id);
        const base = known ? data : applyChanges(data, { ...emptyChanges(), insert: { ...emptyChanges().insert, doors: [door] } });
        const { changes } = resolveDoor(door, action, base.doors, { ...data, routeDays: [], routeStops: [] }, ctx);
        const contact = { name: door.name, phone: door.phone };
        for (const u of changes.update.doors) if (u.id === door.id) Object.assign(u.patch, contact);
        if (!known) {
          const row = { ...door, ...changes.update.doors.find((u) => u.id === door.id)?.patch };
          changes.insert.doors.push(row);
          changes.update.doors = changes.update.doors.filter((u) => u.id !== door.id);
        }
        apply(changes);
        setSaid(null);
        return true;
      } catch (e) {
        if (!(e instanceof RuleError)) throw e;
        setSaid(e.message);
        return false;
      }
    },
    [apply, data, now],
  );

  const sitDown = (door: Door) => {
    if (act(door, { kind: 'sit_down' })) {
      setSaid(`${door.name} is on today's list in Field.`);
      return true;
    }
    return false;
  };
  const startBooking = (door: Door) => (door.name ? (setSaid(null), setBooking(door)) : setSaid('Add a name before booking.'));

  if (adding)
    return (
      <AddPlace
        data={data}
        now={now}
        apply={apply}
        layout="phone"
        kind={adding}
        onCancel={() => setAdding(null)}
        onDone={(id, text, kind) => {
          setAdding(null);
          setSaid(text);
          // A street of houses is knocked from the Houses tab, a complex has its own page.
          if (kind === 'complex') setPlaceId(id);
          else setTab('houses');
        }}
      />
    );
  if (booking)
    return (
      <PhoneScreen title={`Book ${booking.name}`} sub={booking.address} pill={null} onBack={() => setBooking(null)} backLabel="Knock">
        {said ? <Said text={said} /> : null}
        <PhoneBoard
          data={data}
          leadsById={leadsById}
          name={booking.name!}
          onBook={(s) => {
            if (!act(booking, { kind: 'book', day: s.day, slot: s.slot, seat: s.seat, exactTime: s.exact ?? null })) return;
            setBooking(null);
            setSaid(`${booking.name} is booked for ${formatDay(s.day)}${s.exact ? ` at ${formatTime(s.exact)}` : ''}.`);
          }}
        />
      </PhoneScreen>
    );

  const open = (hit: PlaceHit) => {
    setSaid(null);
    setFind('');
    setPicked(hit);
    if (hit.kind === 'complex' || hit.kind === 'apartment') setPlaceId(hit.placeId);
    else setTab('houses');
  };
  const place = data.places.find((p) => p.id === placeId);
  if (place) return <Apartments key={place.id} place={place} startAt={picked?.placeId === place.id ? picked.doorId : null} data={data} act={act} said={said} sitDown={sitDown} book={startBooking} now={now} apply={apply} onBack={() => (setSaid(null), setPicked(null), setPlaceId(null))} />;

  const search = (
    <input
      ref={searchBox}
      type="search"
      className="fb-field"
      aria-label="Find a house or apartment complex"
      placeholder="Find a house or complex"
      autoComplete="off"
      value={find}
      onChange={(e) => setFind(e.target.value)}
    />
  );
  if (find.trim())
    return (
      <PhoneScreen title="Knock" sub={sub} stats={stats}>
        {search}
        <Found hits={searchPlaces(query, data.places, data.doors)} onOpen={open} />
        <LookOnline
          find={find}
          data={data}
          now={now}
          apply={apply}
          layout="phone"
          onAdded={(placeId, kind, title, unit) =>
            open({ id: `${placeId}:${unit ?? ''}`, kind: kind === 'complex' ? 'complex' : unit ? 'house' : 'street', placeId, doorId: null, unit, title, sub: '', status: null })
          }
        />
      </PhoneScreen>
    );

  const picker = (
    <Segments
      label="What are you knocking"
      value={tab}
      onChange={(t) => (setSaid(null), setTab(t))}
      options={[
        { id: 'houses', label: 'Houses' },
        { id: 'apartments', label: 'Apartments' },
      ]}
    />
  );
  const segments = (
    <>
      {search}
      {picker}
    </>
  );
  const at = picked && (picked.kind === 'house' || picked.kind === 'street') ? picked : null;
  // Someone's first day: no street to stand on yet.
  if (tab === 'houses' && !at && !data.places.some((p) => p.kind === 'street'))
    return (
      <PhoneScreen title="Knock" sub={sub} stats={stats}>
        {segments}
        {said ? <Said text={said} /> : null}
        <p className="fb-muted">Your streets show here. Add the one you’re on, or search for a house above.</p>
        <Button variant="dashed" style={{ minHeight: 48 }} onClick={() => (setSaid(null), setAdding('street'))}>
          Add a street
        </Button>
      </PhoneScreen>
    );
  return tab === 'houses' ? (
    <Houses key={at?.id} startAt={at} sub={sub} stats={stats} segments={segments} data={data} now={now} act={act} said={said} sitDown={sitDown} book={startBooking} />
  ) : (
    <PhoneScreen title="Knock" sub={sub} stats={stats}>
      {segments}
      {data.places
        .filter((p) => p.kind === 'complex' && !p.archived_at)
        .map((p) => (
          <PlaceCard key={p.id} place={p} doors={data.doors} onOpen={() => setPlaceId(p.id)} />
        ))}
      <Button variant="dashed" style={{ minHeight: 48 }} onClick={() => (setSaid(null), setAdding('complex'))}>
        Add an apartment complex
      </Button>
    </PhoneScreen>
  );
}

function Found({ hits, onOpen }: { hits: readonly PlaceHit[]; onOpen: (h: PlaceHit) => void }) {
  if (!hits.length) return <p className="fb-muted">None of your saved places match that.</p>;
  return (
    <div>
      {hits.map((h) => (
        <button key={h.id} type="button" className="fb-line" style={{ minHeight: 60 }} onClick={() => onOpen(h)}>
          <span className="fb-line__icon">
            <Icon name={h.kind === 'complex' || h.kind === 'apartment' ? 'building' : 'knock'} />
          </span>
          <span className="fb-line__main">
            <span className="fb-line__name">{h.title}</span>
            <span className="fb-muted fb-line__sub">{h.sub}</span>
          </span>
          {h.status ? <Chip tone={DOOR_STATE[h.status][1]}>{DOOR_STATE[h.status][0]}</Chip> : null}
        </button>
      ))}
    </div>
  );
}

function Said({ text }: { text: string }) {
  return (
    <div className="fb-said" role="status">
      {text}
    </div>
  );
}

interface DoorTools {
  act: (door: Door, action: DoorAction) => boolean;
  said: string | null;
  sitDown: (door: Door) => boolean;
  book: (door: Door) => void;
}

/** Name, phone, and the four results. The same block at a house and in the apartment sheet. */
function DoorForm({ contact, onContact, onResult }: { contact: Contact; onContact: (c: Contact) => void; onResult: (kind: (typeof RESULTS)[number][0]) => void }) {
  const id = useId();
  return (
    <>
      <div className="fb-two">
        <div>
          <label className="fb-field-label" htmlFor={`${id}n`}>
            Name
          </label>
          <input id={`${id}n`} className="fb-field" autoComplete="off" value={contact.name} onChange={(e) => onContact({ ...contact, name: e.target.value })} />
        </div>
        <div>
          <label className="fb-field-label" htmlFor={`${id}p`}>
            Phone
          </label>
          <input id={`${id}p`} className="fb-field fb-mono" inputMode="tel" autoComplete="off" value={contact.phone} onChange={(e) => onContact({ ...contact, phone: e.target.value })} />
        </div>
      </div>
      <div className="fb-two">
        {RESULTS.map(([kind, label]) => (
          <Button key={kind} onClick={() => onResult(kind)}>
            {label}
          </Button>
        ))}
      </div>
    </>
  );
}

const withContact = (door: Door, c: Contact): Door => ({ ...door, name: c.name.trim() || null, phone: c.phone.trim() || null });

function Houses({ startAt, sub, stats, segments, data, now, act, said, sitDown, book }: DoorTools & { startAt: PlaceHit | null; sub: string; stats: Stat[]; segments: ReactNode; data: AppData; now: Date }) {
  const street = data.places.find((p) => (startAt ? p.id === startAt.placeId : p.kind === 'street'))!;
  const log = useMemo(
    () => data.doors.filter((d) => d.place_id === street.id).sort((a, b) => Number(b.unit) - Number(a.unit)),
    [data.doors, street.id],
  );
  // Location fills this in once Phase 6b is built. Until then: the next house up the street.
  // A street he just added has no houses yet, so he types the first number.
  const [num, setNum] = useState<number | null>(() => parseInt(startAt?.unit ?? '', 10) || (log[0] ? Number(log[0].unit) + 2 : null));
  const [typed, setTyped] = useState('');
  const numId = useId();
  const [contact, setContact] = useState<Contact>(() => {
    const known = log.find((d) => d.unit === startAt?.unit);
    return known ? { name: known.name ?? '', phone: known.phone ?? '' } : NOBODY;
  });

  const go = (n: number) => {
    const known = log.find((d) => d.unit === String(n));
    setNum(n);
    setContact(known ? { name: known.name ?? '', phone: known.phone ?? '' } : NOBODY);
  };
  const door = (): Door => {
    const known = log.find((d) => d.unit === String(num));
    const fresh = known ?? ({ come_back_date: null, last_knock_at: null, notes: null, lead_id: null, ...newDoor(street, { unit: String(num), at: street.lat !== null && street.lng !== null ? { lat: street.lat, lng: street.lng } : null }, data.doors, makeCtx(data, now)) } as Door);
    return withContact(fresh, contact);
  };

  if (num === null)
    return (
      <PhoneScreen title="Knock" sub={sub} stats={stats}>
        {segments}
        <form
          className="fb-card fb-stack"
          aria-label="First house"
          onSubmit={(e) => {
            e.preventDefault();
            const n = parseInt(typed, 10);
            if (n > 0) go(n);
          }}
        >
          <div className="fb-big">{street.name}</div>
          <div className="fb-numgo">
            <div>
              <label className="fb-field-label" htmlFor={numId}>
                House number
              </label>
              <input id={numId} className="fb-field fb-mono" inputMode="numeric" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value.replace(/\D/g, '').slice(0, 6))} />
            </div>
            <Button type="submit" variant="action" disabled={!Number(typed)}>
              Start here
            </Button>
          </div>
        </form>
      </PhoneScreen>
    );

  return (
    <PhoneScreen
      title="Knock"
      sub={sub}
      stats={stats}
      bar={
        <>
          <Button variant="primary" style={{ flex: 1.2, minHeight: 48 }} onClick={() => book(door())}>
            Book another day
          </Button>
          <Button variant="action" style={{ flex: 1 }} onClick={() => sitDown(door()) && go(num + 2)}>
            Sit down now
          </Button>
        </>
      }
    >
      {segments}
      <section className="fb-card fb-stack" aria-label="This house">
        <div className="fb-phone__row" style={{ gap: 8 }}>
          <div style={{ flex: 1 }}>
            <div className="fb-big" aria-live="polite">
              {num} {street.name}
            </div>
            <div className="fb-muted fb-phone__small">Use − and + to change the house</div>
          </div>
          <Button className="fb-btn--square" aria-label="House before" onClick={() => go(num - 2)}>
            <Icon name="minus" strokeWidth={2.2} />
          </Button>
          <Button className="fb-btn--square" aria-label="Next house" onClick={() => go(num + 2)}>
            <Icon name="plus" strokeWidth={2.2} />
          </Button>
        </div>
        {log.some((d) => d.unit === String(num) && d.status !== 'open') ? null : <TeamDoorNote address={doorAddress(street, String(num))} />}
        <DoorForm contact={contact} onContact={setContact} onResult={(kind) => act(door(), { kind }) && go(num + 2)} />
        {said ? <Said text={said} /> : null}
      </section>
      <div className="fb-phone__between" style={{ marginTop: 4 }}>
        <span className="fb-label">This street</span>
        <span className="fb-muted fb-phone__small">Tap one to change it</span>
      </div>
      <div>
        {log.map((d) => {
          const [state, tone] = DOOR_STATE[d.status];
          return (
            <button key={d.id} type="button" className="fb-line" style={{ minHeight: 52 }} onClick={() => go(Number(d.unit))}>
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
      </div>
    </PhoneScreen>
  );
}

function PlaceCard({ place, doors, onOpen }: { place: Place; doors: readonly Door[]; onOpen: () => void }) {
  const p = placeProgress(doors.filter((d) => d.place_id === place.id));
  return (
    <button type="button" className="fb-card fb-phone__row" style={{ gap: 12, textAlign: 'left', cursor: 'pointer' }} onClick={onOpen}>
      <span className="fb-line__icon">
        <Icon name="building" />
      </span>
      <span className="fb-line__main">
        <span className="fb-line__name">{place.name}</span>
        <span className="fb-muted fb-line__sub">{place.address}</span>
        <span className="fb-line__sub">{progressText(p)}</span>
      </span>
      {p.booked ? <Chip tone="spot">{p.booked} booked</Chip> : null}
    </button>
  );
}

function Apartments({ place, startAt, data, now, apply, act, said, sitDown, book, onBack }: DoorTools & { place: Place; startAt: string | null; data: AppData; now: Date; apply: (c: ChangeSet) => void; onBack: () => void }) {
  const buildings = place.buildings?.split(',') ?? [];
  const first = data.doors.find((d) => d.id === startAt);
  const [building, setBuilding] = useState<string | null>(first ? first.building : (buildings[0] ?? null));
  const [selected, setSelected] = useState<string | null>(first?.id ?? null);
  const [contact, setContact] = useState<Contact>(first ? { name: first.name ?? '', phone: first.phone ?? '' } : NOBODY);

  const all = useMemo(() => data.doors.filter((d) => d.place_id === place.id), [data.doors, place.id]);
  const units = useMemo(() => all.filter((d) => d.building === building), [all, building]);
  const floors = useMemo(() => {
    const byFloor = new Map<string, Door[]>();
    for (const d of units) {
      // "204" is on floor 2. "12" and "B4" don't say.
      const floor = /^\d{3,}$/.test(d.unit) ? d.unit.slice(0, -2) : '';
      const list = byFloor.get(floor);
      if (list) list.push(d);
      else byFloor.set(floor, [d]);
    }
    return [...byFloor];
  }, [units]);
  const progress = placeProgress(all);
  const door = units.find((d) => d.id === selected);

  const pick = useCallback(
    (id: string | null) => {
      const d = units.find((u) => u.id === id);
      setSelected(id);
      setContact(d ? { name: d.name ?? '', phone: d.phone ?? '' } : NOBODY);
    },
    [units],
  );
  // The result is saved, so go straight to the next apartment nobody has knocked.
  const next = () => pick(nextOpenDoor(units, selected!)?.id ?? null);

  const [adding, setAdding] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const addId = useId();
  const add = () => {
    try {
      const { openId, changes } = addApartments(place, adding, building, data.doors, makeCtx(data, now));
      const known = units.find((d) => d.id === openId);
      apply(changes);
      setAdding('');
      setProblem(null);
      setSelected(openId);
      setContact(known ? { name: known.name ?? '', phone: known.phone ?? '' } : NOBODY);
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
      setProblem(e.message);
    }
  };

  return (
    <PhoneScreen title={place.name} sub={progress.total ? `${progress.knocked} of ${progress.total} knocked` : progressText(progress)} pill={null} onBack={onBack} backLabel="Knock">
      {buildings.length > 1 && buildings.length <= 3 ? (
        <Segments label="Building" value={building!} onChange={(b) => (setBuilding(b), pick(null))} options={buildings.map((b) => ({ id: b, label: `Bldg ${b}` }))} />
      ) : null}
      {floors.map(([floor, list]) => (
        <div key={floor}>
          <div className="fb-muted fb-phone__small" style={{ fontWeight: 600, marginBottom: 5 }}>
            {floor ? `Floor ${floor}` : 'Apartments'}
          </div>
          <div className="fb-tiles">
            {list.map((d) => (
              <AptTile key={d.id} id={d.id} unit={d.unit} status={d.status} selected={d.id === selected} onPick={pick} />
            ))}
          </div>
        </div>
      ))}
      {door ? null : (
        <form className="fb-stack" aria-label="Add apartments" onSubmit={(e) => (e.preventDefault(), add())}>
          {all.length ? null : <p className="fb-muted">No apartments here yet. Add the numbers on the doors.</p>}
          <div className="fb-numgo">
            <div>
              <label className="fb-field-label" htmlFor={addId}>
                Add apartments
              </label>
              <input id={addId} className="fb-field fb-mono" autoComplete="off" autoCapitalize="characters" placeholder="12 or 101-112" value={adding} onChange={(e) => (setProblem(null), setAdding(e.target.value))} />
            </div>
            <Button type="submit" disabled={!adding.trim()}>
              Add
            </Button>
          </div>
          {problem ? <Said text={problem} /> : null}
        </form>
      )}
      {/* Keeps the last floor clear of the sheet. */}
      {door ? <div style={{ height: 300 }} /> : null}
      {door ? (
        <div className="fb-sheet" role="dialog" aria-label={`Apartment ${door.unit}`}>
          <div className="fb-phone__between" style={{ alignItems: 'center' }}>
            <span className="fb-phone__title">
              Apt {door.building}
              {door.unit}
            </span>
            <Button onClick={() => pick(null)}>Close</Button>
          </div>
          {said ? <Said text={said} /> : null}
          {door.status === 'open' ? <TeamDoorNote address={door.address} /> : null}
          <DoorForm contact={contact} onContact={setContact} onResult={(kind) => act(withContact(door, contact), { kind }) && next()} />
          <div className="fb-row">
            <Button variant="primary" style={{ flex: 1.2, minHeight: 48 }} onClick={() => book(withContact(door, contact))}>
              Book another day
            </Button>
            <Button variant="action" onClick={() => sitDown(withContact(door, contact)) && pick(null)}>
              Sit down now
            </Button>
          </div>
        </div>
      ) : null}
    </PhoneScreen>
  );
}
