import { openOn } from '@fieldbook/core/open-on';
import { type MenuSettings, OPENS_BY_TIME, type Settings } from '@fieldbook/core/settings';
import type { IconName } from './components/icons';

/** Every section of the PC. Six are in the left menu to begin with; the rest are in More, and he can change that. */
export const DESKTOP_SECTIONS = [
  { id: 'calls', label: 'Calls', icon: 'calls' },
  { id: 'field', label: 'Today', icon: 'field' },
  { id: 'knock', label: 'Knock', icon: 'knock' },
  { id: 'leads', label: 'People', icon: 'leads' },
  { id: 'review', label: 'Review', icon: 'review' },
  { id: 'scripts', label: 'Scripts', icon: 'scripts' },
  { id: 'groupme', label: 'GroupMe', icon: 'chat' },
  { id: 'ask', label: 'Ask AI', icon: 'sparkle' },
  { id: 'more', label: 'More', icon: 'more' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];

/** Phone tab bar: four sections, then More (Call Review, scripts, sync, settings). */
export const PHONE_TABS = [
  { id: 'field', label: 'Today', icon: 'field' },
  { id: 'calls', label: 'Calls', icon: 'calls' },
  { id: 'knock', label: 'Knock', icon: 'knock' },
  { id: 'leads', label: 'People', icon: 'leads' },
  { id: 'more', label: 'More', icon: 'more' },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];

export type DesktopSection = (typeof DESKTOP_SECTIONS)[number]['id'];
export type PhoneTab = (typeof PHONE_TABS)[number]['id'];

/** The GroupMe page is off to begin with: the message is copied right after a visit (Settings, GroupMe messages). */
export const allSections = ({ messages }: Pick<Settings, 'messages'>): readonly (typeof DESKTOP_SECTIONS)[number][] => DESKTOP_SECTIONS.filter((s) => s.id !== 'groupme' || messages.page);

const MORE = PHONE_TABS.find((t) => t.id === 'more')!;

/** The phone's tabs as he set them: his order, hidden ones left out, More always last (Settings is in it). */
export function phoneTabs(menus: MenuSettings): readonly (typeof PHONE_TABS)[number][] {
  const shown = menus.phoneOrder.filter((id) => !menus.phoneHidden.includes(id)).flatMap((id) => PHONE_TABS.find((t) => t.id === id) ?? []);
  return [...shown, MORE];
}

/** The PC's menu as he set it. What he leaves out is a row on More. */
export function desktopSections({ menus, messages }: Pick<Settings, 'menus' | 'messages'>): readonly (typeof DESKTOP_SECTIONS)[number][] {
  const all = allSections({ messages });
  return menus.desktopOrder.filter((id) => !menus.desktopHidden.includes(id)).flatMap((id) => all.find((s) => s.id === id) ?? []);
}

/** Where the app opens: the page he chose, or the one for right now. */
export function firstSection(menus: MenuSettings, appointments: Parameters<typeof openOn>[1], now: Date, device: 'phone' | 'desktop'): string {
  const [first, order, hidden] = device === 'phone' ? [menus.phoneFirst, menus.phoneOrder, menus.phoneHidden] : [menus.desktopFirst, menus.desktopOrder, menus.desktopHidden];
  if (first !== OPENS_BY_TIME) return first;
  const on = openOn(menus.calling, appointments, now, device);
  return hidden.includes(on) ? order.find((id) => !hidden.includes(id))! : on;
}
