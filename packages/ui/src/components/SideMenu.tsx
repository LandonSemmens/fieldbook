import { memo } from 'react';
import { DESKTOP_SECTIONS, type DesktopSection } from '../sections';
import { Icon } from './icons';
import { Logo } from './Logo';

/** Desktop: 84 px left rail, logo then seven 68 px tiles. Active = ink fill. */
export const SideMenu = memo(function SideMenu({
  active,
  onSelect,
  sections = DESKTOP_SECTIONS,
}: {
  active: DesktopSection;
  onSelect: (id: DesktopSection) => void;
  /** His sections, in his order. Left out: all of them. */
  sections?: readonly (typeof DESKTOP_SECTIONS)[number][];
}) {
  return (
    <nav aria-label="Sections" className="fb-sidemenu">
      <span className="fb-sidemenu__logo">
        <Logo size={34} />
      </span>
      {sections.map((s) => (
        <button
          key={s.id}
          type="button"
          className="fb-sidemenu__item"
          aria-current={s.id === active ? 'page' : undefined}
          onClick={() => onSelect(s.id)}
        >
          <Icon name={s.icon} />
          {s.label}
        </button>
      ))}
    </nav>
  );
});
