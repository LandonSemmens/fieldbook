import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { backupDue, backupName, backupsToDrop, backupText, planRestore, readBackup, restore } from '../src/backup';
import { bestTimes } from '../src/best-times';
import { confirmList } from '../src/confirm';
import { addDays } from '../src/dates';
import { demoData, demoTeam } from '../src/demo-team';
import { cell, peopleCsv } from '../src/export';
import { newLock, pinProblem, shouldLock, tryPin, waitAfter } from '../src/lock';
import { isFloridaNumber, recordingWarning } from '../src/recording';
import type { Appointment, Lead, Visit } from '../src/schema';
import { buildSeed } from '../src/seed';
import { DEFAULT_SETTINGS, settingsOf } from '../src/settings';
import { needsPack, packFrom, packRows, readPack, withoutName } from '../src/starter';
import { inviteMessage } from '../src/team';
import { fillLine } from '../src/scripts';

const TODAY = '2026-12-22';
const NOW = new Date('2026-12-22T19:00:00Z');
let n = 0;
const ctx = { ownerId: 'owner', now: NOW, newId: () => `new-${++n}` };

describe('nobody’s name is written into the app', () => {
  it('not in any code, test or made-up data', () => {
    const root = join(import.meta.dirname, '../../..');
    const word = new RegExp(['lan', 'don'].join(''), 'i');
    const hits: string[] = [];
    const look = (dir: string) => {
      for (const f of readdirSync(join(root, dir), { withFileTypes: true })) {
        const path = `${dir}/${f.name}`;
        if (['node_modules', 'dist', 'build'].includes(f.name)) continue;
        if (f.isDirectory()) look(path);
        else if (/\.(ts|tsx|cjs|mjs|sql|swift|css|html|json|toml)$/.test(f.name) && word.test(readFileSync(join(root, path), 'utf8'))) hits.push(path);
      }
    };
    for (const dir of ['packages', 'apps', 'backend']) look(dir);
    expect(hits).toEqual([]);
  });
  it('a script says the agent’s own first name', () => {
    expect(fillLine('Hi, this is {me}.', { me: 'Nia Brooks' })).toBe('Hi, this is Nia.');
    expect(fillLine('Hi, this is {me}.', {})).toBe('Hi, this is your agent.');
  });
});

describe('the starter pack', () => {
  const seed = buildSeed(TODAY);
  it('swaps the admin’s name for {me}, whole words only', () => {
    expect(withoutName('Hi, this is Mark Ellis. Mark here, with the marker for {Mark}.', 'Mark Ellis')).toBe('Hi, this is {me}. {me} here, with the marker for {Mark}.');
  });
  it('becomes a new agent’s own rows, and leaves their other settings alone', () => {
    const raw = JSON.parse(JSON.stringify(packFrom(seed, 'Morgan Ellis'))) as Record<string, unknown>;
    const pack = readPack({ ...raw, schedule: { ...DEFAULT_SETTINGS.schedule, seats: 2 } })!;
    const theirs = demoData('new', TODAY);
    expect(needsPack(theirs)).toBe(true);
    const mine = { settings: [{ id: 's', owner_id: 'owner', created_at: '', updated_at: '', body: '{"look":{"textSize":"large"}}' }] };
    const rows = packRows(pack, mine, ctx);
    expect(rows.scripts).toHaveLength(seed.scripts.length);
    expect(new Set([...rows.scripts, ...rows.script_steps].map((r) => r.owner_id))).toEqual(new Set(['owner']));
    expect(rows.script_steps.every((s) => rows.scripts.some((x) => x.id === s.script_id))).toBe(true);
    const s = settingsOf(rows.settings);
    expect([s.schedule.seats, s.look.textSize]).toEqual([2, 'large']);
  });
  it('can only hold wording and settings, never a client', () => {
    const text = JSON.stringify(packFrom(seed, 'Morgan Ellis'));
    for (const l of seed.leads) expect(text).not.toContain(l.name);
    expect(readPack({ scripts: 'x', messages: [{ outcome: 'nope', body: 'x' }], leads: [{ name: 'Dana' }] })).toEqual({ scripts: [], messages: [], schedule: DEFAULT_SETTINGS.schedule, words: DEFAULT_SETTINGS.messages });
  });
});

const lead = (id: string, more: Partial<Lead> = {}): Lead => ({ ...buildSeed(TODAY).leads[0]!, id, name: `Pat ${id}`, phone: '251-555-0110', address: '9 Elm St', do_not_call: 0, do_not_contact: 0, archived_at: null, ...more });
const appt = (id: string, lead_id: string, more: Partial<Appointment> = {}): Appointment => ({ ...buildSeed(TODAY).appointments[0]!, id, lead_id, day: '2026-12-23', slot: '17:00', seat: 1, exact_time: '17:30', kind: 'visit', status: 'booked', address: null, ...more });

describe('texts for tomorrow', () => {
  it('one per person, in time order, with their own words, and none for do not call or do not contact', () => {
    const leads = [lead('a'), lead('b', { do_not_call: 1 }), lead('c', { do_not_contact: 1 }), lead('d', { phone: null }), lead('e')];
    const appts = [appt('1', 'a'), appt('2', 'b'), appt('3', 'c'), appt('4', 'd'), appt('5', 'e', { exact_time: '15:00' }), appt('6', 'a', { exact_time: '20:00' }), appt('7', 'a', { day: '2026-12-24' }), appt('8', 'e', { status: 'cancelled', exact_time: '12:00' })];
    const list = confirmList(appts, leads, { on: true, body: 'Hi {first}, {me} here. {day} {time} at {address}?' }, 'Nia Brooks', TODAY);
    expect(list.day).toBe('2026-12-23');
    expect(list.ready.map((r) => r.appointmentId)).toEqual(['5', '1']);
    expect(list.ready[1]!.text).toBe('Hi Pat, Nia here. Wed, Dec 23 5:30 pm at 9 Elm St?');
    expect(list.ready[1]!.link).toBe(`sms:2515550110?&body=${encodeURIComponent(list.ready[1]!.text)}`);
    expect(list.skipped.map((s) => s.why)).toEqual(['Do not call', 'Do not contact', 'No phone number']);
  });
});

describe('best times', () => {
  const many = (count: number, day: string, time: string, outcome: Visit['outcome'], from: number) =>
    Array.from({ length: count }, (_, i) => {
      const id = `v${from + i}`;
      return { a: appt(id, 'a', { day, slot: time, exact_time: time, status: outcome === 'no_show' ? 'no_show' : 'done' }), v: { ...buildSeed(TODAY).visits[0]!, id: `w${id}`, appointment_id: id, outcome } as Visit };
    });
  it('says plainly when there are too few', () => {
    expect(bestTimes([], [], [], TODAY).say).toMatch(/^Nothing to go on yet/);
    const few = many(3, '2026-12-15', '17:00', 'closed', 0);
    const b = bestTimes(few.map((x) => x.a), few.map((x) => x.v), [], TODAY);
    expect(b.say).toMatch(/Only 3 visits so far/);
    expect(b.days[0]).toMatchObject({ label: 'Tuesday', visits: 3, sold: 3, soldPct: null });
  });
  it('compares only days and times with enough behind them', () => {
    const rows = [...many(9, '2026-12-15', '17:00', 'closed', 0), ...many(3, '2026-12-15', '17:00', 'no_show', 20), ...many(10, '2026-12-17', '15:00', 'no_show', 40), ...many(1, '2026-12-18', '12:00', 'closed', 60)];
    const b = bestTimes(rows.map((x) => x.a), rows.map((x) => x.v), [], TODAY);
    expect(b.days.map((d) => [d.label, d.soldPct, d.noShowPct])).toEqual([['Tuesday', 75, 25], ['Thursday', 0, 100], ['Friday', null, null]]);
    expect(b.say).toContain('Tuesday has the most sales for its visits so far: 9 of 12');
    expect(b.say).toContain('Thursday has the most no-shows: 10 of 10');
  });
});

describe('backups', () => {
  const data = buildSeed(TODAY);
  it('one a night: 14 nights and 8 weeks kept, other files left alone', () => {
    expect(backupDue([], NOW)).toBe(true);
    expect(backupDue([backupName('2026-12-22')], NOW)).toBe(false);
    expect(backupDue([backupName('2026-12-21')], new Date(2026, 11, 22, 1, 30))).toBe(false);
    const names = Array.from({ length: 120 }, (_, i) => backupName(addDays(TODAY, -i)));
    const gone = backupsToDrop([...names, 'taxes.json']);
    expect(names.length - gone.length).toBe(22);
    expect(gone).not.toContain('taxes.json');
    expect(gone).not.toContain(names[13]);
  });
  it('shows what it would bring back, adds only that, and never removes', () => {
    const file = readBackup(backupText(data, NOW), data.ownerId);
    const [gone, edited] = [data.leads[0]!, data.leads[1]!];
    const extra = { ...edited, id: 'added-since', name: 'Added since' };
    const now = { ...data, leads: [...data.leads.slice(1).map((l) => (l.id === edited.id ? { ...l, notes: 'Newer' } : l)), extra] };
    const plan = planRestore(file, now);
    expect([plan.peopleBack, plan.peopleChanged, plan.counts]).toEqual([[gone.name], [edited.name], { missing: 1, changed: 1 }]);
    const back = restore(now, plan, 'missing', NOW);
    expect(back.leads.find((l) => l.id === edited.id)!.notes).toBe('Newer');
    expect(back.leads.map((l) => l.id)).toEqual(expect.arrayContaining([gone.id, 'added-since']));
    expect(restore(now, plan, 'older', NOW).leads.find((l) => l.id === edited.id)!.notes).toBe(edited.notes);
    expect(back.visits).toBe(now.visits);
  });
  it('has the call write-ups, brings a lost one back once, and still reads a copy from before they were in it', () => {
    expect(data.call_reviews.length).toBeGreaterThan(1);
    const file = readBackup(backupText(data, NOW), data.ownerId);
    const [one, two] = data.call_reviews;
    // The first is gone. The second was written up again by the PC under a new row.
    const now = { ...data, call_reviews: [{ ...two!, id: 'written-again' }, ...data.call_reviews.slice(2)] };
    expect(planRestore(file, now).missing.call_reviews.map((r) => r.id)).toEqual([one!.id]);
    const old = JSON.parse(backupText(data, NOW));
    delete old.tables.call_reviews;
    expect(planRestore(readBackup(JSON.stringify(old), data.ownerId), data).counts).toEqual({ missing: 0, changed: 0 });
  });
  it('refuses another agent’s backup, and anything that isn’t one', () => {
    expect(() => readBackup(backupText(data, NOW), 'someone-else')).toThrow(/different agent/);
    const mixed = JSON.parse(backupText(data, NOW));
    mixed.tables.leads[0].owner_id = 'someone-else';
    expect(() => readBackup(JSON.stringify(mixed), data.ownerId)).toThrow(/different agent/);
    for (const t of ['nope', '{}', '{"app":"fieldbook","tables":{"leads":[1]},"made_at":"x","version":1}']) expect(() => readBackup(t, 'x')).toThrow(/backup/);
  });
});

describe('the spreadsheet', () => {
  it('has a line per person, and a note that looks like a formula stays a note', () => {
    expect(cell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(cell('a, b')).toBe('"a, b"');
    const seed = buildSeed(TODAY);
    const csv = peopleCsv(seed.leads, seed.appointments, seed.sales);
    expect(csv.startsWith('\uFEFFName,Phone')).toBe(true);
    expect(csv.trim().split('\r\n')).toHaveLength(seed.leads.length + 1);
  });
});

describe('the PIN', () => {
  it('opens with the right one, waits longer after five wrong ones, and isn’t stored', async () => {
    let lock = await newLock('2580', { after: 5 }, 1000);
    expect(JSON.stringify(lock)).not.toContain('2580');
    expect((await tryPin(lock, '2580', 0)).ok).toBe(true);
    for (let i = 0; i < 5; i++) lock = (await tryPin(lock, '1111', 0)).lock;
    expect(lock.waitUntil).toBe(30_000);
    expect((await tryPin(lock, '2580', 10_000)).ok).toBe(false);
    const open = await tryPin(lock, '2580', 30_000);
    expect([open.ok, open.lock.wrong]).toEqual([true, 0]);
    expect([waitAfter(4), waitAfter(6), waitAfter(40)]).toEqual([0, 60_000, 3_600_000]);
  });
  it('turns down the easy ones', () => {
    for (const p of ['123', '1111', '3456', '9876', '12a4', '123456789']) expect(pinProblem(p)).toBeTruthy();
    expect(pinProblem('2580')).toBeNull();
  });
  it('locks after being away', async () => {
    const lock = await newLock('2580', { after: 5 }, 1000);
    expect([shouldLock(lock, 0, 299_999), shouldLock(lock, 0, 300_000), shouldLock({ ...lock, after: 0 }, 5, 5), shouldLock(null, 0, 1e12)]).toEqual([false, true, true, false]);
  });
});

describe('recording', () => {
  it('starts off, and warns for a Florida number or address once it is on', () => {
    expect(DEFAULT_SETTINGS.recording.on).toBe(false);
    expect(isFloridaNumber('(850) 555-0123')).toBe(true);
    expect(isFloridaNumber('251-555-0123')).toBe(false);
    expect(recordingWarning(false, { phone: '850-555-0123' })).toBeNull();
    expect(recordingWarning(true, { phone: '850-555-0123' })!.body).toMatch(/must agree before/);
    expect(recordingWarning(true, { phone: '251-555-0123', address: '12 Palm Way, Pensacola, FL 32501' })).not.toBeNull();
    expect(recordingWarning(true, { phone: '251-555-0123', address: '12 Florida St' })).toBeNull();
  });
});

describe('the made-up team', () => {
  it('shows each agent only their own people', () => {
    const boss = new Set(demoData('admin', TODAY).leads.map((l) => l.name));
    const other = demoData('agent', TODAY);
    expect(other.leads.filter((l) => boss.has(l.name))).toEqual([]);
    expect(other.doors.filter((d) => d.name && boss.has(d.name))).toEqual([]);
    expect(demoData('new', TODAY).leads).toEqual([]);
  });
  it('keeps the same rules as the server', async () => {
    await expect(demoTeam('agent', TODAY).admin.team()).rejects.toThrow(/Only the admin/);
    const t = demoTeam('admin', TODAY);
    const casey = (await t.admin.team()).agents.find((a) => a.status === 'removed')!;
    expect(await t.admin.handOff(casey.id, 'agent-3')).toEqual({ people: 41 });
    expect((await t.admin.team()).handOffs[0]).toMatchObject({ from: 'Casey Lund', people: 41, undoneAt: null });
  });
  it('writes the invite, and says there is no password', () => {
    expect(inviteMessage('Tess Lowe', 'tess@example.com', 'https://example.pages.dev')).toMatch(/Hi Tess[\s\S]*pages\.dev[\s\S]*tess@example\.com[\s\S]*no password/);
  });
});
