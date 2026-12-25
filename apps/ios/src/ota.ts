/**
 * Over-the-air updates through Capgo's capacitor-updater in manual mode, $0:
 * no Capgo account. GitHub Actions publishes bundle.zip + bundle.json on the
 * "latest" release; the app downloads a newer bundle and applies it at the
 * next launch. Native changes still need a new IPA (the native key check).
 */
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';

export interface BundleInfo {
  version: string;
  nativeKey: string;
  url: string;
}

export type UpdateResult =
  | { kind: 'not-native' }
  | { kind: 'not-set-up' }
  | { kind: 'up-to-date'; version: string }
  | { kind: 'needs-new-ipa'; version: string }
  | { kind: 'ready-next-launch'; version: string };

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

export async function checkForUpdate(): Promise<UpdateResult> {
  if (!Capacitor.isNativePlatform()) return { kind: 'not-native' };
  if (!otaUrl) return { kind: 'not-set-up' };
  // Native HTTP: no CORS, follows GitHub's redirect to the release file.
  const res = await CapacitorHttp.get({ url: `${otaUrl}/bundle.json`, responseType: 'json' });
  if (res.status !== 200) throw new Error(`Update check failed (${res.status})`);
  const info = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as BundleInfo;
  const { bundle } = await CapacitorUpdater.current();
  if (info.version === bundle.version || info.version === __BUILD__) return { kind: 'up-to-date', version: info.version };
  if (info.nativeKey !== __NATIVE_KEY__) return { kind: 'needs-new-ipa', version: info.version };
  // Only a file from the same release address is taken, whatever bundle.json says.
  const from = typeof info.url === 'string' && info.url.startsWith(`${otaUrl}/`) ? info.url : `${otaUrl}/bundle.zip`;
  const downloaded = await CapacitorUpdater.download({ url: from, version: info.version });
  await CapacitorUpdater.next({ id: downloaded.id });
  return { kind: 'ready-next-launch', version: info.version };
}
