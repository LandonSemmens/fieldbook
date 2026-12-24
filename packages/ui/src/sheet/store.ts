/**
 * Sheet photos on this device, in the browser's own database. Kept here so a
 * photo survives while he is over in Claude or Gemini. Used with made-up
 * people only, and nothing is uploaded. Signed in, online/sheets.ts takes over:
 * photos in the private bucket, rows in source_docs, the same shape.
 */
import type { ISODate } from '@fieldbook/core/dates';
import type { SourceDoc } from '@fieldbook/core/schema';
import { type DuplicateChoice, photosToDelete } from '@fieldbook/core/sheet/review';
import type { FieldKey } from '@fieldbook/core/sheet/clean';

/** What he changed while checking. Everything else is worked out from the reading, so changing the day never loses a fix. */
export interface Draft {
  day: ISODate;
  dayOk: boolean;
  edits: Record<string, Partial<Record<FieldKey, string>>>;
  /** Fields he has been in: no longer "Check". */
  seen: ReadonlySet<string>;
  choices: Record<string, DuplicateChoice | undefined>;
  skipped: ReadonlySet<string>;
  added: number;
}

export interface Sheet {
  doc: SourceDoc;
  /** Gone 90 days after he confirms. */
  photo: Blob | null;
  /** When the photo was taken, for guessing the sheet's day. */
  taken: ISODate;
  /** Kept with the photo, so a phone call halfway through checking loses nothing. */
  draft?: Draft;
}

export interface SheetStore {
  all(): Promise<Sheet[]>;
  put(sheet: Sheet): Promise<void>;
  remove(id: string): Promise<void>;
}

export function memoryStore(): SheetStore {
  const rows = new Map<string, Sheet>();
  return {
    all: async () => [...rows.values()],
    put: async (s) => void rows.set(s.doc.id, s),
    remove: async (id) => void rows.delete(id),
  };
}

export function deviceStore(name = 'fieldbook-sheets'): SheetStore {
  if (typeof indexedDB === 'undefined') return memoryStore();
  let opening: Promise<IDBDatabase> | null = null;
  const db = () =>
    (opening ??= new Promise((done, fail) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('sheets');
      r.onsuccess = () => done(r.result);
      r.onerror = () => fail(r.error);
    }));
  const run = async <T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const t = (await db()).transaction('sheets', mode);
    const request = work(t.objectStore('sheets'));
    return new Promise((done, fail) => {
      t.oncomplete = () => done(request.result);
      t.onerror = () => fail(t.error);
      t.onabort = () => fail(t.error);
    });
  };
  return {
    all: () => run('readonly', (s) => s.getAll() as IDBRequest<Sheet[]>),
    put: async (sheet) => void (await run('readwrite', (s) => s.put(sheet, sheet.doc.id))),
    remove: async (id) => void (await run('readwrite', (s) => s.delete(id))),
  };
}

/** Runs when the app opens: photos past their 90 days go, with what was read from them. The leads stay. */
export async function deleteOldPhotos(store: SheetStore, today: ISODate): Promise<number> {
  const sheets = await store.all();
  const old = new Set(photosToDelete(sheets.map((s) => s.doc), today).map((d) => d.id));
  await Promise.all(sheets.filter((s) => old.has(s.doc.id)).map((s) => store.put({ ...s, photo: null, draft: undefined, doc: { ...s.doc, storage_path: null, reading: null } })));
  return old.size;
}
