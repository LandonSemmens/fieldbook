import { backupName } from '@fieldbook/core/backup';
import { addDays, toISODate } from '@fieldbook/core/dates';
import { demoData } from '@fieldbook/core/demo-team';
import { DEFAULT_SETTINGS, settingsOf } from '@fieldbook/core/settings';
import { describe, expect, it } from 'vitest';
import { type AppData, myName } from '../src/data';
import { type BackupPlace, nightlyBackup, saveBackup } from '../src/device';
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
    expect(textsReady(data, { ...DEFAULT_SETTINGS, confirm: { ...DEFAULT_SETTINGS.confirm, on: false } }, NOW)).toBeNull();
  });
});
