import { memo } from 'react';
import { PHONE_TABS, type PhoneTab } from '../sections';
import { Icon } from './icons';

/** Phone: the left menu becomes a bottom tab bar. 49 pt bar over the safe area, 24 px icons. */
export const TabBar = memo(function TabBar({ active, onSelect, tabs = PHONE_TABS }: { active: PhoneTab; onSelect: (id: PhoneTab) => void; /** His tabs, in his order. Left out: all of them. */ tabs?: readonly (typeof PHONE_TABS)[number][] }) {
  return (
    <nav aria-label="Sections" className="fb-tabbar">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          className="fb-tabbar__item"
          aria-current={t.id === active ? 'page' : undefined}
          onClick={() => onSelect(t.id)}
        >
          <Icon name={t.icon} size={24} strokeWidth={1.8} />
          {t.label}
        </button>
      ))}
    </nav>
  );
});
