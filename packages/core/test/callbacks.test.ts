import { describe, expect, it } from 'vitest';
import { type CallbackLike, callbackList, dueState, isCallbackDue } from '../src/callbacks';

// Monday 2027-01-11, 3:00 pm local.
const NOW = new Date(2027, 0, 11, 15, 0);

const cb = (id: string, due_date: string, due_time: string | null = null, status: CallbackLike['status'] = 'open'): CallbackLike => ({
  id,
  lead_id: `lead-${id}`,
  due_date,
  due_time,
  status,
});

describe('callbacks due', () => {
  it('today is due; earlier days are overdue; later is not due', () => {
    expect(dueState(cb('a', '2027-01-11', '16:00'), NOW)).toBe('today');
    expect(dueState(cb('b', '2027-01-11'), NOW)).toBe('today');
    expect(dueState(cb('c', '2027-01-08'), NOW)).toBe('overdue');
    expect(dueState(cb('d', '2027-01-12'), NOW)).toBeNull();
  });

  it('a callback whose time has passed today is late', () => {
    expect(dueState(cb('a', '2027-01-11', '14:30'), NOW)).toBe('late');
    expect(dueState(cb('b', '2027-01-11', '15:00'), NOW)).toBe('today');
  });

  it('closed callbacks are never due', () => {
    for (const status of ['booked', 'done', 'missed', 'cancelled'] as const) {
      expect(isCallbackDue(cb('x', '2027-01-08', null, status), NOW)).toBe(false);
      expect(isCallbackDue(cb('y', '2027-01-11', '16:00', status), NOW)).toBe(false);
    }
  });
});

describe('the Call Clinic list', () => {
  const list = callbackList(
    [
      cb('overdue-old', '2027-01-06'),
      cb('today-late', '2027-01-11', '18:30'),
      cb('wed', '2027-01-13'),
      cb('overdue-fri', '2027-01-08', '17:00'),
      cb('today-untimed', '2027-01-11'),
      cb('today-early', '2027-01-11', '16:00'),
      cb('sun', '2027-01-17', '10:00'),
      cb('next-mon', '2027-01-18'),
      cb('done-today', '2027-01-11', '17:00', 'done'),
      cb('fri', '2027-01-15', '19:00'),
    ],
    NOW,
  );

  it('shows today by time, untimed last, then overdue oldest first', () => {
    expect(list.due.map((d) => d.callback.id)).toEqual([
      'today-early',
      'today-late',
      'today-untimed',
      'overdue-old',
      'overdue-fri',
    ]);
    expect(list.due.find((d) => d.callback.id === 'overdue-fri')!.state).toBe('overdue');
  });

  it('then later this week, through Sunday', () => {
    expect(list.later.map((c) => c.id)).toEqual(['wed', 'fri', 'sun']);
  });

  it('leaves out closed callbacks and next week', () => {
    const all = [...list.due.map((d) => d.callback.id), ...list.later.map((c) => c.id)];
    expect(all).not.toContain('done-today');
    expect(all).not.toContain('next-mon');
  });

  it('on a Sunday, "later this week" is empty', () => {
    const sunday = new Date(2027, 0, 17, 9, 0);
    expect(callbackList([cb('mon', '2027-01-18')], sunday).later).toEqual([]);
  });
});
