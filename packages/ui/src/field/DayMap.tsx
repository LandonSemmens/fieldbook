/** The day on a map (board: PhoneFieldMap), and the page where he puts a pin himself. The map loads only when one of these opens. */
import { formatDay, formatTime } from '@fieldbook/core/dates';
import { type PlannedStop, wayAhead } from '@fieldbook/core/day-plan';
import { placeStop } from '@fieldbook/core/geocode';
import { decodeLine, orderKey } from '@fieldbook/core/roads';
import type { LatLng } from '@fieldbook/core/route';
import { Component, lazy, type ReactNode, Suspense, useContext, useMemo, useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon } from '../components/icons';
import { type AppData, makeCtx } from '../data';
import { type FieldView, nameOf, stateOf, timeNote } from '../field';
import type { LiveData } from '../live';
import { SheetFrame } from '../sheet/Frame';
import { GoButton } from './GoButton';
import { middleOf, useDrawnRoad } from './keep';
import { FieldContext, lookOf, roughWords, useFieldNews } from './services';
import { plainAddress } from './StopParts';
import { useStopWork } from './useStopWork';
import './field.css';

const FieldMap = lazy(() => import('./FieldMap'));
/** Downtown Mobile, for a list where nobody is on the map yet. */
const MOBILE: LatLng = { lat: 30.6944, lng: -88.0431 };

/** A device that can't draw a map still has the list. */
class MapGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="fb-map">
        <div className="fb-f-map__top">
          <div className="fb-map__note">The map couldn’t open on this device. The list has everything you need.</div>
        </div>
      </div>
    );
  }
}
const Opening = (
  <div className="fb-map">
    <div className="fb-f-map__top">
      <div className="fb-map__note">Opening the map…</div>
    </div>
  </div>
);

interface DayMapProps {
  view: FieldView;
  data: AppData;
  live: Pick<LiveData, 'update' | 'now'>;
  onStop: (stopId: string) => void;
  /** Back to the list, on the phone. The PC has the list beside it. */
  onBack?: () => void;
  onGo?: (stop: PlannedStop) => void;
}

export function DayMap({ view, data, live, onStop, onBack, onGo }: DayMapProps) {
  useFieldNews();
  const services = useContext(FieldContext);
  const { plan } = view;
  useDrawnRoad(plan, live);
  const [picked, setPicked] = useState<string | null>(null);
  const placed = plan.stops.filter((s) => s.at);
  const main = plan.current ?? plan.next;
  const shown = placed.find((s) => s.id === picked) ?? placed.find((s) => s.id === main?.id) ?? placed[0] ?? null;
  const pins = useMemo(
    () => plan.stops.flatMap((s) => (s.at ? [{ id: s.id, ...s.at, number: s.number, name: nameOf(s), state: s.id === main?.id ? ('next' as const) : s.state === 'ahead' || s.state === 'now' ? ('ahead' as const) : ('past' as const) }] : [])),
    [plan, main?.id],
  );
  const [way, road] = useMemo((): [LatLng[], boolean] => {
    const straight = wayAhead(plan);
    const { roads } = plan;
    return roads?.line && roads.lineOf === orderKey(straight) ? [decodeLine(roads.line), true] : [straight.length > 1 ? straight : [], false];
  }, [plan]);
  const drives = plan.stops.filter((s) => s.appointment.kind !== 'virtual').length;
  const lost = plan.unplaced;

  return (
    <>
      <div className="fb-f-map">
        <MapGuard>
          <Suspense fallback={Opening}>
            <FieldMap pins={pins} start={plan.start} way={way} road={road} selected={shown?.id ?? null} onPick={setPicked} middle={middleOf(data) ?? MOBILE} topRoom={onBack ? 116 : 64} />
          </Suspense>
        </MapGuard>
        <div className="fb-f-map__top">
          {onBack ? (
            <Button onClick={onBack}>
              <Icon name="back" strokeWidth={2} />
              List
            </Button>
          ) : null}
          <span className="fb-pill">
            {formatDay(plan.day)} · {drives} {drives === 1 ? 'stop' : 'stops'}
            {plan.driveMin ? ` · ${plan.driveMin} min${plan.rough ? ', rough' : ''}` : ''}
          </span>
        </div>
      </div>
      <div className="fb-f-map__card" role="region" aria-label="The stop you picked">
        {lost.length ? (
          <Button onClick={() => onStop(lost[0]!.id)}>
            {lost.length === 1 ? `${nameOf(lost[0]!)} isn’t on the map yet` : `${lost.length} stops aren’t on the map yet`}
            <Icon name="chevron" />
          </Button>
        ) : null}
        {shown ? <Picked stop={shown} isToday={plan.isToday} onStop={onStop} onGo={onGo} alone={Boolean(onBack)} /> : <div>{emptyWords(drives, lost, services.find !== null)}</div>}
        {plan.rough && plan.driveMin > 0 ? <div className="fb-muted fb-f-rough">{roughWords(services, plan)}</div> : null}
      </div>
    </>
  );
}

function emptyWords(drives: number, lost: readonly PlannedStop[], canAsk: boolean): string {
  if (!drives) return 'Nothing to drive to on this day.';
  const offline = lost.some((s) => lookOf(s.appointment.address ?? s.lead?.address)?.state === 'offline');
  if (offline) return 'The map is empty because there’s no signal to find the addresses. The list still works.';
  return canAsk ? 'The map is empty because none of these addresses has been found yet. Open one to put its pin yourself.' : 'The map is empty because this version can’t look up addresses. Open a stop to put its pin yourself.';
}

/** `alone`: the map is a page of its own. Beside the list (the PC) the list already has the one blue drive button. */
function Picked({ stop, isToday, onStop, onGo, alone }: { stop: PlannedStop; isToday: boolean; onStop: (id: string) => void; onGo?: (s: PlannedStop) => void; alone: boolean }) {
  const [state, tone] = stateOf(stop, isToday);
  const time = stop.time ? formatTime(stop.time) : timeNote(stop);
  const address = stop.appointment.address ?? stop.lead?.address ?? null;
  return (
    <>
      <div className="fb-phone__between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div className="fb-f-map__name">
            {stop.number}. {nameOf(stop)}
          </div>
          <div>{[time, address].filter(Boolean).join(' · ')}</div>
          {stop.legMin !== null ? (
            <div className="fb-mono fb-muted">
              {stop.legMin} min{stop.legKm ? ` · ${(stop.legKm * 0.6214).toFixed(1)} mi` : ''} · {stop.appointment.length_min} min visit
            </div>
          ) : null}
        </div>
        <Chip tone={tone}>{state}</Chip>
      </div>
      <div className="fb-f-acts">
        <GoButton main={alone && stop.state === 'ahead'} address={address} at={stop.at} onGo={() => onGo?.(stop)} />
        <Button onClick={() => onStop(stop.id)}>{stop.state === 'ahead' || stop.state === 'now' ? 'Open this stop' : 'How it went'}</Button>
      </div>
    </>
  );
}

/** Drag the pin, or tap where the house is. Nothing is saved until he says so. */
export function PinPage({ data, now, live, stopId, layout, onBack }: { data: AppData; now: Date; live: Pick<LiveData, 'apply' | 'update' | 'now'>; stopId: string; layout: 'phone' | 'desktop'; onBack: () => void }) {
  const a = data.appointments.find((x) => x.id === stopId);
  const lead = data.leads.find((l) => l.id === a?.lead_id);
  const address = a?.address ?? lead?.address ?? null;
  const look = lookOf(address);
  const guess = look?.state === 'unsure' ? look : null;
  const had = a?.lat != null && a.lng != null ? { lat: a.lat, lng: a.lng } : lead?.lat != null && lead.lng != null ? { lat: lead.lat, lng: lead.lng } : null;
  const [at, setAt] = useState<LatLng>(() => had ?? guess?.at ?? middleOf(data) ?? MOBILE);
  const [moved, setMoved] = useState(false);
  const work = useStopWork(`place ${stopId}`, data, live);
  const drag = useMemo(() => ({ at, onMove: (to: LatLng) => (setAt(to), setMoved(true)) }), [at]);
  if (!a || !lead) return null;
  const save = () => {
    if (work.save('where it is on the map', () => placeStop(a, lead, at, 'pin', makeCtx(data, now)))) onBack();
  };
  return (
    <SheetFrame
      layout={layout}
      title="Where is it?"
      sub={`${address ? `${lead.name}, ${address}` : lead.name}. Drag the pin, or tap where the house is.`}
      backLabel="Back"
      onBack={onBack}
      bar={
        <Button variant="action" block disabled={!moved && !guess} onClick={save}>
          Save this spot
        </Button>
      }
    >
      <div className="fb-f-pin">
        {guess && guess.others.length ? (
          <div className="fb-f-map__card" role="group" aria-label="Which one?">
            <b>Which one is it?</b>
            <div className="fb-f-acts">
              {[guess.at, ...guess.others].slice(0, 4).map((m) => (
                <Button key={`${m.lat},${m.lng}`} variant={at.lat === m.lat && at.lng === m.lng ? 'primary' : 'secondary'} aria-pressed={at.lat === m.lat && at.lng === m.lng} onClick={() => (setAt(m), setMoved(true))}>
                  {plainAddress(m.address)}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
        <div className="fb-f-map">
          <MapGuard>
            <Suspense fallback={Opening}>
              <FieldMap pins={NO_PINS} drag={drag} middle={at} />
            </Suspense>
          </MapGuard>
        </div>
      </div>
    </SheetFrame>
  );
}
const NO_PINS: never[] = [];
