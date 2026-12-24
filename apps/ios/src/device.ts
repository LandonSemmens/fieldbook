/**
 * Face ID, daily backups and handing over a file on the iPhone
 * (ios/App/App/FieldbookDevicePlugin.swift). All it does is translate.
 * NOT proven from the PC: it needs a real iPhone.
 */
import { registerPlugin } from '@capacitor/core';
import { type DeviceBridge, forgetBrowser } from '@fieldbook/ui/device';
import { clearCallers } from './callers';
import { clearLive, FieldbookLive } from './live';
import { phoneReminders } from './reminders';

interface FieldbookDevicePlugin {
  biometrics(): Promise<{ name: string }>;
  check(): Promise<{ ok: boolean }>;
  giveFile(options: { name: string; text: string }): Promise<void>;
  /** The picked folder's name, or empty for inside the app. */
  backupWhere(): Promise<{ folder: string }>;
  backupChoose(): Promise<{ chosen: boolean }>;
  backupList(options: { practice: boolean }): Promise<{ names: string[] }>;
  backupSave(options: { practice: boolean; name: string; text: string }): Promise<void>;
  backupRead(options: { practice: boolean; name: string }): Promise<{ text: string }>;
  backupDrop(options: { practice: boolean; names: string[] }): Promise<void>;
  backupForget(): Promise<void>;
}

const native = registerPlugin<FieldbookDevicePlugin>('FieldbookDevice');

const where = async () => {
  const { folder } = await native.backupWhere();
  return folder
    ? { path: `Files, ${folder}`, note: 'Anyone who can open this phone can open these files, PIN or not. If the folder is in iCloud Drive, copies also go to your iCloud.' }
    : { path: 'Inside Fieldbook on this phone', note: 'These go if you delete Fieldbook or lose the phone. Pick a folder in Files, or save a copy on your PC, to have one somewhere else too.' };
};

export const phoneDevice = (practice: boolean): DeviceBridge => ({
  kind: 'iphone',
  backups: {
    where,
    choose: async () => ((await native.backupChoose()).chosen ? where() : null),
    list: async () => (await native.backupList({ practice })).names,
    save: (name, text) => native.backupSave({ practice, name, text }),
    read: async (name) => (await native.backupRead({ practice, name })).text,
    drop: (names) => native.backupDrop({ practice, names: [...names] }),
  },
  async biometrics() {
    const { name } = await native.biometrics().catch(() => ({ name: '' }));
    return name ? { name, check: async () => (await native.check()).ok } : null;
  },
  giveFile: (name, text) => native.giveFile({ name, text }),
  // Any PIN at all takes clients off the widget and the card: iPhone doesn't tell them the moment Fieldbook locks.
  onLock: ({ pin }) => void FieldbookLive.setPrivate({ on: pin }).catch(() => {}),
  hide: () => void Promise.allSettled([clearLive(), clearCallers()]),
  async forget(opts) {
    // Reminders have names in them. The page goes last: it reloads.
    const reminders = phoneReminders.pending().then((ids) => (ids.length ? phoneReminders.cancel(ids) : undefined));
    await Promise.allSettled([reminders, clearLive(), clearCallers(true), native.backupForget()]);
    await forgetBrowser(opts);
  },
});
