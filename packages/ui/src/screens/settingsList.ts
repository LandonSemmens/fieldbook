/**
 * The pages of Settings and the order they are listed in. A page is one saved
 * group, except Calling hours: it is saved with Reminders but has its own page,
 * next to the other things about calls.
 */
import { DEFAULT_SETTINGS, GROUP_WORDS, type GroupId, type ReminderSettings, type Settings } from '@fieldbook/core/settings';
import type { IconName } from '../components/icons';

export type SettingsPageId = GroupId | 'hours';

export const PAGE_WORDS: Record<SettingsPageId, { title: string; line: string }> = {
  ...GROUP_WORDS,
  hours: { title: 'Calling hours', line: 'When Fieldbook checks with you before it calls someone.' },
};

interface Row {
  id: SettingsPageId;
  icon: IconName;
  /** A few words for the list. The page itself has the full line. */
  hint: string;
}

/** These sit on the page they are about, so they are not listed twice. Search still opens them. */
export const ELSEWHERE: Partial<Record<SettingsPageId, string>> = {
  confirm: 'Texts',
  printed: 'Print another day',
  rebuttals: 'Call scripts',
};

/** Every other page once, under the part of the job it belongs to. */
export const SETTINGS_SECTIONS: readonly { title: string; rows: readonly Row[] }[] = [
  {
    title: 'Your day',
    rows: [
      { id: 'schedule', icon: 'day', hint: 'Days, time slots and seats' },
      { id: 'driving', icon: 'car', hint: 'Map app and where you start' },
      { id: 'reminders', icon: 'bell', hint: 'Visits, callbacks and mornings' },
      { id: 'goals', icon: 'check', hint: 'Your week, and which numbers show' },
      { id: 'outcomes', icon: 'sign', hint: 'The buttons after a visit' },
      { id: 'messages', icon: 'chat', hint: 'The message you copy after a visit' },
    ],
  },
  {
    title: 'Calls',
    rows: [
      { id: 'callScreen', icon: 'calls', hint: 'What shows around the day sheet' },
      { id: 'recording', icon: 'review', hint: 'When a call is recorded' },
      { id: 'hours', icon: 'clock', hint: 'Check before an early or late call' },
      { id: 'history', icon: 'calls', hint: 'How long they are remembered' },
    ],
  },
  {
    title: 'How it looks',
    rows: [
      { id: 'look', icon: 'eye', hint: 'Style, light or dark, text size, color' },
      { id: 'menus', icon: 'menu', hint: 'Which tabs show, and what opens first' },
      { id: 'lists', icon: 'columns', hint: 'Which columns and numbers show' },
    ],
  },
];

export const isSettingsPage = (id: string): id is SettingsPageId => Object.hasOwn(PAGE_WORDS, id);

/** The part of Reminders that Calling hours shows. */
export const hoursOf = ({ guard, noCallBefore, noCallAfter }: ReminderSettings) => ({ guard, noCallBefore, noCallAfter });

/** Whether a page isn't the usual any more. */
export function pageChanged(id: SettingsPageId, settings: Settings): boolean {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const usual = DEFAULT_SETTINGS.reminders;
  if (id === 'hours') return !same(hoursOf(settings.reminders), hoursOf(usual));
  if (id === 'reminders') return !same({ ...settings.reminders, ...hoursOf(usual) }, usual);
  return !same(settings[id], DEFAULT_SETTINGS[id]);
}
