/** "Undo anyway", and a checked day sheet being one undoable AI change. */
import { beforeEach, describe, expect, it } from 'vitest';
import { aiChangeRow, previewUndo, redoAiChange, toOps, type TouchTable, undoAiChange } from '../src/ai-changes';
import { applyChanges, emptyTables, filledRow, type Tables } from '../src/apply';
import { type ChangeSet, type Ctx, emptyChanges } from '../src/booking';
import type { AiChange, Lead, NewAiChange, SourceDoc } from '../src/schema';
import { tidyRow } from '../src/sheet/clean';
import { confirmSheet, type ReviewRow } from '../src/sheet/review';
import { readRow } from './sheet/helpers';

let n = 0;
let at = new Date('2027-01-12T18:00:00.000Z');
const ctx = (): Ctx => ({ ownerId: 'me', now: at, newId: () => `id-${++n}` });
const THU = '2027-01-14';

const lead = (over: Partial<Lead> & Pick<Lead, 'id' | 'name'>) => filledRow('leads', { owner_id: 'me', created_at: at.toISOString(), updated_at: at.toISOString(), phone: '251-555-0110', address: '2207 Hollow Bend Rd', ...over }) as unknown as Lead;
let db: Tables;
beforeEach(() => {
  n = 0;
  at = new Date('2027-01-12T18:00:00.000Z');
  db = { ...emptyTables(), leads: [lead({ id: 'dana', name: 'Dana Whitfield', notes: 'After 5' })] };
});

const change = (id: string): AiChange => db.ai_changes.find((c) => c.id === id)!;
const run = (r: { changes: ChangeSet }) => (db = applyChanges(db, r.changes));
const undo = (id: string, force = false) => {
  const r = undoAiChange(change(id), db, ctx(), { force });
  run(r);
  return r;
};
const redo = (id: string) => {
  const r = redoAiChange(change(id), db, ctx());
  run(r);
  return r;
};
const patch = (id: string, p: Partial<Lead>) => {
  const c = emptyChanges();
  c.update.leads.push({ id, patch: { ...p, updated_at: at.toISOString() } });
  return c;
};
const byAi = (changes: ChangeSet): string => {
  const ops = toOps(changes, (t: TouchTable, id: string) => (db[t] as readonly { id: string }[]).find((r) => r.id === id));
  const row = aiChangeRow({ tool: 'test', summary: 'Changed something' }, 'claude', ops, ctx());
  changes.insert.ai_changes.push(row as NewAiChange);
  run({ changes });
  return row.id!;
};
const dana = () => db.leads.find((l) => l.id === 'dana')!;

describe('Undo anyway', () => {
  it('plain Undo keeps his later edit; Undo anyway shows it first, then puts the old value back over it', () => {
    const id = byAi(patch('dana', { notes: 'After 6 now' }));
    run({ changes: patch('dana', { notes: 'Mine, after 7' }) });
    expect(previewUndo(change(id), db, ctx())).toEqual([{ who: 'Dana Whitfield', label: 'the notes', now: 'Mine, after 7', back: 'After 5' }]);
    expect(dana().notes).toBe('Mine, after 7'); // looking changed nothing
    const r = undo(id, true);
    expect(r).toMatchObject({ done: true, kept: [] });
    expect(r.overrides).toHaveLength(1);
    expect(dana().notes).toBe('After 5');
  });

  it('there is nothing to lose when he did not change it since', () => {
    const id = byAi(patch('dana', { notes: 'After 6 now' }));
    expect(previewUndo(change(id), db, ctx())).toEqual([]);
  });

  it('a second Undo anyway does nothing, and Redo brings the AI value back', () => {
    const id = byAi(patch('dana', { notes: 'After 6 now' }));
    run({ changes: patch('dana', { notes: 'Mine' }) });
    undo(id, true);
    run({ changes: patch('dana', { notes: 'Typed after' }) });
    const again = undo(id, true);
    expect(again.changes.update.leads).toHaveLength(0);
    expect(dana().notes).toBe('Typed after');
    // Redo does not trample the later edit either: it says so and keeps it.
    expect(redo(id)).toMatchObject({ done: false });
    expect(dana().notes).toBe('Typed after');
  });

  it('Redo after Undo anyway puts the AI value back when nothing changed in between', () => {
    const id = byAi(patch('dana', { notes: 'After 6 now' }));
    run({ changes: patch('dana', { notes: 'Mine' }) });
    undo(id, true);
    expect(redo(id)).toMatchObject({ done: true, kept: [] });
    expect(dana().notes).toBe('After 6 now');
  });

  it('finishes an Undo that left something alone, without touching what was already put back', () => {
    const c = emptyChanges();
    c.update.leads.push({ id: 'dana', patch: { notes: 'After 6 now', phone: '251-555-0199' } });
    const id = byAi(c);
    run({ changes: patch('dana', { notes: 'Mine' }) });
    const first = undo(id);
    expect(first.kept).toHaveLength(1);
    expect(dana()).toMatchObject({ phone: '251-555-0110', notes: 'Mine' });
    expect(previewUndo(change(id), db, ctx()).map((o) => o.label)).toEqual(['the notes']);
    const second = undo(id, true);
    expect(second).toMatchObject({ done: true, kept: [] });
    expect(dana()).toMatchObject({ phone: '251-555-0110', notes: 'After 5' });
    expect(redo(id)).toMatchObject({ done: true });
    expect(dana()).toMatchObject({ phone: '251-555-0199', notes: 'After 6 now' });
  });

  it('a person he called since can still go: they are hidden, and it says what he loses', () => {
    const c = emptyChanges();
    c.insert.leads.push({ id: 'new', owner_id: 'me', created_at: '', updated_at: '', name: 'Tara Quill', phone: '251-555-0148', source: 'assistant', lead_type: 'referral' } as never);
    const id = byAi(c);
    run({ changes: patch('new', { phone: '251-555-0177' }) });
    expect(undo(id).done).toBe(false);
    expect(previewUndo(change(id), db, ctx())[0]).toMatchObject({ who: 'Tara Quill', label: 'their details' });
    expect(undo(id, true).done).toBe(true);
    expect(db.leads.find((l) => l.id === 'new')!.archived_at).not.toBeNull();
    expect(redo(id).done).toBe(true);
    expect(db.leads.find((l) => l.id === 'new')!.archived_at).toBeNull();
  });

  it('a day sheet he already confirmed can be taken off the list anyway', () => {
    const c = emptyChanges();
    c.insert.source_docs.push({ id: 's1', owner_id: 'me', created_at: '', updated_at: '', status: 'read', reader: 'claude', reading: '{}' } as never);
    const id = byAi(c);
    const done = emptyChanges();
    done.update.source_docs.push({ id: 's1', patch: { status: 'confirmed' } });
    run({ changes: done });
    expect(undo(id).done).toBe(false);
    expect(previewUndo(change(id), db, ctx())).toEqual([{ who: 'Your day sheet', label: 'the sheet', now: 'checked and saved', back: 'taken off the list (the people it added stay)' }]);
    expect(undo(id, true).done).toBe(true);
    expect(db.source_docs[0]!.hidden_at).not.toBeNull();
  });

  it('never puts a booking on a seat somebody has now, even with Undo anyway', () => {
    const c = emptyChanges();
    c.insert.appointments.push(
      { id: 'a1', owner_id: 'me', created_at: '', updated_at: '', lead_id: 'dana', kind: 'visit', day: THU, slot: '17:00', seat: 1, status: 'booked', length_min: 30 } as never,
    );
    const id = byAi(c);
    undo(id);
    const other = emptyChanges();
    other.insert.appointments.push({ id: 'a2', owner_id: 'me', created_at: '', updated_at: '', lead_id: 'dana', kind: 'visit', day: THU, slot: '17:00', seat: 1, status: 'booked', length_min: 30 } as never);
    run({ changes: other });
    expect(redo(id)).toMatchObject({ done: false });
    expect(db.appointments.find((a) => a.id === 'a1')!.status).toBe('cancelled');
  });
});

describe('a day sheet an AI read', () => {
  const sheet: SourceDoc = filledRow('source_docs', { id: 'doc', owner_id: 'me', created_at: '', updated_at: '', status: 'read', reader: 'claude', reading: '{"x":1}' }) as unknown as SourceDoc;
  const rows = (): ReviewRow[] =>
    [
      readRow('5pm-6pm', { name: 'Jamal Price', address: '4415 Oakleigh Dr', phone: '251-555-0119', sponsor: 'Pos' }),
      readRow('12pm-3pm', { name: 'CB Monday Gary Nolan', phone: '251-555-0142', notes: 'virtual' }),
    ].map((r, i) => ({ ...tidyRow(r, THU), id: `r${i + 1}` }));

  const confirm = (reader: 'claude' | 'gemini' | 'chatgpt' | 'manual' = 'claude') => {
    db = { ...db, source_docs: [sheet] };
    const result = confirmSheet({ docId: 'doc', reader, day: THU, rows: rows(), doc: sheet }, { leads: db.leads, appointments: db.appointments, callbacks: db.callbacks, routeDays: db.route_days, routeStops: db.route_stops }, ctx());
    run(result);
    return result;
  };
  const count = <K extends keyof Tables>(t: K, f: (r: Tables[K][number]) => boolean) => (db[t] as Tables[K]).filter(f as never).length;

  it('shows up in AI changes, named for the app that read it, with what it added', () => {
    confirm('gemini');
    const entry = db.ai_changes[0]!;
    expect(entry).toMatchObject({ assistant: 'gemini', tool: 'day_sheet', kind: 'change' });
    expect(entry.summary).toMatch(/day sheet that Gemini read/);
    expect(entry.after_text).toBe('2 new people, 2 bookings, 1 callback');
  });

  it('a sheet he typed himself is not an AI change', () => {
    confirm('manual');
    expect(db.ai_changes).toHaveLength(0);
  });

  it('Undo takes off everyone, every booking and callback at once, and the sheet goes back to waiting', () => {
    confirm();
    const id = db.ai_changes[0]!.id;
    const added = db.leads.filter((l) => l.source === 'sheet').length;
    expect(added).toBe(2);
    const r = undo(id);
    expect(r).toMatchObject({ done: true, kept: [] });
    expect(count('leads', (l) => l.source === 'sheet' && !l.archived_at)).toBe(0);
    expect(count('appointments', (a) => a.status === 'booked')).toBe(0);
    expect(count('callbacks', (c) => c.status === 'open')).toBe(0);
    expect(count('route_stops', (s) => s.status !== 'skipped')).toBe(0);
    expect(db.source_docs[0]).toMatchObject({ status: 'read', confirmed_at: null, sheet_date: null });
    expect(db.leads.find((l) => l.id === 'dana')).toBeTruthy();
  });

  it('a second Undo does nothing; Redo brings it all back', () => {
    confirm();
    const id = db.ai_changes[0]!.id;
    undo(id);
    expect(undo(id).changes.update.leads).toHaveLength(0);
    expect(redo(id)).toMatchObject({ done: true, kept: [] });
    expect(count('leads', (l) => l.source === 'sheet' && !l.archived_at)).toBe(2);
    expect(count('appointments', (a) => a.status === 'booked')).toBe(2);
    expect(db.source_docs[0]!.status).toBe('confirmed');
  });

  it('what he changed since stays with plain Undo, and Undo anyway shows it and then takes it off', () => {
    confirm();
    const id = db.ai_changes[0]!.id;
    const jamal = db.leads.find((l) => l.name === 'Jamal Price')!;
    run({ changes: patch(jamal.id, { notes: 'Prefers texts' }) });
    expect(undo(id).kept.join(' ')).toMatch(/Jamal Price/);
    expect(count('leads', (l) => l.source === 'sheet' && !l.archived_at)).toBe(1);
    expect(previewUndo(change(id), db, ctx()).map((o) => o.who)).toContain('Jamal Price');
    expect(undo(id, true).done).toBe(true);
    expect(count('leads', (l) => l.source === 'sheet' && !l.archived_at)).toBe(0);
  });
});
