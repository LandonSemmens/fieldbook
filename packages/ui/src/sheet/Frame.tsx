import type { ReactNode } from 'react';
import { Icon } from '../components/icons';
import { goingBack, useScrollMemory } from '../screens/scroll';

/** The approved photo-review page: back, a pill, the title and one line, then the scroll and the action in thumb reach. Wider on the PC. */
export function SheetFrame({
  layout,
  title,
  sub,
  pill,
  backLabel,
  onBack,
  bar,
  children,
}: {
  layout: 'phone' | 'desktop';
  title: string;
  sub: string;
  pill?: ReactNode;
  backLabel: string;
  onBack: () => void;
  bar?: ReactNode;
  children: ReactNode;
}) {
  // A new page starts at its top, also when it takes the place of one he had scrolled. Back returns to where he was.
  const scroll = useScrollMemory(title);
  return (
    <div className={`fb-sheetpage fb-sheetpage--${layout}`}>
      <header className={layout === 'phone' ? 'fb-phone__header' : 'fb-sheetpage__header'}>
        <div className="fb-sheetpage__top">
          <button
            type="button"
            className="fb-back"
            onClick={() => {
              goingBack();
              onBack();
            }}
          >
            <Icon name="back" strokeWidth={2} />
            {backLabel}
          </button>
          {pill ? (
            <span className="fb-pill fb-pill--phone fb-sheetpage__pill">
              <Icon name="camera" size={16} />
              {pill}
            </span>
          ) : null}
        </div>
        <h1 className="fb-phone__title">{title}</h1>
        <div className="fb-muted fb-sheetpage__sub">{sub}</div>
      </header>
      <div ref={scroll} className={layout === 'phone' ? 'fb-phone__scroll fb-sheetpage__body' : 'fb-sheetpage__body'}>{children}</div>
      {bar ? <div className={layout === 'phone' ? 'fb-phone__bar' : 'fb-sheetpage__bar'}>{bar}</div> : null}
    </div>
  );
}
