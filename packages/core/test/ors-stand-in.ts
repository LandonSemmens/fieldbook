/**
 * Stands in for openrouteservice and the team check, so the route function can
 * be tested and tried with no account and no key. Answers have the shape in the
 * openrouteservice docs. Roads here are straight lines, stretched a little
 * differently from the rough plan so the two can be told apart.
 */
import { encodeLine } from '../src/roads';
import { haversineKm, type LatLng } from '../src/route';

export const STAND_IN_KEY = 'stand-in-key';
const at = ([lng, lat]: [number, number]): LatLng => ({ lat, lng });

export function orsStandIn(opts: { team?: boolean; status?: number; asked?: { url: string; body: unknown }[] } = {}): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { locations?: [number, number][]; coordinates?: [number, number][] };
    opts.asked?.push({ url, body });
    if (url.endsWith('/rpc/may_use')) return Response.json(opts.team ?? true);
    if (opts.status) return Response.json({ error: 'stand-in' }, { status: opts.status });
    if (new Headers(init.headers).get('authorization') !== STAND_IN_KEY) return Response.json({ error: 'Access to this API has been disallowed' }, { status: 403 });
    if (url.endsWith('/matrix/driving-car')) {
      const points = body.locations!.map(at);
      const km = points.map((a) => points.map((b) => haversineKm(a, b) * 1.42));
      return Response.json({ durations: km.map((r) => r.map((d) => (d / 50) * 3600)), distances: km });
    }
    // Roads that turn: along one way, then the other.
    const points = body.coordinates!.map(at);
    const bent = points.flatMap((p, i) => (i ? [{ lat: points[i - 1]!.lat, lng: (p.lng + points[i - 1]!.lng) / 2 }, { lat: p.lat, lng: (p.lng + points[i - 1]!.lng) / 2 }, p] : [p]));
    return Response.json({ routes: [{ geometry: encodeLine(bent) }] });
  }) as typeof fetch;
}
