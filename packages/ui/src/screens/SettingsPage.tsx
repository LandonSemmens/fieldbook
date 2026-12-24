import { type GroupId, GROUP_WORDS, GROUPS, DEFAULT_SETTINGS } from '@fieldbook/core/settings';
import { type ComponentProps, lazy, Suspense } from 'react';
import { Chip } from '../components/Chip';
import { Icon } from '../components/icons';
import { useSettings } from '../settings';

// The editors are opened now and then, so they load when the first one is opened.
const Groups = lazy(() => import('./SettingsGroups').then((m) => ({ default: m.SettingsGroup })));

/** The few he comes back to, first. */
const FIRST: readonly GroupId[] = ['schedule', 'messages', 'driving', 'reminders', 'look'];
const REST = GROUPS.filter((g) => !FIRST.includes(g));

/** The list of groups: one row each, with a line of what is in it and a mark when it isn't the usual any more. */
export function SettingsIndex({ onOpen }: { onOpen: (group: GroupId) => void }) {
  const { settings } = useSettings();
  const rows = (list: readonly GroupId[]) =>
      list.map((g) => (
        <button type="button" key={g} className="fb-line" style={{ minHeight: 64 }} onClick={() => onOpen(g)}>
          <span className="fb-line__main">
            <span className="fb-line__name">{GROUP_WORDS[g].title}</span>
            <span className="fb-muted fb-line__sub">{GROUP_WORDS[g].line}</span>
          </span>
          {JSON.stringify(settings[g]) !== JSON.stringify(DEFAULT_SETTINGS[g]) ? <Chip tone="note">Changed</Chip> : null}
          <span className="fb-muted" style={{ display: 'flex' }}>
            <Icon name="chevron" />
          </span>
        </button>
      ));
  return (
    <div className="fb-settings__index">
      {rows(FIRST)}
      <details className="fb-moreset">
        <summary>
          More settings
          <Icon name="chevron" />
        </summary>
        {rows(REST)}
      </details>
    </div>
  );
}

/** One group, opened. */
export function SettingsGroupPage(props: ComponentProps<typeof Groups>) {
  return (
    <Suspense fallback={<p className="fb-muted">Opening…</p>}>
      <Groups {...props} />
    </Suspense>
  );
}
