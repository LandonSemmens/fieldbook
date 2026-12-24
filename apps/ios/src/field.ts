/**
 * What Field needs from the iPhone: the US Census address finder (asked
 * natively, because it doesn't answer web pages), real driving times from the
 * team's own route service, and the widget and live card. In a browser on this
 * PC the dev server stands in (packages/ui/dev/stand-ins.ts).
 */
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { geocodeUrl } from '@fieldbook/core/geocode';
import { postRoads, roadsService } from '@fieldbook/core/sync/roads';
import type { FieldServices } from '@fieldbook/ui/field/services';
import { phoneLive } from './live';

const native = Capacitor.isNativePlatform();

async function findNative(line: string): Promise<unknown> {
  const res = await CapacitorHttp.get({ url: geocodeUrl(line), connectTimeout: 12_000, readTimeout: 12_000, responseType: 'json' });
  if (res.status !== 200) throw new Error(String(res.status));
  return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
}
async function findDev(line: string): Promise<unknown> {
  const res = await fetch(`/dev/find?${new URLSearchParams({ line })}`);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

const online = roadsService(import.meta.env as Record<string, string | undefined>);
export const phoneField: FieldServices = {
  find: native ? findNative : import.meta.env.DEV ? findDev : null,
  roads: online ?? (import.meta.env.DEV ? (ask) => postRoads('/dev/route', ask, {}) : null),
  live: phoneLive,
};
