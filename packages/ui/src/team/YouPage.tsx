import type { DemoView } from '@fieldbook/core/demo-team';
import { useId, useState } from 'react';
import { Button } from '../components/Button';
import { Segments } from '../components/Segments';
import type { AppData } from '../data';
import { demoLooksAs, lookAs } from '../demo';
import type { LiveData } from '../live';
import { useTeam, withProfile } from './context';
import type { PageProps } from './pages';

/** The one place a name is typed. It fills {me} in scripts and texts, and the printed sheet. */
export function NameField({ data, live, onSaved }: { data: AppData; live: LiveData; onSaved?: () => void }) {
  const kept = data.profiles[0]?.name ?? '';
  const [name, setName] = useState(kept);
  const [saved, setSaved] = useState(false);
  const id = useId();
  const clean = name.trim().replace(/\s+/g, ' ');
  return (
    <form
      className="fb-team__part"
      onSubmit={(e) => {
        e.preventDefault();
        if (!clean) return;
        live.update((d) => withProfile(d, { name: clean }, live.now()));
        setSaved(true);
        onSaved?.();
      }}
    >
      <label className="fb-field-label" htmlFor={id}>
        First and last name
      </label>
      <input id={id} className="fb-field" style={{ minHeight: 'var(--fb-target)' }} autoComplete="name" maxLength={60} value={name} onChange={(e) => (setSaved(false), setName(e.target.value))} />
      <p className="fb-muted">Your scripts and texts say “this is {clean.split(' ')[0] || 'your first name'}”. Your printed sheet has the whole name.</p>
      {onSaved ? null : (
        <div className="fb-team__buttons">
          <Button type="submit" variant="primary" disabled={!clean || clean === kept}>
            Save name
          </Button>
          <span className="fb-muted" role="status" style={{ alignSelf: 'center' }}>
            {saved ? 'Saved.' : ''}
          </span>
        </div>
      )}
    </form>
  );
}

export default function YouPage({ data, live }: PageProps) {
  const { api } = useTeam();
  return (
    <div className="fb-team">
      <NameField data={data} live={live} />
      {api?.demo ? (
        <section className="fb-team__part" aria-label="Made-up data">
          <h2>Look around as</h2>
          <Segments<DemoView>
            label="Look around as"
            value={demoLooksAs()}
            onChange={lookAs}
            options={[
              { id: 'admin', label: 'Admin' },
              { id: 'agent', label: 'Agent' },
              { id: 'new', label: 'First day' },
            ]}
          />
          <p className="fb-muted">Everyone in the app is made up until sign-in is ready. This shows what each person on the team would see. Changes you made here start over.</p>
        </section>
      ) : null}
    </div>
  );
}
