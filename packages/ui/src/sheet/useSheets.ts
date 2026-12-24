import { toISODate } from '@fieldbook/core/dates';
import { findTable, GRID_WIDTH } from '@fieldbook/core/sheet/grid';
import { readPasted } from '@fieldbook/core/sheet/paste';
import { placeRows } from '@fieldbook/core/sheet/place';
import type { SheetReading } from '@fieldbook/core/sheet/reading';
import { useCallback, useEffect, useState } from 'react';
import type { Assistant } from './bridge';
import { openPhoto, shrinkPhoto, toGray } from './image';
import { deleteOldPhotos, deviceStore, type Sheet, type SheetStore } from './store';

let shared: SheetStore | null = null;
/** One store for the whole app. */
export const sheetStore = () => (shared ??= deviceStore());
/** Once someone is signed in, their sheets sync (online/sheets.ts). Set before any screen is made. */
export const setSheetStore = (store: SheetStore): void => void (shared = store);

const watching = new Set<() => void>();
/** Call after changing a sheet from outside this screen: the connector, or Undo. */
export const sheetsChanged = () => watching.forEach((look) => look());

/** Each app runs this once when it opens. */
export function useOldPhotoSweep() {
  useEffect(() => {
    deleteOldPhotos(sheetStore(), toISODate(new Date())).catch(() => {});
  }, []);
}

/** A pasted answer, lined up with the photo. */
export async function readAnswer(text: string, app: Assistant, photo: Blob | null, now: Date): Promise<SheetReading> {
  return lineUp(readPasted(text, { reader: app, readAt: now.toISOString() }), photo);
}

/** Finds each row on the photo, so the check screen can show it beside what was read. */
export async function lineUp(reading: SheetReading, photo: Blob | null): Promise<SheetReading> {
  if (!photo) return reading;
  const { rows, leftOut } = placeRows(reading.rows, findTable(toGray(await openPhoto(photo), GRID_WIDTH)));
  const said = leftOut === 1 ? 'One row has writing on it that the answer left out. It’s below, empty.' : `${leftOut} rows have writing on them that the answer left out. They’re below, empty.`;
  return { ...reading, rows, warnings: leftOut ? [...reading.warnings, said] : reading.warnings };
}

export function useSheets(ownerId: string, now: Date) {
  const [sheets, setSheets] = useState<readonly Sheet[] | null>(null);
  useEffect(() => {
    let live = true;
    const look = () =>
      void sheetStore()
        .all()
        .then((all) => live && setSheets(all.filter((s) => !s.doc.hidden_at).sort((a, b) => b.doc.created_at.localeCompare(a.doc.created_at))))
        .catch(() => live && setSheets((cur) => cur ?? []));
    look();
    watching.add(look);
    return () => {
      live = false;
      watching.delete(look);
    };
  }, []);

  const save = useCallback(async (sheet: Sheet) => {
    await sheetStore().put(sheet);
    setSheets((cur) => (cur?.some((s) => s.doc.id === sheet.doc.id) ? cur.map((s) => (s.doc.id === sheet.doc.id ? sheet : s)) : [sheet, ...(cur ?? [])]));
  }, []);

  /** Shrinks and keeps a photo. Returns its id. */
  const add = useCallback(
    async (file: File) => {
      const photo = await shrinkPhoto(await openPhoto(file));
      const iso = now.toISOString();
      const id = crypto.randomUUID();
      // A file copied over from the phone keeps the day it was taken. One "from the future" is a wrong clock.
      const taken = new Date(Math.min(file.lastModified || now.getTime(), now.getTime()));
      await save({
        photo,
        taken: toISODate(taken),
        doc: { id, owner_id: ownerId, created_at: iso, updated_at: iso, sheet_date: null, storage_path: `device/${id}`, status: 'to_read', reader: null, reading: null, confirmed_at: null, delete_after: null, hidden_at: null },
      });
      return id;
    },
    [now, ownerId, save],
  );

  const remove = useCallback(async (id: string) => {
    await sheetStore().remove(id);
    setSheets((cur) => cur?.filter((s) => s.doc.id !== id) ?? null);
  }, []);
  return { sheets, add, save, remove };
}
