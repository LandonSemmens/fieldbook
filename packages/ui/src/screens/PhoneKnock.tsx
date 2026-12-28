import { formatDay, formatTime, toISODate } from '@fieldbook/core/dates';
import { type DoorAction, knockStats, type PlaceHit, placeProgress, progressText, searchPlaces, tryAgainList } from '@fieldbook/core/knock';
import { takeOffList } from '@fieldbook/core/places-edit';
import type { Door, Place } from '@fieldbook/core/schema';
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon } from '../components/icons';
import { Segments } from '../components/Segments';
import { ShowMoreButton, useShown } from '../components/ShowMore';
import type { Stat } from '../components/StatsBar';
import { type AppData, makeCtx } from '../data';
import type { LiveData } from '../live';
import { DOOR_STATE } from '../knock';
import { useApartments } from '../knocking/Apartments';
import { GapDoors } from '../knocking/GapDoors';
import { Houses } from '../knocking/Houses';
import { ManagePlace, OffList } from '../knocking/ManagePlace';
import { KnockStatus } from '../knocking/Status';
import { TryAgain } from '../knocking/TryAgain';
import { WeekLine } from '../knocking/Week';
import { useKnockWork } from '../knocking/work';
import { LookOnline } from '../lookup';
import { PhoneBoard } from '../calls/PhoneBoard';
import { AddPlace } from './AddPlace';
import { PhoneScreen } from './PhoneScreen';

type Tab = 'houses' | 'apartments' | 'try';
/** A page inside Knock, over the tab it was opened from. */
type Page = { kind: 'streets' } | { kind: 'complex'; id: string; door: string | null } | { kind: 'manage'; id: string } | { kind: 'add'; place: Place['kind'] } | null;

export function PhoneKnock({ data, now, live, onOpen, start, openAt = null }: { data: AppData; now: Date; live: Pick<LiveData, 'apply' | 'update'>; onOpen: (leadId: string) => void; /** Open on the Try again list (from the doors-to-try row in Field). */ start?: 'try'; /** The door to open on, for the live card's Next door. */ openAt?: PlaceHit | null }) {
  const [tab, setTab] = useState<Tab>(start ?? 'houses');
  const inComplex = openAt?.kind === 'apartment' || openAt?.kind === 'complex';
  const [page, setPage] = useState<Page>(openAt && inComplex ? { kind: 'complex', id: openAt.placeId, door: openAt.doorId } : null);
  const [streetId, setStreetId] = useState<string | null>(openAt && !inComplex ? openAt.placeId : null);
  /** The house number a search or a try-again tap opened on. */
  const [startAt, setStartAt] = useState<string | null>(openAt && !inComplex ? openAt.unit : null);
  const [find, setFind] = useState('');
  const searchBox = useRef<HTMLInputElement>(null);
  const query = useDeferredValue(find);
  /** The door waiting for a seat on the two-day board. */
  const [booking, setBooking] = useState<Door | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const work = useKnockWork(data, now, live);
  const leadsById = useMemo(() => new Map(data.leads.map((l) => [l.id, l])), [data.leads]);
  const tries = useMemo(() => tryAgainList(data).filter((t) => t.how === 'knock').length, [data]);

  const sub = formatDay(toISODate(now));
  const stats = useMemo((): Stat[] => {
    const s = knockStats(data.doors, toISODate(now));
    return [
      { label: 'Doors', value: s.doors },
      { label: 'Talked', value: s.talked },
      { label: 'Booked', value: s.booked, good: true },
    ];
  }, [data.doors, now]);

  const sitDown = (door: Door): boolean => {
    if (!work.act(door, { kind: 'sit_down' }, `${door.address}: sat down with ${door.name ?? 'them'}`)) return false;
    setSaid(`${door.name} is on today’s list.`);
    return true;
  };
  const startBooking = (door: Door) => {
    if (!door.name) return work.say('Add a name before booking.');
    work.clear();
    setSaid(null);
    setBooking(door);
  };
  const back = () => (setPage(null), setSaid(null), work.clear());

  /** Open a house or apartment: from a search hit or the Try again list. */
  const openDoor = (placeId: string, doorId: string | null, unit: string | null) => {
    const place = data.places.find((p) => p.id === placeId);
    if (!place) return;
    setSaid(null);
    setFind('');
    work.clear();
    if (place.kind === 'complex') setPage({ kind: 'complex', id: place.id, door: doorId });
    else {
      setTab('houses');
      setStreetId(place.id);
      setStartAt(unit);
      setPage(null);
    }
  };
  const open = (hit: PlaceHit) => openDoor(hit.placeId, hit.doorId, hit.unit);

  if (page?.kind === 'add')
    return (
      <AddPlace
        data={data}
        now={now}
        apply={live.apply}
        layout="phone"
        kind={page.place}
        onCancel={back}
        onDone={(id, text, kind) => {
          setSaid(text);
          if (kind === 'complex') setPage({ kind: 'complex', id, door: null });
          else (setTab('houses'), setStreetId(id), setStartAt(null), setPage(null));
        }}
      />
    );
  if (booking)
    return (
      <PhoneScreen title={`Book ${booking.name}`} sub={booking.address} pill={null} onBack={() => setBooking(null)} backLabel="Knock">
        <KnockStatus work={work} />
        <PhoneBoard
          data={data}
          leadsById={leadsById}
          name={booking.name!}
          onBook={(s) => {
            const action: DoorAction = { kind: 'book', day: s.day, slot: s.slot, seat: s.seat, exactTime: s.exact ?? null };
            if (!work.act(booking, action, `${booking.address}: booked ${booking.name}`)) return;
            setBooking(null);
            setSaid(`${booking.name} is booked for ${formatDay(s.day)}${s.exact ? ` at ${formatTime(s.exact)}` : ''}.`);
          }}
        />
      </PhoneScreen>
    );
  if (page?.kind === 'streets')
    return (
      <PhoneScreen title="Streets" sub="Pick the one you’re on" pill={null} onBack={back} backLabel="Knock">
        <StreetRows streets={data.places.filter((p) => p.kind === 'street' && !p.archived_at)}>
          {(p) => {
            const n = placeProgress(data.doors.filter((d) => d.place_id === p.id));
            return (
              <button
                key={p.id}
                type="button"
                className="fb-line"
                style={{ minHeight: 60 }}
                aria-current={p.id === streetId ? 'true' : undefined}
                onClick={() => (setStreetId(p.id), setStartAt(null), setTab('houses'), setPage(null), work.clear())}
              >
                <span className="fb-line__icon">
                  <Icon name="knock" />
                </span>
                <span className="fb-line__main">
                  <span className="fb-line__name">{p.name.split(',')[0]}</span>
                  <span className="fb-muted fb-line__sub">{n.total ? `${n.total} houses, ${progressText(n).toLowerCase()}` : 'No houses yet'}</span>
                </span>
                {n.booked ? <Chip tone="spot">{n.booked} booked</Chip> : null}
              </button>
            );
          }}
        </StreetRows>
        <Button variant="dashed" style={{ minHeight: 48 }} onClick={() => setPage({ kind: 'add', place: 'street' })}>
          Add a street
        </Button>
        <OffList data={data} now={now} work={work} />
        <KnockStatus work={work} />
      </PhoneScreen>
    );
  const complex = page && (page.kind === 'complex' || page.kind === 'manage') ? data.places.find((p) => p.id === page.id && !p.archived_at) : undefined;
  if (page?.kind === 'manage' && complex)
    return (
      <PhoneScreen title={`Edit ${complex.name}`} sub={complex.address ?? ''} pill={null} onBack={() => setPage({ kind: 'complex', id: complex.id, door: null })} backLabel={complex.name}>
        <ManagePlace place={complex} data={data} now={now} work={work} onGone={() => (setPage(null), setTab('apartments'))} />
      </PhoneScreen>
    );
  if (page?.kind === 'complex' && complex)
    return (
      <ComplexPage
        key={complex.id}
        place={complex}
        startAt={page.door}
        data={data}
        now={now}
        work={work}
        said={said}
        onBack={() => (back(), setTab('apartments'))}
        onManage={() => (work.clear(), setPage({ kind: 'manage', id: complex.id }))}
        onBook={startBooking}
        onSit={sitDown}
        onOpenPerson={onOpen}
      />
    );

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
          apply={live.apply}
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
      onChange={(t) => (setSaid(null), work.clear(), setTab(t))}
      options={[
        { id: 'houses', label: 'Houses' },
        { id: 'apartments', label: 'Apartments' },
        { id: 'try', label: tries ? `Try again (${tries})` : 'Try again' },
      ]}
    />
  );
  const knockAgain = (id: string) => {
    const d = data.doors.find((x) => x.id === id);
    if (d) openDoor(d.place_id, d.id, d.unit);
  };
  const head = (
    <>
      {search}
      {picker}
      {tab === 'try' ? null : <GapDoors data={data} now={now} onKnock={knockAgain} onOpenPerson={onOpen} />}
    </>
  );

  if (tab === 'try')
    return (
      <PhoneScreen title="Knock" sub={sub} stats={stats}>
        {head}
        <TryAgain data={data} now={now} work={work} layout="phone" onOpenPerson={onOpen} onKnock={knockAgain} />
      </PhoneScreen>
    );

  if (tab === 'apartments')
    return (
      <PhoneScreen title="Knock" sub={sub} stats={stats}>
        {head}
        <WeekLine data={data} now={now} />
        {said ? <div className="fb-said" role="status">{said}</div> : null}
        {data.places
          .filter((p) => p.kind === 'complex' && !p.archived_at)
          .map((p) => (
            <PlaceCard key={p.id} place={p} doors={data.doors} onOpen={() => (work.clear(), setPage({ kind: 'complex', id: p.id, door: null }))} />
          ))}
        <Button variant="dashed" style={{ minHeight: 48 }} onClick={() => (setSaid(null), setPage({ kind: 'add', place: 'complex' }))}>
          Add an apartment complex
        </Button>
        <OffList data={data} now={now} work={work} />
        <KnockStatus work={work} />
      </PhoneScreen>
    );

  return (
    <HousesScreen
      key={`${streetId}:${startAt}`}
      sub={sub}
      stats={stats}
      head={head}
      said={said}
      data={data}
      now={now}
      work={work}
      streetId={streetId}
      startAt={startAt}
      onStreet={setStreetId}
      onBook={startBooking}
      onSit={sitDown}
      onOpenPerson={onOpen}
      onAddStreet={() => (setSaid(null), setPage({ kind: 'add', place: 'street' }))}
      onChooseStreet={() => setPage({ kind: 'streets' })}
      onTakeOff={(street) => {
        if (work.save(`took ${street.name.split(',')[0]} off the list`, () => takeOffList(street, makeCtx(data, now)))) (setStreetId(null), setStartAt(null));
      }}
    />
  );
}

function HousesScreen({ sub, stats, head, said, ...rest }: Parameters<typeof Houses>[0] extends infer P ? Omit<P & { sub: string; stats: Stat[]; head: React.ReactNode; said: string | null }, 'layout'> : never) {
  return (
    <PhoneScreen title="Knock" sub={sub} stats={stats}>
      {head}
      {said ? <div className="fb-said" role="status">{said}</div> : null}
      <Houses {...rest} layout="phone" />
      <WeekLine data={rest.data} now={rest.now} />
    </PhoneScreen>
  );
}

function ComplexPage({ place, startAt, data, now, work, said, onBack, onManage, onBook, onSit, onOpenPerson }: { onOpenPerson: (leadId: string) => void; place: Place; startAt: string | null; data: AppData; now: Date; work: ReturnType<typeof useKnockWork>; said: string | null; onBack: () => void; onManage: () => void; onBook: (d: Door) => void; onSit: (d: Door) => boolean }) {
  const apts = useApartments({ place, data, now, work, layout: 'phone', startAt, onBook, onSit, onOpenPerson });
  const progress = placeProgress(data.doors.filter((d) => d.place_id === place.id));
  return (
    <PhoneScreen title={place.name} sub={place.address ?? progressText(progress)} pill={null} onBack={onBack} backLabel="Knock">
      {said ? <div className="fb-said" role="status">{said}</div> : null}
      {apts.top}
      {apts.body}
      <Button onClick={onManage}>Edit buildings</Button>
      {/* Keeps the last floor clear of the sheet. */}
      {apts.sheet ? <div style={{ height: 360 }} /> : null}
      {apts.sheet}
    </PhoneScreen>
  );
}

/** The streets page: the first rows at once, the rest on a button, so a long list of streets still opens fast. */
function StreetRows({ streets, children }: { streets: readonly Place[]; children: (p: Place) => React.ReactNode }) {
  const { shown, more, showMore } = useShown(streets, streets.length);
  return (
    <>
      {shown.map(children)}
      <ShowMoreButton more={more} onMore={showMore} what="more streets" />
    </>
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

