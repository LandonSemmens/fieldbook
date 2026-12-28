/**
 * What each shell (iPhone, Windows, web) can do for the shared screens that a
 * plain page can't. Anything left out, the screens say so instead of
 * pretending.
 */
import { backupDue, backupName, backupsToDrop, backupText, type HasRows } from '@fieldbook/core/backup';
import { toISODate } from '@fieldbook/core/dates';
import { lockText } from './backupLock';
import { eraseBrowser, type EraseOptions } from './online/erase';

/** Somewhere this device can keep backup files by itself. */
export interface BackupPlace {
  /** The folder in words, and anything he should know about it. */
  where(): Promise<{ path: string; note?: string }>;
  /** Pick another folder. Null when he backs out. */
  choose?(): Promise<{ path: string; note?: string } | null>;
  /** File names there. */
  list(): Promise<string[]>;
  save(name: string, text: string): Promise<void>;
  read(name: string): Promise<string>;
  drop(names: readonly string[]): Promise<void>;
}

export interface Biometrics {
  /** "Face ID", "Touch ID". */
  name: string;
  /** Asks the device to check it is him. False when it isn't, or he cancels. */
  check(): Promise<boolean>;
}

export interface DeviceBridge {
  kind: 'iphone' | 'windows' | 'web';
  /** Null: this one can't save every night by itself. */
  backups: BackupPlace | null;
  /** Null when there is none, or it isn't set up. */
  biometrics(): Promise<Biometrics | null>;
  /** Hands a file to him: a download, or the iPhone's share sheet. */
  giveFile(name: string, text: string, type: string): Promise<void>;
  /** Told whenever a PIN is set or taken off, and when the app locks: names come off the widget and live card. */
  onLock?(state: { pin: boolean; locked: boolean }): void;
  /** Nobody is signed in here any more, though unsent changes may still wait: no client shows outside the app. */
  hide?(): void;
  /** Everything Fieldbook keeps on this device goes, and it starts over. The account is not touched. */
  forget(opts?: EraseOptions): Promise<void>;
}

export function download(name: string, text: string, type: string): Promise<void> {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
  return Promise.resolve();
}

/** Clears this app's own storage in the browser it runs in: rows, sheet photos, choices and the PIN. */
export const forgetBrowser = eraseBrowser;

export const WEB_DEVICE: DeviceBridge = { kind: 'web', backups: null, biometrics: async () => null, giveFile: download, forget: forgetBrowser };

/** Tonight's copy, if there isn't one yet, then the old ones are thinned out. True when one was made. */
export async function nightlyBackup(place: BackupPlace, rows: () => Promise<HasRows>, now: Date): Promise<boolean> {
  const names = await place.list();
  if (!backupDue(names, now)) return false;
  await saveBackup(place, await rows(), now, names);
  return true;
}

export async function saveBackup(place: BackupPlace, data: HasRows, now: Date, names?: readonly string[]): Promise<string> {
  const name = backupName(toISODate(now));
  const had = names ?? (await place.list());
  await place.save(name, await lockText(backupText(data, now)));
  const old = backupsToDrop([...new Set([...had, name])]);
  if (old.length) await place.drop(old);
  return name;
}
