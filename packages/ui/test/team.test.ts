import { backupName } from '@fieldbook/core/backup';
import { addDays, toISODate } from '@fieldbook/core/dates';
import { demoData } from '@fieldbook/core/demo-team';
import { DEFAULT_SETTINGS, settingsOf } from '@fieldbook/core/settings';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AppData, myName } from '../src/data';
import { type BackupPlace, nightlyBackup, saveBackup } from '../src/device';
import { backupLocked, lockText, NeedsPassword, openText, setBackupPassword } from '../src/backupLock';
import { textsReady } from '../src/team/pages';
import { withProfile } from '../src/team/context';

const NOW = new Date(2026, 11, 22, 19, 0);
const data: AppData = demoData('agent', '2026-12-22');

function memoryPlace(names: string[] = []): BackupPlace & { files: Map<string, string> } {
  const files = new Map(names.map((n) => [n, 'old']));
  return {
    files,
    where: async () => ({ path: 'memory' }),
    list: async () => [...files.keys()],
    save: async (n, t) => void files.set(n, t),
    read: async (n) => files.get(n)!,
    drop: async (ns) => ns.forEach((n) => files.delete(n)),
  };
}

describe('the nightly backup', () => {
  it('makes one copy a night, not one each time it looks', async () => {
    const place = memoryPlace();
    const rows = async () => data;
    expect(await nightlyBackup(place, rows, NOW)).toBe(true);
    expect(await nightlyBackup(place, rows, NOW)).toBe(false);
    expect([...place.files.keys()]).toEqual([backupName(toISODate(NOW))]);
    // Just past midnight is still the same night. After 2 am it isn't.
    expect(await nightlyBackup(place, rows, new Date(2026, 11, 23, 0, 30))).toBe(false);
    expect(await nightlyBackup(place, rows, new Date(2026, 11, 23, 2, 30))).toBe(true);
  });
  it('thins out old ones only after the new one is saved', async () => {
    const names = Array.from({ length: 60 }, (_, i) => backupName(addDays('2026-12-21', -i)));
    const place = memoryPlace([...names, 'taxes.json']);
    await saveBackup(place, data, NOW);
    expect(place.files.get('taxes.json')).toBe('old');
    expect(place.files.size).toBeLessThan(30);
    const full = memoryPlace(names);
    full.save = async () => {
      throw new Error('disk full');
    };
    await expect(saveBackup(full, data, NOW)).rejects.toThrow('disk full');
    expect(full.files.size).toBe(60);
  });
});

describe('who the agent is', () => {
  it('a changed name is on their own profile row, with a new time', () => {
    const next = withProfile(data, { name: 'Nia Reyes' }, NOW);
    expect(myName(next)).toBe('Nia Reyes');
    expect(next.profiles[0]!.updated_at).toBe(NOW.toISOString());
    expect(myName(data)).toBe('Nia Brooks');
  });
  it('no texts are counted when they are off', () => {
    expect(textsReady(data, settingsOf([]), NOW)).toBeGreaterThan(0);
    expect(textsReady(data, { ...DEFAULT_SETTINGS, confirm: { ...DEFAULT_SETTINGS.confirm, on: false, dayOf: false, thanks: false, draft: false } }, NOW)).toBeNull();
  });
});

describe('a password on the backups', () => {
  const store = new Map<string, string>();
  const ours = (n: string) => n.startsWith('fieldbook-backup-');
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('locks the copies already there and the next ones, and comes off again', async () => {
    const place = memoryPlace(['taxes.json']);
    await saveBackup(place, data, NOW);
    const name = backupName(toISODate(NOW));
    const plain = place.files.get(name)!;
    await setBackupPassword(place, 'blue truck 9', ours);
    expect(backupLocked()).toBe(true);
    expect(place.files.get(name)).not.toContain(data.leads[0]!.name);
    expect(place.files.get('taxes.json')).toBe('old');
    await saveBackup(place, data, NOW);
    expect(place.files.get(name)).not.toContain(data.leads[0]!.name);
    expect(await openText(place.files.get(name)!)).toBe(plain);
    await setBackupPassword(place, null, ours);
    expect([backupLocked(), place.files.get(name)]).toEqual([false, plain]);
  });
  it('opens on another device with the password and nothing else', async () => {
    await setBackupPassword(null, 'blue truck 9', ours);
    const locked = await lockText('{"app":"fieldbook"} é');
    store.clear();
    await expect(openText(locked)).rejects.toThrow(NeedsPassword);
    await expect(openText(locked, 'red truck 9')).rejects.toThrow(/doesn’t open it/);
    expect(await openText(locked, 'blue truck 9')).toBe('{"app":"fieldbook"} é');
  });
});
