import type { MenuSettings } from '@fieldbook/core/settings';
import type { IconName } from './components/icons';

/** Desktop left menu (DESIGN.md): ten sections. */
export const DESKTOP_SECTIONS = [
  { id: 'calls', label: 'Calls', icon: 'calls' },
  { id: 'field', label: 'Field', icon: 'field' },
  { id: 'knock', label: 'Knock', icon: 'knock' },
  { id: 'leads', label: 'Leads', icon: 'leads' },
  { id: 'review', label: 'Review', icon: 'review' },
  { id: 'scripts', label: 'Scripts', icon: 'scripts' },
  { id: 'groupme', label: 'GroupMe', icon: 'chat' },
  { id: 'ask', label: 'Ask AI', icon: 'sparkle' },
  { id: 'more', label: 'More', icon: 'more' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];

/** Phone tab bar: four sections, then More (Call Review, scripts, sync, settings). */
export const PHONE_TABS = [
  { id: 'calls', label: 'Calls', icon: 'calls' },
  { id: 'field', label: 'Field', icon: 'field' },
  { id: 'knock', label: 'Knock', icon: 'knock' },
  { id: 'leads', label: 'Leads', icon: 'leads' },
  { id: 'more', label: 'More', icon: 'more' },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];

export type DesktopSection = (typeof DESKTOP_SECTIONS)[number]['id'];
export type PhoneTab = (typeof PHONE_TABS)[number]['id'];

const MORE = PHONE_TABS.find((t) => t.id === 'more')!;

/** The phone's tabs as he set them: his order, hidden ones left out, More always last (Settings is in it). */
export function phoneTabs(menus: MenuSettings): readonly (typeof PHONE_TABS)[number][] {
  const shown = menus.phoneOrder.filter((id) => !menus.phoneHidden.includes(id)).flatMap((id) => PHONE_TABS.find((t) => t.id === id) ?? []);
  return [...shown, MORE];
}

/** The PC's menu as he set it. Settings is never left out. */
export function desktopSections(menus: MenuSettings): readonly (typeof DESKTOP_SECTIONS)[number][] {
  return menus.desktopOrder.filter((id) => !menus.desktopHidden.includes(id) || id === 'settings').flatMap((id) => DESKTOP_SECTIONS.find((s) => s.id === id) ?? []);
}
