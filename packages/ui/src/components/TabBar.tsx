import { memo } from 'react';
import { PHONE_TABS, type PhoneTab } from '../sections';
import { Icon } from './icons';

/** Phone: the left menu becomes a bottom tab bar. 49 pt bar over the safe area, 24 px icons. */
export const TabBar = memo(function TabBar({ active, onSelect }: { active: PhoneTab; onSelect: (id: PhoneTab) => void }) {
  return (
    <nav aria-label="Sections" className="fb-tabbar">
      {PHONE_TABS.map((t) => (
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
