/**
 * The app's rows while it is open, for everything that writes to them: the
 * screens, Undo on AI changes, and Claude Code through the Windows app. One
 * copy, always current, so two writers never work from different rows.
 *
 * Signed in, every change is also written to this device's own database
 * (core/sync/store.ts), and what other devices changed comes back in here.
 *
 * Sheet photos are kept in their own store on the device (sheet/store.ts);
 * tables() puts their rows in with the rest and commit() sends them back.
 */
import { type Override, previewUndo, redoAiChange, undoAiChange, type UndoResult } from '@fieldbook/core/ai-changes';
import { applyChanges, filledRow, visible } from '@fieldbook/core/apply';
import { type ChangeSet, RuleError } from '@fieldbook/core/booking';
import { toISODate } from '@fieldbook/core/dates';
import { nextBookingDays } from '@fieldbook/core/slots';
import { diffRows, fromChangeSet, type TableRows } from '@fieldbook/core/sync/rows';
import type { AiChange, SourceDoc } from '@fieldbook/core/schema';
import { type Dispatch, type SetStateAction, useEffect, useMemo, useRef, useState } from 'react';
import { type AppData, makeCtx, scheduleOfData } from './data';
import { useOnline } from './online/context';
import type { Sheet } from './sheet/store';
import { sheetsChanged, sheetStore } from './sheet/useSheets';

export interface LiveData {
  /** Made-up people: nothing here is kept. */
  practice: boolean;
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

const BEING_CHECKED = 'That sheet is already being checked in the app, so the new reading was not saved.';
async function checkSheets(changes: ChangeSet): Promise<void> {
  const read = new Set(changes.update.source_docs.filter((u) => u.patch.reading !== undefined).map((u) => u.id));
  if (read.size && (await sheetStore().all()).some((s) => read.has(s.doc.id) && s.draft)) throw new RuleError(BEING_CHECKED);
}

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
    if (patch.reading !== undefined && sheet.draft) throw new RuleError(BEING_CHECKED);
    next.push({ ...sheet, doc: { ...sheet.doc, ...patch } });
  }
  for (const s of next) await store.put(s);
  sheetsChanged();
}

const asRows = (d: AppData) => d as unknown as TableRows;

export function useLiveData(initial: AppData, clock: Date): { data: AppData; live: LiveData } {
  const store = useOnline()?.store ?? null;
  const [all, setAll] = useState(initial);
  const rows = useRef(initial);
  const time = useRef(clock);
  time.current = clock;
  useEffect(
    () =>
      store?.onRows((changed) => {
        rows.current = { ...rows.current, ...(changed as Partial<AppData>) };
        setAll(rows.current);
      }),
    [store],
  );
  const [live] = useState<LiveData>(() => {
    // Not kept: the pill says so, and the store puts the screens back to what is.
    const quietly = (writing?: Promise<void>) => void writing?.catch(() => {});
    const show = (changes: ChangeSet) => {
      rows.current = applyChanges(rows.current, changes);
      setAll(rows.current);
    };
    const apply = (changes: ChangeSet) => {
      show(changes);
      quietly(store?.write(fromChangeSet(changes)));
    };
    const update: LiveData['update'] = (next) => {
      const was = rows.current;
      rows.current = typeof next === 'function' ? next(was) : next;
      setAll(rows.current);
      if (store) quietly(store.write(diffRows(asRows(was), asRows(rows.current))));
    };
    const tables = async () => {
      const source_docs = (await sheetStore().all()).map(docOf);
      return { ...rows.current, source_docs };
    };
    const commit = async (changes: ChangeSet) => {
      if (store) {
        // Sheets are rows like any other here, so it all goes in together.
        await checkSheets(changes);
        show(changes);
        return store.write(fromChangeSet(changes));
      }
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
      practice: store === null,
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
  const shown = useMemo(() => visible(all), [all]);
  // Fieldbook stays open for days on a phone, so the board's two days follow the clock. Practice people have their own.
  const today = toISODate(clock);
  const data = useMemo(() => (store ? { ...shown, boardDays: nextBookingDays(today, 2, scheduleOfData(shown)) } : shown), [store, shown, today]);
  return { data, live };
}
