import { describe, expect, it } from 'vitest';
import { openOn } from '../src/open-on';
import { DEFAULT_SETTINGS, resolveSettings } from '../src/settings';

const hours = { days: [1, 4], start: '12:00', end: '21:00' };
const visit = (exact_time: string | null, over = {}) => ({ day: '2026-12-24', status: 'booked' as const, kind: 'visit' as const, exact_time, slot: null, length_min: 45, ...over });
const at = (t: string, day = '2026-12-24') => new Date(`${day}T${t}:00`); // a Thursday

describe('where the app opens', () => {
  it('Calls in his calling hours', () => {
    expect(openOn(hours, [], at('14:00'), 'phone')).toBe('calls');
    expect(openOn(hours, [visit('20:00')], at('14:00'), 'phone')).toBe('calls');
  });
  it('Today when a visit is near, until it is over', () => {
    expect(openOn(hours, [visit('15:00')], at('14:00'), 'phone')).toBe('field');
    expect(openOn(hours, [visit('15:00')], at('15:40'), 'phone')).toBe('field');
    expect(openOn(hours, [visit('15:00')], at('16:30'), 'phone')).toBe('calls');
  });
  it('the PC stays on Calls in calling hours', () => {
    expect(openOn(hours, [visit('15:00')], at('14:00'), 'desktop')).toBe('calls');
    expect(openOn({ ...hours, days: [] }, [visit('15:00')], at('14:00'), 'desktop')).toBe('field');
  });
  it('outside his hours: Today while there are visits left, else Calls', () => {
    expect(openOn({ ...hours, days: [] }, [visit('20:00')], at('10:00'), 'phone')).toBe('field');
    expect(openOn({ ...hours, days: [] }, [visit('20:00', { status: 'done' as never })], at('10:00'), 'phone')).toBe('calls');
    expect(openOn({ ...hours, days: [] }, [visit('20:00', { kind: 'virtual' as never })], at('10:00'), 'phone')).toBe('calls');
  });
  it('hours that make no sense fall back', () => {
    expect(resolveSettings(JSON.stringify({ menus: { calling: { days: [9], start: '20:00', end: '09:00' } } })).menus.calling).toEqual({ ...DEFAULT_SETTINGS.menus.calling, days: [] });
  });
});
