/**
 * One apartment complex (boards: PhoneApartment): pick a building, tap an
 * apartment, mark what happened. It moves on to the next apartment, so a whole
 * floor goes by one-handed. Filters show only what he still has to do, and the
 * progress is always on top. Adding and removing apartments is here too.
 */
import { addApartments } from '@fieldbook/core/lookup';
import { type DoorAction, byDoorOrder, isDontKnock, nextOpenDoor, placeProgress, progressText } from '@fieldbook/core/knock';
import { buildingChoices, buildingCount, removeDoor } from '@fieldbook/core/places-edit';
import type { Door, DoorStatus, Place } from '@fieldbook/core/schema';
import { type ReactNode, useCallback, useId, useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { AptTile } from '../components/AptTile';
import { type AppData, makeCtx } from '../data';
import { type Contact, DoorPanel, NOBODY } from './DoorPanel';
import { KnockStatus } from './Status';
import type { KnockWork } from './work';

export type AptFilter = 'all' | 'open' | DoorStatus;
const FILTERS: [AptFilter, string][] = [
  ['all', 'All'],
  ['open', 'Not knocked'],
  ['not_home', 'Not home'],
  ['come_back', 'Come back'],
  ['booked', 'Booked'],
  ['not_interested', 'No'],
];

const RESULT_WORDS: Record<string, string> = { not_home: 'Not home', come_back: 'Come back', not_interested: 'Not interested', dont_knock: 'Don’t knock' };

/** A building's name for a person: the letter, or Main for apartments added before buildings were named. */
export const buildingName = (b: string | null) => (b === null ? 'Main' : `Bldg ${b}`);

export function useApartments({
  place,
  data,
  now,
  work,
  layout,
  startAt,
  onBook,
  onSit,
  onOpenPerson,
}: {
  place: Place;
  data: AppData;
  now: Date;
  work: KnockWork;
  layout: 'phone' | 'desktop';
  /** A door to open on (a search hit or a try-again tap). */
  startAt?: string | null;
  onBook: (door: Door) => void;
  onSit: (door: Door) => boolean;
  onOpenPerson?: (leadId: string) => void;
}): { top: ReactNode; body: ReactNode; sheet: ReactNode } {
  const all = useMemo(() => data.doors.filter((d) => d.place_id === place.id && !d.removed_at), [data.doors, place.id]);
  const choices = useMemo(() => buildingChoices(place, data.doors), [place, data.doors]);
  const first = all.find((d) => d.id === startAt);
  const [building, setBuilding] = useState<string | null>(() => (first ? first.building : (choices[0] ?? null)));
  const [filter, setFilter] = useState<AptFilter>('all');
  const [selected, setSelected] = useState<string | null>(first?.id ?? null);
  const [contact, setContact] = useState<Contact>(first ? { name: first.name ?? '', phone: first.phone ?? '' } : NOBODY);
  const [adding, setAdding] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const addId = useId();

  // A building that is gone (taken off in Edit) falls back to the first one.
  const shown = choices.includes(building) ? building : (choices[0] ?? null);
  const inBuilding = useMemo(() => all.filter((d) => d.building === shown).sort(byDoorOrder), [all, shown]);
  const units = useMemo(() => inBuilding.filter((d) => filter === 'all' || d.status === filter), [inBuilding, filter]);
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
  const door = all.find((d) => d.id === selected);

  const pick = useCallback(
    (id: string | null) => {
      const d = all.find((u) => u.id === id);
      setSelected(id);
      setContact(d ? { name: d.name ?? '', phone: d.phone ?? '' } : NOBODY);
      work.clear();
    },
    [all, work],
  );
  const withContact = (d: Door): Door => ({ ...d, name: contact.name.trim() || null, phone: contact.phone.trim() || null });
  /** Saved: on to the next apartment nobody has knocked, or close if that was the last one. */
  const next = (from: string) => {
    const n = nextOpenDoor(units, from);
    pick(n && n.id !== from ? n.id : null);
  };
  const mark = (d: Door, action: DoorAction) => {
    if (work.act(withContact(d), action, `${place.name} ${buildingName(d.building) === 'Main' ? '' : d.building ?? ''}${d.unit}: ${RESULT_WORDS[action.kind] ?? action.kind}`)) next(d.id);
  };

  const add = () => {
    try {
      const { openId, changes } = addApartments(place, adding, shown, data.doors, makeCtx(data, now));
      if (!work.save(`added ${adding.trim()}`, () => changes)) return;
      setAdding('');
      setProblem(null);
      setSelected(openId);
      setContact(NOBODY);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'That didn’t work.');
    }
  };

  const top = (
    <>
      <div className="fb-knock__progress">
        <div className="fb-phone__between">
          <span className="fb-label">{progressText(progress)}</span>
          <span className="fb-muted fb-phone__small">{progress.booked ? `${progress.booked} booked` : ''}</span>
        </div>
        <div className="fb-bar" role="progressbar" aria-label="Knocked" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.knocked}>
          <span style={{ width: progress.total ? `${Math.round((progress.knocked / progress.total) * 100)}%` : 0 }} />
        </div>
      </div>
      {choices.length > 1 ? (
        <div className="fb-knock__blds" role="group" aria-label="Building">
          {choices.map((b) => {
            const c = buildingCount(place, b, data.doors);
            return (
              <button key={b ?? 'main'} type="button" className="fb-filter fb-knock__bld" aria-pressed={b === shown} onClick={() => (setBuilding(b), pick(null))}>
                <b>{buildingName(b)}</b>
                <span>{c.total ? `${c.knocked}/${c.total}` : 'none yet'}</span>
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="fb-knock__filters" role="group" aria-label="Show">
        {FILTERS.map(([id, label]) => {
          const n = id === 'all' ? inBuilding.length : inBuilding.filter((d) => d.status === id).length;
          return (
            <button key={id} type="button" className="fb-filter" aria-pressed={filter === id} onClick={() => (setFilter(id), pick(null))}>
              {label}
              {id !== 'all' ? ` ${n}` : ''}
            </button>
          );
        })}
      </div>
    </>
  );

  const body = (
    <>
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
      {units.length === 0 && inBuilding.length > 0 ? <p className="fb-muted">Nothing here with that filter.</p> : null}
      {door ? null : (
        <form className="fb-stack" aria-label="Add apartments" onSubmit={(e) => (e.preventDefault(), add())}>
          {all.length ? null : <p className="fb-muted">No apartments here yet. Add the numbers on the doors.</p>}
          <div className="fb-numgo">
            <div>
              <label className="fb-field-label" htmlFor={addId}>
                Add apartments to {buildingName(shown).toLowerCase()}
              </label>
              <input id={addId} className="fb-field fb-mono" autoComplete="off" autoCapitalize="characters" placeholder="12 or 101-112" value={adding} onChange={(e) => (setProblem(null), setAdding(e.target.value))} />
            </div>
            <Button type="submit" disabled={!adding.trim()}>
              Add
            </Button>
          </div>
          {problem ? (
            <div className="fb-said" role="status">
              {problem}
            </div>
          ) : null}
        </form>
      )}
      {door ? null : <KnockStatus work={work} />}
    </>
  );

  const sheet = door ? (
    <div className={layout === 'phone' ? 'fb-sheet' : 'fb-card fb-stack'} role="dialog" aria-label={`Apartment ${door.unit}`}>
      <div className="fb-phone__between" style={{ alignItems: 'center' }}>
        <span className="fb-phone__title">
          Apt {door.building}
          {door.unit}
        </span>
        <Button onClick={() => pick(null)}>Close</Button>
      </div>
      <KnockStatus work={work} />
      <DoorPanel
        data={data}
        onOpenPerson={onOpenPerson}
        key={door.id}
        contact={contact}
        onContact={setContact}
        blocked={isDontKnock(door.address, data.doors)}
        address={door.address}
        fresh={door.status === 'open'}
        now={now}
        remove="Take this apartment off the list"
        onResult={(a) => mark(door, a)}
        onBook={() => onBook(withContact(door))}
        onSit={() => onSit(withContact(door)) && next(door.id)}
        onLift={() => {
          if (work.act(withContact(door), { kind: 'clear' }, `${door.address}: lifted Don’t knock`)) pick(door.id);
        }}
        onRemove={() => work.save(`took apartment ${door.unit} off the list`, () => removeDoor(door, makeCtx(data, now))) && pick(null)}
      />
    </div>
  ) : null;

  return { top, body, sheet };
}
