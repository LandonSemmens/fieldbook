import type { IconName } from './components/icons';

/** Desktop left menu (DESIGN.md): nine sections. */
export const DESKTOP_SECTIONS = [
  { id: 'calls', label: 'Calls', icon: 'calls' },
  { id: 'field', label: 'Field', icon: 'field' },
  { id: 'knock', label: 'Knock', icon: 'knock' },
  { id: 'leads', label: 'Leads', icon: 'leads' },
  { id: 'review', label: 'Review', icon: 'review' },
  { id: 'scripts', label: 'Scripts', icon: 'scripts' },
  { id: 'groupme', label: 'GroupMe', icon: 'chat' },
  { id: 'ask', label: 'Ask AI', icon: 'sparkle' },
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
