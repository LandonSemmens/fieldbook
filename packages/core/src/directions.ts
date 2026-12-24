/** Directions to one stop, from wherever the phone is, in the map app he picked. */
import type { LatLng } from './route';
import type { DrivingSettings } from './settings';

export type MapApp = DrivingSettings['mapApp'];
export const MAP_APP_NAMES: Record<MapApp, string> = { apple: 'Apple Maps', google: 'Google Maps', waze: 'Waze' };

/** His pin when there is one: his addresses have no town, so a map app could pick the wrong one. */
export function goTo(app: MapApp, stop: { address: string | null; at: LatLng | null }): string | null {
  const spot = stop.at ? `${stop.at.lat},${stop.at.lng}` : null;
  const to = encodeURIComponent(spot ?? stop.address?.trim() ?? '');
  if (!to) return null;
  if (app === 'apple') return `https://maps.apple.com/?daddr=${to}&dirflg=d`;
  if (app === 'waze') return `https://waze.com/ul?${spot ? 'll' : 'q'}=${to}&navigate=yes`;
  return `https://www.google.com/maps/dir/?api=1&destination=${to}&travelmode=driving`;
}
