/**
 * Looking after a saved complex: buildings added and taken off, and the whole
 * complex taken off his list (and brought back). Nothing is deleted: what he
 * knocked stays, and Undo is right there.
 */
import { addBuildings, bringBack, buildingCount, buildingsOf, offListSummary, removeBuilding, takeOffList } from '@fieldbook/core/places-edit';
import { placeProgress } from '@fieldbook/core/knock';
import type { Place } from '@fieldbook/core/schema';
import { useId, useState } from 'react';
import { Button } from '../components/Button';
import { SureButton } from '../components/Sure';
import { type AppData, makeCtx } from '../data';
import { buildingName } from './Apartments';
import { KnockStatus } from './Status';
import type { KnockWork } from './work';

export function ManagePlace({ place, data, now, work, onGone }: { place: Place; data: AppData; now: Date; work: KnockWork; onGone: () => void }) {
  const id = useId();
  const [text, setText] = useState('');
  const [units, setUnits] = useState('');
  const buildings = buildingsOf(place);
  const mine = data.doors.filter((d) => d.place_id === place.id);
  const progress = placeProgress(mine);

  const add = () => {
    try {
      const r = addBuildings(place, text, units, data.doors, makeCtx(data, now));
      if (work.save(`added building ${r.added.join(', ')}`, () => r.changes)) {
        setText('');
        setUnits('');
      }
    } catch (e) {
      work.say(e instanceof Error ? e.message : 'That didn’t work.');
    }
  };

  return (
    <div className="fb-stack">
      <section className="fb-card fb-stack" aria-label="Buildings">
        <div className="fb-label">Buildings</div>
        {buildings.length === 0 ? <p className="fb-muted">One building. Add more below, and the apartments you have stay under “Main”.</p> : null}
        {buildings.map((b) => {
          const c = buildingCount(place, b, data.doors);
          return (
            <div key={b} className="fb-line fb-knock__bldrow">
              <span className="fb-line__main">
                <span className="fb-line__name">{buildingName(b)}</span>
                <span className="fb-muted fb-line__sub">{c.total ? `${c.knocked} of ${c.total} knocked` : 'No apartments yet'}</span>
              </span>
              <SureButton sure={c.total ? `Tap again: take off with its ${c.total}` : 'Tap again to take it off'} onSure={() => work.save(`took building ${b} off`, () => removeBuilding(place, b, data.doors, makeCtx(data, now)))}>
                Take off
              </SureButton>
            </div>
          );
        })}
        <form className="fb-stack" aria-label="Add a building" onSubmit={(e) => (e.preventDefault(), add())}>
          <div className="fb-two">
            <div>
              <label className="fb-field-label" htmlFor={`${id}b`}>
                Add a building
              </label>
              <input id={`${id}b`} className="fb-field fb-mono" autoComplete="off" autoCapitalize="characters" placeholder="D or D-F" value={text} onChange={(e) => setText(e.target.value)} />
            </div>
            <div>
              <label className="fb-field-label" htmlFor={`${id}u`}>
                Its apartments
              </label>
              <input id={`${id}u`} className="fb-field fb-mono" autoComplete="off" placeholder="101-112" value={units} onChange={(e) => setUnits(e.target.value)} />
            </div>
          </div>
          <Button type="submit" disabled={!text.trim()}>
            Add building
          </Button>
        </form>
        <p className="fb-muted fb-small">A building you take off comes back with everything you knew if you add its letter again.</p>
      </section>
      <KnockStatus work={work} />
      <SureButton
        sure={`Tap again: take ${place.name} off your list`}
        onSure={() => {
          if (work.save(`took ${place.name} off the list`, () => takeOffList(place, makeCtx(data, now)))) onGone();
        }}
      >
        {`Take ${place.name} off my list`}
      </SureButton>
      <p className="fb-muted fb-small">{progress.total ? `Your ${progress.knocked} knocks stay saved, and Don’t knock still holds for its doors.` : 'Nothing is deleted.'}</p>
    </div>
  );
}

/** Places he took off his list, with a way back. Nothing shows when there are none. */
export function OffList({ data, now, work }: { data: AppData; now: Date; work: KnockWork }) {
  const rows = offListSummary(data.places, data.doors);
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  return (
    <section className="fb-stack" aria-label="Taken off your list">
      <Button aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide' : `Taken off your list (${rows.length})`}
      </Button>
      {open
        ? rows.map(({ place, doors }) => (
            <div key={place.id} className="fb-line">
              <span className="fb-line__main">
                <span className="fb-line__name">{place.name}</span>
                <span className="fb-muted fb-line__sub">{place.kind === 'street' ? 'Street' : 'Complex'}, {doors} {doors === 1 ? 'door' : 'doors'}</span>
              </span>
              <Button onClick={() => work.save(`brought ${place.name} back`, () => bringBack(place, makeCtx(data, now)))}>Bring back</Button>
            </div>
          ))
        : null}
    </section>
  );
}
