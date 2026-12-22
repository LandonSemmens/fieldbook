/** Claude Code's side: the same tools on the app's own rows, then Undo and Redo on what they did. */
import { aiChangeLists, redoAiChange, undoAiChange } from '@fieldbook/core/ai-changes';
import { applyChanges, visible } from '@fieldbook/core/apply';
import type { ChangeSet } from '@fieldbook/core/booking';
import { toISODate } from '@fieldbook/core/dates';
import { buildSeed } from '@fieldbook/core/seed';
import { nextBookingDays } from '@fieldbook/core/slots';
import { beforeEach, describe, expect, it } from 'vitest';
import { type LocalSource, localStore } from '../src/store';
import { runTool } from '../src/tools';

const now = new Date('2027-01-12T15:12:00');
const today = toISODate(now);
const DAY = nextBookingDays(today, 2)[1]!;
let data = buildSeed(today) as ReturnType<typeof buildSeed>;
const apply = (c: ChangeSet) => void (data = applyChanges(data, c) as typeof data);
const source: LocalSource = { ownerId: data.ownerId, assistant: 'claude_code', now: () => now, data: () => data, commit: apply };
const run = async (tool: string, args: Record<string, unknown>) => {
  const r = await runTool(localStore(source), tool, args);
  return { error: Boolean(r.isError), text: r.content.map((c) => ('text' in c ? c.text : '')).join('\n') };
};
const ctx = { ownerId: data.ownerId, now, newId: () => crypto.randomUUID() };
const newest = () => data.ai_changes.at(-1)!;
const undo = () => {
  const r = undoAiChange(newest(), data, ctx);
  apply(r.changes);
  return r;
};
const redo = () => {
  const r = redoAiChange(newest(), data, ctx);
  apply(r.changes);
  return r;
};
const person = (name: string) => data.leads.find((l) => l.name === name)!;
/** What he sees, without the housekeeping. */
const seen = () => {
  const { ai_changes: _log, ...v } = visible(data);
  return JSON.stringify(v, (k, x) => (k === 'updated_at' ? undefined : x));
};

beforeEach(() => {
  data = buildSeed(today);
});

describe('undo puts back exactly what was there', () => {
  it.each([
    ['update_person', () => ({ person_id: person('Dana Whitfield').id, add_note: 'Gate code 4', phone: '251-555-0190', do_not_call: true })],
    ['set_callback', () => ({ person_id: person('Dana Whitfield').id, action: 'done' })],
    ['log_call', () => ({ person_id: person('Terrence Boyd').id, outcome: 'not_interested' })],
  ])('%s', async (tool, args) => {
    const before = seen();
    expect(await run(tool, args())).toMatchObject({ error: false });
    expect(seen()).not.toBe(before);
    const after = seen();
    expect(undo()).toMatchObject({ done: true, kept: [] });
    expect(seen()).toBe(before);
    expect(undo().changes.update.ai_changes).toEqual([]); // Twice is harmless.
    expect(redo()).toMatchObject({ done: true, kept: [] });
    expect(seen()).toBe(after);
  });

  it('a new person with a booking goes again, and comes back', async () => {
    const people = () => visible(data).leads.filter((l) => !l.archived_at).length;
    const n = people();
    expect((await run('book_appointment', { new_person: { name: 'Lee Example', phone: '251-555-0191' }, day: DAY, time: '15:00' })).error).toBe(false);
    expect(people()).toBe(n + 1);
    expect(undo()).toMatchObject({ done: true, kept: [] });
    expect(people()).toBe(n);
    expect(data.appointments.at(-1)).toMatchObject({ status: 'cancelled' });
    expect(redo().done).toBe(true);
    expect(data.appointments.at(-1)).toMatchObject({ status: 'booked' });
    expect(people()).toBe(n + 1);
  });

  it('several in the same second undo cleanly from the top of the list down', async () => {
    const before = seen();
    for (const add_note of ['One', 'Two', 'Three']) await run('update_person', { person_id: person('Dana Whitfield').id, add_note });
    const top = aiChangeLists(data.ai_changes).recent.slice(0, 3);
    expect(top.map((c) => c.after_text)).toEqual(['Three', 'Two', 'One']);
    for (const c of top) {
      const r = undoAiChange(data.ai_changes.find((x) => x.id === c.id)!, data, ctx);
      expect(r).toMatchObject({ done: true, kept: [] });
      apply(r.changes);
    }
    expect(seen()).toBe(before);
  });

  it('leaves what he changed since, field by field, and says so', async () => {
    const dana = person('Dana Whitfield');
    await run('update_person', { person_id: dana.id, add_note: 'Gate code 4', phone: '251-555-0190' });
    data = { ...data, leads: data.leads.map((l) => (l.id === dana.id ? { ...l, notes: 'My own note' } : l)) };
    const r = undo();
    expect(r.kept).toEqual(['Dana Whitfield: the notes changed again since, so that stays as it is now.']);
    expect(person('Dana Whitfield')).toMatchObject({ notes: 'My own note', phone: dana.phone });
  });

  it('a fact he undoes can’t be saved again', async () => {
    const who = person('Calvin Tran').id;
    const fact = { person_id: who, facts: [{ text: 'Coaches little league', kind: 'hobby' }] };
    await run('save_facts', fact);
    undo();
    expect((await run('save_facts', fact)).text).toContain('stays off');
  });
});

describe('the made-up entries in the app', () => {
  it('all undo and redo cleanly', () => {
    expect(data.ai_changes).toHaveLength(5);
    for (const c of data.ai_changes.filter((x) => x.kind === 'change')) {
      const before = seen();
      const u = undoAiChange(c, data, ctx);
      expect({ what: c.summary, done: u.done, kept: u.kept }).toEqual({ what: c.summary, done: true, kept: [] });
      apply(u.changes);
      expect(seen()).not.toBe(before);
      const r = redoAiChange(data.ai_changes.find((x) => x.id === c.id)!, data, ctx);
      expect({ what: c.summary, done: r.done, kept: r.kept }).toEqual({ what: c.summary, done: true, kept: [] });
      apply(r.changes);
      expect(seen()).toBe(before);
    }
  });
});
