/**
 * The street map. It comes from OpenFreeMap (its Liberty style: free, no key,
 * no limits, credit required), with highway shields, yellow main roads, green
 * parks and blue water. In light it is shown as it comes. It has no dark
 * version, so the dark colors below are ours, and so is the drive line.
 */
export const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
export const STREETS = 'openmaptiles';

export interface MapColors {
  dark: boolean;
  /** What shows before the streets load. */
  land: string;
  way: string;
  wayEdge: string;
}

const NIGHT = {
  land: '#23262d', town: '#2b2e36', water: '#1d4263', waterName: '#8fbde0', park: '#24432f', wood: '#223a2b', sand: '#3b3627', building: '#343842',
  motorway: '#c08a3e', main: '#8b7440', street: '#474c58', edge: '#191b20', rail: '#5a5f6c', border: '#7d8290', name: '#f1ece2', small: '#b6bac4',
} as const;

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

function night(l: Layer): Record<string, unknown> | undefined {
  const p = l.paint ?? {};
  const n = NIGHT;
  if (l.type === 'background') return { 'background-color': n.land };
  if (l.type === 'symbol') {
    if (!('text-color' in p)) return l.paint;
    const color = /^water/.test(l.id) ? n.waterName : l.id.startsWith('label_') ? n.name : n.small;
    return { ...p, 'text-color': color, 'text-halo-color': n.edge, 'text-halo-width': 1.4 };
  }
  if (l.type === 'fill') {
    if ('fill-pattern' in p) return { ...p, 'fill-opacity': 0.15 };
    const color = l.id === 'water' ? n.water : l.id === 'landcover_wood' ? n.wood : /park|grass|pitch|track|cemetery/.test(l.id) ? n.park : l.id === 'landcover_sand' ? n.sand : l.id === 'building' ? n.building : n.town;
    return { ...p, 'fill-color': color, 'fill-outline-color': l.id === 'building' ? n.street : color };
  }
  if (l.type === 'line') {
    const color = /^waterway/.test(l.id) ? n.water : /^park/.test(l.id) ? n.park : /boundary/.test(l.id) ? n.border : /rail/.test(l.id) ? n.rail : /casing/.test(l.id) ? n.edge : /motorway/.test(l.id) ? n.motorway : /trunk|primary|secondary|_link$/.test(l.id) ? n.main : n.street;
    return { ...p, 'line-color': color };
  }
  return l.paint;
}
/** Not shown: a tilted map's buildings (ours stays flat) and, at night, the light picture of the whole world far out. */
const shown = (l: Layer, c: MapColors) => l.type !== 'fill-extrusion' && !(c.dark && l.type === 'raster');

/** Null streets (no signal yet): plain land, with the stops and the drive still drawn on it. */
export function styleWith(streets: MapStyle | null, c: MapColors, way: readonly { lat: number; lng: number }[], road: boolean): MapStyle {
  const base: MapStyle = streets ?? { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': c.land } }] };
  const layers = base.layers.filter((l) => shown(l, c)).map((l) => (c.dark && streets ? { ...l, paint: night(l) ?? {} } : l));
  // Under the names, over every street and bridge.
  const top = layers.reduce((at, l, i) => (l.type === 'symbol' ? at : i), -1);
  layers.splice(top + 1, 0, ...wayLayers(c, road));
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
  return { dark, land: at('map-land'), way: at(dark ? 'blue' : 'blue-fill'), wayEdge: at(dark ? 'paper' : 'surface') };
}
