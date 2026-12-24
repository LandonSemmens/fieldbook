/// <reference path="./raw.d.ts" />
/**
 * The map itself (MapLibre). Loaded only when a map is opened, so it is never
 * in the first load. Without a signal it still draws the stops, in order, on
 * plain land, and says why there are no streets.
 */
import type { LatLng } from '@fieldbook/core/route';
import { AttributionControl, type GeoJSONSource, LngLatBounds, Map as MapLibre, Marker, setWorkerUrl, type StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerCode from 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw';
import { useEffect, useRef, useState } from 'react';
import { colorsNow, dashOf, lineData, type MapStyle, STREETS, STYLE_URL, styleWith } from './mapStyle';
import './field.css';

// Its helper runs from inside the app, so it also works in the Windows app, which opens from a file.
setWorkerUrl(URL.createObjectURL(new Blob([workerCode], { type: 'text/javascript' })));

export interface MapPin extends LatLng {
  id: string;
  number: number | null;
  name: string;
  state: 'past' | 'next' | 'ahead';
}

export interface FieldMapProps {
  pins: readonly MapPin[];
  start?: LatLng | null;
  /** The drive. `road` is false when it is only straight lines between stops. */
  way?: readonly LatLng[];
  road?: boolean;
  selected?: string | null;
  onPick?: (id: string) => void;
  /** One pin he can drag, or drop somewhere with a tap. */
  drag?: { at: LatLng; onMove: (at: LatLng) => void } | null;
  /** Where to look when there is nothing to show. */
  middle: LatLng;
  /** Room for what sits on top of the map. */
  topRoom?: number;
}

const NONE: readonly LatLng[] = [];
let streets: Promise<MapStyle> | null = null;
const getStreets = () =>
  (streets ??= fetch(STYLE_URL, { signal: AbortSignal.timeout(12_000), referrerPolicy: 'no-referrer', credentials: 'omit' })
    .then((r) => (r.ok ? (r.json() as Promise<MapStyle>) : Promise.reject(new Error(String(r.status)))))
    .catch((e: unknown) => {
      streets = null;
      throw e;
    }));

// The streets bring their own credit (OpenFreeMap, OpenMapTiles, OpenStreetMap) and the control shows it. This adds the driving times'.
const ROAD_CREDIT = '© <a href="https://openrouteservice.org" target="_blank" rel="noreferrer">openrouteservice</a> by HeiGIT';

function pinElement(pin: MapPin, selected: boolean, onPick?: (id: string) => void): HTMLElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `fb-pin fb-pin--${pin.state}`;
  el.setAttribute('aria-label', `Stop ${pin.number ?? ''}, ${pin.name}`);
  el.setAttribute('aria-pressed', String(selected));
  const dot = document.createElement('span');
  dot.className = 'fb-pin__dot';
  dot.textContent = pin.number === null ? '' : String(pin.number);
  el.append(dot);
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    onPick?.(pin.id);
  });
  return el;
}

function startElement(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'fb-pin fb-pin--start';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'Where your day starts');
  el.innerHTML = '<span class="fb-pin__dot"></span>';
  return el;
}

function dragElement(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'fb-pin fb-pin--drag';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'The pin. Drag it, or tap the map where it belongs.');
  el.innerHTML = '<svg viewBox="0 0 44 52" aria-hidden="true"><path d="M22 51C22 51 40 33 40 20a18 18 0 1 0-36 0c0 13 18 31 18 31z" fill="currentColor" stroke="var(--fb-surface)" stroke-width="3"/><circle cx="22" cy="20" r="6.5" fill="var(--fb-surface)"/></svg>';
  return el;
}

export default function FieldMap({ pins, start = null, way = NONE, road = false, selected = null, onPick, drag = null, middle, topRoom = 20 }: FieldMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [noStreets, setNoStreets] = useState(false);
  const latest = useRef({ way, road, onPick, onMove: drag?.onMove });
  latest.current = { way, road, onPick, onMove: drag?.onMove };

  useEffect(() => {
    let gone = false;
    let base: MapStyle | null = null;
    const m = new MapLibre({
      container: box.current!,
      style: styleWith(null, colorsNow(), latest.current.way, latest.current.road) as unknown as StyleSpecification,
      center: [middle.lng, middle.lat],
      zoom: 10,
      attributionControl: false,
      // He turns the phone, not the map.
      dragRotate: false,
      pitchWithRotate: false,
      maxPitch: 0,
    });
    m.touchZoomRotate.disableRotation();
    m.keyboard.disableRotation();
    const draw = () => !gone && m.setStyle(styleWith(base, colorsNow(), latest.current.way, latest.current.road) as unknown as StyleSpecification, { diff: false });
    const load = () =>
      getStreets().then(
        (s) => {
          if (gone || base) return;
          base = s;
          setNoStreets(false);
          draw();
        },
        () => !gone && setNoStreets(true),
      );
    void load();
    m.on('sourcedata', (e) => {
      if (e.sourceId === STREETS && e.tile) setNoStreets(false);
    });
    m.on('error', (e) => {
      if ((e as { sourceId?: string }).sourceId === STREETS) setNoStreets(true);
    });
    m.on('click', (e) => latest.current.onMove?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    addEventListener('online', load);
    // Light, dark or his color changed.
    const look = new MutationObserver(draw);
    look.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-accent'] });
    setMap(m);
    return () => {
      gone = true;
      removeEventListener('online', load);
      look.disconnect();
      setMap(null);
      m.remove();
    };
    // The middle only matters for the first look.
  }, []);

  useEffect(() => {
    if (!map) return;
    const credit = new AttributionControl({ compact: false, ...(road ? { customAttribution: ROAD_CREDIT } : {}) });
    map.addControl(credit, 'bottom-right');
    return () => {
      if (map.getContainer().isConnected) map.removeControl(credit);
    };
  }, [map, road]);

  const wayKey = JSON.stringify([road, way.length, way[0], way.at(-1), way[Math.floor(way.length / 2)]]);
  useEffect(() => {
    if (!map) return;
    const put = () => {
      if (!map.getSource('way')) return;
      (map.getSource('way') as GeoJSONSource).setData(lineData(latest.current.way));
      map.setPaintProperty('way', 'line-dasharray', dashOf(latest.current.road));
      map.setLayoutProperty('way', 'line-cap', latest.current.road ? 'round' : 'butt');
    };
    put();
    // The streets can arrive after the drive did, and bring the older line with them.
    map.on('style.load', put);
    return () => {
      map.off('style.load', put);
    };
  }, [map, wayKey]);

  useEffect(() => {
    if (!map) return;
    const markers = pins.map((p) => new Marker({ element: pinElement(p, p.id === selected, (id) => latest.current.onPick?.(id)) }).setLngLat([p.lng, p.lat]).addTo(map));
    // The one he is on, and the one he picked, are never under another.
    pins.forEach((p, i) => {
      markers[i]!.getElement().style.zIndex = p.id === selected ? '3' : p.state === 'next' ? '2' : p.state === 'ahead' ? '1' : '0';
    });
    if (start) markers.push(new Marker({ element: startElement() }).setLngLat([start.lng, start.lat]).addTo(map));
    return () => {
      for (const m of markers) m.remove();
    };
  }, [map, pins, selected, start]);

  const dragging = drag !== null;
  useEffect(() => {
    if (!map || !drag) return;
    const m = new Marker({ element: dragElement(), draggable: true, anchor: 'bottom' }).setLngLat([drag.at.lng, drag.at.lat]).addTo(map);
    m.on('dragend', () => latest.current.onMove?.({ lat: m.getLngLat().lat, lng: m.getLngLat().lng }));
    return () => {
      m.remove();
    };
  }, [map, drag?.at.lat, drag?.at.lng, dragging]);

  // Shows everything when what is on it changes, and leaves it alone while he looks around.
  const spots = [...pins, ...(start ? [start] : [])];
  const spotsKey = dragging ? 'drag' : spots.map((p) => `${p.lat},${p.lng}`).sort().join(' ');
  useEffect(() => {
    if (!map) return;
    if (drag) {
      map.jumpTo({ center: [drag.at.lng, drag.at.lat], zoom: 16 });
      return;
    }
    if (!spots.length) return;
    const around = spots.reduce((b, p) => b.extend([p.lng, p.lat]), new LngLatBounds());
    map.fitBounds(around, { padding: { top: topRoom + 36, right: 40, bottom: 56, left: 40 }, maxZoom: 14, animate: false });
  }, [map, spotsKey]);

  return (
    <div className="fb-map">
      <div className="fb-map__canvas" ref={box} />
      {noStreets ? (
        <div className="fb-map__foot">
          <div className="fb-map__note" role="status">
            No signal, so there are no streets. {dragging ? 'Put the pin when they are back.' : 'Your stops are still in order.'}
          </div>
        </div>
      ) : null}
    </div>
  );
}
