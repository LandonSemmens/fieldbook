import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { Icon } from '../components/icons';
import { Logo } from '../components/Logo';
import { SavedPill } from '../components/RecorderPill';
import { SearchButton } from './Search';
import { type Stat, StatsBar } from '../components/StatsBar';

/** One phone screen: title row, stats, scrolling content, and the action bar in thumb reach. */
export function PhoneScreen({
  title,
  sub,
  stats,
  pill = <SavedPill device="phone" />,
  onBack,
  backLabel,
  bar,
  children,
}: {
  title: string;
  sub: string;
  stats?: readonly Stat[];
  pill?: ReactNode;
  onBack?: () => void;
  backLabel?: string;
  bar?: ReactNode;
  children: ReactNode;
}) {
  // A new page starts at its top, also when it takes the place of one he had scrolled.
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [title]);
  return (
    <>
      <header className="fb-phone__header">
        {onBack ? (
          <button type="button" className="fb-back" onClick={onBack}>
            <Icon name="back" strokeWidth={2} />
            {backLabel}
          </button>
        ) : null}
        <div className="fb-phone__row">
          {onBack ? null : <Logo size={28} />}
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 className="fb-phone__title">{title}</h1>
            <div className="fb-muted fb-phone__date">{sub}</div>
          </div>
          {onBack ? null : <SearchButton phone />}
          {pill}
        </div>
        {stats ? <StatsBar stats={stats} layout="phone" /> : null}
      </header>
      <div className="fb-phone__scroll" ref={scroll}>{children}</div>
      {bar ? <div className="fb-phone__bar">{bar}</div> : null}
    </>
  );
}
