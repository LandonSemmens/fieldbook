import { describe, expect, it } from 'vitest';
import { isOurReminderId, OUR_ID_RANGE, type ReminderDevice, reminderId, reminderPlan, syncReminders } from '../src/reminders';

const NOW = new Date(2027, 0, 11, 18, 0); // Monday 6:00 pm
const lead = (name: string, extra = {}) => ({ name, do_not_call: 0, do_not_contact: 0, ...extra });
const leads = new Map([
  ['a', lead('Chloe Barnes')],
  ['b', lead('Omar Vance')],
  ['c', lead('Tina Park', { do_not_call: 1 })],
]);
const virt = (id: string, lead_id: string, day: string, exact: string | null, extra = {}) => ({
  id,
  lead_id,
  kind: 'virtual' as const,
  status: 'booked' as const,
  day,
  exact_time: exact,
  slot: exact ? `${exact.slice(0, 2)}:00` : '12:00',
  length_min: 40,
  ...extra,
});

/** A stand-in for the phone's reminder list. */
function fakeDevice(startWith: number[] = []) {
  const waiting = new Map<number, { at: Date; title: string; body: string }>(startWith.map((id) => [id, { at: NOW, title: 'x', body: 'x' }]));
  const device: ReminderDevice = {
    pending: async () => [...waiting.keys()],
    schedule: async (items) => items.forEach((i) => waiting.set(i.id, i)),
    cancel: async (ids) => ids.forEach((id) => waiting.delete(id)),
  };
  return { device, waiting };
}

describe('which reminders should exist', () => {
  it('10 minutes before, and at the time, soonest first', () => {
    const plan = reminderPlan([virt('v1', 'a', '2027-01-11', '19:00')], leads, NOW);
    expect(plan.map((p) => [p.at.getHours() * 60 + p.at.getMinutes(), p.when])).toEqual([
      [18 * 60 + 50, 'before'],
      [19 * 60, 'now'],
    ]);
    expect(plan[0]!.title).toBe('Virtual in 10 minutes');
    expect(plan[0]!.body).toBe('Chloe Barnes at 7 pm');
    expect(plan[1]!.body).toBe('Call Chloe now');
  });
  it('skips ones already started, closed ones, visits, and people marked Do not call', () => {
    const plan = reminderPlan(
      [
        virt('past', 'a', '2027-01-11', '17:00'),
        virt('done', 'b', '2027-01-12', '10:00', { status: 'done' }),
        virt('dnc', 'c', '2027-01-12', '17:00'),
        { ...virt('visit', 'a', '2027-01-12', '17:00'), kind: 'visit' as const },
        virt('ok', 'b', '2027-01-12', '17:00'),
      ],
      leads,
      NOW,
    );
    expect(new Set(plan.map((p) => p.appointmentId))).toEqual(new Set(['ok']));
  });
  it('only the nearest ones when there are too many', () => {
    const many = Array.from({ length: 30 }, (_, i) => virt(`v${i}`, 'a', '2027-01-12', `${String(12 + (i % 8)).padStart(2, '0')}:00`));
    expect(reminderPlan(many, leads, NOW, 10)).toHaveLength(10);
    expect(reminderPlan(many, leads, NOW)).toHaveLength(40);
    expect(reminderPlan(many, leads, NOW, 0)).toEqual([]);
  });
  it('ids are whole numbers in our own range, the same each time, and different for different times', () => {
    const [a] = reminderPlan([virt('v1', 'a', '2027-01-12', '17:00')], leads, NOW);
    const [b] = reminderPlan([virt('v1', 'a', '2027-01-12', '17:30')], leads, NOW);
    expect(Number.isInteger(a!.id)).toBe(true);
    expect(a!.id).toBeGreaterThanOrEqual(OUR_ID_RANGE.min);
    expect(a!.id).toBeLessThanOrEqual(OUR_ID_RANGE.max);
    expect(a!.id).toBe(reminderPlan([virt('v1', 'a', '2027-01-12', '17:00')], leads, NOW)[0]!.id);
    expect(a!.id).not.toBe(b!.id);
    expect(reminderId('x')).toBe(reminderId('x'));
  });
});

describe('making the phone match', () => {
  it('schedules what is missing and keeps what is there', async () => {
    const plan = reminderPlan([virt('v1', 'a', '2027-01-12', '17:00')], leads, NOW);
    const d = fakeDevice([plan[0]!.id]);
    expect(await syncReminders(d.device, plan)).toEqual({ scheduled: 1, cancelled: 0, kept: 1 });
    expect(d.waiting.size).toBe(2);
    // Running it again changes nothing.
    expect(await syncReminders(d.device, plan)).toEqual({ scheduled: 0, cancelled: 0, kept: 2 });
  });
  it('moving a virtual cancels the old reminders and schedules the new ones', async () => {
    const before = reminderPlan([virt('v1', 'a', '2027-01-12', '17:00')], leads, NOW);
    const d = fakeDevice();
    await syncReminders(d.device, before);
    const after = reminderPlan([virt('v1', 'a', '2027-01-13', '10:00')], leads, NOW);
    expect(await syncReminders(d.device, after)).toMatchObject({ scheduled: 2, cancelled: 2 });
    expect([...d.waiting.keys()].sort()).toEqual(after.map((p) => p.id).sort());
  });
  it('cancelling the virtual clears them, and never touches reminders that are not ours', async () => {
    const plan = reminderPlan([virt('v1', 'a', '2027-01-12', '17:00')], leads, NOW);
    const d = fakeDevice([42, 1_500_000_000]);
    await syncReminders(d.device, plan);
    await syncReminders(d.device, []);
    expect([...d.waiting.keys()].sort((x, y) => x - y)).toEqual([42, 1_500_000_000]);
    expect(isOurReminderId(42)).toBe(false);
  });
});
