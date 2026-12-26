import { isOurReminderId } from '@fieldbook/core/reminders';
import { expect, it } from 'vitest';
import { EXPIRY_IDS, expiryReminders, soon } from '../../../apps/ios/src/expiry';

const until = new Date(2026, 11, 31, 14, 30).getTime();
it('reminds him the evening before and three hours ahead, never in the past', () => {
  const at = (now: Date) => expiryReminders(until, now).map((n) => n.at);
  expect(at(new Date(2026, 11, 25, 9))).toEqual([new Date(2026, 11, 30, 18), new Date(2026, 11, 31, 11, 30)]);
  expect(at(new Date(2026, 11, 30, 20))).toEqual([new Date(2026, 11, 31, 11, 30)]);
  expect(at(new Date(2026, 11, 31, 13))).toEqual([]);
  expect(at(new Date(2027, 0, 2))).toEqual([]);
  expect(expiryReminders(undefined, new Date())).toEqual([]);
  expect(expiryReminders(until, new Date(2026, 11, 25))[0]!.body).toMatch(/Dec 31 at 2:30 pm/);
});
it('leaves the call reminders alone', () => expect(EXPIRY_IDS.some(isOurReminderId)).toBe(false));
it('says so in the app only when it is close', () => {
  expect([soon(until, new Date(2026, 11, 25)), soon(until, new Date(2026, 11, 30, 12)), soon(until, new Date(2027, 0, 1)), soon(undefined, new Date())]).toEqual([false, true, false, false]);
});
