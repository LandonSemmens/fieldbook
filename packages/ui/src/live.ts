/**
 * The app's rows while it is open, for everything that writes to them: the
 * screens, Undo on AI changes, and Claude Code through the Windows app. One
 * copy, always current, so two writers never work from different rows.
 *
 * Sheet photos are kept in their own store on the device (sheet/store.ts);
 * tables() puts their rows in with the rest and commit() sends them back.
 */
import { type Override, previewUndo, redoAiChange, undoAiChange, type UndoResult } from '@fieldbook/core/ai-changes';
import { applyChanges, filledRow, visible } from '@fieldbook/core/apply';
import { type ChangeSet, RuleError } from '@fieldbook/core/booking';
import { toISODate } from '@fieldbook/core/dates';
import type { AiChange, SourceDoc } from '@fieldbook/core/schema';
import { type Dispatch, type SetStateAction, useMemo, useRef, useState } from 'react';
import { type AppData, makeCtx } from './data';
import type { Sheet } from './sheet/store';
import { sheetsChanged, sheetStore } from './sheet/useSheets';

export interface LiveData {
  /** Everything but sheets, straight away. */
  apply(changes: ChangeSet): void;
  /** For the Calls screens, which put a booking in and take it back out while he picks. */
  update: Dispatch<SetStateAction<AppData>>;
  /** Every row there is, hidden ones and sheets too. */
  tables(): Promise<AppData>;
  /** All of it, or nothing if a sheet can't be saved. */
  commit(changes: ChangeSet): Promise<void>;
  photo(sheetId: string): Promise<Blob | null>;
  now(): Date;
  /** `force` is Undo anyway: what he changed since is written over (look at `lose` first). */
  undo(change: AiChange, opts?: { force?: boolean }): Promise<UndoResult>;
  redo(change: AiChange): Promise<UndoResult>;
  /** What Undo anyway would write over. Empty when he has not changed anything since. */
  lose(change: AiChange): Promise<Override[]>;
}

/** What he has fixed on the check screen is a change to the reading, so Undo leaves it alone. */
const docOf = ({ doc, draft }: Sheet): SourceDoc => (draft && doc.reading ? { ...doc, reading: `${doc.reading} ` } : doc);

async function commitSheets(changes: ChangeSet, now: Date): Promise<void> {
  const { source_docs: added } = changes.insert;
  const { source_docs: changed } = changes.update;
  if (!added.length && !changed.length) return;
  const store = sheetStore();
  const byId = new Map((await store.all()).map((s) => [s.doc.id, s]));
  const next: Sheet[] = added.map((d) => ({ doc: filledRow('source_docs', d) as unknown as SourceDoc, photo: null, taken: d.sheet_date ?? toISODate(now) }));
  for (const { id, patch } of changed) {
    const sheet = byId.get(id);
    if (!sheet) continue;
    if (patch.reading !== undefined && sheet.draft) throw new RuleError('That sheet is already being checked in the app, so the new reading was not saved.');
    next.push({ ...sheet, doc: { ...sheet.doc, ...patch } });
  }
  for (const s of next) await store.put(s);
  sheetsChanged();
}

export function useLiveData(initial: AppData, clock: Date): { data: AppData; live: LiveData } {
  const [all, setAll] = useState(initial);
  const rows = useRef(initial);
  const time = useRef(clock);
  time.current = clock;
  const [live] = useState<LiveData>(() => {
    const apply = (changes: ChangeSet) => {
      rows.current = applyChanges(rows.current, changes);
      setAll(rows.current);
    };
    const update: LiveData['update'] = (next) => {
      rows.current = typeof next === 'function' ? next(rows.current) : next;
      setAll(rows.current);
    };
    const tables = async () => {
      const source_docs = (await sheetStore().all()).map(docOf);
      return { ...rows.current, source_docs };
    };
    const commit = async (changes: ChangeSet) => {
      await commitSheets(changes, time.current);
      apply({ insert: { ...changes.insert, source_docs: [] }, update: { ...changes.update, source_docs: [] } });
    };
    /** The entry as it is this moment: a second tap finds it already done. */
    const fresh = async (change: AiChange) => {
      const now = await tables();
      return { now, entry: now.ai_changes.find((c) => c.id === change.id) ?? change };
    };
    const reverse = (work: typeof undoAiChange) => async (change: AiChange, opts?: { force?: boolean }) => {
      const { now, entry } = await fresh(change);
      const result = work(entry, now, makeCtx(now, time.current), opts);
      await commit(result.changes);
      return result;
    };
    return {
      apply,
      update,
      tables,
      commit,
      photo: async (id) => (await sheetStore().all()).find((s) => s.doc.id === id)?.photo ?? null,
      now: () => time.current,
      undo: reverse(undoAiChange),
      redo: reverse(redoAiChange),
      lose: async (change) => {
        const { now, entry } = await fresh(change);
        return previewUndo(entry, now, makeCtx(now, time.current));
      },
    };
  });
  // What an undone change added is out of sight on every screen.
  return { data: useMemo(() => visible(all), [all]), live };
}
