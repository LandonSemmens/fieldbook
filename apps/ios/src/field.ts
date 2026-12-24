/**
 * What Field needs from the iPhone: the US Census address finder (asked
 * natively, because it doesn't answer web pages), real driving times from the
 * team's own route service, and the widget and live card. In a browser on this
 * PC the dev server stands in (packages/ui/dev/stand-ins.ts).
 */
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { geocodeUrl } from '@fieldbook/core/geocode';
import { postRoads, roadsService } from '@fieldbook/core/sync/roads';
import type { FieldServices, NextStopCard } from '@fieldbook/ui/field/services';
import { FieldbookLive, liveSettings } from './live';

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

const quiet = () => {};
const live: FieldServices['live'] = {
  next(stop: NextStopCard | null) {
    const { hideNames } = liveSettings();
    void FieldbookLive.save({ ...(stop ? { next: stop } : {}), hideNames }).then((s) => (s.running && !stop ? FieldbookLive.endCard() : s)).catch(quiet);
  },
  start(stop: NextStopCard) {
    const s = liveSettings();
    if (s.on && s.route) void FieldbookLive.startCard({ next: stop, hideNames: s.hideNames }).catch(quiet);
  },
};

const online = roadsService(import.meta.env as Record<string, string | undefined>);
export const phoneField: FieldServices = {
  find: native ? findNative : import.meta.env.DEV ? findDev : null,
  roads: online ?? (import.meta.env.DEV ? (ask) => postRoads('/dev/route', ask, {}) : null),
  live: native ? live : null,
};
