/**
 * What Field needs from Windows: the US Census address finder (the shell asks,
 * because it doesn't answer web pages) and real driving times from the team's
 * own route service. In a plain browser the dev server stands in
 * (packages/ui/dev/stand-ins.ts).
 */
import { postRoads, roadsService } from '@fieldbook/core/sync/roads';
import type { FieldServices } from '@fieldbook/ui/field/services';

/** electron/find.cjs */
export interface ShellFind {
  address(line: string): Promise<unknown>;
}

async function findDev(line: string): Promise<unknown> {
  const res = await fetch(`/dev/find?${new URLSearchParams({ line })}`);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

export function desktopField(shell: ShellFind | undefined): FieldServices {
  const online = roadsService(import.meta.env as Record<string, string | undefined>);
  return {
    find: shell ? (line) => shell.address(line) : import.meta.env.DEV ? findDev : null,
    roads: online ?? (import.meta.env.DEV ? (ask) => postRoads('/dev/route', ask, {}) : null),
    live: null,
  };
}
