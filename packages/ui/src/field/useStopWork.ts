/**
 * Saves what he does at a stop, and takes it back. Everything he taps for one
 * stop (the outcome, then the counts, then a callback) goes back together
 * with one Undo, for as long as the app is open.
 */
import { revertChanges } from '@fieldbook/core/apply';
import { type ChangeSet, RuleError } from '@fieldbook/core/booking';
import { useState } from 'react';
import type { AppData } from '../data';
import type { LiveData } from '../live';

interface Step {
  changes: ChangeSet;
  before: AppData;
}
const done = new Map<string, { label: string; steps: Step[] }>();

export interface StopWork {
  /** What Undo would take back. */
  label: string | null;
  problem: string | null;
  /** False, with `problem` set, when a rule says no. Nothing is saved then. */
  save(label: string | null, make: () => ChangeSet): boolean;
  undo(): void;
  clear(): void;
}

const isEmpty = (c: ChangeSet) => [...Object.values(c.insert), ...Object.values(c.update)].every((r) => r.length === 0);

export function useStopWork(key: string, data: AppData, live: Pick<LiveData, 'apply' | 'update'>): StopWork {
  const [problem, setProblem] = useState<string | null>(null);
  const [, redraw] = useState(0);
  const again = () => redraw((n) => n + 1);
  return {
    label: done.get(key)?.label ?? null,
    problem,
    save(label, make) {
      try {
        const changes = make();
        setProblem(null);
        if (isEmpty(changes)) return true;
        live.apply(changes);
        const had = done.get(key);
        done.set(key, { label: label ?? had?.label ?? 'that', steps: [...(had?.steps ?? []), { changes, before: data }] });
        again();
        return true;
      } catch (e) {
        if (!(e instanceof RuleError)) throw e;
        setProblem(e.message);
        return false;
      }
    },
    undo() {
      const had = done.get(key);
      if (!had) return;
      live.update((d) => had.steps.reduceRight((rows, s) => revertChanges(rows, s.changes, s.before), d));
      done.delete(key);
      setProblem(null);
      again();
    },
    clear: () => setProblem(null),
  };
}
