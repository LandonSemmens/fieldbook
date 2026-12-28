/**
 * Knock on the PC and the web: the places down the left, the doors in the
 * middle, and the working panel on the right (the same pieces the phone uses).
 */
import { formatDay, formatTime, toISODate } from '@fieldbook/core/dates';
import { type DoorAction, knockStats, placeProgress, progressText, searchPlaces, tryAgainList } from '@fieldbook/core/knock';
import { byDoorOrder } from '@fieldbook/core/knock';
import { takeOffList } from '@fieldbook/core/places-edit';
import type { Door, DoorStatus, Place } from '@fieldbook/core/schema';
import { type ReactNode, useDeferredValue, useMemo, useRef, useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import type { Stat } from '../components/StatsBar';
import { ShowMoreButton, useShown } from '../components/ShowMore';
import { type AppData, makeCtx } from '../data';
import { DOOR_STATE } from '../knock';
import { useApartments } from '../knocking/Apartments';
import { Houses } from '../knocking/Houses';
import { ManagePlace, OffList } from '../knocking/ManagePlace';
import { KnockStatus } from '../knocking/Status';
import { GapDoors } from '../knocking/GapDoors';
import { TryAgain } from '../knocking/TryAgain';
import { WeekLine } from '../knocking/Week';
import { useKnockWork } from '../knocking/work';
import type { LiveData } from '../live';
import { LookOnline } from '../lookup';
import { AddPlace } from './AddPlace';
import { PhoneBoard } from '../calls/PhoneBoard';

type View = { kind: 'try' } | { kind: 'street'; id: string | null; at: string | null } | { kind: 'complex'; id: string; door: string | null } | { kind: 'manage'; id: string } | { kind: 'add'; place: Place['kind'] };

const FILTERS: [string, DoorStatus | null][] = [
  ['Knocked', null],
  ['All', 'open'],
  ['Not home', 'not_home'],
  ['Come back', 'come_back'],
  ['Booked', 'booked'],
  ['Not interested', 'not_interested'],
];

export function DesktopKnock({
  data,
  now,
  live,
  onOpen,
  header,
  start,
}: {
  data: AppData;
  now: Date;
  live: Pick<LiveData, 'apply' | 'update'>;
  onOpen: (leadId: string) => void;
  /** The page header, with the three numbers it shows. */
  header: (stats: Stat[]) => ReactNode;
  /** Open on the Try again list (from the doors-to-try row in Field). */
  start?: 'try';
}) {
  const work = useKnockWork(data, now, live);
  const firstStreet = data.places.find((p) => p.kind === 'street' && !p.archived_at);
  const [view, setView] = useState<View>(start === 'try' ? { kind: 'try' } : { kind: 'street', id: firstStreet?.id ?? null, at: null });
  const [find, setFind] = useState('');
  const query = useDeferredValue(find);
  const [booking, setBooking] = useState<Door | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const leadsById = useMemo(() => new Map(data.leads.map((l) => [l.id, l])), [data.leads]);
  const tries = useMemo(() => tryAgainList(data).filter((t) => t.how === 'knock').length, [data]);
  const today = toISODate(now);
  const s = knockStats(data.doors, today);
  const stats: Stat[] = [
    { label: 'Doors', value: s.doors },
    { label: 'Talked', value: s.talked },
    { label: 'Booked', value: s.booked, good: true },
  ];

  const go = (v: View) => (setView(v), setBooking(null), setSaid(null), work.clear());
  const openDoor = (placeId: string, doorId: string | null, unit: string | null) => {
    const place = data.places.find((p) => p.id === placeId);
    if (!place) return;
    setFind('');
    go(place.kind === 'complex' ? { kind: 'complex', id: place.id, door: doorId } : { kind: 'street', id: place.id, at: unit });
  };
  const startBooking = (door: Door) => {
    if (!door.name) return work.say('Add a name before booking.');
    work.clear();
    setBooking(door);
  };
  const sitDown = (door: Door): boolean => {
    if (!work.act(door, { kind: 'sit_down' }, `${door.address}: sat down with ${door.name ?? 'them'}`)) return false;
    setSaid(`${door.name} is on today’s list.`);
    return true;
  };

  const complexes = data.places.filter((p) => p.kind === 'complex' && !p.archived_at);
  const streets = data.places.filter((p) => p.kind === 'street' && !p.archived_at);
  const { shown: shownStreets, more: moreStreets, showMore: showMoreStreets } = useShown(streets, streets.length);
  const current = view.kind === 'street' ? view.id : view.kind === 'complex' || view.kind === 'manage' ? view.id : null;
  const card = (p: Place, open: View) => {
    const n = placeProgress(data.doors.filter((d) => d.place_id === p.id));
    return (
      <button key={p.id} type="button" className="fb-place" aria-pressed={p.id === current} onClick={() => go(open)}>
        <b>{p.name}</b>
        <span className="fb-place__booked">{n.booked ? `${n.booked} booked` : ''}</span>
        <span className="fb-muted fb-small">{p.kind === 'street' && n.total ? `${n.total} doors` : progressText(n)}</span>
      </button>
    );
  };

  const hits = useMemo(() => searchPlaces(query, data.places, data.doors), [query, data.places, data.doors]);

  const side = (
    <aside aria-label="Places" className="fb-side">
      <input ref={searchBox} type="search" className="fb-field" aria-label="Find a house or apartment complex" placeholder="Find a house or complex" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} />
      {find.trim() ? (
        <>
          {hits.map((h) => (
            <button key={h.id} type="button" className="fb-place" onClick={() => openDoor(h.placeId, h.doorId, h.unit)}>
              <b style={{ gridColumn: '1 / -1' }}>{h.title}</b>
              <span className="fb-muted fb-small" style={{ gridColumn: '1 / -1' }}>
                {[h.sub, h.status ? DOOR_STATE[h.status][0] : null].filter(Boolean).join(' · ')}
              </span>
            </button>
          ))}
          {hits.length ? null : <p className="fb-muted">None of your saved places match that.</p>}
          <LookOnline find={find} data={data} now={now} apply={live.apply} layout="desktop" onAdded={(id, kind, _t, unit) => (setFind(''), go(kind === 'complex' ? { kind: 'complex', id, door: null } : { kind: 'street', id, at: unit }))} />
        </>
      ) : (
        <>
          <button type="button" className="fb-place" aria-pressed={view.kind === 'try'} onClick={() => go({ kind: 'try' })}>
            <b>Try again</b>
            <span className="fb-place__booked">{tries ? `${tries}` : ''}</span>
            <span className="fb-muted fb-small">Not home, come-backs, no-shows</span>
          </button>
          <div className="fb-side__title" style={{ marginTop: 8 }}>
            Apartments
          </div>
          {complexes.map((p) => card(p, { kind: 'complex', id: p.id, door: null }))}
          <div className="fb-side__title" style={{ marginTop: 8 }}>
            Streets
          </div>
          {shownStreets.map((p) => card(p, { kind: 'street', id: p.id, at: null }))}
          <ShowMoreButton more={moreStreets} onMore={showMoreStreets} what="more streets" />
          <Button variant="dashed" onClick={() => go({ kind: 'add', place: 'complex' })}>
            + Add a complex or street
          </Button>
          <OffList data={data} now={now} work={work} />
        </>
      )}
    </aside>
  );

  if (view.kind === 'add')
    return (
      <>
        {header(stats)}
        <div className="fb-desktop__body">
          {side}
          <main className="fb-desktop__content" style={{ padding: '18px 22px' }}>
            <AddPlace
              data={data}
              now={now}
              apply={live.apply}
              layout="desktop"
              kind={view.place}
              onCancel={() => go({ kind: 'try' })}
              onDone={(id, text, kind) => {
                go(kind === 'complex' ? { kind: 'complex', id, door: null } : { kind: 'street', id, at: null });
                setSaid(text);
              }}
            />
          </main>
        </div>
      </>
    );

  const knockAgain = (id: string) => {
    const d = data.doors.find((x) => x.id === id);
    if (d) openDoor(d.place_id, d.id, d.unit);
  };
  const panelBoard = booking ? (
    <div className="fb-card fb-stack">
      <div className="fb-phone__between" style={{ alignItems: 'center' }}>
        <b>Book {booking.name}</b>
        <Button onClick={() => setBooking(null)}>Back</Button>
      </div>
      <KnockStatus work={work} />
      <PhoneBoard
        data={data}
        leadsById={leadsById}
        name={booking.name!}
        layout="desktop"
        onBook={(seat) => {
          const action: DoorAction = { kind: 'book', day: seat.day, slot: seat.slot, seat: seat.seat, exactTime: seat.exact ?? null };
          if (!work.act(booking, action, `${booking.address}: booked ${booking.name}`)) return;
          setBooking(null);
          setSaid(`${booking.name} is booked for ${formatDay(seat.day)}${seat.exact ? ` at ${formatTime(seat.exact)}` : ''}.`);
        }}
      />
    </div>
  ) : null;

  return (
    <>
      {header(stats)}
      <div className="fb-desktop__body">
        {side}
        <main className="fb-desktop__content" style={{ padding: '18px 22px', gap: 14 }}>
          <WeekLine data={data} now={now} />
          {view.kind === 'try' ? null : <GapDoors data={data} now={now} onKnock={knockAgain} onOpenPerson={onOpen} />}
          {said ? (
            <div className="fb-result fb-result--ok" role="status">
              {said}
            </div>
          ) : null}
          {view.kind === 'try' ? (
            <TryAgain
              data={data}
              now={now}
              work={work}
              layout="desktop"
              onOpenPerson={onOpen}
              onKnock={knockAgain}
            />
          ) : null}
          {view.kind === 'street' ? (
            <StreetDesk
              key={`${view.id}:${view.at}`}
              view={view}
              data={data}
              now={now}
              work={work}
              panelBoard={panelBoard}
              onStreet={(id) => go({ kind: 'street', id, at: null })}
              onPickHouse={(unit) => setView({ kind: 'street', id: view.id, at: unit })}
              onBook={startBooking}
              onSit={sitDown}
              onAddStreet={() => go({ kind: 'add', place: 'street' })}
              onChooseStreet={() => searchBox.current?.focus()}
              onOpenPerson={onOpen}
              onTakeOff={(street) => {
                if (work.save(`took ${street.name.split(',')[0]} off the list`, () => takeOffList(street, makeCtx(data, now)))) go({ kind: 'try' });
              }}
            />
          ) : null}
          {view.kind === 'complex' ? <ComplexDesk key={view.id} id={view.id} door={view.door} data={data} now={now} work={work} panelBoard={panelBoard} onManage={() => go({ kind: 'manage', id: view.id })} onBook={startBooking} onSit={sitDown} onOpenPerson={onOpen} /> : null}
          {view.kind === 'manage' ? <ManageDesk id={view.id} data={data} now={now} work={work} onBack={() => go({ kind: 'complex', id: view.id, door: null })} onGone={() => go({ kind: 'try' })} /> : null}
        </main>
      </div>
    </>
  );
}

function StreetDesk({
  view,
  data,
  now,
  work,
  panelBoard,
  onStreet,
  onPickHouse,
  onBook,
  onSit,
  onAddStreet,
  onChooseStreet,
  onTakeOff,
  onOpenPerson,
}: {
  view: { id: string | null; at: string | null };
  data: AppData;
  now: Date;
  work: ReturnType<typeof useKnockWork>;
  panelBoard: ReactNode;
  onStreet: (id: string | null) => void;
  onPickHouse: (unit: string) => void;
  onBook: (d: Door) => void;
  onSit: (d: Door) => boolean;
  onAddStreet: () => void;
  onChooseStreet: () => void;
  onTakeOff: (p: Place) => void;
  onOpenPerson: (leadId: string) => void;
}) {
  const street = data.places.find((p) => p.id === view.id && !p.archived_at);
  const [filter, setFilter] = useState<DoorStatus | null>(null);
  const doors = useMemo(() => (street ? data.doors.filter((d) => d.place_id === street.id && !d.removed_at).sort(byDoorOrder) : []), [data.doors, street]);
  const rows = doors.filter((d) => (filter === null ? d.status !== 'open' : filter === 'open' ? true : d.status === filter));
  const today = toISODate(now);
  const nextFor = (d: Door): string => {
    if (d.status === 'come_back') return d.come_back_date ? `Come back ${formatDay(d.come_back_date)}` : 'Come back any day';
    const visit = d.lead_id ? data.appointments.find((a) => a.lead_id === d.lead_id && a.status === 'booked') : undefined;
    return visit ? `${formatDay(visit.day)}${visit.exact_time ? ` ${formatTime(visit.exact_time)}` : ''}` : '';
  };
  return (
    <div className="fb-knock__desk">
      <div className="fb-stack">
        {street ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 'calc(22px * var(--fb-text))', letterSpacing: '-0.01em' }}>{street.name.split(',')[0]}</h2>
              <div className="fb-muted">{doors.length ? `${doors.filter((d) => d.status !== 'open').length} of ${doors.length} knocked` : 'No houses yet'}</div>
            </div>
            <div role="group" aria-label="Show" style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {FILTERS.map(([label, status]) => (
                <button key={label} type="button" className="fb-filter" aria-pressed={filter === status} onClick={() => setFilter(status)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <div className="fb-card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="fb-table">
            <thead>
              <tr>
                <th>House</th>
                <th>Name</th>
                <th>Phone</th>
                <th>Last knock</th>
                <th>Status</th>
                <th>Next</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const [state, tone] = DOOR_STATE[d.status];
                const at = d.last_knock_at ? new Date(d.last_knock_at) : null;
                const day = at ? toISODate(at) : null;
                return (
                  <tr key={d.id} data-pick="true" aria-selected={d.unit === view.at} onClick={() => onPickHouse(d.unit)}>
                    <td className="fb-mono" style={{ fontWeight: 600 }}>
                      {d.unit}
                    </td>
                    <td style={{ fontWeight: 600 }}>{d.name ?? 'No name'}</td>
                    <td className="fb-mono">{d.phone}</td>
                    <td className="fb-muted">{at && day ? (day === today ? `Today ${formatTime(`${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`)}` : formatDay(day)) : ''}</td>
                    <td>
                      <Chip tone={tone}>{state}</Chip>
                    </td>
                    <td>{nextFor(d)}</td>
                  </tr>
                );
              })}
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="fb-muted">
                    {doors.length ? 'None here.' : 'No houses here yet. Knock the first one on the right.'}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
      <div className="fb-knock__panel">
        {panelBoard ?? <Houses data={data} now={now} work={work} layout="desktop" streetId={view.id} startAt={view.at} onStreet={onStreet} onBook={onBook} onSit={onSit} onAddStreet={onAddStreet} onChooseStreet={onChooseStreet} onTakeOff={onTakeOff} onOpenPerson={onOpenPerson} />}
      </div>
    </div>
  );
}

function ComplexDesk({ id, door, data, now, work, panelBoard, onManage, onBook, onSit, onOpenPerson }: { onOpenPerson: (leadId: string) => void; id: string; door: string | null; data: AppData; now: Date; work: ReturnType<typeof useKnockWork>; panelBoard: ReactNode; onManage: () => void; onBook: (d: Door) => void; onSit: (d: Door) => boolean }) {
  const place = data.places.find((p) => p.id === id && !p.archived_at);
  if (!place) return <p className="fb-muted">That place is off your list.</p>;
  return <ComplexBody place={place} door={door} data={data} now={now} work={work} panelBoard={panelBoard} onManage={onManage} onBook={onBook} onSit={onSit} onOpenPerson={onOpenPerson} />;
}

function ComplexBody({ place, door, data, now, work, panelBoard, onManage, onBook, onSit, onOpenPerson }: { onOpenPerson: (leadId: string) => void; place: Place; door: string | null; data: AppData; now: Date; work: ReturnType<typeof useKnockWork>; panelBoard: ReactNode; onManage: () => void; onBook: (d: Door) => void; onSit: (d: Door) => boolean }) {
  const apts = useApartments({ place, data, now, work, layout: 'desktop', startAt: door, onBook, onSit, onOpenPerson });
  const progress = placeProgress(data.doors.filter((d) => d.place_id === place.id));
  return (
    <div className="fb-knock__desk">
      <div className="fb-stack">
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 'calc(22px * var(--fb-text))', letterSpacing: '-0.01em' }}>{place.name}</h2>
            <div className="fb-muted">{[place.address, progressText(progress)].filter(Boolean).join(' · ')}</div>
          </div>
          <Button style={{ marginLeft: 'auto' }} onClick={onManage}>
            Edit buildings
          </Button>
        </div>
        {apts.top}
        {apts.body}
      </div>
      <div className="fb-knock__panel">{panelBoard ?? apts.sheet ?? <p className="fb-muted">Pick an apartment to knock it.</p>}</div>
    </div>
  );
}

function ManageDesk({ id, data, now, work, onBack, onGone }: { id: string; data: AppData; now: Date; work: ReturnType<typeof useKnockWork>; onBack: () => void; onGone: () => void }) {
  const place = data.places.find((p) => p.id === id && !p.archived_at);
  if (!place) return <p className="fb-muted">That place is off your list.</p>;
  return (
    <div className="fb-stack" style={{ maxWidth: 560 }}>
      <Button onClick={onBack}>Back to {place.name}</Button>
      <ManagePlace place={place} data={data} now={now} work={work} onGone={onGone} />
    </div>
  );
}
