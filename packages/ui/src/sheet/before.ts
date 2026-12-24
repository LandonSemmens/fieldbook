/**
 * Day sheets from before there was an account. They were taken by him, but sat
 * beside made-up people, so they only come over when he says so. Everyone he
 * booked from them back then was practice, so each one is checked again.
 */
import { deviceStore, type Sheet, type SheetStore } from './store';

let store: SheetStore | null = null;
const before = () => (store ??= deviceStore());

export const oldSheets = async (from: SheetStore = before()): Promise<Sheet[]> => (await from.all()).filter((s) => s.photo && !s.doc.hidden_at);

export async function bringSheets(to: SheetStore, ownerId: string, now: Date, from: SheetStore = before()): Promise<number> {
  const sheets = await oldSheets(from);
  const iso = now.toISOString();
  for (const s of sheets) {
    await to.put({
      ...s,
      doc: { ...s.doc, owner_id: ownerId, updated_at: iso, storage_path: `device/${s.doc.id}`, status: s.doc.reading ? 'read' : 'to_read', confirmed_at: null, delete_after: null },
    });
    // Gone from the old place only once it is safe in the new one, so doing it twice does no harm.
    await from.remove(s.doc.id);
  }
  return sheets.length;
}
