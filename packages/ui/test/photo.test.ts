import { describe, expect, it } from 'vitest';
import { PHOTO_BYTES, shrinkTo } from '../src/sheet/image';
import { memoryStore, deleteOldPhotos, type Sheet } from '../src/sheet/store';

describe('shrinking a sheet photo', () => {
  const tried: [number, number][] = [];
  const encode = (bytes: (max: number, q: number) => number) => async (max: number, q: number) => (tried.push([max, q]), { size: bytes(max, q), max, q });

  it('keeps full size when the first try fits', async () => {
    expect(await shrinkTo(encode(() => 200_000))).toMatchObject({ max: 2400, q: 0.8 });
  });
  it('lowers quality before size, and stops at the first that fits', async () => {
    const got = await shrinkTo(encode((max, q) => max * max * q * 0.12));
    expect(got.size).toBeLessThanOrEqual(PHOTO_BYTES);
    expect(got).toMatchObject({ max: 2000, q: 0.56 });
  });
  it('gives the smallest it can when nothing fits', async () => {
    expect(await shrinkTo(encode(() => 9_000_000))).toMatchObject({ max: 1400, q: 0.56 });
  });
});

describe('90 days after confirming', () => {
  const sheet = (id: string, delete_after: string | null): Sheet => ({
    photo: new Blob(['x']),
    taken: '2026-12-21',
    doc: { id, owner_id: 'me', created_at: '', updated_at: '', sheet_date: '2026-12-22', storage_path: `device/${id}`, status: delete_after ? 'confirmed' : 'read', reader: 'claude', reading: '{}', confirmed_at: null, delete_after, hidden_at: null },
  });

  it('deletes the photo and what was read, keeps the rest, and leaves unread sheets alone', async () => {
    const store = memoryStore();
    await store.put(sheet('old', '2027-03-21'));
    await store.put(sheet('new', '2027-06-01'));
    await store.put(sheet('waiting', null));
    expect(await deleteOldPhotos(store, '2027-03-22')).toBe(1);
    const left = Object.fromEntries((await store.all()).map((s) => [s.doc.id, s]));
    expect(left.old).toMatchObject({ photo: null, doc: { storage_path: null, reading: null, sheet_date: '2026-12-22' } });
    expect(left.new!.photo).not.toBeNull();
    expect(left.waiting!.photo).not.toBeNull();
  });
});
