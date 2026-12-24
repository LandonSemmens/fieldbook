/**
 * Day sheets once there is an account. What was read is a row and syncs like
 * the rest. The photo goes up to the private bucket by itself, and comes down
 * on the agent's other devices. Half-done checking stays on this device.
 */
import { toISODate } from '@fieldbook/core/dates';
import type { SourceDoc } from '@fieldbook/core/schema';
import { diffRows, noRowChanges, type Row } from '@fieldbook/core/sync/rows';
import type { RowStore } from '@fieldbook/core/sync/store';
import type { SupabaseClient } from '@supabase/supabase-js';
import { deviceStore, type Sheet, type SheetStore } from '../sheet/store';
import { sheetsChanged } from '../sheet/useSheets';

export const PHOTO_BUCKET = 'sheet-photos';
const here = (path: string | null) => path !== null && path.startsWith('device/');
const online = (path: string | null): path is string => path !== null && !path.startsWith('device/');

export class SyncedSheets implements SheetStore {
  private readonly local: SheetStore;
  private toSend = 0;
  private busy = false;
  private again = false;
  private stop: () => void;

  constructor(
    private readonly store: RowStore,
    private readonly supabase: Pick<SupabaseClient, 'storage'>,
    local: SheetStore = deviceStore('fieldbook-sheets-mine'),
  ) {
    this.local = local;
    const offRows = store.onRows((changed) => {
      if (!changed.source_docs) return;
      sheetsChanged();
      void this.move();
    });
    const wake = () => void this.move();
    globalThis.addEventListener?.('online', wake);
    const timer = setInterval(wake, 60_000);
    this.stop = () => (offRows(), clearInterval(timer), globalThis.removeEventListener?.('online', wake));
    void this.move();
  }
  close = async () => this.stop();
  /** Photos the account doesn't have yet. */
  waiting = () => this.toSend;
  async count(): Promise<number> {
    const kept = new Set((await this.local.all().catch(() => [])).filter((s) => s.photo).map((s) => s.doc.id));
    return (this.toSend = this.docs().filter((d) => here(d.storage_path) && kept.has(d.id)).length);
  }

  private docs = () => this.store.all().source_docs as unknown as SourceDoc[];

  async all(): Promise<Sheet[]> {
    const mine = new Map((await this.local.all()).map((s) => [s.doc.id, s]));
    return this.docs().map((doc) => {
      const kept = mine.get(doc.id);
      // No path means its 90 days are up, on whichever device noticed first.
      return { doc, photo: doc.storage_path === null ? null : (kept?.photo ?? null), taken: kept?.taken ?? doc.sheet_date ?? toISODate(new Date(doc.created_at)), ...(kept?.draft && doc.storage_path !== null ? { draft: kept.draft } : {}) };
    });
  }

  async put(sheet: Sheet): Promise<void> {
    const was = this.docs().find((d) => d.id === sheet.doc.id);
    // Off the server first. With no signal this fails and nothing changes, so it is tried again the next time the app opens.
    if (was && online(was.storage_path) && sheet.doc.storage_path === null) await this.dropPhoto(was.storage_path);
    // The path is this class's own to change: the screen may be holding the one from before the photo went up.
    const doc = was && sheet.doc.storage_path !== null ? { ...sheet.doc, storage_path: was.storage_path } : sheet.doc;
    if (sheet.photo || sheet.draft) await this.local.put({ ...sheet, doc });
    else await this.local.remove(doc.id);
    const all = this.docs() as unknown as Row[];
    const next = was ? all.map((d) => (d.id === doc.id ? (doc as unknown as Row) : d)) : [...all, doc as unknown as Row];
    await this.store.write(diffRows({ source_docs: all }, { source_docs: next }));
    void this.move();
  }

  async remove(id: string): Promise<void> {
    const was = this.docs().find((d) => d.id === id);
    if (was && online(was.storage_path)) await this.dropPhoto(was.storage_path);
    await this.local.remove(id);
    if (was) await this.store.write({ ...noRowChanges(), remove: { source_docs: [id] } });
  }

  private async dropPhoto(path: string): Promise<void> {
    const { error } = await this.supabase.storage.from(PHOTO_BUCKET).remove([path]);
    if (error) throw new Error('Taking a photo out needs a signal. Try again in a moment.');
  }

  /** Photos up, then photos down. One round at a time, and quiet about having no signal: the next round does it. */
  private async move(): Promise<void> {
    if (this.busy) return void (this.again = true);
    this.busy = true;
    try {
      do {
        this.again = false;
        const kept = new Map((await this.local.all()).map((s) => [s.doc.id, s]));
        const up = this.docs().filter((d) => here(d.storage_path) && kept.get(d.id)?.photo);
        this.toSend = up.length;
        for (const d of up) {
          const path = `${this.store.ownerId}/${d.id}.jpg`;
          const { error } = await this.supabase.storage.from(PHOTO_BUCKET).upload(path, kept.get(d.id)!.photo!, { contentType: 'image/jpeg', upsert: true });
          if (error) return;
          await this.store.write({ ...noRowChanges(), update: { source_docs: [{ id: d.id, patch: { storage_path: path } }] } });
          this.toSend--;
        }
        for (const d of this.docs()) {
          if (!online(d.storage_path) || kept.get(d.id)?.photo) continue;
          const { data } = await this.supabase.storage.from(PHOTO_BUCKET).download(d.storage_path);
          if (!data) continue;
          const had = kept.get(d.id);
          await this.local.put({ doc: d, photo: data, taken: had?.taken ?? d.sheet_date ?? toISODate(new Date(d.created_at)), ...(had?.draft ? { draft: had.draft } : {}) });
          sheetsChanged();
        }
        // A photo whose 90 days ended on another device goes from this one too.
        for (const [id, s] of kept) {
          const d = this.docs().find((x) => x.id === id);
          if (d && d.storage_path === null && s.photo) await this.local.remove(id);
        }
      } while (this.again);
    } catch {
      // No signal, or the app is closing.
    } finally {
      this.busy = false;
    }
  }
}
