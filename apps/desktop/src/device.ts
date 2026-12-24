import { type BackupPlace, type DeviceBridge, WEB_DEVICE } from '@fieldbook/ui/device';

type Answer<T> = { ok: T } | { problem: string };
type Where = { path: string; note?: string };

/** What electron/backup.cjs does for the page. `practice`: made-up data, kept in a folder of its own. */
export interface ShellBackups {
  where(practice: boolean): Promise<Answer<Where>>;
  choose(practice: boolean): Promise<Answer<Where | null>>;
  list(practice: boolean): Promise<Answer<string[]>>;
  save(practice: boolean, name: string, text: string): Promise<Answer<void>>;
  read(practice: boolean, name: string): Promise<Answer<string>>;
  drop(practice: boolean, names: readonly string[]): Promise<Answer<void>>;
}

async function told<T>(answer: Promise<Answer<T>>): Promise<T> {
  const a = await answer;
  if ('problem' in a) throw new Error(a.problem);
  return a.ok;
}

export function windowsDevice(shell: ShellBackups, practice: boolean): DeviceBridge {
  const backups: BackupPlace = {
    where: () => told(shell.where(practice)),
    choose: () => told(shell.choose(practice)),
    list: () => told(shell.list(practice)),
    save: (name, text) => told(shell.save(practice, name, text)),
    read: (name) => told(shell.read(practice, name)),
    drop: (names) => told(shell.drop(practice, names)),
  };
  return { ...WEB_DEVICE, kind: 'windows', backups };
}
