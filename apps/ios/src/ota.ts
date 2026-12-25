/**
 * Over-the-air updates through Capgo's capacitor-updater in manual mode, $0:
 * no Capgo account. GitHub Actions publishes bundle.zip + bundle.json on the
 * "latest" release; the app downloads a newer bundle by itself and switches to
 * it the next time it is opened (autoUpdate.ts). Native changes still need a
 * new IPA (the native key check).
 */
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { autoUpdate, AWAY_MS, type Updater } from './autoUpdate';

export interface BundleInfo {
  version: string;
  nativeKey: string;
  url: string;
}

const otaUrl = (import.meta.env.VITE_OTA_URL ?? '').replace(/\/$/, '');

/** Call once at startup: tells the updater this bundle booted, so it is not rolled back. */
export async function markBundleHealthy(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await CapacitorUpdater.notifyAppReady();
}

export async function currentVersion(): Promise<string> {
  if (!Capacitor.isNativePlatform()) return `web ${__BUILD__}`;
  const { bundle } = await CapacitorUpdater.current();
  return bundle.version === 'builtin' ? `built-in ${__BUILD__}` : bundle.version;
}

export const canUpdate = Capacitor.isNativePlatform() && Boolean(otaUrl);

const updater: Updater = {
  async latest() {
    // Native HTTP: no CORS, follows GitHub's redirect to the release file.
    const res = await CapacitorHttp.get({ url: `${otaUrl}/bundle.json`, responseType: 'json', connectTimeout: 15_000, readTimeout: 15_000 });
    if (res.status !== 200) throw new Error(`Update check failed (${res.status})`);
    const info = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as BundleInfo;
    return { version: String(info.version), nativeKey: String(info.nativeKey) };
  },
  async fetch(version) {
    const here = (await CapacitorUpdater.list()).bundles.find((b) => b.version === version && (b.status === 'success' || b.status === 'pending'));
    // Always the file from this release address, whatever bundle.json says.
    return (here ?? (await CapacitorUpdater.download({ url: `${otaUrl}/bundle.zip`, version }))).id;
  },
  use: (id) => CapacitorUpdater.set({ id }),
};

export const updates = autoUpdate(updater, localStorage, { build: __BUILD__, nativeKey: __NATIVE_KEY__ });

/** After the app is up: look now, and again whenever he comes back to it. */
export function keepUpdated(): void {
  if (!canUpdate) return;
  setTimeout(() => void updates.checkQuietly(), 5000);
  let left = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return void (left = Date.now());
    if (left && Date.now() - left >= AWAY_MS) return void updates.useWaiting().then((again) => (again ? undefined : updates.checkQuietly()));
    void updates.checkQuietly();
  });
}
