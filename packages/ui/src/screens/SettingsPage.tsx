import { type ComponentProps, lazy, type ReactNode, Suspense, useState } from 'react';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { Icon, type IconName } from '../components/icons';
import { useSettings } from '../settings';
import type { MoreItem } from './PhoneMore';
import { PAGE_WORDS, pageChanged, SETTINGS_SECTIONS, type SettingsPageId } from './settingsList';

// The editors are opened now and then, so they load when the first one is opened.
const Groups = lazy(() => import('./SettingsGroups').then((m) => ({ default: m.SettingsGroup })));

function Row({ icon, name, hint, changed = false, onOpen }: { icon: IconName; name: string; hint: string; changed?: boolean; onOpen: () => void }) {
  return (
    <button type="button" className="fb-line" style={{ minHeight: 60 }} onClick={onOpen}>
      <span className="fb-line__icon">
        <Icon name={icon} />
      </span>
      <span className="fb-line__main">
        <span className="fb-line__name">{name}</span>
        <span className="fb-muted fb-line__sub">{hint}</span>
      </span>
      {changed ? <Chip tone="note">Changed</Chip> : null}
      <span className="fb-muted" style={{ display: 'flex' }}>
        <Icon name="chevron" />
      </span>
    </button>
  );
}

/**
 * Everything he can set, on one page under a few headings, with a mark on what
 * isn't the usual any more. `items` are the pages about him and this device
 * (sign in, lock, backup, the shell's own), listed last.
 */
export function SettingsIndex({ onOpen, items, itemsTitle }: { onOpen: (id: string) => void; items: readonly MoreItem[]; itemsTitle: string }) {
  const { settings } = useSettings();
  return (
    <div className="fb-setlist">
      {SETTINGS_SECTIONS.map((s) => (
        <section key={s.title} className="fb-setlist__part">
          <h2 className="fb-label">{s.title}</h2>
          {s.rows.map((r) => (
            <Row key={r.id} icon={r.icon} name={PAGE_WORDS[r.id].title} hint={r.hint} changed={pageChanged(r.id, settings)} onOpen={() => onOpen(r.id)} />
          ))}
        </section>
      ))}
      <p className="fb-muted fb-small">Your GroupMe wording, texts, rebuttals and printed sheet are set on their own pages: GroupMe, Texts for tomorrow, Call scripts and Print another day.</p>
      <section className="fb-setlist__part">
        <h2 className="fb-label">{itemsTitle}</h2>
        {items
          .filter((m) => m.render)
          .map((m) => (
            <Row key={m.id} icon={m.icon} name={m.label} hint={m.hint} onOpen={() => onOpen(m.id)} />
          ))}
      </section>
    </div>
  );
}

/** One page, opened. */
export function SettingsGroupPage(props: ComponentProps<typeof Groups>) {
  return (
    <Suspense fallback={<p className="fb-muted">Opening…</p>}>
      <Groups {...props} />
    </Suspense>
  );
}

/** A page with its own settings at the bottom, closed until he wants them. */
export function WithChoices({ label, children, ...group }: ComponentProps<typeof Groups> & { /** "Change the wording". */ label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="fb-stack">
      {children}
      <Button style={{ alignSelf: 'flex-start' }} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="settings" size={18} />
        {open ? 'Close' : label}
      </Button>
      {open ? <SettingsGroupPage {...group} /> : null}
    </div>
  );
}
