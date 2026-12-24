/**
 * Saves what he does in Knock and takes it back. Every save is kept, so
 * tapping Undo again goes one step further back, for as long as the app is
 * open. The rules say no with a plain sentence (`problem`) and save nothing.
 */
import { revertChanges } from '@fieldbook/core/apply';
import { type ChangeSet, emptyChanges, RuleError } from '@fieldbook/core/booking';
import { applyChanges } from '@fieldbook/core/apply';
import { type DoorAction, resolveDoor } from '@fieldbook/core/knock';
import type { Door } from '@fieldbook/core/schema';
import { useCallback, useState } from 'react';
import { type AppData, makeCtx } from '../data';
import type { LiveData } from '../live';

interface Step {
  label: string;
  changes: ChangeSet;
  before: AppData;
}

export interface KnockWork {
  /** What Undo would take back, or null. */
  last: string | null;
  /** How many steps Undo can still take back. */
  steps: number;
  problem: string | null;
  /** Saves what `make` gives. False, with `problem` set, when a rule says no. */
  save(label: string, make: () => ChangeSet): boolean;
  /** One tap at a door (a house he has not added yet is added with it). */
  act(door: Door, action: DoorAction, label: string): boolean;
  undo(): void;
  clear(): void;
  say(text: string | null): void;
}

const isEmpty = (c: ChangeSet) => [...Object.values(c.insert), ...Object.values(c.update)].every((r) => r.length === 0);

export function useKnockWork(data: AppData, now: Date, live: Pick<LiveData, 'apply' | 'update'>): KnockWork {
  const [steps, setSteps] = useState<Step[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  const save = useCallback(
    (label: string, make: () => ChangeSet): boolean => {
      try {
        const changes = make();
        if (isEmpty(changes)) {
          setProblem(null);
          return true;
        }
        live.apply(changes);
        setSteps((s) => [...s.slice(-29), { label, changes, before: data }]);
        setProblem(null);
        return true;
      } catch (e) {
        if (!(e instanceof RuleError)) throw e;
        setProblem(e.message);
        return false;
      }
    },
    [data, live],
  );

  const act = useCallback(
    (door: Door, action: DoorAction, label: string): boolean =>
      save(label, () => {
        // A house he has not knocked before is added first, then the result goes on it.
        const known = data.doors.some((d) => d.id === door.id);
        const base = known ? data : applyChanges(data, { ...emptyChanges(), insert: { ...emptyChanges().insert, doors: [door] } });
        const { changes } = resolveDoor(door, action, base.doors, { ...data, routeDays: [], routeStops: [] }, makeCtx(data, now));
        // What he typed for name and phone goes on the door with the result.
        const contact = { name: door.name, phone: door.phone };
        for (const u of changes.update.doors) if (u.id === door.id) Object.assign(u.patch, contact);
        if (!known) {
          const row = { ...door, ...changes.update.doors.find((u) => u.id === door.id)?.patch };
          changes.insert.doors.push(row);
          changes.update.doors = changes.update.doors.filter((u) => u.id !== door.id);
        }
        return changes;
      }),
    [data, now, save],
  );

  const undo = useCallback(() => {
    const step = steps.at(-1);
    if (!step) return;
    live.update((d) => revertChanges(d, step.changes, step.before));
    setSteps((s) => s.slice(0, -1));
    setProblem(null);
  }, [live, steps]);

  return { last: steps.at(-1)?.label ?? null, steps: steps.length, problem, save, act, undo, clear: () => setProblem(null), say: setProblem };
}
