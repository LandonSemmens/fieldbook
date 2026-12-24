/**
 * The street map in Fieldbook's own colors, light and dark. The streets come
 * from OpenFreeMap (its Positron style: free, no key, no limits, credit
 * required). Only the colors and the drive line are ours.
 */
export const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
export const STREETS = 'openmaptiles';

export interface MapColors {
  land: string;
  water: string;
  green: string;
  road: string;
  roadEdge: string;
  label: string;
  town: string;
  way: string;
  wayEdge: string;
}

export interface Layer {
  id: string;
  type: string;
  source?: string;
  paint?: Record<string, unknown>;
  layout?: Record<string, unknown>;
}
export interface MapStyle {
  version: 8;
  sources: Record<string, unknown>;
  layers: Layer[];
  sprite?: string;
  glyphs?: string;
}

/** Straight lines between stops are dashed, so they never pass for a road. */
export const dashOf = (road: boolean) => (road ? [1, 0] : [1, 1.4]);
export const lineData = (points: readonly { lat: number; lng: number }[]) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: points.map((p) => [p.lng, p.lat]) } });

function wayLayers(c: MapColors, road: boolean): Layer[] {
  const layout = { 'line-cap': road ? 'round' : 'butt', 'line-join': 'round' };
  return [
    { id: 'way-edge', type: 'line', source: 'way', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': c.wayEdge, 'line-width': 12 } },
    { id: 'way', type: 'line', source: 'way', layout, paint: { 'line-color': c.way, 'line-width': 6, 'line-dasharray': dashOf(road) } },
  ];
}

function paint(l: Layer, c: MapColors): Record<string, unknown> | undefined {
  const p = l.paint ?? {};
  if (l.type === 'background') return { 'background-color': c.land };
  if (l.type === 'symbol') {
    if (!('text-color' in p)) return l.paint;
    return { ...p, 'text-color': l.id.startsWith('label_') ? c.town : c.label, 'text-halo-color': c.land, 'text-halo-width': 1.5 };
  }
  if (l.type === 'fill') {
    const color = l.id === 'water' ? c.water : l.id === 'park' || l.id === 'landcover_wood' ? c.green : l.id === 'building' ? c.roadEdge : c.land;
    return { ...p, 'fill-color': color, ...(l.id === 'building' ? { 'fill-outline-color': c.roadEdge, 'fill-opacity': 0.6 } : {}) };
  }
  if (l.type === 'line') {
    const color = l.id === 'waterway' ? c.water : /casing|boundary|^railway/.test(l.id) && !l.id.includes('dashline') ? c.roadEdge : c.road;
    return { ...p, 'line-color': color };
  }
  return l.paint;
}

/** Null streets (no signal yet): plain land, with the stops and the drive still drawn on it. */
export function styleWith(streets: MapStyle | null, c: MapColors, way: readonly { lat: number; lng: number }[], road: boolean): MapStyle {
  const base: MapStyle = streets ?? { version: 8, sources: {}, layers: [{ id: 'background', type: 'background' }] };
  const layers = base.layers.map((l) => ({ ...l, ...(paint(l, c) ? { paint: paint(l, c) } : {}) }));
  // Under the street names, over the streets.
  const names = layers.findIndex((l) => l.type === 'symbol');
  layers.splice(names < 0 ? layers.length : names, 0, ...wayLayers(c, road));
  const used = new Set(layers.map((l) => l.source));
  return {
    ...base,
    sources: { ...Object.fromEntries(Object.entries(base.sources).filter(([id]) => used.has(id))), way: { type: 'geojson', data: lineData(way) } },
    layers,
  };
}

/** Reads the page's own tokens, so the map follows light, dark and his color. */
export function colorsNow(): MapColors {
  const css = getComputedStyle(document.documentElement);
  const at = (name: string) => css.getPropertyValue(`--fb-${name}`).trim();
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  return {
    land: at('map-land'),
    water: at('map-water'),
    green: at('green-tint'),
    road: dark ? at('line') : at('surface'),
    roadEdge: dark ? at('rule') : at('line'),
    label: at('muted'),
    town: at('ink'),
    way: at(dark ? 'blue' : 'blue-fill'),
    wayEdge: at(dark ? 'paper' : 'surface'),
  };
}
